/**
 * Central Game Library Registry.
 * Add new modular games here so they appear on the retro dark-wood shelf
 * with automatic persistent camera, 3D volume fader, Air Cursor, and W-shaped back navigation.
 */

import { sillyKnightGameModule } from "./silly-knight/game.js";
import { spaceShooterGameModule } from "./space-shooter/game.js";

export const GAME_REGISTRY = [
  sillyKnightGameModule,
  spaceShooterGameModule,
];

export function getGameById(id) {
  return GAME_REGISTRY.find((g) => g.id === id) || null;
}
