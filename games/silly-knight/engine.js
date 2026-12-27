/**
 * Silly Knight — HTML5 Canvas 60Hz port of the original Pygame endless runner.
 * Matches original dimensions (800x400), sprite sizes, parallax speeds, gravity,
 * obstacle spawning, AABB collisions, audio, and pixel-art rendering.
 */

export const GAME_WIDTH = 800;
export const GAME_HEIGHT = 400;

const GROUND_Y = 320;
const PLAYER_MID_X = 130;
const PLAYER_WIDTH = 32;
const PLAYER_HEIGHT = 64;
const JUMP_IMPULSE = -20;
const GRAVITY_STEP = 1;
const OBSTACLE_SPEED = 5;
const OBSTACLE_SPAWN_MS = 1500;
const FIXED_STEP_MS = 1000 / 60;
const HIGH_SCORE_STORAGE_KEY = "silly_knight_high_score";
const VOLUME_STORAGE_KEY = "silly_knight_volume";
const BG_BASE_VOLUME = 0.2;
const JUMP_BASE_VOLUME = 0.65;
const DEATH_BASE_VOLUME = 0.7;

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export class SillyKnightGame {
  constructor(canvas, { onStateChange } = {}) {
    this.canvas = canvas;
    this.canvas.width = GAME_WIDTH;
    this.canvas.height = GAME_HEIGHT;
    this.ctx = canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    this.onStateChange = onStateChange || (() => {});

    this.assets = null;
    this.ready = false;

    this.gameActive = false;
    this.score = 0;
    this.bonusScore = 0;
    this.highScore = this._loadHighScore();
    this.elapsedMs = 0;
    this.spawnAccumMs = 0;
    this.lastEndedAt = 0;
    this.lastEndReason = "idle"; // "idle" | "death" | "close"

    this.bgX = 0;
    this.groundX = 0;
    this.fgX = 0;

    this.player = {
      x: PLAYER_MID_X - PLAYER_WIDTH / 2,
      y: GROUND_Y - PLAYER_HEIGHT,
      w: PLAYER_WIDTH,
      h: PLAYER_HEIGHT,
      gravity: 0,
      walkIndex: 0,
    };

    this.obstacles = [];
    this.bonusPopups = [];

    // Input & buffering
    this.spaceHeld = false;
    this.gestureContinuousJump = false;
    this.jumpBufferUntil = 0;

    // Optional on-canvas progress pill for gesture holds (Start / Close)
    this.holdBanner = null; // { label, progress, color }

    // Audio
    this.volume = this._loadVolume();
    this.muted = this.volume === 0;
    this.audioUnlocked = false;
    this.bgMusic = new Audio("./assets/silly-knight/audio/bg.mp3");
    this.bgMusic.loop = true;
    this.jumpSound = new Audio("./assets/silly-knight/audio/jump.mp3");
    this.deathSound = new Audio("./assets/silly-knight/audio/death.mp3");
    this._applyAudioVolume();

    // Loop bookkeeping
    this._rafId = 0;
    this._lastFrameMs = 0;
    this._accumulatorMs = 0;
  }

  _loadHighScore() {
    try {
      const raw = localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
      const parsed = Number.parseInt(raw || "0", 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore(score) {
    try {
      localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(score));
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  async init() {
    if (this.ready) return;

    const [
      staticBg,
      loopBg,
      loopFg,
      loopGround,
      vignette,
      kakkara,
      walk1,
      walk2,
      jumpImg,
      spider0,
      spider1,
      spook0,
      spook1,
    ] = await Promise.all([
      loadImage("./assets/silly-knight/graphics/static_bg.png"),
      loadImage("./assets/silly-knight/graphics/loop_bg.png"),
      loadImage("./assets/silly-knight/graphics/loop_fg.png"),
      loadImage("./assets/silly-knight/graphics/loop_ground.png"),
      loadImage("./assets/silly-knight/graphics/vignette.png"),
      loadImage("./assets/silly-knight/graphics/player/Kakkara.png"),
      loadImage("./assets/silly-knight/graphics/player/player_walk_1.png"),
      loadImage("./assets/silly-knight/graphics/player/player_walk_2.png"),
      loadImage("./assets/silly-knight/graphics/player/player_jump.png"),
      loadImage("./assets/silly-knight/graphics/mobs/spider_0.png"),
      loadImage("./assets/silly-knight/graphics/mobs/spider_1.png"),
      loadImage("./assets/silly-knight/graphics/mobs/spook_0.png"),
      loadImage("./assets/silly-knight/graphics/mobs/spook_1.png"),
    ]);

    this.assets = {
      staticBg,
      loopBg,
      loopFg,
      loopGround,
      vignette,
      kakkara,
      playerWalk: [walk1, walk2],
      playerJump: jumpImg,
      spiderFrames: [spider0, spider1],
      spookFrames: [spook0, spook1],
    };

    if (document.fonts) {
      try {
        if (document.fonts.load) {
          await Promise.allSettled([
            document.fonts.load('50px "MayhartWindah"'),
            document.fonts.load('40px "m5x7"'),
          ]);
        }
        if (document.fonts.ready) {
          await document.fonts.ready;
        }
      } catch {
        // Proceed with fallback fonts if font loading fails.
      }
    }

    this.ready = true;
    this._emitState();
    this.startLoop();
  }

  unlockAudio() {
    if (this.audioUnlocked) return;
    this.audioUnlocked = true;
    if (!this.muted) {
      this.bgMusic.play().catch(() => {
        this.audioUnlocked = false;
      });
    }
  }

  _loadVolume() {
    try {
      const raw = localStorage.getItem(VOLUME_STORAGE_KEY);
      if (raw === null) return 1;
      const parsed = Number.parseFloat(raw);
      return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 1;
    } catch {
      return 1;
    }
  }

  _saveVolume(level) {
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(level));
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  _applyAudioVolume() {
    const effective = this.muted ? 0 : this.volume;
    this.bgMusic.volume = Math.min(1, BG_BASE_VOLUME * effective);
    this.jumpSound.volume = Math.min(1, JUMP_BASE_VOLUME * effective);
    this.deathSound.volume = Math.min(1, DEATH_BASE_VOLUME * effective);
    this.bgMusic.muted = this.muted || effective === 0;
    this.jumpSound.muted = this.muted || effective === 0;
    this.deathSound.muted = this.muted || effective === 0;
  }

  setVolume(level) {
    const clamped = Math.max(0, Math.min(1, Number(level)));
    this.volume = Number.isFinite(clamped) ? clamped : 1;
    this.muted = this.volume === 0;
    this._applyAudioVolume();
    this._saveVolume(this.volume);
    if (!this.muted && this.audioUnlocked && this.bgMusic.paused) {
      this.bgMusic.play().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyAudioVolume();
    if (!this.muted && this.volume > 0 && this.audioUnlocked && this.bgMusic.paused) {
      this.bgMusic.play().catch(() => {});
    }
  }

  _playSfx(audioEl) {
    if (this.muted) return;
    try {
      audioEl.currentTime = 0;
      audioEl.play().catch(() => {});
    } catch {
      // Ignore autoplay rejections.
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

  setSpaceHeld(held) {
    this.spaceHeld = Boolean(held);
  }

  setGestureContinuousJump(held) {
    this.gestureContinuousJump = Boolean(held);
  }

  triggerJump(bufferMs = 160) {
    if (!this.gameActive) return false;
    this.unlockAudio();
    const now = performance.now();
    if (this._isOnGround()) {
      this._doJump();
      this.jumpBufferUntil = 0;
      return true;
    }
    this.jumpBufferUntil = Math.max(this.jumpBufferUntil, now + bufferMs);
    return false;
  }

  _isOnGround() {
    return this.player.y + this.player.h >= GROUND_Y;
  }

  _doJump() {
    this.player.gravity = JUMP_IMPULSE;
    this._playSfx(this.jumpSound);
  }

  startGame() {
    if (!this.ready || this.gameActive) return false;
    this.unlockAudio();
    this.gameActive = true;
    this.score = 0;
    this.bonusScore = 0;
    this.elapsedMs = 0;
    this.spawnAccumMs = 0;
    this.obstacles = [];
    this.bonusPopups = [];
    this.bgX = 0;
    this.groundX = 0;
    this.fgX = 0;
    this.player.y = GROUND_Y - PLAYER_HEIGHT;
    this.player.gravity = 0;
    this.player.walkIndex = 0;
    this.jumpBufferUntil = 0;
    this.holdBanner = null;
    this._emitState();
    return true;
  }

  returnToTitle() {
    if (!this.gameActive) return false;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore(this.highScore);
    }
    this.gameActive = false;
    this.score = 0;
    this.bonusScore = 0;
    this.obstacles = [];
    this.bonusPopups = [];
    this.player.y = GROUND_Y - PLAYER_HEIGHT;
    this.player.gravity = 0;
    this.jumpBufferUntil = 0;
    this.holdBanner = null;
    this.lastEndedAt = performance.now();
    this.lastEndReason = "close";
    this._emitState();
    return true;
  }

  resetHighScore() {
    this.highScore = 0;
    this._saveHighScore(0);
    this._emitState();
  }

  _spawnObstacle() {
    const types = ["spider", "spider", "spider", "spook"];
    const type = types[Math.floor(Math.random() * types.length)];
    const midX = randInt(900, 1100);
    if (type === "spider") {
      const w = 25;
      const h = 19;
      this.obstacles.push({
        type,
        frames: this.assets.spiderFrames,
        x: midX - Math.floor(w / 2),
        y: GROUND_Y - h,
        w,
        h,
        animIndex: 0,
      });
    } else {
      const w = 26;
      const h = 27;
      this.obstacles.push({
        type,
        frames: this.assets.spookFrames,
        x: midX - Math.floor(w / 2),
        y: 220 - h,
        w,
        h,
        animIndex: 0,
        clearedAbove: false,
        scoredBonus: false,
      });
    }
  }

  _stepFixed(nowMs) {
    if (!this.gameActive) {
      return;
    }

    this.elapsedMs += FIXED_STEP_MS;

    this.spawnAccumMs += FIXED_STEP_MS;
    if (this.spawnAccumMs >= OBSTACLE_SPAWN_MS) {
      this.spawnAccumMs -= OBSTACLE_SPAWN_MS;
      this._spawnObstacle();
    }

    // Parallax scroll (matches main.py speeds)
    this.bgX -= 2;
    this.groundX -= 3;
    this.fgX -= 1;
    if (this.bgX <= -GAME_WIDTH) this.bgX = 0;
    if (this.groundX <= -GAME_WIDTH) this.groundX = 0;
    if (this.fgX <= -GAME_WIDTH) this.fgX = 0;

    // Player input (Spacebar hold, optional gesture auto-hop, or jump buffer)
    if (this._isOnGround()) {
      const buffered = this.jumpBufferUntil > 0 && nowMs <= this.jumpBufferUntil;
      if (this.spaceHeld || this.gestureContinuousJump || buffered) {
        this._doJump();
        this.jumpBufferUntil = 0;
      }
    }

    // Player gravity
    this.player.gravity += GRAVITY_STEP;
    this.player.y += this.player.gravity;
    if (this.player.y + this.player.h >= GROUND_Y) {
      this.player.y = GROUND_Y - this.player.h;
      this.player.gravity = 0;
    }

    // Player animation
    if (this._isOnGround()) {
      this.player.walkIndex += 0.1;
      if (this.player.walkIndex >= 2) {
        this.player.walkIndex = 0;
      }
    }

    // Obstacles movement, animation & cleanup
    for (let i = this.obstacles.length - 1; i >= 0; i -= 1) {
      const obs = this.obstacles[i];
      obs.x -= OBSTACLE_SPEED;
      obs.animIndex += 0.1;
      if (obs.animIndex >= obs.frames.length) {
        obs.animIndex = 0;
      }
      if (obs.x <= -100) {
        this.obstacles.splice(i, 1);
      }
    }

    // Collisions (exact AABB match with pygame.sprite.spritecollide)
    for (const obs of this.obstacles) {
      if (rectsOverlap(this.player, obs)) {
        this.obstacles = [];
        this.bonusPopups = [];
        this._playSfx(this.deathSound);
        this.gameActive = false;
        this.lastEndedAt = nowMs;
        this.lastEndReason = "death";
        if (this.score > this.highScore) {
          this.highScore = this.score;
          this._saveHighScore(this.highScore);
        }
        this.player.gravity = 0;
        this.holdBanner = null;
        this._emitState();
        return;
      }
    }

    // Bonus point (+1 extra -> 2 pts in that second) when jumping over a flying enemy (spook)
    for (const obs of this.obstacles) {
      if (obs.type !== "spook" || obs.scoredBonus) continue;
      const horizOverlap =
        this.player.x < obs.x + obs.w && this.player.x + this.player.w > obs.x;
      if (horizOverlap && this.player.y + this.player.h <= obs.y) {
        obs.clearedAbove = true;
      }
      if (obs.clearedAbove && obs.x + obs.w < this.player.x) {
        obs.scoredBonus = true;
        this.bonusScore += 1;
        this.bonusPopups.push({
          x: this.player.x + this.player.w / 2,
          y: Math.max(48, this.player.y - 10),
          life: 48,
          maxLife: 48,
          text: "+1 BONUS!",
        });
      }
    }

    // Update score (1 pt/sec + bonus points for jumping over flying enemies)
    const nextScore = Math.floor(this.elapsedMs / 1000) + this.bonusScore;
    if (nextScore !== this.score) {
      this.score = nextScore;
      this._emitState();
    }

    // Update floating bonus popups
    for (let i = this.bonusPopups.length - 1; i >= 0; i -= 1) {
      const popup = this.bonusPopups[i];
      popup.y -= 0.7;
      popup.life -= 1;
      if (popup.life <= 0) {
        this.bonusPopups.splice(i, 1);
      }
    }
  }

  _drawHoldPill(ctx) {
    if (!this.holdBanner || this.holdBanner.progress <= 0) return;
    const { label, progress, color } = this.holdBanner;
    const barW = 290;
    const barH = 30;
    const x = (GAME_WIDTH - barW) / 2;
    const y = GAME_HEIGHT - 44;

    ctx.save();
    ctx.fillStyle = "rgba(9, 12, 20, 0.86)";
    ctx.fillRect(x, y, barW, barH);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(x, y, barW * Math.max(0, Math.min(1, progress)), barH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, barW, barH);

    ctx.fillStyle = "#f8fafc";
    ctx.font = '20px "m5x7", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, GAME_WIDTH / 2, y + barH / 2 + 1);
    ctx.restore();
  }

  render() {
    if (!this.ready) return;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    if (this.gameActive) {
      ctx.drawImage(this.assets.staticBg, 0, -10);
      ctx.drawImage(this.assets.loopBg, this.bgX, 0);
      ctx.drawImage(this.assets.loopBg, this.bgX + GAME_WIDTH, 0);
      ctx.drawImage(this.assets.loopGround, this.groundX, 300);
      ctx.drawImage(this.assets.loopGround, this.groundX + GAME_WIDTH, 300);

      // Score
      ctx.fillStyle = "#ffffff";
      ctx.font = '24px "m5x7", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`Score: ${this.score}`, GAME_WIDTH / 2, 20);

      // Player
      const playerImg = this._isOnGround()
        ? this.assets.playerWalk[Math.floor(this.player.walkIndex)]
        : this.assets.playerJump;
      ctx.drawImage(playerImg, Math.round(this.player.x), Math.round(this.player.y));

      // Obstacles
      for (const obs of this.obstacles) {
        const frame = obs.frames[Math.floor(obs.animIndex)];
        ctx.drawImage(frame, Math.round(obs.x), Math.round(obs.y));
      }

      // Foreground + vignette
      ctx.drawImage(this.assets.loopFg, this.fgX, 0);
      ctx.drawImage(this.assets.loopFg, this.fgX + GAME_WIDTH, 0);
      ctx.drawImage(this.assets.vignette, 0, 0);

      // Floating bonus score popups
      if (this.bonusPopups.length > 0) {
        ctx.save();
        ctx.font = '22px "m5x7", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const popup of this.bonusPopups) {
          ctx.globalAlpha = Math.max(0, popup.life / popup.maxLife);
          ctx.fillStyle = "#000000";
          ctx.fillText(popup.text, Math.round(popup.x) + 1, Math.round(popup.y) + 1);
          ctx.fillStyle = "#fde047";
          ctx.fillText(popup.text, Math.round(popup.x), Math.round(popup.y));
        }
        ctx.restore();
      }

      this._drawHoldPill(ctx);
      return;
    }

    // Title Screen
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Kakkara scaled 2x centered at (400, 200)
    const kakkaraW = this.assets.kakkara.width * 2;
    const kakkaraH = this.assets.kakkara.height * 2;
    ctx.drawImage(
      this.assets.kakkara,
      Math.round(GAME_WIDTH / 2 - kakkaraW / 2),
      Math.round(GAME_HEIGHT / 2 - kakkaraH / 2),
      kakkaraW,
      kakkaraH
    );

    // Title text
    ctx.fillStyle = "#ffffff";
    ctx.font = '50px "MayhartWindah", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("Silly Knight", GAME_WIDTH / 2, 20);

    // Prompt / Score readout
    ctx.font = '24px "m5x7", monospace';
    ctx.textBaseline = "middle";
    if (this.score === 0) {
      ctx.fillStyle = "#ffffff";
      ctx.fillText("Press SPACE or show 2 Fingers to start", GAME_WIDTH / 2, 304);
      if (this.highScore > 0) {
        ctx.fillStyle = "#94a3b8";
        ctx.fillText(`High Score: ${this.highScore}`, GAME_WIDTH / 2, 330);
      }
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`Your Score: ${this.score}`, GAME_WIDTH / 2, 296);
      ctx.fillText(`High Score: ${this.highScore}`, GAME_WIDTH / 2, 320);
      ctx.fillStyle = "#94a3b8";
      ctx.fillText("SPACE or 2 Fingers to play again", GAME_WIDTH / 2, 348);
    }

    this._drawHoldPill(ctx);
  }

  startLoop() {
    if (this._rafId) return;
    this._lastFrameMs = performance.now();

    const tick = (nowMs) => {
      const delta = Math.min(nowMs - this._lastFrameMs, 100);
      this._lastFrameMs = nowMs;
      this._accumulatorMs += delta;

      let steps = 0;
      while (this._accumulatorMs >= FIXED_STEP_MS && steps < 5) {
        this._stepFixed(nowMs);
        this._accumulatorMs -= FIXED_STEP_MS;
        steps += 1;
      }

      this.render();
      this._rafId = requestAnimationFrame(tick);
    };

    this._rafId = requestAnimationFrame(tick);
  }
}
