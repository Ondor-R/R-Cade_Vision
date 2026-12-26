/**
 * Hand-controlled Air Cursor for navigating the entire R-Cade Vision website.
 *
 * - Steers a floating retro pixel cursor using the user's index fingertip (landmark 8).
 * - Displays the FigCraft cursor image normally and swaps to the FigCraft pointer image
 *   when hovering over any clickable control (no purple circle or color changes).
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

function remapMargin(v, margin) {
  const scaled = (v - margin) / (1 - margin * 2);
  return Math.max(0, Math.min(1, scaled));
}

export class AirCursorController {
  constructor(cursorEl, { onSelect } = {}) {
    this.el = cursorEl;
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
    if (this.el) {
      this.el.dataset.visible = "false";
      this.el.dataset.hovering = "false";
    }
  }

  _clearHover() {
    if (this.hoveredEl) {
      this.hoveredEl.dataset.handHover = "false";
      this.hoveredEl = null;
    }
    this.dwellStartMs = 0;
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

    const target = this._findClickableAt(clientX, clientY);
    if (target !== this.hoveredEl) {
      this._clearHover();
      if (target) {
        this.hoveredEl = target;
        this.hoveredEl.dataset.handHover = "true";
        this.dwellStartMs = nowMs;
      }
    }

    const isHovering = Boolean(this.hoveredEl);
    if (this.el) {
      this.el.style.transform = `translate3d(${clientX}px, ${clientY}px, 0)`;
      this.el.dataset.visible = "true";
      this.el.dataset.hovering = isHovering ? "true" : "false";
    }
    this.visible = true;

    if (!this.hoveredEl) {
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
