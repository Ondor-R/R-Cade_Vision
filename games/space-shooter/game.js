/**
 * Space Shooter — Modular Game Slot Shell.
 * Pre-wired to receive live 2D hand (X, Y) tracking and weapon gestures from the
 * shared MediaPipe + Lucas-Kanade tracker. Drop gameplay rules in here later!
 */

import { createSlotGameShell } from "../game_interface.js";

export const spaceShooterGameModule = {
  id: "space-shooter",
  title: "Space Shooter",
  subtitle: "Starfighter arcade · 2D hand (X, Y) flight aim ready",
  genre: "Arcade Shooter",
  status: "slot",
  statusLabel: "SLOT READY",
  description:
    "Module shell pre-wired for full 2D hand flight steering and custom weapon/shield gestures. Ready for your wave shooter rules.",
  accentColor: "#a78bfa",
  thumbTheme: "violet",
  thumbPreviewText: "LIVE HAND (X, Y) FLIGHT HOOK",
  keyboardHint: "ESC Back to Library (custom shooter keys ready to wire)",
  hasAutoHopOption: false,
  hasHighScore: false,
  controls: [
    {
      id: "move",
      badge: "SHIP STEER (PREVIEW)",
      title: "2D Hand Position (X, Y)",
      description: "Move your hand anywhere in frame to preview live starfighter aiming coordinates.",
      tone: "start",
    },
    {
      id: "custom",
      badge: "WEAPON GESTURES",
      title: "Coming Next",
      description: "Laser fire, charge shot, or shield gestures will plug directly into games/space-shooter/game.js.",
      tone: "jump",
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
      title: "Space Shooter",
      placeholderLine: "Move your hand in 2D to preview live ship aiming — ready for your game logic!",
      modulePath: "games/space-shooter/game.js",
      accentColor: "#a78bfa",
      hudPrefix: "SHIP AIM",
      drawPreview(ctx, { width, height, handPoint, handActive }) {
        ctx.save();
        const sx = handActive && handPoint ? handPoint.x * width : width / 2;
        const sy = handActive && handPoint ? handPoint.y * height : height - 56;

        // Crosshair lines
        ctx.strokeStyle = handActive ? "rgba(167, 139, 250, 0.3)" : "rgba(148, 163, 184, 0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
        ctx.stroke();

        // Stylized starfighter triangle
        ctx.fillStyle = handActive ? "#a78bfa" : "#475569";
        ctx.beginPath();
        ctx.moveTo(sx, sy - 16);
        ctx.lineTo(sx - 14, sy + 14);
        ctx.lineTo(sx, sy + 7);
        ctx.lineTo(sx + 14, sy + 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      },
    });
  },
};
