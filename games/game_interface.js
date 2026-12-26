/**
 * Shared Arcade Game Contract & Interactive Placeholder Builder.
 *
 * Every game registered in `games/registry.js` exports a metadata descriptor:
 *   {
 *     id: string,
 *     title: string,
 *     subtitle: string,
 *     genre: string,
 *     status: "playable" | "slot",
 *     statusLabel: string,
 *     description: string,
 *     accentColor: string,
 *     thumbTheme: string,
 *     keyboardHint: string,
 *     hasAutoHopOption?: boolean,
 *     hasHighScore?: boolean,
 *     controls: [{ id, badge, title, description, tone }],
 *     create(host): ArcadeGameInstance,
 *   }
 *
 * `host` provides:
 *   {
 *     canvas: HTMLCanvasElement,
 *     audioManager: AudioManager,
 *     getAutoHopEnabled: () => boolean,
 *     onStateChange: ({ stateLabel, stateTone, score, highScore, airCursorAllowed }) => void,
 *     onToast: (message, tone) => void,
 *     onRequestExitToLibrary: () => void,
 *   }
 */

export const STAGE_WIDTH = 800;
export const STAGE_HEIGHT = 400;
const EXIT_HOLD_MS = 650;
const HOLD_GRACE_MS = 180;

/**
 * Helper to create a clean, interactive "Slot Ready" game shell that already
 * renders live hand tracking feedback on the 800x400 canvas and supports
 * holding W-shaped fingers (or pressing Escape) to return to the Library.
 */
export function createSlotGameShell(host, config) {
  const { canvas, onStateChange, onRequestExitToLibrary, onToast } = host;
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  const ctx = canvas.getContext("2d");

  let mounted = false;
  let rafId = 0;
  let handPoint = null;
  let handActive = false;
  let detectedLabel = "Waiting for hand...";
  let exitHoldStartMs = 0;
  let exitLastSeenMs = 0;
  let exitProgress = 0;

  function draw() {
    if (!mounted) return;
    ctx.save();
    ctx.fillStyle = "#060912";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Subtle arcade grid
    ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= STAGE_WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, STAGE_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= STAGE_HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STAGE_WIDTH, y);
      ctx.stroke();
    }

    // Live interactive preview hook (e.g., Pong paddle or Space Shooter reticle)
    if (typeof config.drawPreview === "function") {
      config.drawPreview(ctx, {
        width: STAGE_WIDTH,
        height: STAGE_HEIGHT,
        handPoint,
        handActive,
      });
    }

    // Center info overlay
    ctx.fillStyle = "rgba(11, 17, 32, 0.84)";
    ctx.fillRect(150, 96, 500, 198);
    ctx.strokeStyle = config.accentColor || "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(150, 96, 500, 198);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = config.accentColor || "#38bdf8";
    ctx.font = "700 12px system-ui, -apple-system, sans-serif";
    ctx.fillText("GAME MODULE SLOT READY", STAGE_WIDTH / 2, 126);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(config.title, STAGE_WIDTH / 2, 162);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "400 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(config.placeholderLine, STAGE_WIDTH / 2, 198);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(`Module path: ${config.modulePath}`, STAGE_WIDTH / 2, 232);

    ctx.fillStyle = handActive ? "#34d399" : "#64748b";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.fillText(detectedLabel, STAGE_WIDTH / 2, 264);

    // Exit hold bar
    if (exitProgress > 0) {
      const barW = 290;
      const barH = 28;
      const bx = (STAGE_WIDTH - barW) / 2;
      const by = STAGE_HEIGHT - 44;
      ctx.fillStyle = "rgba(9, 12, 20, 0.9)";
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = "rgba(251, 113, 133, 0.34)";
      ctx.fillRect(bx, by, barW * exitProgress, barH);
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, barW, barH);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText("Hold W-Shaped Fingers -> Back to Library", STAGE_WIDTH / 2, by + barH / 2);
    }

    ctx.restore();
    rafId = requestAnimationFrame(draw);
  }

  return {
    async init() {},

    mount() {
      mounted = true;
      exitHoldStartMs = 0;
      exitLastSeenMs = 0;
      exitProgress = 0;
      onStateChange({
        stateLabel: "SLOT READY",
        stateTone: "slot",
        score: 0,
        highScore: 0,
        airCursorAllowed: true,
      });
      rafId = requestAnimationFrame(draw);
    },

    unmount() {
      mounted = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },

    onHandFrame(frame, nowMs) {
      handActive = Boolean(frame.handsDetected);
      handPoint = frame.palm || frame.pointer;
      detectedLabel = handActive
        ? `Live hand input: (${(handPoint.x * 100).toFixed(0)}%, ${(handPoint.y * 100).toFixed(0)}%) · ${frame.summary}`
        : "Enable camera & raise your hand to preview live tracking";

      if (frame.isWShaped) {
        if (!exitHoldStartMs) exitHoldStartMs = nowMs;
        exitLastSeenMs = nowMs;
        const elapsed = nowMs - exitHoldStartMs;
        exitProgress = Math.min(1, elapsed / EXIT_HOLD_MS);

        if (elapsed >= EXIT_HOLD_MS) {
          exitHoldStartMs = 0;
          exitLastSeenMs = 0;
          exitProgress = 0;
          onToast("Returned to Game Library", "close");
          onRequestExitToLibrary();
          return {
            activeGestureId: "close",
            hudLabel: "W-SHAPED FINGERS -> LIBRARY",
            hudColor: "#fb7185",
            holdBanner: null,
          };
        }

        return {
          activeGestureId: "close",
          hudLabel: "W-SHAPED FINGERS -> LIBRARY",
          hudColor: "#fb7185",
          holdBanner: {
            label: "Hold W-Shaped Fingers -> Library",
            progress: exitProgress,
            color: "#fb7185",
          },
        };
      }

      if (exitHoldStartMs && nowMs - exitLastSeenMs > HOLD_GRACE_MS) {
        exitHoldStartMs = 0;
        exitLastSeenMs = 0;
      }
      exitProgress = exitHoldStartMs
        ? Math.min(1, (nowMs - exitHoldStartMs) / EXIT_HOLD_MS)
        : 0;

      return {
        activeGestureId: handActive ? "move" : null,
        hudLabel: handActive
          ? `${config.hudPrefix} (${(handPoint.x * 100).toFixed(0)}%, ${(handPoint.y * 100).toFixed(0)}%)`
          : "No hand detected",
        hudColor: handActive ? config.accentColor || "#38bdf8" : "#cbd5e1",
        holdBanner:
          exitProgress > 0
            ? {
                label: "Hold W-Shaped Fingers -> Library",
                progress: exitProgress,
                color: "#fb7185",
              }
            : null,
      };
    },

    onKeyDown(event) {
      if (event.code === "Escape") {
        event.preventDefault();
        onRequestExitToLibrary();
      }
    },

    onKeyUp() {},
    onBlur() {},
    onAudioSettingsChange() {},
    resetHighScore() {},
  };
}
