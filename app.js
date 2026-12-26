/**
 * Main controller connecting the Silly Knight Canvas game, MediaPipe + Lucas-Kanade
 * camera gesture tracker, keyboard controls (Spacebar + Escape), and UI indicators.
 */

import { SillyKnightGame } from "./game.js";
import { BrowserHandDetector, OUTPUT_HEIGHT, OUTPUT_WIDTH } from "./hand_tracker.js";
import { GESTURE_META } from "./gestures.js";

const START_HOLD_MS = 220;
const CLOSE_HOLD_MS = 650;
const HOLD_DROP_GRACE_MS = 180;
const POST_END_START_COOLDOWN_MS = 650;
const JUMP_RELEASE_FRAMES = 3;

const gameCanvasEl = document.getElementById("game-canvas");
const cameraBtn = document.getElementById("camera-toggle-btn");
const volumeBtn = document.getElementById("volume-btn");
const volumeSlider = document.getElementById("volume-slider");
const volumeValueEl = document.getElementById("volume-value");
const resetScoreBtn = document.getElementById("reset-score-btn");
const autoHopCheckbox = document.getElementById("auto-hop-checkbox");

const videoEl = document.getElementById("webcam-video");
const cameraCanvasEl = document.getElementById("camera-canvas");
const cameraOverlay = document.getElementById("camera-overlay-state");
const cameraOverlayText = document.getElementById("camera-overlay-text");

const gestureStatusEl = document.getElementById("gesture-status");
const gameStateBadgeEl = document.getElementById("game-state-badge");
const scoreReadoutEl = document.getElementById("score-readout");
const highScoreReadoutEl = document.getElementById("high-score-readout");
const actionToastEl = document.getElementById("action-toast");

const gestureCards = {
  start: document.getElementById("card-start"),
  jump: document.getElementById("card-jump"),
  close: document.getElementById("card-close"),
};

const detector = new BrowserHandDetector();

let mediaStream = null;
let cameraActive = false;
let camRafId = 0;
let toastTimer = 0;

// Gesture trigger & hold states
const gestureCtrl = {
  jumpArmed: true,
  nonJumpFrames: JUMP_RELEASE_FRAMES,
  startHoldStartMs: 0,
  startLastSeenMs: 0,
  closeHoldStartMs: 0,
  closeLastSeenMs: 0,
};

function showToast(text, tone = "neutral") {
  if (!actionToastEl) return;
  actionToastEl.textContent = text;
  actionToastEl.dataset.tone = tone;
  actionToastEl.dataset.visible = "true";
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    actionToastEl.dataset.visible = "false";
  }, 1400);
}

function setActiveGestureCard(gestureId) {
  for (const [id, el] of Object.entries(gestureCards)) {
    if (!el) continue;
    el.dataset.active = id === gestureId ? "true" : "false";
  }
}

function resetGestureHolds() {
  gestureCtrl.startHoldStartMs = 0;
  gestureCtrl.startLastSeenMs = 0;
  gestureCtrl.closeHoldStartMs = 0;
  gestureCtrl.closeLastSeenMs = 0;
  game.setHoldBanner(null);
}

const game = new SillyKnightGame(gameCanvasEl, {
  onStateChange: ({ gameActive, score, highScore, lastEndReason }) => {
    if (scoreReadoutEl) scoreReadoutEl.textContent = String(score);
    if (highScoreReadoutEl) highScoreReadoutEl.textContent = String(highScore);
    if (gameStateBadgeEl) {
      gameStateBadgeEl.textContent = gameActive ? "PLAYING" : "TITLE SCREEN";
      gameStateBadgeEl.dataset.state = gameActive ? "playing" : "title";
    }
    if (!gameActive) {
      game.setGestureContinuousJump(false);
      gestureCtrl.closeHoldStartMs = 0;
      gestureCtrl.closeLastSeenMs = 0;
      if (lastEndReason === "death") {
        showToast(`Game Over! Score: ${score}`, "danger");
      }
    }
  },
});

function setCameraOverlay(visible, message, isError = false) {
  cameraOverlay.dataset.visible = visible ? "true" : "false";
  cameraOverlay.dataset.error = isError ? "true" : "false";
  cameraOverlayText.textContent = message;
}

function clearCameraCanvasIdle() {
  const ctx = cameraCanvasEl.getContext("2d");
  ctx.fillStyle = "#0b0f17";
  ctx.fillRect(0, 0, cameraCanvasEl.width, cameraCanvasEl.height);
}

function drawHoldBarOnCamera(ctx, width, height, label, progress, color) {
  if (progress <= 0) return;
  const pad = 14;
  const barH = 22;
  const y = height - barH - 12;
  const barW = width - pad * 2;

  ctx.save();
  ctx.fillStyle = "rgba(11, 15, 23, 0.82)";
  ctx.fillRect(pad, y, barW, barH);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(pad, y, barW * Math.max(0, Math.min(1, progress)), barH);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad, y, barW, barH);

  ctx.font = "600 12px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, width / 2, y + barH / 2);
  ctx.restore();
}

function handleGestureFrame(gestureId, nowMs) {
  setActiveGestureCard(gestureId);

  const autoHop = Boolean(autoHopCheckbox && autoHopCheckbox.checked);

  if (!game.gameActive) {
    // Clear in-game close hold & continuous jump when on title screen
    gestureCtrl.closeHoldStartMs = 0;
    gestureCtrl.closeLastSeenMs = 0;
    game.setGestureContinuousJump(false);

    // 2 Fingers -> Start Game (after brief post-death/close cooldown)
    const cooledDown = nowMs - game.lastEndedAt >= POST_END_START_COOLDOWN_MS;
    if (gestureId === "start" && cooledDown) {
      if (!gestureCtrl.startHoldStartMs) {
        gestureCtrl.startHoldStartMs = nowMs;
      }
      gestureCtrl.startLastSeenMs = nowMs;
      const elapsed = nowMs - gestureCtrl.startHoldStartMs;
      const progress = Math.min(1, elapsed / START_HOLD_MS);

      if (elapsed >= START_HOLD_MS) {
        gestureCtrl.startHoldStartMs = 0;
        gestureCtrl.startLastSeenMs = 0;
        gestureCtrl.jumpArmed = false;
        gestureCtrl.nonJumpFrames = 0;
        game.setHoldBanner(null);
        game.startGame();
        showToast("Started with 2 Fingers!", "start");
        return null;
      }

      const banner = {
        label: "Hold 2 Fingers to Start...",
        progress,
        color: GESTURE_META.start.accentHex,
      };
      game.setHoldBanner(banner);
      return banner;
    }

    if (
      gestureCtrl.startHoldStartMs &&
      nowMs - gestureCtrl.startLastSeenMs > HOLD_DROP_GRACE_MS
    ) {
      gestureCtrl.startHoldStartMs = 0;
      gestureCtrl.startLastSeenMs = 0;
    }
    game.setHoldBanner(null);
    return null;
  }

  // --- GAME ACTIVE ---
  gestureCtrl.startHoldStartMs = 0;
  gestureCtrl.startLastSeenMs = 0;

  // 1 Finger -> Jump
  if (gestureId === "jump") {
    gestureCtrl.nonJumpFrames = 0;
    if (autoHop) {
      game.setGestureContinuousJump(true);
      if (gestureCtrl.jumpArmed) {
        game.triggerJump();
        gestureCtrl.jumpArmed = false;
      }
    } else {
      game.setGestureContinuousJump(false);
      if (gestureCtrl.jumpArmed) {
        game.triggerJump(170);
        gestureCtrl.jumpArmed = false;
      }
    }
  } else {
    game.setGestureContinuousJump(false);
    gestureCtrl.nonJumpFrames += 1;
    if (gestureCtrl.nonJumpFrames >= JUMP_RELEASE_FRAMES) {
      gestureCtrl.jumpArmed = true;
    }
  }

  // W-shaped fingers -> Back to Title Screen (hold briefly to prevent accidental quit)
  if (gestureId === "close") {
    if (!gestureCtrl.closeHoldStartMs) {
      gestureCtrl.closeHoldStartMs = nowMs;
    }
    gestureCtrl.closeLastSeenMs = nowMs;
    const elapsed = nowMs - gestureCtrl.closeHoldStartMs;
    const progress = Math.min(1, elapsed / CLOSE_HOLD_MS);

    if (elapsed >= CLOSE_HOLD_MS) {
      gestureCtrl.closeHoldStartMs = 0;
      gestureCtrl.closeLastSeenMs = 0;
      game.setHoldBanner(null);
      game.returnToTitle();
      showToast("Returned to Title (W-shaped fingers)", "close");
      return null;
    }

    const banner = {
      label: "Hold W to Return to Title...",
      progress,
      color: GESTURE_META.close.accentHex,
    };
    game.setHoldBanner(banner);
    return banner;
  }

  if (
    gestureCtrl.closeHoldStartMs &&
    nowMs - gestureCtrl.closeLastSeenMs > HOLD_DROP_GRACE_MS
  ) {
    gestureCtrl.closeHoldStartMs = 0;
    gestureCtrl.closeLastSeenMs = 0;
  }

  if (gestureCtrl.closeHoldStartMs > 0) {
    const progress = Math.min(
      1,
      (nowMs - gestureCtrl.closeHoldStartMs) / CLOSE_HOLD_MS
    );
    const banner = {
      label: "Hold W to Return to Title...",
      progress,
      color: GESTURE_META.close.accentHex,
    };
    game.setHoldBanner(banner);
    return banner;
  }

  game.setHoldBanner(null);
  return null;
}

function cameraLoop() {
  if (!cameraActive) return;

  if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
    let activeHoldBanner = null;
    const result = detector.processVideoFrame(
      videoEl,
      cameraCanvasEl,
      (ctx, width, height, detectedGesture) => {
        activeHoldBanner = handleGestureFrame(detectedGesture, performance.now());
        if (activeHoldBanner) {
          drawHoldBarOnCamera(
            ctx,
            width,
            height,
            activeHoldBanner.label,
            activeHoldBanner.progress,
            activeHoldBanner.color
          );
        }
      }
    );
    gestureStatusEl.textContent = result.statusText;
  }

  camRafId = requestAnimationFrame(cameraLoop);
}

async function startCamera() {
  if (cameraActive) return;
  game.unlockAudio();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setCameraOverlay(
      true,
      "Browser does not support webcam access (requires HTTPS or localhost).",
      true
    );
    return;
  }

  cameraBtn.disabled = true;
  cameraBtn.textContent = "Loading Model...";
  setCameraOverlay(true, "Loading MediaPipe HandLandmarker model...", false);

  try {
    await detector.init();
    setCameraOverlay(true, "Requesting webcam permission...", false);

    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: OUTPUT_WIDTH },
        height: { ideal: OUTPUT_HEIGHT },
        facingMode: "user",
      },
      audio: false,
    });

    videoEl.srcObject = mediaStream;
    await videoEl.play();

    detector.resetTracking();
    resetGestureHolds();
    cameraActive = true;
    cameraBtn.textContent = "Stop Camera";
    cameraBtn.classList.remove("btn-primary");
    cameraBtn.classList.add("btn-danger");
    setCameraOverlay(false, "");
    gestureStatusEl.textContent = "Camera active. Show 2 fingers to start!";
    camRafId = requestAnimationFrame(cameraLoop);
  } catch (err) {
    const msg =
      err && err.name === "NotAllowedError"
        ? "Camera permission denied. Allow camera access and try again."
        : `Failed to start camera: ${err && err.message ? err.message : err}`;
    setCameraOverlay(true, msg, true);
    gestureStatusEl.textContent = msg;
    stopCamera(true);
  } finally {
    cameraBtn.disabled = false;
  }
}

function stopCamera(keepOverlay = false) {
  cameraActive = false;
  if (camRafId) {
    cancelAnimationFrame(camRafId);
    camRafId = 0;
  }
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  videoEl.srcObject = null;
  detector.resetTracking();
  resetGestureHolds();
  game.setGestureContinuousJump(false);
  setActiveGestureCard(null);
  clearCameraCanvasIdle();

  cameraBtn.textContent = "Enable Camera";
  cameraBtn.classList.remove("btn-danger");
  cameraBtn.classList.add("btn-primary");

  if (!keepOverlay) {
    setCameraOverlay(
      true,
      'Camera is off. Click "Enable Camera" to play with hand gestures, or press SPACE to play with keyboard.'
    );
    gestureStatusEl.textContent = "Camera stopped. Spacebar controls remain active.";
  }
}

// --- Event Listeners ---
cameraBtn.addEventListener("click", () => {
  if (cameraActive) {
    stopCamera(false);
  } else {
    startCamera();
  }
});

let lastNonZeroVolume = game.volume > 0 ? game.volume : 0.8;

function syncVolumeUi() {
  const effective = game.muted ? 0 : game.volume;
  const pct = Math.round(effective * 100);
  if (volumeSlider) volumeSlider.value = String(pct);
  if (volumeValueEl) volumeValueEl.textContent = `${pct}%`;
  if (volumeBtn) {
    const level = pct === 0 ? "muted" : pct < 50 ? "low" : "high";
    volumeBtn.dataset.level = level;
    volumeBtn.setAttribute("aria-label", pct === 0 ? "Unmute audio" : "Mute audio");
    volumeBtn.title = pct === 0 ? "Unmute audio" : `Mute audio (${pct}%)`;
  }
}

syncVolumeUi();

volumeBtn.addEventListener("click", () => {
  volumeBtn.blur();
  game.unlockAudio();
  if (game.muted || game.volume === 0) {
    const restore = lastNonZeroVolume > 0 ? lastNonZeroVolume : 0.8;
    game.setVolume(restore);
    game.setMuted(false);
  } else {
    lastNonZeroVolume = game.volume;
    game.setMuted(true);
  }
  syncVolumeUi();
});

volumeSlider.addEventListener("input", () => {
  game.unlockAudio();
  const level = Number(volumeSlider.value) / 100;
  if (level > 0) {
    lastNonZeroVolume = level;
  }
  game.setVolume(level);
  syncVolumeUi();
});

volumeSlider.addEventListener("change", () => {
  volumeSlider.blur();
});

resetScoreBtn.addEventListener("click", () => {
  resetScoreBtn.blur();
  game.resetHighScore();
  showToast("High score reset to 0", "neutral");
});

window.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    game.unlockAudio();
    game.setSpaceHeld(true);
    if (!game.gameActive && !event.repeat) {
      game.startGame();
      showToast("Started with Spacebar", "start");
    } else if (game.gameActive && !event.repeat) {
      game.triggerJump(120);
    }
  } else if (event.code === "Escape") {
    if (game.gameActive) {
      event.preventDefault();
      game.returnToTitle();
      showToast("Returned to Title (Esc)", "close");
    }
  }
});

window.addEventListener("keyup", (event) => {
  if (event.code === "Space") {
    game.setSpaceHeld(false);
  }
});

window.addEventListener("blur", () => {
  game.setSpaceHeld(false);
  game.setGestureContinuousJump(false);
});

window.addEventListener("beforeunload", () => {
  if (cameraActive) {
    stopCamera(true);
  }
});

// Boot the game immediately
clearCameraCanvasIdle();
game.init().catch((err) => {
  gestureStatusEl.textContent = `Game asset error: ${err.message}`;
});
