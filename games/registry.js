/**
 * Central Game Library Registry.
 * Currently only Silly Knight is stocked on the retro shelf.
 * Future games (e.g., Pong, Space Shooter) can be plugged in here anytime.
 */

import { sillyKnightGameModule } from "./silly-knight/game.js";

export const GAME_REGISTRY = [
  sillyKnightGameModule,
];

export function getGameById(id) {
  return GAME_REGISTRY.find((g) => g.id === id) || null;
}
