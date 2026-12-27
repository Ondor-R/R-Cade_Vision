/**
 * Silly Knight — Modular Arcade Game Adapter.
 * Wraps the complete HTML5 Canvas 60Hz Silly Knight game (with +2 flying spook bonus,
 * 2-finger Start, 1-finger Jump, W-shaped Back to Title / Library, and Spacebar backup)
 * for the Gesture Arcade Hub.
 */

import { GAME_HEIGHT, GAME_WIDTH, SillyKnightGame } from "./engine.js";

const START_HOLD_MS = 220;
const CLOSE_HOLD_MS = 650;
const HOLD_DROP_GRACE_MS = 180;
const POST_END_START_COOLDOWN_MS = 650;
const JUMP_RELEASE_FRAMES = 3;

const SILLY_KNIGHT_HUD = {
  start: {
    label: "2 FINGERS -> START",
    color: "#34d399",
  },
  jump: {
    label: "1 FINGER -> JUMP",
    color: "#fbbf24",
  },
  close: {
    label: "W-SHAPED FINGERS -> BACK",
    color: "#fb7185",
  },
};

function classifySillyKnightGesture(frame) {
  if (!frame || !frame.handsDetected || !frame.fingers) return null;
  if (frame.isWShaped) return "close";
  const f = frame.fingers;
  if (f.index && f.middle && !f.ring && !f.pinky) return "start";
  if (f.index && !f.middle && !f.ring && !f.pinky) return "jump";
  return null;
}

export const sillyKnightGameModule = {
  id: "silly-knight",
  title: "Silly Knight",
  subtitle: "Endless pixel runner · 1-hand gestures + Spacebar",
  genre: "Endless Runner",
  status: "playable",
  statusLabel: "PLAYABLE NOW",
  description:
    "Leap over ground spiders and flying spooks (+2 pts when you jump over a spook!). Controlled with 2 fingers to start, 1 finger to jump, and W-shaped fingers to go back.",
  accentColor: "#34d399",
  thumbTheme: "emerald",
  thumbPreviewText: "800×400 PIXEL RUNNER · +2 OVER SPOOKS",
  spineArt: {
    bgColor: "#1c293c",
    bgImage: "./assets/silly-knight/graphics/loop_bg.png",
    logoImage: "./assets/silly-knight/graphics/logo.png",
    title: "Silly Knight",
    fontFamily: "'MayhartWindah', serif",
  },
  keyboardHint: "SPACE Start / Jump · ESC Back to Title / Library",
  hasAutoHopOption: true,
  hasHighScore: true,
  controls: [
    {
      id: "start",
      badge: "START GAME",
      title: "Two Fingers Up",
      description: "Raise your index + middle fingers (ring & pinky folded) on the title screen to start a run.",
      tone: "start",
    },
    {
      id: "jump",
      badge: "JUMP (+2 OVER SPOOK)",
      title: "One Finger Up",
      description: "Raise your index finger only (middle, ring & pinky folded) to jump over spiders and spooks.",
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
      getAutoHopEnabled,
      onStateChange,
      onToast,
      onRequestExitToLibrary,
    } = host;

    let mounted = false;
    let unsubAudio = null;

    const ctrl = {
      jumpArmed: true,
      nonJumpFrames: JUMP_RELEASE_FRAMES,
      startHoldStartMs: 0,
      startLastSeenMs: 0,
      closeHoldStartMs: 0,
      closeLastSeenMs: 0,
    };

    const game = new SillyKnightGame(canvas, {
      onStateChange: ({ gameActive, score, highScore, lastEndReason }) => {
        if (!mounted) return;
        onStateChange({
          stateLabel: gameActive ? "PLAYING" : "TITLE SCREEN",
          stateTone: gameActive ? "playing" : "title",
          score,
          highScore,
          // Keep Air Cursor active on Title Screen so user can click "Back to Library" hands-free!
          airCursorAllowed: !gameActive,
        });
        if (!gameActive) {
          game.setGestureContinuousJump(false);
          ctrl.closeHoldStartMs = 0;
          ctrl.closeLastSeenMs = 0;
          if (lastEndReason === "death") {
            onToast(`Game Over! Score: ${score}`, "danger");
          }
        }
      },
    });

    function resetHolds() {
      ctrl.startHoldStartMs = 0;
      ctrl.startLastSeenMs = 0;
      ctrl.closeHoldStartMs = 0;
      ctrl.closeLastSeenMs = 0;
      game.setHoldBanner(null);
    }

    function applyAudioState(audioState) {
      if (audioState.unlocked) {
        game.unlockAudio();
      }
      game.setVolume(audioState.volume);
      game.setMuted(audioState.muted);
    }

    return {
      async init() {
        await game.init();
      },

      mount() {
        mounted = true;
        canvas.width = GAME_WIDTH;
        canvas.height = GAME_HEIGHT;
        game.ctx.imageSmoothingEnabled = false;
        resetHolds();
        if (unsubAudio) unsubAudio();
        unsubAudio = audioManager.subscribe(applyAudioState);
        game.startLoop();
        onStateChange({
          stateLabel: game.gameActive ? "PLAYING" : "TITLE SCREEN",
          stateTone: game.gameActive ? "playing" : "title",
          score: game.score,
          highScore: game.highScore,
          airCursorAllowed: !game.gameActive,
        });
      },

      unmount() {
        mounted = false;
        resetHolds();
        game.setSpaceHeld(false);
        game.setGestureContinuousJump(false);
        if (game.gameActive) {
          game.returnToTitle();
        }
        if (game._rafId) {
          cancelAnimationFrame(game._rafId);
          game._rafId = 0;
        }
        try {
          game.bgMusic.pause();
        } catch {
          // Ignore pause errors.
        }
        if (unsubAudio) {
          unsubAudio();
          unsubAudio = null;
        }
      },

      onHandFrame(frame, nowMs) {
        const gestureId = classifySillyKnightGesture(frame);
        const autoHop = Boolean(getAutoHopEnabled && getAutoHopEnabled());
        const hudMeta = gestureId ? SILLY_KNIGHT_HUD[gestureId] : null;
        let activeBanner = null;

        if (!game.gameActive) {
          game.setGestureContinuousJump(false);

          // 2 Fingers -> Start Game (after brief cooldown)
          const cooledDown = nowMs - game.lastEndedAt >= POST_END_START_COOLDOWN_MS;
          if (gestureId === "start" && cooledDown) {
            ctrl.closeHoldStartMs = 0;
            ctrl.closeLastSeenMs = 0;
            if (!ctrl.startHoldStartMs) ctrl.startHoldStartMs = nowMs;
            ctrl.startLastSeenMs = nowMs;
            const elapsed = nowMs - ctrl.startHoldStartMs;
            const progress = Math.min(1, elapsed / START_HOLD_MS);

            if (elapsed >= START_HOLD_MS) {
              resetHolds();
              ctrl.jumpArmed = false;
              ctrl.nonJumpFrames = 0;
              audioManager.unlock();
              game.startGame();
              onToast("Started with 2 Fingers!", "start");
            } else {
              activeBanner = {
                label: "Hold 2 Fingers to Start...",
                progress,
                color: SILLY_KNIGHT_HUD.start.color,
              };
              game.setHoldBanner(activeBanner);
            }
          } else {
            if (ctrl.startHoldStartMs && nowMs - ctrl.startLastSeenMs > HOLD_DROP_GRACE_MS) {
              ctrl.startHoldStartMs = 0;
              ctrl.startLastSeenMs = 0;
            }

            // W-shaped fingers while on Title Screen -> Return to Game Library!
            if (gestureId === "close" && cooledDown) {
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
                  color: SILLY_KNIGHT_HUD.close.color,
                };
                game.setHoldBanner(activeBanner);
              }
            } else {
              if (ctrl.closeHoldStartMs && nowMs - ctrl.closeLastSeenMs > HOLD_DROP_GRACE_MS) {
                ctrl.closeHoldStartMs = 0;
                ctrl.closeLastSeenMs = 0;
              }
              game.setHoldBanner(null);
            }
          }
        } else {
          // --- GAME ACTIVE ---
          ctrl.startHoldStartMs = 0;
          ctrl.startLastSeenMs = 0;

          if (gestureId === "jump") {
            ctrl.nonJumpFrames = 0;
            if (autoHop) {
              game.setGestureContinuousJump(true);
              if (ctrl.jumpArmed) {
                game.triggerJump();
                ctrl.jumpArmed = false;
              }
            } else {
              game.setGestureContinuousJump(false);
              if (ctrl.jumpArmed) {
                game.triggerJump(170);
                ctrl.jumpArmed = false;
              }
            }
          } else {
            game.setGestureContinuousJump(false);
            ctrl.nonJumpFrames += 1;
            if (ctrl.nonJumpFrames >= JUMP_RELEASE_FRAMES) {
              ctrl.jumpArmed = true;
            }
          }

          // W-shaped fingers in-game -> Return to Title Screen
          if (gestureId === "close") {
            if (!ctrl.closeHoldStartMs) ctrl.closeHoldStartMs = nowMs;
            ctrl.closeLastSeenMs = nowMs;
            const elapsed = nowMs - ctrl.closeHoldStartMs;
            const progress = Math.min(1, elapsed / CLOSE_HOLD_MS);

            if (elapsed >= CLOSE_HOLD_MS) {
              resetHolds();
              game.returnToTitle();
              onToast("Returned to Title (W-shaped fingers)", "close");
            } else {
              activeBanner = {
                label: "Hold W to Return to Title...",
                progress,
                color: SILLY_KNIGHT_HUD.close.color,
              };
              game.setHoldBanner(activeBanner);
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
                color: SILLY_KNIGHT_HUD.close.color,
              };
              game.setHoldBanner(activeBanner);
            } else {
              game.setHoldBanner(null);
            }
          }
        }

        return {
          activeGestureId: gestureId,
          hudLabel: hudMeta
            ? hudMeta.label
            : frame.handsDetected
              ? `Neutral (${frame.summary})`
              : "No hand detected",
          hudColor: hudMeta ? hudMeta.color : "#cbd5e1",
          holdBanner: activeBanner,
        };
      },

      onKeyDown(event) {
        if (event.code === "Space") {
          event.preventDefault();
          audioManager.unlock();
          game.unlockAudio();
          game.setSpaceHeld(true);
          if (!game.gameActive && !event.repeat) {
            game.startGame();
            onToast("Started with Spacebar", "start");
          } else if (game.gameActive && !event.repeat) {
            game.triggerJump(120);
          }
        } else if (event.code === "Escape") {
          event.preventDefault();
          if (game.gameActive) {
            game.returnToTitle();
            onToast("Returned to Title (Esc)", "close");
          } else {
            onRequestExitToLibrary();
          }
        }
      },

      onKeyUp(event) {
        if (event.code === "Space") {
          game.setSpaceHeld(false);
        }
      },

      onBlur() {
        game.setSpaceHeld(false);
        game.setGestureContinuousJump(false);
      },

      onAudioSettingsChange(audioState) {
        applyAudioState(audioState);
      },

      resetHighScore() {
        game.resetHighScore();
        onToast("High score reset to 0", "neutral");
      },
    };
  },
};
