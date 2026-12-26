/**
 * Space Shoota — HTML5 Canvas 60Hz port of the original Pygame space shooter.
 * Faithful to main.py: 1200x720 viewport, animated banking spaceship, 400ms laser
 * cooldown, rotating meteors with pixel-alpha mask collision, 71-frame explosions,
 * starfield, Supercharge + Oxanium-Bold fonts, and Space Shoota audio.
 *
 * Supports both WASD/Arrow + Spacebar keyboard controls AND 2D hand steering +
 * pinch/fist laser fire + 2-finger Start + W-shaped Back.
 */

export const GAME_WIDTH = 1200;
export const GAME_HEIGHT = 720;

const SHIP_SPEED = 300;
const LASER_SPEED = 500;
const LASER_COOLDOWN_MS = 400;
const METEOR_SPAWN_MS = 500;
const MIN_STARS = 30;
const EXPLOSION_FPS = 30;
const EXPLOSION_FRAME_COUNT = 71;
const HIGH_SCORE_STORAGE_KEY = "space_shoota_high_score";

const BG_BASE_VOLUME = 0.2;
const LASER_BASE_VOLUME = 0.55;
const EXPLOSION_BASE_VOLUME = 0.65;

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randUniform(min, max) {
  return min + Math.random() * (max - min);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function buildAlphaMask(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    mask[i] = data[i * 4 + 3] > 90 ? 1 : 0;
  }
  return { w, h, mask };
}

function rectsOverlap(a, b) {
  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

export class SpaceShootaEngine {
  constructor(canvas, { onStateChange } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onStateChange = onStateChange || (() => {});

    this.assets = null;
    this.masks = null;
    this.ready = false;

    this.gameActive = false;
    this.hasDied = false;
    this.score = 0;
    this.highScore = this._loadHighScore();
    this.lastEndedAt = 0;
    this.lastEndReason = "idle";

    // Ship state (center coordinates)
    this.ship = {
      x: GAME_WIDTH / 2,
      y: GAME_HEIGHT / 2,
      w: 64,
      h: 64,
      flyIndex: 0,
      turnIndex: 0,
      bankDir: 0, // -1 left, 0 neutral, 1 right
      lastShotAt: 0,
    };

    this.lasers = [];
    this.meteors = [];
    this.stars = [];
    this.explosions = [];

    this.meteorAccumMs = 0;
    this.starAccumMs = 0;
    this.nextStarMs = randInt(300, 500);

    // Input states
    this.keys = {
      left: false,
      right: false,
      up: false,
      down: false,
      fire: false,
    };
    this.handTarget = null; // { x, y } in [0..1] normalized coords
    this.handFireHeld = false;
    this.holdBanner = null; // { label, progress, color }

    // Audio
    this.audioUnlocked = false;
    this.volume = 1.0;
    this.muted = false;
    this.bgMusic = new Audio("./assets/space-shooter/audios/game_music.mp3");
    this.bgMusic.loop = true;
    this.laserSrc = "./assets/space-shooter/audios/laser.mp3";
    this.explosionSrc = "./assets/space-shooter/audios/explosion.mp3";
    this._laserPool = Array.from({ length: 6 }, () => new Audio(this.laserSrc));
    this._explosionPool = Array.from({ length: 6 }, () => new Audio(this.explosionSrc));
    this._laserPoolIdx = 0;
    this._explosionPoolIdx = 0;
    this._applyAudioVolumes();

    this._rafId = 0;
    this._lastFrameTime = 0;
  }

  _loadHighScore() {
    try {
      const raw = window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
      const parsed = Number.parseInt(raw || "0", 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore(val) {
    try {
      window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(val));
    } catch {
      // Ignore storage errors.
    }
  }

  resetHighScore() {
    this.highScore = 0;
    this._saveHighScore(0);
    this._emitState();
  }

  _effectiveVolume() {
    return this.muted ? 0 : this.volume;
  }

  _applyAudioVolumes() {
    const eff = this._effectiveVolume();
    this.bgMusic.volume = Math.max(0, Math.min(1, BG_BASE_VOLUME * eff));
    for (const s of this._laserPool) {
      s.volume = Math.max(0, Math.min(1, LASER_BASE_VOLUME * eff));
    }
    for (const s of this._explosionPool) {
      s.volume = Math.max(0, Math.min(1, EXPLOSION_BASE_VOLUME * eff));
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this._applyAudioVolumes();
  }

  setMuted(m) {
    this.muted = Boolean(m);
    this._applyAudioVolumes();
  }

  unlockAudio() {
    if (this.audioUnlocked) return;
    this.audioUnlocked = true;
    this._applyAudioVolumes();
    if (this.gameActive) {
      this._playMusic();
    }
  }

  _playMusic() {
    if (!this.audioUnlocked) return;
    this._applyAudioVolumes();
    if (this.bgMusic.paused) {
      this.bgMusic.play().catch(() => {});
    }
  }

  _playLaser() {
    if (!this.audioUnlocked || this._effectiveVolume() <= 0) return;
    const snd = this._laserPool[this._laserPoolIdx];
    this._laserPoolIdx = (this._laserPoolIdx + 1) % this._laserPool.length;
    try {
      snd.currentTime = 0;
      snd.play().catch(() => {});
    } catch {
      // Ignore audio errors.
    }
  }

  _playExplosion() {
    if (!this.audioUnlocked || this._effectiveVolume() <= 0) return;
    const snd = this._explosionPool[this._explosionPoolIdx];
    this._explosionPoolIdx = (this._explosionPoolIdx + 1) % this._explosionPool.length;
    try {
      snd.currentTime = 0;
      snd.play().catch(() => {});
    } catch {
      // Ignore audio errors.
    }
  }

  async init() {
    if (this.ready) return;
    const base = "./assets/space-shooter/graphics";

    const [
      star,
      meteor,
      laser,
      ship0,
      ship1,
      ship2,
      turn0,
      turn1,
      turn2,
      ...explosions
    ] = await Promise.all([
      loadImage(`${base}/star.png`),
      loadImage(`${base}/meteor.png`),
      loadImage(`${base}/laser.png`),
      loadImage(`${base}/spaceship/spaceship_0.png`),
      loadImage(`${base}/spaceship/spaceship_1.png`),
      loadImage(`${base}/spaceship/spaceship_2.png`),
      loadImage(`${base}/spaceship/spaceship_turn_0.png`),
      loadImage(`${base}/spaceship/spaceship_turn_1.png`),
      loadImage(`${base}/spaceship/spaceship_turn_2.png`),
      ...Array.from({ length: EXPLOSION_FRAME_COUNT }, (_, i) =>
        loadImage(`${base}/explosions/explosion_${i + 1}.png`)
      ),
    ]);

    this.assets = {
      star,
      meteor,
      laser,
      shipFly: [ship0, ship1, ship2],
      shipTurn: [turn0, turn1, turn2],
      explosions,
    };

    this.ship.w = ship0.naturalWidth || ship0.width;
    this.ship.h = ship0.naturalHeight || ship0.height;

    this.masks = {
      shipFly: buildAlphaMask(ship0),
      shipTurn: buildAlphaMask(turn0),
      meteor: buildAlphaMask(meteor),
    };

    // Wait briefly for fonts if FontFaceSet is supported
    if (document.fonts && document.fonts.load) {
      await Promise.allSettled([
        document.fonts.load('50px "Supercharge"'),
        document.fonts.load('30px "OxaniumBold"'),
      ]);
    }

    this.ready = true;
    this._emitState();
  }

  applyCanvasSize() {
    this.canvas.width = GAME_WIDTH;
    this.canvas.height = GAME_HEIGHT;
    this.ctx.imageSmoothingEnabled = false;
  }

  startLoop() {
    this.applyCanvasSize();
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._lastFrameTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - this._lastFrameTime) / 1000));
      this._lastFrameTime = now;
      if (this.ready) {
        this._update(dt, now);
        this._draw();
      } else {
        this._drawLoading();
      }
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    try {
      this.bgMusic.pause();
    } catch {
      // Ignore pause errors.
    }
  }

  startGame() {
    this.gameActive = true;
    this.hasDied = false;
    this.score = 0;
    this.lastEndReason = "idle";
    this.ship.x = GAME_WIDTH / 2;
    this.ship.y = GAME_HEIGHT / 2;
    this.ship.flyIndex = 0;
    this.ship.turnIndex = 0;
    this.ship.bankDir = 0;
    this.ship.lastShotAt = 0;

    this.lasers = [];
    this.meteors = [];
    this.explosions = [];
    this.stars = [];
    this.meteorAccumMs = 0;
    this.starAccumMs = 0;
    this._manageStars(performance.now());

    this._playMusic();
    this._emitState();
  }

  returnToTitle() {
    if (!this.gameActive) return;
    this.gameActive = false;
    this.lastEndedAt = performance.now();
    this.lastEndReason = "close";
    this.lasers = [];
    this.meteors = [];
    this.explosions = [];
    this._updateHighScore();
    this._emitState();
  }

  _handleDeath() {
    this.gameActive = false;
    this.hasDied = true;
    this.lastEndedAt = performance.now();
    this.lastEndReason = "death";
    this._playExplosion();
    this._updateHighScore();
    this._emitState();
  }

  _updateHighScore() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore(this.highScore);
    }
  }

  _emitState() {
    this.onStateChange({
      gameActive: this.gameActive,
      score: this.score,
      highScore: this.highScore,
      lastEndReason: this.lastEndReason,
    });
  }

  setHoldBanner(banner) {
    this.holdBanner = banner;
  }

  setHandInput({ target, firing }) {
    this.handTarget = target || null;
    this.handFireHeld = Boolean(firing);
  }

  clearInputs() {
    this.keys.left = false;
    this.keys.right = false;
    this.keys.up = false;
    this.keys.down = false;
    this.keys.fire = false;
    this.handTarget = null;
    this.handFireHeld = false;
  }

  tryShoot(nowMs = performance.now()) {
    if (!this.gameActive || !this.assets) return false;
    if (nowMs - this.ship.lastShotAt < LASER_COOLDOWN_MS) return false;
    this.ship.lastShotAt = nowMs;
    const lw = this.assets.laser.naturalWidth || this.assets.laser.width;
    const lh = this.assets.laser.naturalHeight || this.assets.laser.height;
    this.lasers.push({
      x: this.ship.x,
      y: this.ship.y - this.ship.h / 2 - lh / 2,
      w: lw,
      h: lh,
    });
    this._playLaser();
    return true;
  }

  _manageStars(nowMs) {
    while (this.stars.length < MIN_STARS) {
      this._spawnStar(nowMs);
    }
  }

  _spawnStar(nowMs) {
    this.stars.push({
      x: randInt(0, GAME_WIDTH),
      y: randInt(0, GAME_HEIGHT),
      speed: randInt(50, 150),
      spawnAt: nowMs,
      lifetime: randInt(500, 2000),
    });
  }

  _spawnMeteor() {
    const mw = this.assets.meteor.naturalWidth || this.assets.meteor.width;
    const mh = this.assets.meteor.naturalHeight || this.assets.meteor.height;
    this.meteors.push({
      x: randInt(0, GAME_WIDTH),
      y: randInt(-200, -100),
      w: mw,
      h: mh,
      dx: randUniform(-0.5, 0.5),
      dy: 1,
      speed: randInt(400, 500),
      rotation: 0,
      rotationSpeed: randInt(40, 80),
    });
  }

  _shipMeteorMaskCollision(meteor) {
    // Broad phase bounding radius check
    const shipRad = Math.hypot(this.ship.w, this.ship.h) * 0.5;
    const metRad = Math.hypot(meteor.w, meteor.h) * 0.5;
    const distSq = (this.ship.x - meteor.x) ** 2 + (this.ship.y - meteor.y) ** 2;
    if (distSq > (shipRad + metRad) ** 2) return false;

    const shipMaskObj = this.ship.bankDir === 0 ? this.masks.shipFly : this.masks.shipTurn;
    const flipped = this.ship.bankDir < 0;
    const metMaskObj = this.masks.meteor;

    // Pygame rotozoom rotates counter-clockwise by +rotation deg -> canvas draws at -rad
    const rad = (-meteor.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const sw = shipMaskObj.w;
    const sh = shipMaskObj.h;
    const mw = metMaskObj.w;
    const mh = metMaskObj.h;
    const shipLeft = this.ship.x - sw * 0.5;
    const shipTop = this.ship.y - sh * 0.5;

    // Step by 2px for crisp, super-fast pixel-accurate mask overlap
    for (let sy = 0; sy < sh; sy += 2) {
      const wy = shipTop + sy;
      const dy = wy - meteor.y;
      for (let sx = 0; sx < sw; sx += 2) {
        const msx = flipped ? sw - 1 - sx : sx;
        if (!shipMaskObj.mask[sy * sw + msx]) continue;

        const wx = shipLeft + sx;
        const dx = wx - meteor.x;
        // Inverse-rotate world delta into meteor local texture coordinates
        const lx = dx * cos + dy * sin + mw * 0.5;
        const ly = -dx * sin + dy * cos + mh * 0.5;
        const ix = Math.floor(lx);
        const iy = Math.floor(ly);
        if (ix >= 0 && ix < mw && iy >= 0 && iy < mh) {
          if (metMaskObj.mask[iy * mw + ix]) {
            return true;
          }
        }
      }
    }
    return false;
  }

  _update(dt, nowMs) {
    if (!this.gameActive) return;

    const dtMs = dt * 1000;
    const step60 = dt * 60;

    // 1. Ship animation & movement (WASD/Arrows or 2D Hand Steering)
    this.ship.flyIndex = (this.ship.flyIndex + 0.1 * step60) % this.assets.shipFly.length;

    let kx = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    let ky = (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0);
    let visualDx = 0;

    if (kx !== 0 || ky !== 0) {
      const mag = Math.hypot(kx, ky);
      kx /= mag;
      ky /= mag;
      this.ship.x += kx * SHIP_SPEED * dt;
      this.ship.y += ky * SHIP_SPEED * dt;
      visualDx = kx;
    } else if (this.handTarget) {
      // Map inner active webcam box [0.14..0.86] x [0.16..0.86] cleanly to full playfield
      const normX = Math.max(0, Math.min(1, (this.handTarget.x - 0.14) / 0.72));
      const normY = Math.max(0, Math.min(1, (this.handTarget.y - 0.16) / 0.70));
      const targetX = this.ship.w * 0.5 + normX * (GAME_WIDTH - this.ship.w);
      const targetY = this.ship.h * 0.5 + normY * (GAME_HEIGHT - this.ship.h);
      const prevX = this.ship.x;
      const lerp = Math.min(1, dt * 14);
      this.ship.x += (targetX - this.ship.x) * lerp;
      this.ship.y += (targetY - this.ship.y) * lerp;
      const deltaX = this.ship.x - prevX;
      if (Math.abs(deltaX) > 1.8) {
        visualDx = deltaX > 0 ? 1 : -1;
      }
    }

    // Clamp inside playfield
    this.ship.x = Math.max(this.ship.w * 0.5, Math.min(GAME_WIDTH - this.ship.w * 0.5, this.ship.x));
    this.ship.y = Math.max(this.ship.h * 0.5, Math.min(GAME_HEIGHT - this.ship.h * 0.5, this.ship.y));

    if (visualDx > 0) {
      this.ship.bankDir = 1;
      this.ship.turnIndex = (this.ship.turnIndex + 0.1 * step60) % this.assets.shipTurn.length;
    } else if (visualDx < 0) {
      this.ship.bankDir = -1;
      this.ship.turnIndex = (this.ship.turnIndex + 0.1 * step60) % this.assets.shipTurn.length;
    } else {
      this.ship.bankDir = 0;
      this.ship.turnIndex = 0;
    }

    // 2. Shooting (Spacebar or Hand Pinch/Fist)
    if (this.keys.fire || this.handFireHeld) {
      this.tryShoot(nowMs);
    }

    // 3. Spawners (Meteors every 500ms, Stars)
    this.meteorAccumMs += dtMs;
    while (this.meteorAccumMs >= METEOR_SPAWN_MS) {
      this.meteorAccumMs -= METEOR_SPAWN_MS;
      this._spawnMeteor();
    }

    this.starAccumMs += dtMs;
    if (this.starAccumMs >= this.nextStarMs) {
      this.starAccumMs = 0;
      this.nextStarMs = randInt(300, 1000);
      this._spawnStar(nowMs);
    }

    // 4. Update stars
    const starH = this.assets.star.naturalHeight || this.assets.star.height;
    for (let i = this.stars.length - 1; i >= 0; i -= 1) {
      const s = this.stars[i];
      s.y += s.speed * dt;
      if (s.y - starH * 0.5 >= GAME_HEIGHT || nowMs - s.spawnAt > s.lifetime) {
        this.stars.splice(i, 1);
      }
    }
    this._manageStars(nowMs);

    // 5. Update lasers
    for (let i = this.lasers.length - 1; i >= 0; i -= 1) {
      const l = this.lasers[i];
      l.y -= LASER_SPEED * dt;
      if (l.y + l.h * 0.5 <= 0) {
        this.lasers.splice(i, 1);
      }
    }

    // 6. Update meteors
    for (let i = this.meteors.length - 1; i >= 0; i -= 1) {
      const m = this.meteors[i];
      m.x += m.dx * m.speed * dt;
      m.y += m.dy * m.speed * dt;
      m.rotation += m.rotationSpeed * dt;
      if (m.y - m.h * 0.5 >= GAME_HEIGHT) {
        this.meteors.splice(i, 1);
      }
    }

    // 7. Update explosions
    for (let i = this.explosions.length - 1; i >= 0; i -= 1) {
      const ex = this.explosions[i];
      ex.frame += EXPLOSION_FPS * dt;
      if (ex.frame >= this.assets.explosions.length) {
        this.explosions.splice(i, 1);
      }
    }

    // 8. Collisions: Laser vs Meteor
    for (let li = this.lasers.length - 1; li >= 0; li -= 1) {
      const l = this.lasers[li];
      const lBox = {
        left: l.x - l.w * 0.5,
        right: l.x + l.w * 0.5,
        top: l.y - l.h * 0.5,
        bottom: l.y + l.h * 0.5,
      };
      let hitAny = false;
      for (let mi = this.meteors.length - 1; mi >= 0; mi -= 1) {
        const m = this.meteors[mi];
        const mBox = {
          left: m.x - m.w * 0.5,
          right: m.x + m.w * 0.5,
          top: m.y - m.h * 0.5,
          bottom: m.y + m.h * 0.5,
        };
        if (rectsOverlap(lBox, mBox)) {
          this.meteors.splice(mi, 1);
          hitAny = true;
        }
      }
      if (hitAny) {
        this.explosions.push({
          x: l.x,
          y: l.y - l.h * 0.5,
          frame: 0,
        });
        this.lasers.splice(li, 1);
        this._playExplosion();
        this.score += 1;
        this._updateHighScore();
      }
    }

    // 9. Collisions: Spaceship vs Meteor (Pixel alpha mask!)
    for (let mi = this.meteors.length - 1; mi >= 0; mi -= 1) {
      if (this._shipMeteorMaskCollision(this.meteors[mi])) {
        this.meteors.splice(mi, 1);
        this._handleDeath();
        return;
      }
    }
  }

  _drawLoading() {
    const ctx = this.ctx;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    ctx.fillStyle = "#ffffff";
    ctx.font = '30px "OxaniumBold", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Loading Space Shoota...", GAME_WIDTH / 2, GAME_HEIGHT / 2);
  }

  _drawHoldBanner() {
    if (!this.holdBanner) return;
    const { label, progress, color } = this.holdBanner;
    const ctx = this.ctx;
    const barW = 420;
    const barH = 44;
    const bx = (GAME_WIDTH - barW) / 2;
    const by = GAME_HEIGHT - 120;

    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 22, 0.86)";
    ctx.strokeStyle = color || "#34d399";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 10);
    ctx.fill();
    ctx.stroke();

    const fillW = Math.max(0, Math.min(1, progress)) * (barW - 8);
    ctx.fillStyle = color || "#34d399";
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.roundRect(bx + 4, by + 4, fillW, barH - 8, 7);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = "#f8fafc";
    ctx.font = '700 18px "OxaniumBold", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, GAME_WIDTH / 2, by + barH / 2 + 1);
    ctx.restore();
  }

  _drawScoreBox() {
    const ctx = this.ctx;
    const text = String(this.score);
    ctx.save();
    ctx.font = '30px "OxaniumBold", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    const metrics = ctx.measureText(text);
    const textW = Math.max(24, metrics.width);
    const textH = 30;
    const cx = GAME_WIDTH / 2;
    const bottomY = GAME_HEIGHT - 50;

    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, cx, bottomY);

    const padX = 12;
    const padY = 6;
    const rx = cx - textW / 2 - padX;
    const ry = bottomY - textH - padY - 2;
    const rw = textW + padX * 2;
    const rh = textH + padY * 2;

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 5);
    ctx.stroke();
    ctx.restore();
  }

  _draw() {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    if (this.gameActive) {
      // Stars
      const starImg = this.assets.star;
      const stW = starImg.naturalWidth || starImg.width;
      const stH = starImg.naturalHeight || starImg.height;
      for (const s of this.stars) {
        ctx.drawImage(starImg, Math.round(s.x - stW * 0.5), Math.round(s.y - stH * 0.5));
      }

      // Lasers
      const laserImg = this.assets.laser;
      for (const l of this.lasers) {
        ctx.drawImage(laserImg, Math.round(l.x - l.w * 0.5), Math.round(l.y - l.h * 0.5));
      }

      // Meteors (rotated)
      const meteorImg = this.assets.meteor;
      for (const m of this.meteors) {
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate((-m.rotation * Math.PI) / 180);
        ctx.drawImage(meteorImg, -m.w * 0.5, -m.h * 0.5);
        ctx.restore();
      }

      // Spaceship
      ctx.save();
      ctx.translate(Math.round(this.ship.x), Math.round(this.ship.y));
      if (this.ship.bankDir > 0) {
        const img = this.assets.shipTurn[Math.floor(this.ship.turnIndex)];
        ctx.drawImage(img, -img.width * 0.5, -img.height * 0.5);
      } else if (this.ship.bankDir < 0) {
        const img = this.assets.shipTurn[Math.floor(this.ship.turnIndex)];
        ctx.scale(-1, 1);
        ctx.drawImage(img, -img.width * 0.5, -img.height * 0.5);
      } else {
        const img = this.assets.shipFly[Math.floor(this.ship.flyIndex)];
        ctx.drawImage(img, -img.width * 0.5, -img.height * 0.5);
      }
      ctx.restore();

      // Explosions
      for (const ex of this.explosions) {
        const idx = Math.min(this.assets.explosions.length - 1, Math.floor(ex.frame));
        const img = this.assets.explosions[idx];
        ctx.drawImage(img, Math.round(ex.x - img.width * 0.5), Math.round(ex.y - img.height * 0.5));
      }

      this._drawScoreBox();
    } else {
      // Title / Game Over screen (exact layout of main.py)
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillStyle = "#ff4000";
      ctx.font = '50px "Supercharge", sans-serif';
      ctx.fillText("Space Shoota", GAME_WIDTH / 2, GAME_HEIGHT / 2 - 200);

      const heroImg = this.assets.shipFly[0];
      const hw = heroImg.width * 2;
      const hh = heroImg.height * 2;
      ctx.drawImage(heroImg, Math.round(GAME_WIDTH / 2 - hw / 2), Math.round(GAME_HEIGHT / 2 - hh / 2), hw, hh);

      ctx.fillStyle = "#ffffff";
      ctx.font = '30px "OxaniumBold", sans-serif';
      if (this.score === 0 && !this.hasDied) {
        ctx.fillText("Press SPACE or 2 Fingers to start", GAME_WIDTH / 2, GAME_HEIGHT / 2 + 200);
      } else {
        ctx.fillText(`Your Score: ${this.score}`, GAME_WIDTH / 2, GAME_HEIGHT / 2 + 200);
        ctx.fillText(`High Score: ${this.highScore}`, GAME_WIDTH / 2, GAME_HEIGHT / 2 + 250);
        ctx.fillStyle = "#94a3b8";
        ctx.font = '20px "OxaniumBold", sans-serif';
        ctx.fillText("Press SPACE or 2 Fingers to fly again", GAME_WIDTH / 2, GAME_HEIGHT / 2 + 305);
      }
      ctx.restore();
    }

    this._drawHoldBanner();
  }
}
