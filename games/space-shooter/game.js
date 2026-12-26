/**
 * Space Shoota — Modular Arcade Game Adapter.
 * Wraps the complete HTML5 Canvas 60Hz Space Shoota engine (1200x720, banking ship,
 * pixel-alpha meteor collisions, 71-frame explosions, starfield, Supercharge &
 * Oxanium-Bold fonts) with:
 *  - Index-finger-only 2D steering (stabilized on knuckle delta during clicks)
 *  - Index-finger bend / self-click laser fire (trigger tap or hold)
 *  - 2-finger Start & W-shaped Back
 *  - Full WASD/Arrow + Spacebar + Esc keyboard support
 */

import { SpaceShootaEngine } from "./engine.js";

function dist2d(a, b, aspectRatio = 1.0) {
  return Math.hypot((a.x - b.x) * aspectRatio, a.y - b.y);
}

function detectIndexBend(landmarks, aspectRatio = 1.0) {
  if (!landmarks || landmarks.length < 21) {
    return { bent: false, cosBend: 1, mcpRatio: 1.8, wristRatio: 1.3 };
  }
  const wrist = landmarks[0];
  const mcp = landmarks[5];
  const pip = landmarks[6];
  const tip = landmarks[8];

  const v1x = (pip.x - mcp.x) * aspectRatio;
  const v1y = pip.y - mcp.y;
  const v2x = (tip.x - pip.x) * aspectRatio;
  const v2y = tip.y - pip.y;
  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);

  const cosBend =
    len1 > 1e-5 && len2 > 1e-5
      ? Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)))
      : 1;

  const mcpToPip = Math.max(dist2d(mcp, pip, aspectRatio), 1e-5);
  const mcpRatio = dist2d(mcp, tip, aspectRatio) / mcpToPip;

  const wristToPip = Math.max(dist2d(wrist, pip, aspectRatio), 1e-5);
  const wristRatio = dist2d(wrist, tip, aspectRatio) / wristToPip;

  const bent = cosBend < 0.64 || mcpRatio < 1.40 || wristRatio < 1.12;
  return { bent, cosBend, mcpRatio, wristRatio };
}

const START_HOLD_MS = 220;
const CLOSE_HOLD_MS = 650;
const HOLD_DROP_GRACE_MS = 180;
const POST_END_START_COOLDOWN_MS = 650;

const SPACE_SHOOTA_HUD = {
  start: {
    label: "2 FINGERS -> START",
    color: "#34d399",
  },
  fire: {
    label: "INDEX CLICK -> FIRE LASER",
    color: "#fbbf24",
  },
  move: {
    label: "INDEX FINGER -> STEER SHIP",
    color: "#38bdf8",
  },
  close: {
    label: "W-SHAPED FINGERS -> BACK",
    color: "#fb7185",
  },
};

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

export const spaceShooterGameModule = {
  id: "space-shooter",
  title: "Space Shoota",
  subtitle: "Arcade meteor shooter · Index finger fly & bend-click fire + WASD/Space",
  genre: "Arcade Shooter",
  status: "playable",
  statusLabel: "PLAYABLE NOW",
  description:
    "Fly your starfighter using just your index finger (or WASD/Arrows), bend/self-click your index finger (or press Spacebar) to blast rotating meteors!",
  accentColor: "#ff4000",
  thumbTheme: "violet",
  thumbPreviewText: "1200×720 METEOR SHOOTER · INDEX FINGER FLIGHT",
  spineArt: {
    bgColor: "#141414",
    coverImage: "./assets/space-shooter/cover-spine.png",
  },
  keyboardHint: "WASD / Arrows Move · SPACE Start / Shoot · ESC Back to Title / Library",
  hasAutoHopOption: false,
  hasHighScore: true,
  controls: [
    {
      id: "move",
      badge: "START & FLY",
      title: "Index Finger Only",
      description:
        "Show 2 fingers on Title to launch. Point and move just your index finger in 2D to steer your ship.",
      tone: "start",
    },
    {
      id: "fire",
      badge: "FIRE LASER",
      title: "Bend / Click Index Finger",
      description:
        "Bend or self-click your index finger down like a trigger to shoot lasers (400ms cooldown).",
      tone: "jump",
    },
    {
      id: "close",
      badge: "BACK TO TITLE / HUB",
      title: "W-Shaped Fingers",
      description:
        "Extend 4 fingers with middle & ring entwined in a W (~0.65s): returns to Title in-game, or to Library from Title.",
      tone: "close",
    },
  ],

  create(host) {
    const {
      canvas,
      audioManager,
      onStateChange,
      onToast,
      onRequestExitToLibrary,
    } = host;

    let mounted = false;
    let unsubAudio = null;

    const ctrl = {
      startHoldStartMs: 0,
      startLastSeenMs: 0,
      closeHoldStartMs: 0,
      closeLastSeenMs: 0,
      // Index-finger bend / self-click & anti-dip anchor state
      indexBent: false,
      baselineMcpRatio: 1.75,
      baselineCosBend: 0.92,
      straightOffset: { dx: 0, dy: -0.1 },
      hasStraightOffset: false,
      smoothedTarget: null,
    };

    const engine = new SpaceShootaEngine(canvas, {
      onStateChange: ({ gameActive, score, highScore, lastEndReason }) => {
        if (!mounted) return;
        onStateChange({
          stateLabel: gameActive ? "PLAYING" : "TITLE SCREEN",
          stateTone: gameActive ? "playing" : "title",
          score,
          highScore,
          airCursorAllowed: !gameActive,
        });
        if (!gameActive) {
          engine.setHandInput({ target: null, firing: false });
          ctrl.closeHoldStartMs = 0;
          ctrl.closeLastSeenMs = 0;
          ctrl.indexBent = false;
          if (lastEndReason === "death") {
            onToast(`Ship Destroyed! Score: ${score}`, "danger");
          }
        }
      },
    });

    function resetHolds() {
      ctrl.startHoldStartMs = 0;
      ctrl.startLastSeenMs = 0;
      ctrl.closeHoldStartMs = 0;
      ctrl.closeLastSeenMs = 0;
      ctrl.indexBent = false;
      ctrl.baselineMcpRatio = 1.75;
      ctrl.baselineCosBend = 0.92;
      ctrl.hasStraightOffset = false;
      ctrl.smoothedTarget = null;
      engine.setHoldBanner(null);
    }

    function applyAudioState(audioState) {
      if (audioState.unlocked) {
        engine.unlockAudio();
      }
      engine.setVolume(audioState.volume);
      engine.setMuted(audioState.muted);
    }

    return {
      async init() {
        await engine.init();
      },

      mount() {
        mounted = true;
        resetHolds();
        engine.clearInputs();
        if (unsubAudio) unsubAudio();
        unsubAudio = audioManager.subscribe(applyAudioState);
        engine.startLoop();
        onStateChange({
          stateLabel: engine.gameActive ? "PLAYING" : "TITLE SCREEN",
          stateTone: engine.gameActive ? "playing" : "title",
          score: engine.score,
          highScore: engine.highScore,
          airCursorAllowed: !engine.gameActive,
        });
      },

      unmount() {
        mounted = false;
        resetHolds();
        engine.clearInputs();
        if (engine.gameActive) {
          engine.returnToTitle();
        }
        engine.stopLoop();
        if (unsubAudio) {
          unsubAudio();
          unsubAudio = null;
        }
      },

      onHandFrame(frame, nowMs) {
        let activeBanner = null;
        const f = frame && frame.fingers ? frame.fingers : null;
        const isStartGesture = Boolean(
          frame &&
            frame.handsDetected &&
            !frame.isWShaped &&
            f &&
            f.index &&
            f.middle &&
            !f.ring &&
            !f.pinky
        );

        if (!engine.gameActive) {
          engine.setHandInput({ target: null, firing: false });
          ctrl.indexBent = false;
          const cooledDown = nowMs - engine.lastEndedAt >= POST_END_START_COOLDOWN_MS;

          if (isStartGesture && cooledDown) {
            ctrl.closeHoldStartMs = 0;
            ctrl.closeLastSeenMs = 0;
            if (!ctrl.startHoldStartMs) ctrl.startHoldStartMs = nowMs;
            ctrl.startLastSeenMs = nowMs;
            const elapsed = nowMs - ctrl.startHoldStartMs;
            const progress = Math.min(1, elapsed / START_HOLD_MS);

            if (elapsed >= START_HOLD_MS) {
              resetHolds();
              audioManager.unlock();
              engine.unlockAudio();
              engine.startGame();
              onToast("Launched with 2 Fingers!", "start");
            } else {
              activeBanner = {
                label: "Hold 2 Fingers to Start...",
                progress,
                color: SPACE_SHOOTA_HUD.start.color,
              };
              engine.setHoldBanner(activeBanner);
            }
          } else {
            if (ctrl.startHoldStartMs && nowMs - ctrl.startLastSeenMs > HOLD_DROP_GRACE_MS) {
              ctrl.startHoldStartMs = 0;
              ctrl.startLastSeenMs = 0;
            }

            if (frame && frame.isWShaped && cooledDown) {
              if (!ctrl.closeHoldStartMs) ctrl.closeHoldStartMs = nowMs;
              ctrl.closeLastSeenMs = nowMs;
              const elapsed = nowMs - ctrl.closeHoldStartMs;
              const progress = Math.min(1, elapsed / CLOSE_HOLD_MS);

              if (elapsed >= CLOSE_HOLD_MS) {
                resetHolds();
                onToast("Returned to Game Library", "close");
                onRequestExitToLibrary();
              } else {
                activeBanner = {
                  label: "Hold W -> Back to Library...",
                  progress,
                  color: SPACE_SHOOTA_HUD.close.color,
                };
                engine.setHoldBanner(activeBanner);
              }
            } else {
              if (ctrl.closeHoldStartMs && nowMs - ctrl.closeLastSeenMs > HOLD_DROP_GRACE_MS) {
                ctrl.closeHoldStartMs = 0;
                ctrl.closeLastSeenMs = 0;
              }
              engine.setHoldBanner(null);
            }
          }

          const titleGestureId =
            frame && frame.isWShaped ? "close" : isStartGesture ? "start" : null;
          const hudMeta = titleGestureId ? SPACE_SHOOTA_HUD[titleGestureId] : null;
          return {
            activeGestureId: titleGestureId === "start" ? "move" : titleGestureId,
            hudLabel: hudMeta
              ? hudMeta.label
              : frame && frame.handsDetected
                ? `Ready (${frame.summary})`
                : "No hand detected",
            hudColor: hudMeta ? hudMeta.color : "#cbd5e1",
            holdBanner: activeBanner,
          };
        }

        // --- GAME ACTIVE: Index-Finger Steering + Bend/Self-Click Shooting ---
        ctrl.startHoldStartMs = 0;
        ctrl.startLastSeenMs = 0;

        let indexTarget = null;
        let isFiring = false;

        if (frame && frame.handsDetected && frame.landmarks && frame.landmarks.length >= 21) {
          const lms = frame.landmarks;
          const indexMcp = lms[5];
          const indexTip = lms[8];
          const bend = detectIndexBend(lms, frame.aspectRatio || 1.0);

          // Ignore index-bend shooting while holding W-shaped fingers to exit
          if (frame.isWShaped) {
            ctrl.indexBent = false;
            isFiring = false;
          } else {
            const clearlyStraight =
              Boolean(f && f.index) &&
              bend.cosBend > 0.76 &&
              bend.mcpRatio > 1.48 &&
              bend.wristRatio > 1.15;

            if (clearlyStraight) {
              // Adaptively track straight index baseline so subtle self-clicks register fast
              ctrl.baselineMcpRatio = ctrl.baselineMcpRatio * 0.88 + bend.mcpRatio * 0.12;
              ctrl.baselineCosBend = ctrl.baselineCosBend * 0.88 + bend.cosBend * 0.12;
              ctrl.indexBent = false;
            } else {
              const quickSelfClickDip =
                ctrl.baselineMcpRatio - bend.mcpRatio >= 0.19 ||
                ctrl.baselineCosBend - bend.cosBend >= 0.24;
              const triggerBent =
                bend.bent || !(f && f.index) || quickSelfClickDip;
              if (triggerBent) {
                ctrl.indexBent = true;
              }
            }

            const wasFiring = engine.handFireHeld;
            isFiring = ctrl.indexBent;

            // Fire immediately on the crisp bend/self-click edge
            if (isFiring && !wasFiring) {
              audioManager.unlock();
              engine.unlockAudio();
              engine.tryShoot(nowMs);
            }
          }

          // Anti-dip steering: track index tip when pointing straight, and anchor on
          // index knuckle (MCP) + saved tip offset while bending/clicking so the ship
          // stays rock-steady while firing!
          const startingToBend =
            ctrl.indexBent || bend.cosBend < 0.78 || bend.mcpRatio < 1.46;

          let rawTarget;
          if (!startingToBend) {
            const curDx = indexTip.x - indexMcp.x;
            const curDy = indexTip.y - indexMcp.y;
            if (!ctrl.hasStraightOffset) {
              ctrl.straightOffset = { dx: curDx, dy: curDy };
              ctrl.hasStraightOffset = true;
            } else {
              ctrl.straightOffset.dx = ctrl.straightOffset.dx * 0.75 + curDx * 0.25;
              ctrl.straightOffset.dy = ctrl.straightOffset.dy * 0.75 + curDy * 0.25;
            }
            rawTarget = { x: clamp01(indexTip.x), y: clamp01(indexTip.y) };
          } else {
            rawTarget = {
              x: clamp01(indexMcp.x + ctrl.straightOffset.dx),
              y: clamp01(indexMcp.y + ctrl.straightOffset.dy),
            };
          }

          if (!ctrl.smoothedTarget) {
            ctrl.smoothedTarget = { ...rawTarget };
          } else {
            // Smooth out micro-jitter & transition seamlessly after unbending
            ctrl.smoothedTarget.x += (rawTarget.x - ctrl.smoothedTarget.x) * 0.45;
            ctrl.smoothedTarget.y += (rawTarget.y - ctrl.smoothedTarget.y) * 0.45;
          }
          indexTarget = ctrl.smoothedTarget;
        } else {
          ctrl.indexBent = false;
          ctrl.smoothedTarget = null;
        }

        engine.setHandInput({
          target: indexTarget,
          firing: isFiring,
        });

        // W-shaped fingers in-game -> Return to Title Screen
        if (frame && frame.isWShaped) {
          if (!ctrl.closeHoldStartMs) ctrl.closeHoldStartMs = nowMs;
          ctrl.closeLastSeenMs = nowMs;
          const elapsed = nowMs - ctrl.closeHoldStartMs;
          const progress = Math.min(1, elapsed / CLOSE_HOLD_MS);

          if (elapsed >= CLOSE_HOLD_MS) {
            resetHolds();
            engine.returnToTitle();
            onToast("Returned to Title (W-shaped fingers)", "close");
          } else {
            activeBanner = {
              label: "Hold W to Return to Title...",
              progress,
              color: SPACE_SHOOTA_HUD.close.color,
            };
            engine.setHoldBanner(activeBanner);
          }
        } else {
          if (ctrl.closeHoldStartMs && nowMs - ctrl.closeLastSeenMs > HOLD_DROP_GRACE_MS) {
            ctrl.closeHoldStartMs = 0;
            ctrl.closeLastSeenMs = 0;
          }
          if (ctrl.closeHoldStartMs > 0) {
            const progress = Math.min(1, (nowMs - ctrl.closeHoldStartMs) / CLOSE_HOLD_MS);
            activeBanner = {
              label: "Hold W to Return to Title...",
              progress,
              color: SPACE_SHOOTA_HUD.close.color,
            };
            engine.setHoldBanner(activeBanner);
          } else {
            engine.setHoldBanner(null);
          }
        }

        const activeCardId =
          frame && frame.isWShaped
            ? "close"
            : isFiring
              ? "fire"
              : frame && frame.handsDetected
                ? "move"
                : null;
        const hudMeta = activeCardId ? SPACE_SHOOTA_HUD[activeCardId] : null;
        return {
          activeGestureId: activeCardId,
          hudLabel: hudMeta ? hudMeta.label : "No hand detected",
          hudColor: hudMeta ? hudMeta.color : "#cbd5e1",
          holdBanner: activeBanner,
        };
      },

      onKeyDown(event) {
        const code = event.code;
        if (code === "KeyA" || code === "ArrowLeft") {
          event.preventDefault();
          engine.keys.left = true;
        } else if (code === "KeyD" || code === "ArrowRight") {
          event.preventDefault();
          engine.keys.right = true;
        } else if (code === "KeyW" || code === "ArrowUp") {
          event.preventDefault();
          engine.keys.up = true;
        } else if (code === "KeyS" || code === "ArrowDown") {
          event.preventDefault();
          engine.keys.down = true;
        } else if (code === "Space") {
          event.preventDefault();
          audioManager.unlock();
          engine.unlockAudio();
          engine.keys.fire = true;
          if (!engine.gameActive && !event.repeat) {
            engine.startGame();
            onToast("Launched with Spacebar", "start");
          } else if (engine.gameActive && !event.repeat) {
            engine.tryShoot();
          }
        } else if (code === "Escape") {
          event.preventDefault();
          if (engine.gameActive) {
            engine.returnToTitle();
            onToast("Returned to Title (Esc)", "close");
          } else {
            onRequestExitToLibrary();
          }
        }
      },

      onKeyUp(event) {
        const code = event.code;
        if (code === "KeyA" || code === "ArrowLeft") engine.keys.left = false;
        else if (code === "KeyD" || code === "ArrowRight") engine.keys.right = false;
        else if (code === "KeyW" || code === "ArrowUp") engine.keys.up = false;
        else if (code === "KeyS" || code === "ArrowDown") engine.keys.down = false;
        else if (code === "Space") engine.keys.fire = false;
      },

      onBlur() {
        engine.clearInputs();
      },

      onAudioSettingsChange(audioState) {
        applyAudioState(audioState);
      },

      resetHighScore() {
        engine.resetHighScore();
        onToast("Space Shoota high score reset to 0", "neutral");
      },
    };
  },
};
