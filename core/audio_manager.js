/**
 * Shared Master Audio & Volume Manager for Gesture Arcade Hub.
 * Persists volume in localStorage and broadcasts updates to any active game.
 */

const VOLUME_STORAGE_KEY = "gesture_arcade_volume";

export class AudioManager {
  constructor() {
    this.volume = this._loadVolume();
    this.muted = this.volume === 0;
    this.lastNonZeroVolume = this.volume > 0 ? this.volume : 0.8;
    this.unlocked = false;
    this._listeners = new Set();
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

  getState() {
    return {
      volume: this.volume,
      muted: this.muted,
      effectiveVolume: this.muted ? 0 : this.volume,
      unlocked: this.unlocked,
    };
  }

  subscribe(fn) {
    this._listeners.add(fn);
    fn(this.getState());
    return () => this._listeners.delete(fn);
  }

  _notify() {
    const state = this.getState();
    for (const fn of this._listeners) {
      fn(state);
    }
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this._notify();
  }

  setVolume(level) {
    const clamped = Math.max(0, Math.min(1, Number(level)));
    this.volume = Number.isFinite(clamped) ? clamped : 1;
    if (this.volume > 0) {
      this.lastNonZeroVolume = this.volume;
    }
    this.muted = this.volume === 0;
    this._saveVolume(this.volume);
    this._notify();
  }

  toggleMute() {
    if (this.muted || this.volume === 0) {
      this.volume = this.lastNonZeroVolume > 0 ? this.lastNonZeroVolume : 0.8;
      this.muted = false;
      this._saveVolume(this.volume);
    } else {
      this.lastNonZeroVolume = this.volume;
      this.muted = true;
    }
    this._notify();
  }
}
