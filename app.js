/**
 * Gesture Arcade Hub — 2000s Retro CRT Dark-Wood Controller.
 *
 * Connects:
 *  - Persistent MediaPipe + 2-level Lucas-Kanade Hand Tracker (never restarts between views)
 *  - Website-wide Air Cursor (3D Amp Pilot Lamp + Point + Pinch/Dwell)
 *  - Interactive 3D Machine Volume Fader (no blue LED) + 7-Segment Radio LCD (%)
 *  - Real-time 7-Segment Radio LCD (FPS / Mode)
 *  - Dark-Wood Game Shelf with 3D Downward-Tilt Hover Game Cases (Silly Knight live)
 *  - Main Blended CRT Game TV + Compact Pinned Handwritten Ripped Paper Gesture Cards
 */

import { PersistentHandTracker, OUTPUT_HEIGHT, OUTPUT_WIDTH } from "./core/hand_tracker.js";
import { AirCursorController } from "./core/air_cursor.js";
import { AudioManager } from "./core/audio_manager.js";
import { RadioSevenSegDisplay } from "./core/lcd_digits.js";
import { GAME_REGISTRY, getGameById } from "./games/registry.js";

// Top bar DOM
const bodyEl = document.body;
const backLibraryBtn = document.getElementById("back-library-btn");
const brandMarkEl = document.getElementById("brand-mark");
const headerTitleEl = document.getElementById("header-title");
const headerSubtitleEl = document.getElementById("header-subtitle");
const airCursorToggleBtn = document.getElementById("air-cursor-toggle-btn");
const airCursorLabelEl = document.getElementById("air-cursor-label");
const resetScoreBtn = document.getElementById("reset-score-btn");
const cameraBtn = document.getElementById("camera-toggle-btn");
const cameraBtnLabelEl = document.getElementById("camera-btn-label");

// Left TV Side: 3D Volume Fader + 7-Seg Radio LCD
const faderControlEl = document.getElementById("fader-control");
const faderKnobEl = document.getElementById("fader-knob");
const muteBtn = document.getElementById("mute-toggle-btn");
const volLcd = new RadioSevenSegDisplay(document.getElementById("vol-lcd-svg"), {
  digits: 3,
  digitW: 11,
  digitH: 20,
  thickness: 2.3,
  gap: 3.5,
});

// Center Views: Library Shelf (Screen 01) <-> Main CRT Game Stage (Screen 02)
const libraryViewEl = document.getElementById("library-view");
const libraryHeadingEl = document.getElementById("library-heading");
const shelfRackEl = document.getElementById("game-shelf-rack");
const shelfDescEl = document.getElementById("shelf-description");

const stageViewEl = document.getElementById("stage-view");
const gameCanvasEl = document.getElementById("game-canvas");
const gameStateBadgeEl = document.getElementById("game-state-badge");
const scoreReadoutWrapEl = document.getElementById("score-readout-wrap");
const highScoreReadoutEl = document.getElementById("high-score-readout");
const actionToastEl = document.getElementById("action-toast");

// Lower Dark Wood Board Views
const libraryBoardEl = document.getElementById("library-board");
const stageBoardEl = document.getElementById("stage-board");
const stageKeyboardHintEl = document.getElementById("stage-keyboard-hint");
const autoHopWrapEl = document.getElementById("auto-hop-wrap");
const autoHopCheckbox = document.getElementById("auto-hop-checkbox");
const stageControlsGridEl = document.getElementById("stage-controls-grid");

// Right TV Side: Persistent Camera Dock + 7-Seg FPS LCD + Etched Text
const fpsLcd = new RadioSevenSegDisplay(document.getElementById("fps-lcd-svg"), {
  digits: 3,
  digitW: 8.5,
  digitH: 15,
  thickness: 1.9,
  gap: 3,
});
const fpsLcdTopEl = document.getElementById("fps-lcd-top");
const fpsLcdSubEl = document.getElementById("fps-lcd-sub");
const videoEl = document.getElementById("webcam-video");
const cameraCanvasEl = document.getElementById("camera-canvas");
const cameraOverlay = document.getElementById("camera-overlay-state");
const cameraOverlayText = document.getElementById("camera-overlay-text");
const dockEtchedHeadingEl = document.getElementById("dock-etched-heading");
const dockEtchedListEl = document.getElementById("dock-etched-list");
const gestureStatusEl = document.getElementById("gesture-status");

// Core singletons
const tracker = new PersistentHandTracker();
const audioManager = new AudioManager();
const airCursor = new AirCursorController(document.getElementById("air-cursor"));

let mediaStream = null;
let cameraActive = false;
let camRafId = 0;
let toastTimer = 0;

// Hub state
let currentView = "library"; // "library" | "game"
let airCursorUserEnabled = true;
let gameAllowsAirCursor = true;
let activeGameModule = null;
let activeGameInstance = null;
const instantiatedGames = new Map();
let stageControlCards = new Map();
let lastTelemetryLabel = "Waiting for hand...";

// --- Toast ---
function showToast(text, tone = "neutral") {
  if (!actionToastEl) return;
  actionToastEl.textContent = text;
  actionToastEl.dataset.tone = tone;
  actionToastEl.dataset.visible = "true";
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    actionToastEl.dataset.visible = "false";
  }, 1500);
}

// --- 3D Volume Fader & 7-Segment Radio LCD Sync ---
function syncVolumeUi(audioState) {
  const effective = audioState.effectiveVolume;
  const pct = Math.round(effective * 100);
  volLcd.setValue(pct);

  if (faderControlEl && faderKnobEl) {
    const trackH = faderControlEl.clientHeight || 234;
    const knobH = faderKnobEl.offsetHeight || 38;
    const travel = Math.max(1, trackH - knobH);
    const yPx = Math.round((1 - effective) * travel);
    faderKnobEl.style.transform = `translate(-50%, ${yPx}px)`;
    faderControlEl.setAttribute("aria-valuenow", String(pct));
  }

  if (muteBtn) {
    const isMuted = pct === 0;
    muteBtn.dataset.muted = isMuted ? "true" : "false";
    muteBtn.textContent = isMuted ? "MUTED" : "MIN / MUTE";
  }
}

audioManager.subscribe(syncVolumeUi);

function setVolumeFromClientY(clientY) {
  const rect = faderControlEl.getBoundingClientRect();
  const knobRect = faderKnobEl.getBoundingClientRect();
  const knobH = knobRect.height || faderKnobEl.offsetHeight || 38;
  const usableTop = rect.top + knobH / 2;
  const usableHeight = Math.max(1, rect.height - knobH);
  const ratio = 1 - (clientY - usableTop) / usableHeight;
  const clamped = Math.max(0, Math.min(1, ratio));
  audioManager.unlock();
  audioManager.setVolume(Math.round(clamped * 100) / 100);
}

let draggingFader = false;
faderControlEl.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  draggingFader = true;
  faderControlEl.setPointerCapture(e.pointerId);
  setVolumeFromClientY(e.clientY);
});

faderControlEl.addEventListener("pointermove", (e) => {
  if (!draggingFader) return;
  setVolumeFromClientY(e.clientY);
});

const stopFaderDrag = (e) => {
  if (!draggingFader) return;
  draggingFader = false;
  try {
    faderControlEl.releasePointerCapture(e.pointerId);
  } catch {
    // Ignore if already released.
  }
  faderControlEl.blur();
};

faderControlEl.addEventListener("pointerup", stopFaderDrag);
faderControlEl.addEventListener("pointercancel", stopFaderDrag);

faderControlEl.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    audioManager.unlock();
    const step = e.deltaY < 0 ? 0.05 : -0.05;
    audioManager.setVolume(audioManager.getState().effectiveVolume + step);
  },
  { passive: false }
);

faderControlEl.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "ArrowRight") {
    e.preventDefault();
    audioManager.unlock();
    audioManager.setVolume(audioManager.getState().effectiveVolume + 0.05);
  } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
    e.preventDefault();
    audioManager.unlock();
    audioManager.setVolume(audioManager.getState().effectiveVolume - 0.05);
  }
});

muteBtn.addEventListener("click", () => {
  muteBtn.blur();
  audioManager.unlock();
  audioManager.toggleMute();
});

// --- Air Cursor & FPS Radio LCD ---
function updateAirCursorAvailability() {
  const shouldEnable =
    cameraActive &&
    airCursorUserEnabled &&
    (currentView === "library" || gameAllowsAirCursor);
  airCursor.setEnabled(shouldEnable);

  if (!cameraActive) {
    fpsLcd.setValue("---");
    fpsLcdTopEl.textContent = "OFF";
    fpsLcdSubEl.textContent = "CAM IDLE";
  } else if (currentView === "game") {
    fpsLcdTopEl.textContent = "GAME MODE";
  } else {
    fpsLcdTopEl.textContent = "FPS";
  }
}

function setCameraOverlay(visible, message, isError = false) {
  cameraOverlay.dataset.visible = visible ? "true" : "false";
  cameraOverlay.dataset.error = isError ? "true" : "false";
  cameraOverlayText.innerHTML = message;
}

function clearCameraCanvasIdle() {
  const ctx = cameraCanvasEl.getContext("2d");
  ctx.fillStyle = "#060911";
  ctx.fillRect(0, 0, cameraCanvasEl.width, cameraCanvasEl.height);
}

// --- Screen 01: Dark-Grey Wood Game Shelf ---
function renderShelfRack() {
  shelfRackEl.innerHTML = "";
  const count = GAME_REGISTRY.length;
  libraryHeadingEl.textContent =
    count === 1 ? "GAME LIBRARY (1 SLOT)" : `GAME LIBRARY (${count} SLOTS)`;

  if (count > 0) {
    shelfDescEl.textContent = `${GAME_REGISTRY[0].title} — ${GAME_REGISTRY[0].description}`;
  }

  for (const mod of GAME_REGISTRY) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "game-case";
    btn.setAttribute("role", "listitem");
    btn.setAttribute("data-hand-clickable", "true");
    btn.setAttribute("aria-label", `Launch ${mod.title}`);

    let spineHtml = `<div class="case-spine"></div>`;
    if (mod.spineArt && mod.spineArt.coverImage) {
      spineHtml = `
        <div class="case-spine" data-custom-art="cover" style="background:${mod.spineArt.bgColor || "#141414"}">
          <img class="spine-cover-img" src="${mod.spineArt.coverImage}" alt="" aria-hidden="true">
        </div>
      `;
    } else if (mod.spineArt) {
      const safeFont = String(mod.spineArt.fontFamily || "inherit").replace(/"/g, "'");
      spineHtml = `
        <div class="case-spine" data-custom-art="true" style="background:${mod.spineArt.bgColor}">
          <img class="spine-bg-rotated" src="${mod.spineArt.bgImage}" alt="" aria-hidden="true">
          <img class="spine-logo" src="${mod.spineArt.logoImage}" alt="" aria-hidden="true">
          <span class="spine-title" style="font-family:${safeFont}">${mod.spineArt.title}</span>
        </div>
      `;
    }

    btn.innerHTML = `
      <span class="case-top-lid" aria-hidden="true"></span>
      <span class="case-body">${spineHtml}</span>
    `;

    const showDesc = () => {
      shelfDescEl.textContent = `${mod.title} — ${mod.description}`;
    };

    btn.addEventListener("mouseenter", showDesc);
    btn.addEventListener("focus", showDesc);
    btn.addEventListener("click", () => {
      btn.blur();
      audioManager.unlock();
      openGame(mod.id);
    });

    shelfRackEl.appendChild(btn);
  }
}

// --- Screen 02: Dynamic Pinned Ripped White Paper Cards (Only Active Game's Gestures!) ---
const PIN_SVGS = [
  `<svg viewBox="0 0 40 34" width="40" height="34">
    <path d="M 15 29 L 36 17 L 40 22 L 18 31 Z" fill="rgba(0,0,0,0.28)"/>
    <ellipse cx="15" cy="29.5" rx="2.2" ry="1.4" fill="rgba(28,25,23,0.75)"/>
    <path d="M 14 28 L 19 20 L 21 21 L 16 29 Z" fill="#94a3b8"/>
    <ellipse cx="20.5" cy="19" rx="9.5" ry="6" transform="rotate(-22 20.5 19)" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.8"/>
    <path d="M 16 16 L 23 6 L 30 10 L 23 20 Z" fill="#b91c1c"/>
    <ellipse cx="27.5" cy="6.5" rx="8.5" ry="5.5" transform="rotate(-24 27.5 6.5)" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
    <ellipse cx="25" cy="4.5" rx="3" ry="1.5" transform="rotate(-24 25 4.5)" fill="rgba(255,255,255,0.85)"/>
  </svg>`,
  `<svg viewBox="0 0 40 34" width="40" height="34">
    <path d="M 15 29 L 36 17 L 40 22 L 18 31 Z" fill="rgba(0,0,0,0.28)"/>
    <ellipse cx="15" cy="29.5" rx="2.2" ry="1.4" fill="rgba(28,25,23,0.75)"/>
    <path d="M 14 28 L 19 20 L 21 21 L 16 29 Z" fill="#94a3b8"/>
    <ellipse cx="20.5" cy="19" rx="9.5" ry="6" transform="rotate(-18 20.5 19)" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.8"/>
    <path d="M 16 16 L 23 6 L 30 10 L 23 20 Z" fill="#b91c1c"/>
    <ellipse cx="27.5" cy="6.5" rx="8.5" ry="5.5" transform="rotate(-20 27.5 6.5)" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
    <ellipse cx="25" cy="4.5" rx="3" ry="1.5" transform="rotate(-20 25 4.5)" fill="rgba(255,255,255,0.85)"/>
  </svg>`,
  `<svg viewBox="0 0 40 34" width="40" height="34">
    <path d="M 15 29 L 36 17 L 40 22 L 18 31 Z" fill="rgba(0,0,0,0.28)"/>
    <ellipse cx="15" cy="29.5" rx="2.2" ry="1.4" fill="rgba(28,25,23,0.75)"/>
    <path d="M 14 28 L 19 20 L 21 21 L 16 29 Z" fill="#94a3b8"/>
    <ellipse cx="20.5" cy="19" rx="9.5" ry="6" transform="rotate(-24 20.5 19)" fill="#dc2626" stroke="#7f1d1d" stroke-width="0.8"/>
    <path d="M 16 16 L 23 6 L 30 10 L 23 20 Z" fill="#b91c1c"/>
    <ellipse cx="27.5" cy="6.5" rx="8.5" ry="5.5" transform="rotate(-26 27.5 6.5)" fill="#ef4444" stroke="#7f1d1d" stroke-width="0.8"/>
    <ellipse cx="25" cy="4.5" rx="3" ry="1.5" transform="rotate(-26 25 4.5)" fill="rgba(255,255,255,0.85)"/>
  </svg>`,
];

function toneToClasses(tone) {
  if (tone === "jump") return { bar: "bar-amber", ink: "ink-amber" };
  if (tone === "close") return { bar: "bar-rose", ink: "ink-rose" };
  return { bar: "bar-green", ink: "ink-green" };
}

function renderStageControls(controls) {
  stageControlsGridEl.innerHTML = "";
  stageControlCards = new Map();

  const tilts = ["tilt-pin-1", "tilt-pin-2", "tilt-pin-3"];
  const shapes = ["ripped-pin-1", "ripped-pin-2", "ripped-pin-3"];

  (controls || []).forEach((ctrl, idx) => {
    const { bar, ink } = toneToClasses(ctrl.tone);
    const wrap = document.createElement("article");
    wrap.className = `pinned-paper-wrap stage-pin-card ${tilts[idx % tilts.length]}`;
    wrap.dataset.tone = ctrl.tone || "start";
    wrap.dataset.active = "false";

    wrap.innerHTML = `
      <span class="pushpin-3d" aria-hidden="true">${PIN_SVGS[idx % PIN_SVGS.length]}</span>
      <div class="ripped-paper ${shapes[idx % shapes.length]}">
        <span class="ink-bar ${bar}"></span>
        <span class="pin-tag ${ink}">${ctrl.badge}</span>
        <h3 class="pin-title">${ctrl.title}</h3>
        <p class="pin-desc">${ctrl.description}</p>
      </div>
    `;

    stageControlsGridEl.appendChild(wrap);
    stageControlCards.set(ctrl.id, wrap);
  });
}

function setActiveStageControlCard(gestureId) {
  for (const [id, el] of stageControlCards.entries()) {
    el.dataset.active = id === gestureId ? "true" : "false";
  }
}

function renderEtchedDockForLibrary() {
  dockEtchedHeadingEl.textContent = "WEBSITE HAND NAVIGATION";
  dockEtchedListEl.innerHTML = `
    <li>&bull; Point Index Finger &mdash; Steer Air Cursor across cases &amp; switches</li>
    <li>&bull; Pinch (Thumb + Index) or Dwell 0.85s &mdash; Click / Launch game</li>
    <li>&bull; Hold W-Shaped Fingers (0.65s) &mdash; Return to Library / Title</li>
  `;
}

function renderEtchedDockForGame(detectedText = "Waiting for hand...") {
  dockEtchedHeadingEl.textContent = "LIVE HAND TELEMETRY";
  dockEtchedListEl.innerHTML = `
    <li>&bull; Active Mode: In-Game Gesture Routing</li>
    <li>&bull; Detected: ${detectedText}</li>
    <li>&bull; Back to Library: Click &larr; Back or hold W on Title</li>
  `;
}

// --- View Routing (Screen 01 Library <-> Screen 02 Active Game Stage) ---
async function openGame(gameId) {
  const mod = getGameById(gameId);
  if (!mod) return;

  if (activeGameInstance) {
    activeGameInstance.unmount();
    activeGameInstance = null;
  }

  activeGameModule = mod;
  currentView = "game";
  bodyEl.dataset.view = "game";

  libraryViewEl.hidden = true;
  libraryBoardEl.hidden = true;
  if (brandMarkEl) brandMarkEl.hidden = true;
  airCursorToggleBtn.hidden = true;

  stageViewEl.hidden = false;
  stageBoardEl.hidden = false;
  backLibraryBtn.hidden = false;
  resetScoreBtn.hidden = !mod.hasHighScore;
  scoreReadoutWrapEl.hidden = !mod.hasHighScore;
  autoHopWrapEl.hidden = !mod.hasAutoHopOption;

  headerTitleEl.textContent = mod.title;
  headerSubtitleEl.textContent = mod.subtitle;
  stageKeyboardHintEl.textContent = `Keyboard backup: ${mod.keyboardHint || "ESC Back to Library"}`;

  renderStageControls(mod.controls);
  lastTelemetryLabel = cameraActive ? "Tracking live..." : "Camera off (Spacebar ready)";
  renderEtchedDockForGame(lastTelemetryLabel);

  let instance = instantiatedGames.get(mod.id);
  if (!instance) {
    instance = mod.create({
      canvas: gameCanvasEl,
      audioManager,
      getAutoHopEnabled: () => Boolean(autoHopCheckbox && autoHopCheckbox.checked),
      onStateChange: ({ stateLabel, stateTone, highScore, airCursorAllowed }) => {
        if (activeGameModule !== mod) return;
        gameStateBadgeEl.textContent = `\u25cf ${stateLabel}`;
        gameStateBadgeEl.dataset.state = stateTone || "title";
        if (typeof highScore === "number") {
          highScoreReadoutEl.textContent = String(highScore);
        }
        gameAllowsAirCursor = Boolean(airCursorAllowed);
        updateAirCursorAvailability();
      },
      onToast: (msg, tone) => showToast(msg, tone),
      onRequestExitToLibrary: () => openLibrary(),
    });
    await instance.init();
    instantiatedGames.set(mod.id, instance);
  }

  activeGameInstance = instance;
  instance.mount();
  updateAirCursorAvailability();
}

function openLibrary() {
  if (activeGameInstance) {
    activeGameInstance.unmount();
    activeGameInstance = null;
  }
  activeGameModule = null;
  currentView = "library";
  gameAllowsAirCursor = true;
  bodyEl.dataset.view = "library";

  stageViewEl.hidden = true;
  stageBoardEl.hidden = true;
  backLibraryBtn.hidden = true;
  resetScoreBtn.hidden = true;

  if (brandMarkEl) brandMarkEl.hidden = false;
  airCursorToggleBtn.hidden = false;
  libraryViewEl.hidden = false;
  libraryBoardEl.hidden = false;

  headerTitleEl.textContent = "R-Cade Vision";
  headerSubtitleEl.textContent =
    "Webcam Hand-Controlled Game Hub \u00b7 MediaPipe + Lucas-Kanade";

  renderEtchedDockForLibrary();
  updateAirCursorAvailability();
}

// --- Persistent Camera Loop ---
function cameraLoop() {
  if (!cameraActive) return;

  if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
    const frame = tracker.processVideoFrame(videoEl, cameraCanvasEl, (handFrame) => {
      const cursorState = airCursor.update(handFrame);

      if (currentView === "game" && activeGameInstance) {
        const res = activeGameInstance.onHandFrame(handFrame, handFrame.nowMs);
        setActiveStageControlCard(res ? res.activeGestureId : null);
        const tel = res && res.hudLabel ? res.hudLabel : "No hand detected";
        if (tel !== lastTelemetryLabel) {
          lastTelemetryLabel = tel;
          renderEtchedDockForGame(tel);
        }
        return res;
      }

      // Library View HUD styling
      if (!handFrame.handsDetected) {
        return { hudLabel: "No hand detected", hudColor: "#cbd5e1" };
      }
      if (cursorState.pinching) {
        return { hudLabel: "PINCH -> SELECT", hudColor: "#34d399" };
      }
      if (airCursorUserEnabled) {
        return {
          hudLabel: cursorState.hovering
            ? `AIR CURSOR · DWELL ${Math.round(cursorState.dwellProgress * 100)}%`
            : "AIR CURSOR · INDEX TIP",
          hudColor: "#7e38f8",
        };
      }
      return { hudLabel: `Hand tracked (${handFrame.summary})`, hudColor: "#cbd5e1" };
    });

    // Update 7-Segment Radio FPS LCD live
    fpsLcd.setValue(Math.min(999, Math.round(frame.fps)));
    fpsLcdTopEl.textContent = currentView === "game" ? "GAME MODE" : "FPS";
    fpsLcdSubEl.textContent = `${frame.mode.slice(0, 3)} \u00b7 1/10F`;

    gestureStatusEl.textContent = frame.handsDetected
      ? `Tracked (${frame.summary}) | ${frame.fps.toFixed(1)} FPS [${frame.mode}]`
      : `No hand detected | ${frame.fps.toFixed(1)} FPS [${frame.mode}]`;
  }

  camRafId = requestAnimationFrame(cameraLoop);
}

async function startCamera() {
  if (cameraActive) return;
  audioManager.unlock();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setCameraOverlay(
      true,
      "Browser does not support webcam access (requires HTTPS or localhost).",
      true
    );
    return;
  }

  cameraBtn.disabled = true;
  cameraBtnLabelEl.textContent = "LOADING MODEL...";
  setCameraOverlay(true, "Loading MediaPipe HandLandmarker model...", false);

  try {
    await tracker.init();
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

    tracker.resetTracking();
    cameraActive = true;
    cameraBtn.dataset.lit = "true";
    cameraBtnLabelEl.textContent = "CAMERA LIVE \u00b7 STOP";
    setCameraOverlay(false, "");
    gestureStatusEl.textContent = "Camera live. Point to tilt & launch Silly Knight!";
    updateAirCursorAvailability();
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
  tracker.resetTracking();
  airCursor.hide();
  setActiveStageControlCard(null);
  clearCameraCanvasIdle();
  updateAirCursorAvailability();

  cameraBtn.dataset.lit = "false";
  cameraBtnLabelEl.textContent = "ENABLE CAMERA";

  if (!keepOverlay) {
    setCameraOverlay(
      true,
      "Press the red <strong>ENABLE CAMERA</strong> switch above for hand tracking, or use mouse &amp; Spacebar anytime."
    );
    gestureStatusEl.textContent = "Camera idle. Mouse & Spacebar active.";
  }
}

// --- Event Listeners ---
cameraBtn.addEventListener("click", () => {
  cameraBtn.blur();
  if (cameraActive) {
    stopCamera(false);
  } else {
    startCamera();
  }
});

backLibraryBtn.addEventListener("click", () => {
  backLibraryBtn.blur();
  openLibrary();
});

airCursorToggleBtn.addEventListener("click", () => {
  airCursorToggleBtn.blur();
  airCursorUserEnabled = !airCursorUserEnabled;
  airCursorToggleBtn.dataset.active = airCursorUserEnabled ? "true" : "false";
  airCursorLabelEl.textContent = airCursorUserEnabled ? "AIR CURSOR: ON" : "AIR CURSOR: OFF";
  updateAirCursorAvailability();
});

resetScoreBtn.addEventListener("click", () => {
  resetScoreBtn.blur();
  if (activeGameInstance && typeof activeGameInstance.resetHighScore === "function") {
    activeGameInstance.resetHighScore();
  }
});

window.addEventListener("keydown", (event) => {
  if (currentView === "game" && activeGameInstance) {
    activeGameInstance.onKeyDown(event);
  }
});

window.addEventListener("keyup", (event) => {
  if (currentView === "game" && activeGameInstance) {
    activeGameInstance.onKeyUp(event);
  }
});

window.addEventListener("blur", () => {
  if (activeGameInstance) {
    activeGameInstance.onBlur();
  }
});

window.addEventListener("beforeunload", () => {
  if (cameraActive) {
    stopCamera(true);
  }
});

window.addEventListener("resize", () => {
  syncVolumeUi(audioManager.getState());
});

// Boot the 2000s Retro Console on Screen 01 (Game Library)
clearCameraCanvasIdle();
renderShelfRack();
openLibrary();
syncVolumeUi(audioManager.getState());
