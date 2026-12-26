/**
 * Hand gesture classification and 10-frame + lost-tracking recovery scheduler
 * for Silly Knight Web (Camera Gesture Edition).
 *
 * Gestures:
 *  - start: Two fingers up (index + middle open; ring + pinky folded)
 *  - jump:  One finger up (index open; middle, ring, pinky folded)
 *  - close: W-shaped fingers (index, middle, ring, pinky open with middle & ring
 *           entwined/crossed tightly in the center and index/pinky splayed out)
 */

export const DETECT_EVERY_N_FRAMES = 10;

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export const GESTURE_META = {
  start: {
    id: "start",
    label: "Two Fingers Up (Start Game)",
    shortLabel: "2 FINGERS -> START",
    colorRgb: "rgb(52, 211, 153)",
    accentHex: "#34d399",
  },
  jump: {
    id: "jump",
    label: "One Finger Up (Jump)",
    shortLabel: "1 FINGER -> JUMP",
    colorRgb: "rgb(251, 191, 36)",
    accentHex: "#fbbf24",
  },
  close: {
    id: "close",
    label: "W-Shaped Fingers (Back to Title)",
    shortLabel: "W-SHAPED FINGERS -> TITLE",
    colorRgb: "rgb(251, 113, 133)",
    accentHex: "#fb7185",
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
 * Detect the W-shaped fingers gesture:
 *  - Index, middle, ring, and pinky fingers extended upward
 *  - Middle and ring fingers crossed/entwined (or pressed tightly together)
 *    forming the center peak of a "W"
 *  - Index and pinky splayed outward forming the left & right peaks of the "W"
 *
 * Works for left or right hand, mirrored or unmirrored, and any hand tilt.
 */
export function detectWShapedFingers(landmarks, fingers, aspectRatio = 1.0) {
  if (!landmarks || landmarks.length < 21 || !fingers) {
    return { matched: false, metrics: null };
  }

  // Index and pinky must be clearly extended; middle & ring use a slightly
  // relaxed check because entwining/crossing slightly foreshortens them in 2D.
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

  // Unit vector pointing across the knuckles from Index MCP (5) -> Pinky MCP (17)
  // in aspect-ratio-compensated 2D space.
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

  // Positive means ring is on the pinky side of middle; <= 0 means crossed!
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

  // Confirm index is on the index side of the center peak and pinky is on the pinky side.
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
 * Classify hand landmarks into one of Silly Knight's 3 camera gestures:
 *  - "close" (W-shaped fingers)
 *  - "start" (2 fingers up: index + middle)
 *  - "jump"  (1 finger up: index)
 *  - null    (neutral / other)
 */
export function classifyGameGesture(landmarks, fingers, aspectRatio = 1.0) {
  if (!fingers) return null;

  if (landmarks && detectWShapedFingers(landmarks, fingers, aspectRatio).matched) {
    return "close";
  }

  // Two fingers up (Index + Middle) -> Start Game
  if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) {
    return "start";
  }

  // One finger up (Index only) -> Jump
  if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    return "jump";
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
