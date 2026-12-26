/**
 * Shared gesture primitives, finger-state detection, pinch/cursor helpers,
 * W-shaped fingers global back gesture, and 1/10-frame + RECOVER scheduler
 * for Gesture Arcade Hub.
 */

export const DETECT_EVERY_N_FRAMES = 10;

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export const BASE_GESTURE_META = {
  close: {
    id: "close",
    label: "W-Shaped Fingers (Back)",
    shortLabel: "W-SHAPED FINGERS -> BACK",
    colorRgb: "rgb(251, 113, 133)",
    accentHex: "#fb7185",
  },
  pinch: {
    id: "pinch",
    label: "Pinch (Select / Click)",
    shortLabel: "PINCH -> SELECT",
    colorRgb: "rgb(52, 211, 153)",
    accentHex: "#34d399",
  },
  two_fingers: {
    id: "two_fingers",
    label: "Two Fingers Up (Index + Middle)",
    shortLabel: "2 FINGERS UP",
    colorRgb: "rgb(52, 211, 153)",
    accentHex: "#34d399",
  },
  one_finger: {
    id: "one_finger",
    label: "One Finger Up (Index)",
    shortLabel: "1 FINGER UP",
    colorRgb: "rgb(251, 191, 36)",
    accentHex: "#fbbf24",
  },
  open_palm: {
    id: "open_palm",
    label: "Open Palm (5 Fingers)",
    shortLabel: "OPEN PALM",
    colorRgb: "rgb(56, 189, 248)",
    accentHex: "#38bdf8",
  },
  fist: {
    id: "fist",
    label: "Closed Fist",
    shortLabel: "FIST",
    colorRgb: "rgb(167, 139, 250)",
    accentHex: "#a78bfa",
  },
};

export function dist2d(a, b, aspectRatio = 1.0) {
  return Math.hypot((a.x - b.x) * aspectRatio, a.y - b.y);
}

/**
 * Orientation-invariant 5-finger extension detector using Euclidean distance
 * ratios relative to wrist (0) and knuckle MCP joints.
 */
export function detectFingerStates(landmarks, aspectRatio = 1.0) {
  const wrist = landmarks[0];
  const thumbCmc = landmarks[1];
  const thumbMcp = landmarks[2];
  const thumbIp = landmarks[3];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];

  const thumbFarFromPinky =
    dist2d(pinkyMcp, thumbTip, aspectRatio) >
    dist2d(pinkyMcp, thumbMcp, aspectRatio) * 1.12;
  const thumbStraight =
    dist2d(thumbCmc, thumbTip, aspectRatio) >
    dist2d(thumbCmc, thumbIp, aspectRatio) * 1.12;
  const thumbAwayFromIndex =
    dist2d(indexMcp, thumbTip, aspectRatio) >
    dist2d(indexMcp, thumbIp, aspectRatio) * 1.05;
  const thumb = thumbFarFromPinky && thumbStraight && thumbAwayFromIndex;

  const isFingerOpen = (mcpIdx, pipIdx, tipIdx) => {
    const mcp = landmarks[mcpIdx];
    const pip = landmarks[pipIdx];
    const tip = landmarks[tipIdx];
    return (
      dist2d(wrist, tip, aspectRatio) > dist2d(wrist, pip, aspectRatio) * 1.12 &&
      dist2d(mcp, tip, aspectRatio) > dist2d(mcp, pip, aspectRatio) * 1.25
    );
  };

  return {
    thumb,
    index: isFingerOpen(5, 6, 8),
    middle: isFingerOpen(9, 10, 12),
    ring: isFingerOpen(13, 14, 16),
    pinky: isFingerOpen(17, 18, 20),
  };
}

function isFingerExtendedRelaxed(landmarks, mcpIdx, pipIdx, tipIdx, aspectRatio = 1.0) {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];
  return (
    dist2d(wrist, tip, aspectRatio) > dist2d(wrist, pip, aspectRatio) * 1.06 &&
    dist2d(mcp, tip, aspectRatio) > dist2d(mcp, pip, aspectRatio) * 1.12
  );
}

/**
 * Detect thumb-tip (4) + index-tip (8) pinch normalized by palm width.
 */
export function detectPinch(landmarks, aspectRatio = 1.0, threshold = 0.42) {
  if (!landmarks || landmarks.length < 21) {
    return { active: false, ratio: Infinity };
  }
  const palmWidth = dist2d(landmarks[5], landmarks[17], aspectRatio);
  if (palmWidth < 1e-4) {
    return { active: false, ratio: Infinity };
  }
  const tipDist = dist2d(landmarks[4], landmarks[8], aspectRatio);
  const ratio = tipDist / palmWidth;
  return { active: ratio <= threshold, ratio };
}

/**
 * Measure index-finger bend / self-click state from landmarks 0 (wrist),
 * 5 (MCP), 6 (PIP), and 8 (TIP).
 *  - cosBend: +1 = straight, 0 = 90deg bend, -1 = folded flat
 *  - mcpRatio: dist(mcp, tip) / dist(mcp, pip) (~1.75 straight, <1.40 bent)
 *  - wristRatio: dist(wrist, tip) / dist(wrist, pip) (~1.28 straight, <1.12 bent)
 */
export function detectIndexBend(landmarks, aspectRatio = 1.0) {
  if (!landmarks || landmarks.length < 21) {
    return { bent: false, cosBend: 1, mcpRatio: 1.8, wristRatio: 1.3 };
  }
  const wrist = landmarks[0];
  const mcp = landmarks[5];
  const pip = landmarks[6];
  const tip = landmarks[8];

  const v1x = (pip.x - mcp.x) * aspectRatio;
  const v1y = pip.y - mcp.y;
  const v2x = (tip.x - pip.x) * aspectRatio;
  const v2y = tip.y - pip.y;
  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);

  const cosBend =
    len1 > 1e-5 && len2 > 1e-5
      ? Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)))
      : 1;

  const mcpToPip = Math.max(dist2d(mcp, pip, aspectRatio), 1e-5);
  const mcpRatio = dist2d(mcp, tip, aspectRatio) / mcpToPip;

  const wristToPip = Math.max(dist2d(wrist, pip, aspectRatio), 1e-5);
  const wristRatio = dist2d(wrist, tip, aspectRatio) / wristToPip;

  const bent = cosBend < 0.64 || mcpRatio < 1.40 || wristRatio < 1.12;
  return { bent, cosBend, mcpRatio, wristRatio };
}

/**
 * Extract normalized [0..1] pointer (index tip) and palm center coordinates
 * for Air Cursor navigation and continuous-control games (Pong, Space Shooter).
 */
export function getHandAnchorPoints(landmarks) {
  if (!landmarks || landmarks.length < 21) {
    return { pointer: null, palm: null };
  }
  const indexTip = landmarks[8];
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  return {
    pointer: {
      x: Math.max(0, Math.min(1, indexTip.x)),
      y: Math.max(0, Math.min(1, indexTip.y)),
    },
    palm: {
      x: Math.max(0, Math.min(1, (wrist.x + indexMcp.x + middleMcp.x + pinkyMcp.x) * 0.25)),
      y: Math.max(0, Math.min(1, (wrist.y + indexMcp.y + middleMcp.y + pinkyMcp.y) * 0.25)),
    },
  };
}

/**
 * Detect the W-shaped fingers gesture:
 *  - Index, middle, ring, and pinky fingers extended upward
 *  - Middle and ring fingers crossed/entwined (or pressed tightly together)
 *    forming the center peak of a "W"
 *  - Index and pinky splayed outward forming the left & right peaks of the "W"
 */
export function detectWShapedFingers(landmarks, fingers, aspectRatio = 1.0) {
  if (!landmarks || landmarks.length < 21 || !fingers) {
    return { matched: false, metrics: null };
  }

  const middleExtended =
    fingers.middle || isFingerExtendedRelaxed(landmarks, 9, 10, 12, aspectRatio);
  const ringExtended =
    fingers.ring || isFingerExtendedRelaxed(landmarks, 13, 14, 16, aspectRatio);

  if (!fingers.index || !fingers.pinky || !middleExtended || !ringExtended) {
    return { matched: false, metrics: null };
  }

  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];
  const palmWidth = dist2d(indexMcp, pinkyMcp, aspectRatio);
  const palmLen = dist2d(landmarks[0], landmarks[9], aspectRatio);
  if (palmWidth < 1e-4 || palmLen < 1e-4) {
    return { matched: false, metrics: null };
  }

  const ux = ((pinkyMcp.x - indexMcp.x) * aspectRatio) / palmWidth;
  const uy = (pinkyMcp.y - indexMcp.y) / palmWidth;

  const indexTip = landmarks[8];
  const middleDip = landmarks[11];
  const middleTip = landmarks[12];
  const ringDip = landmarks[15];
  const ringTip = landmarks[16];
  const pinkyTip = landmarks[20];

  const projectDelta = (fromPt, toPt) =>
    (((toPt.x - fromPt.x) * aspectRatio) * ux + (toPt.y - fromPt.y) * uy) / palmWidth;

  const signedTipSep = projectDelta(middleTip, ringTip);
  const signedDipSep = projectDelta(middleDip, ringDip);

  const midRingTipNorm = dist2d(middleTip, ringTip, aspectRatio) / palmWidth;
  const midRingDipNorm = dist2d(middleDip, ringDip, aspectRatio) / palmWidth;

  const centerTip = {
    x: (middleTip.x + ringTip.x) * 0.5,
    y: (middleTip.y + ringTip.y) * 0.5,
  };

  const leftGapNorm = dist2d(indexTip, centerTip, aspectRatio) / palmWidth;
  const rightGapNorm = dist2d(pinkyTip, centerTip, aspectRatio) / palmWidth;
  const minOuterGap = Math.min(leftGapNorm, rightGapNorm);

  const indexSideSep = projectDelta(indexTip, centerTip);
  const pinkySideSep = projectDelta(centerTip, pinkyTip);

  const centerEntwined =
    (signedTipSep <= 0.18 || signedDipSep <= 0.14 || midRingTipNorm <= 0.34) &&
    midRingTipNorm <= 0.42;
  const outerSplayed =
    leftGapNorm >= 0.4 &&
    rightGapNorm >= 0.4 &&
    indexSideSep >= 0.22 &&
    pinkySideSep >= 0.22;
  const wSilhouette = midRingTipNorm < minOuterGap * 0.72;

  const matched = centerEntwined && outerSplayed && wSilhouette;
  return {
    matched,
    metrics: {
      signedTipSep,
      signedDipSep,
      midRingTipNorm,
      midRingDipNorm,
      leftGapNorm,
      rightGapNorm,
      indexSideSep,
      pinkySideSep,
    },
  };
}

/**
 * Classify shared base gesture primitives usable by both the Hub and any game.
 */
export function classifyBaseGesture(landmarks, fingers, aspectRatio = 1.0) {
  if (!fingers) return null;

  if (landmarks && detectWShapedFingers(landmarks, fingers, aspectRatio).matched) {
    return "close";
  }

  const pinch = landmarks ? detectPinch(landmarks, aspectRatio) : { active: false };
  if (pinch.active && !fingers.ring && !fingers.pinky) {
    return "pinch";
  }

  if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) {
    return "two_fingers";
  }

  if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    return "one_finger";
  }

  if (fingers.thumb && fingers.index && fingers.middle && fingers.ring && fingers.pinky) {
    return "open_palm";
  }

  if (!fingers.thumb && !fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    return "fist";
  }

  return null;
}

export function formatFingerSummary(fingers) {
  if (!fingers) return "-";
  const labels = [
    ["Thumb", fingers.thumb],
    ["Index", fingers.index],
    ["Middle", fingers.middle],
    ["Ring", fingers.ring],
    ["Pinky", fingers.pinky],
  ]
    .filter(([, open]) => open)
    .map(([name]) => name);
  return labels.length > 0 ? labels.join(", ") : "Fist";
}

/**
 * 1/N-frame detection scheduler with immediate RECOVER if optical-flow tracking drops.
 */
export class FrameScheduleTracker {
  constructor(everyNFrames = DETECT_EVERY_N_FRAMES) {
    this.everyNFrames = Math.max(1, Math.floor(everyNFrames));
    this.frameCount = 0;
    this.hasActiveTrack = false;
  }

  reset() {
    this.frameCount = 0;
    this.hasActiveTrack = false;
  }

  step({ trackFn, detectFn }) {
    this.frameCount += 1;
    const scheduled = this.frameCount % this.everyNFrames === 0;
    if (scheduled) {
      const hand = detectFn();
      this.hasActiveTrack = Boolean(hand);
      return { mode: "DETECT", hand, detected: true };
    }

    if (this.hasActiveTrack) {
      const tracked = trackFn();
      if (tracked) {
        this.hasActiveTrack = true;
        return { mode: "TRACK", hand: tracked, detected: false };
      }
      const recovered = detectFn();
      this.hasActiveTrack = Boolean(recovered);
      return { mode: "RECOVER", hand: recovered, detected: true };
    }

    return { mode: "TRACK", hand: null, detected: false };
  }
}
