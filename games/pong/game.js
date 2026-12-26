/**
 * Gesture Pong — Modular Game Slot Shell.
 * Pre-wired to receive live hand Y-axis tracking and custom gestures from the
 * shared MediaPipe + Lucas-Kanade tracker. Drop gameplay rules in here later!
 */

import { createSlotGameShell } from "../game_interface.js";

export const pongGameModule = {
  id: "pong",
  title: "Gesture Pong",
  subtitle: "Classic paddle arcade · Continuous hand Y-axis ready",
  genre: "Arcade Duel",
  status: "slot",
  statusLabel: "SLOT READY",
  description:
    "Module shell pre-wired for smooth hand-height paddle steering (1-player vs AI or 2-player webcam). Ready for your custom rules and gestures.",
  accentColor: "#fbbf24",
  thumbTheme: "amber",
  thumbPreviewText: "LIVE HAND Y-AXIS PADDLE HOOK",
  keyboardHint: "ESC Back to Library (custom Pong keys ready to wire)",
  hasAutoHopOption: false,
  hasHighScore: false,
  controls: [
    {
      id: "move",
      badge: "PADDLE MOVE (PREVIEW)",
      title: "Hand Vertical Position",
      description: "Move your hand up and down in front of the camera to preview smooth paddle tracking.",
      tone: "jump",
    },
    {
      id: "custom",
      badge: "CUSTOM GESTURES",
      title: "Coming Next",
      description: "Serve, spin, pause, or 2-hand multiplayer gestures will plug directly into games/pong/game.js.",
      tone: "start",
    },
    {
      id: "close",
      badge: "BACK TO LIBRARY",
      title: "W-Shaped Fingers",
      description: "Hold W-shaped fingers (~0.65s) or press ESC to return to the Game Library.",
      tone: "close",
    },
  ],

  create(host) {
    return createSlotGameShell(host, {
      title: "Gesture Pong",
      placeholderLine: "Raise your hand up/down to preview live paddle tracking — ready for your game logic!",
      modulePath: "games/pong/game.js",
      accentColor: "#fbbf24",
      hudPrefix: "PONG Y-TRACK",
      drawPreview(ctx, { width, height, handPoint, handActive }) {
        // Center dashed net
        ctx.save();
        ctx.setLineDash([8, 8]);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.25)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(width / 2, 16);
        ctx.lineTo(width / 2, height - 16);
        ctx.stroke();
        ctx.setLineDash([]);

        // Left paddle driven live by hand Y!
        const paddleH = 92;
        const paddleW = 14;
        const py = handActive && handPoint
          ? Math.max(16, Math.min(height - paddleH - 16, handPoint.y * height - paddleH / 2))
          : (height - paddleH) / 2;

        ctx.fillStyle = handActive ? "#fbbf24" : "#475569";
        ctx.fillRect(34, Math.round(py), paddleW, paddleH);

        // Right placeholder AI paddle
        ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
        ctx.fillRect(width - 48, Math.round((height - paddleH) / 2), paddleW, paddleH);
        ctx.restore();
      },
    });
  },
};
