/**
 * Dynamic 7-Segment "888" Radio LCD SVG renderer.
 * Renders crisp beveled 7-segment LCD digits over faint unlit "888" ghost segments
 * just like vintage 2000s pocket radios (HanRongDa K-603 style).
 */

const DIGIT_SEGMENTS = {
  "0": "abcdef",
  "1": "bc",
  "2": "abged",
  "3": "abgcd",
  "4": "fgbc",
  "5": "afgcd",
  "6": "afgedc",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcfgd",
  "-": "g",
  " ": "",
};

const ALL_SEGMENTS = "abcdefg";

function segmentPath(seg, ox, oy, w, h, t) {
  const hm = h / 2;
  const g = t * 0.35;
  let pts;
  switch (seg) {
    case "a":
      pts = [
        [ox + t * 0.7, oy],
        [ox + w - t * 0.7, oy],
        [ox + w - t * 1.3, oy + t],
        [ox + t * 1.3, oy + t],
      ];
      break;
    case "d":
      pts = [
        [ox + t * 1.3, oy + h - t],
        [ox + w - t * 1.3, oy + h - t],
        [ox + w - t * 0.7, oy + h],
        [ox + t * 0.7, oy + h],
      ];
      break;
    case "g":
      pts = [
        [ox + t * 0.8, oy + hm],
        [ox + t * 1.3, oy + hm - t * 0.5],
        [ox + w - t * 1.3, oy + hm - t * 0.5],
        [ox + w - t * 0.8, oy + hm],
        [ox + w - t * 1.3, oy + hm + t * 0.5],
        [ox + t * 1.3, oy + hm + t * 0.5],
      ];
      break;
    case "f":
      pts = [
        [ox, oy + t * 0.6],
        [ox + t, oy + t * 1.2],
        [ox + t, oy + hm - t * 0.7],
        [ox + t * 0.4, oy + hm - g],
        [ox, oy + hm - t * 0.5],
      ];
      break;
    case "b":
      pts = [
        [ox + w, oy + t * 0.6],
        [ox + w, oy + hm - t * 0.5],
        [ox + w - t * 0.4, oy + hm - g],
        [ox + w - t, oy + hm - t * 0.7],
        [ox + w - t, oy + t * 1.2],
      ];
      break;
    case "e":
      pts = [
        [ox, oy + hm + t * 0.5],
        [ox + t * 0.4, oy + hm + g],
        [ox + t, oy + hm + t * 0.7],
        [ox + t, oy + h - t * 1.2],
        [ox, oy + h - t * 0.6],
      ];
      break;
    case "c":
      pts = [
        [ox + w, oy + hm + t * 0.5],
        [ox + w, oy + h - t * 0.6],
        [ox + w - t, oy + h - t * 1.2],
        [ox + w - t, oy + hm + t * 0.7],
        [ox + w - t * 0.4, oy + hm + g],
      ];
      break;
    default:
      return "";
  }
  return "M " + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L ") + " Z";
}

export class RadioSevenSegDisplay {
  constructor(svgEl, { digits = 3, digitW = 11, digitH = 20, thickness = 2.4, gap = 4 } = {}) {
    this.svgEl = svgEl;
    this.digits = digits;
    this.digitW = digitW;
    this.digitH = digitH;
    this.thickness = thickness;
    this.gap = gap;

    const totalW = digits * digitW + (digits - 1) * gap;
    svgEl.setAttribute("viewBox", `0 0 ${totalW} ${digitH}`);
    svgEl.setAttribute("width", String(totalW));
    svgEl.setAttribute("height", String(digitH));

    // Static ghost "888" path
    const ghostParts = [];
    for (let i = 0; i < digits; i += 1) {
      const ox = i * (digitW + gap);
      for (const seg of ALL_SEGMENTS) {
        ghostParts.push(segmentPath(seg, ox, 0, digitW, digitH, thickness));
      }
    }

    const ns = "http://www.w3.org/2000/svg";
    svgEl.innerHTML = "";

    const ghostPath = document.createElementNS(ns, "path");
    ghostPath.setAttribute("class", "lcd-seg-ghost");
    ghostPath.setAttribute("d", ghostParts.join(" "));
    svgEl.appendChild(ghostPath);

    this.litPath = document.createElementNS(ns, "path");
    this.litPath.setAttribute("class", "lcd-seg-lit");
    svgEl.appendChild(this.litPath);

    this._lastText = null;
  }

  setValue(raw) {
    const str = String(raw ?? "")
      .trim()
      .slice(-this.digits)
      .padStart(this.digits, " ");
    if (str === this._lastText) return;
    this._lastText = str;

    const litParts = [];
    for (let i = 0; i < this.digits; i += 1) {
      const ch = str[i];
      const segs = DIGIT_SEGMENTS[ch] || "";
      if (!segs) continue;
      const ox = i * (this.digitW + this.gap);
      for (const seg of segs) {
        litParts.push(segmentPath(seg, ox, 0, this.digitW, this.digitH, this.thickness));
      }
    }
    this.litPath.setAttribute("d", litParts.join(" "));
  }
}
