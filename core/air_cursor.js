/**
 * Hand-controlled Air Cursor for navigating the entire Gesture Arcade website.
 *
 * - Steers a smooth floating cursor using the user's index fingertip (landmark 8).
 * - Maps a comfortable inner camera zone (8%..92%) to 0..100% of the viewport so
 *   edge buttons and header controls are easy to reach.
 * - Supports both Pinch-to-Click (thumb + index) and Dwell-to-Click (hover 850ms)
 *   on any element marked with `[data-hand-clickable]`.
 */

const ACTIVE_MARGIN_X = 0.08;
const ACTIVE_MARGIN_Y = 0.08;
const SMOOTH_ALPHA = 0.3;
const DWELL_CLICK_MS = 850;
const CLICK_COOLDOWN_MS = 650;
const PINCH_ENTER_RATIO = 0.42;
const PINCH_EXIT_RATIO = 0.54;
const RING_CIRCUMFERENCE = 2 * Math.PI * 20; // r = 20

function remapMargin(v, margin) {
  const scaled = (v - margin) / (1 - margin * 2);
  return Math.max(0, Math.min(1, scaled));
}

export class AirCursorController {
  constructor(cursorEl, { onSelect } = {}) {
    this.el = cursorEl;
    this.ringFillEl = cursorEl ? cursorEl.querySelector(".air-cursor-progress") : null;
    this.onSelect = onSelect || (() => {});

    this.enabled = true;
    this.visible = false;
    this.smoothX = 0.5;
    this.smoothY = 0.5;
    this.hasPosition = false;

    this.hoveredEl = null;
    this.dwellStartMs = 0;
    this.lastClickMs = 0;
    this.pinchLatched = false;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.hide();
    }
  }

  hide() {
    this.visible = false;
    this.hasPosition = false;
    this._clearHover();
    this._setRingProgress(0);
    if (this.el) {
      this.el.dataset.visible = "false";
      this.el.dataset.pinching = "false";
    }
  }

  _clearHover() {
    if (this.hoveredEl) {
      this.hoveredEl.dataset.handHover = "false";
      this.hoveredEl = null;
    }
    this.dwellStartMs = 0;
  }

  _setRingProgress(progress) {
    if (!this.ringFillEl) return;
    const clamped = Math.max(0, Math.min(1, progress));
    this.ringFillEl.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
    this.ringFillEl.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - clamped)}`;
  }

  _findClickableAt(clientX, clientY) {
    const stack = document.elementsFromPoint
      ? document.elementsFromPoint(clientX, clientY)
      : [document.elementFromPoint(clientX, clientY)];
    for (const node of stack) {
      if (!node || node === this.el || (this.el && this.el.contains(node))) continue;
      const clickable = node.closest ? node.closest("[data-hand-clickable]") : null;
      if (clickable && !clickable.disabled && clickable.offsetParent !== null) {
        return clickable;
      }
    }
    return null;
  }

  _triggerClick(target, nowMs, method) {
    this.lastClickMs = nowMs;
    this.dwellStartMs = 0;
    this._setRingProgress(0);

    if (this.el) {
      this.el.dataset.flash = "true";
      window.setTimeout(() => {
        if (this.el) this.el.dataset.flash = "false";
      }, 180);
    }

    target.click();
    this.onSelect({ target, method });
  }

  update(handFrame) {
    if (!this.enabled || !handFrame || !handFrame.handsDetected || !handFrame.pointer) {
      this.hide();
      return { hovering: false, pinching: false, dwellProgress: 0 };
    }

    const nowMs = handFrame.nowMs || performance.now();
    const rawX = remapMargin(handFrame.pointer.x, ACTIVE_MARGIN_X);
    const rawY = remapMargin(handFrame.pointer.y, ACTIVE_MARGIN_Y);

    if (!this.hasPosition) {
      this.smoothX = rawX;
      this.smoothY = rawY;
      this.hasPosition = true;
    } else {
      this.smoothX += (rawX - this.smoothX) * SMOOTH_ALPHA;
      this.smoothY += (rawY - this.smoothY) * SMOOTH_ALPHA;
    }

    const clientX = this.smoothX * window.innerWidth;
    const clientY = this.smoothY * window.innerHeight;

    // Pinch hysteresis
    const pinchRatio = handFrame.pinch ? handFrame.pinch.ratio : Infinity;
    const wasPinched = this.pinchLatched;
    if (!this.pinchLatched && pinchRatio <= PINCH_ENTER_RATIO) {
      this.pinchLatched = true;
    } else if (this.pinchLatched && pinchRatio >= PINCH_EXIT_RATIO) {
      this.pinchLatched = false;
    }
    const pinchRising = this.pinchLatched && !wasPinched;

    if (this.el) {
      this.el.style.transform = `translate3d(${clientX}px, ${clientY}px, 0)`;
      this.el.dataset.visible = "true";
      this.el.dataset.pinching = this.pinchLatched ? "true" : "false";
    }
    this.visible = true;

    const target = this._findClickableAt(clientX, clientY);
    if (target !== this.hoveredEl) {
      this._clearHover();
      if (target) {
        this.hoveredEl = target;
        this.hoveredEl.dataset.handHover = "true";
        this.dwellStartMs = nowMs;
      }
    }

    if (!this.hoveredEl) {
      this._setRingProgress(0);
      return { hovering: false, pinching: this.pinchLatched, dwellProgress: 0 };
    }

    const cooledDown = nowMs - this.lastClickMs >= CLICK_COOLDOWN_MS;
    if (cooledDown && pinchRising) {
      this._triggerClick(this.hoveredEl, nowMs, "pinch");
      return { hovering: true, pinching: true, dwellProgress: 1 };
    }

    if (cooledDown && !this.dwellStartMs) {
      this.dwellStartMs = nowMs;
    }

    const dwellElapsed = this.dwellStartMs ? nowMs - this.dwellStartMs : 0;
    const dwellProgress = cooledDown ? Math.min(1, dwellElapsed / DWELL_CLICK_MS) : 0;
    this._setRingProgress(dwellProgress);

    if (cooledDown && dwellElapsed >= DWELL_CLICK_MS) {
      this._triggerClick(this.hoveredEl, nowMs, "dwell");
      return { hovering: true, pinching: this.pinchLatched, dwellProgress: 1 };
    }

    return {
      hovering: true,
      pinching: this.pinchLatched,
      dwellProgress,
    };
  }
}
