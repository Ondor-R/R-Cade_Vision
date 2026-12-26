# 🕹️ R-Cade Vision

> **No controller. No mouse required. Just your hand, a webcam, and a 2000s dark-wood CRT arcade cabinet — running 100% in your browser.**

**R-Cade Vision** turns your webcam into a full-cabinet arcade controller. Point your index finger to steer a retro pixel **Air Cursor** across physical 3D game cases on the shelf, tilt a case out of the rack to launch it inside a glowing CRT television, and play every game completely hands-free — powered by **MediaPipe HandLandmarker** and **2-level Lucas-Kanade optical flow**.

---

## ✨ What Makes It Cool

- **🖥️ A Living 2000s CRT Arcade Console:** Built like a real dark-wood & dual-CRT bedroom setup — featuring physical 3D game cases that tilt downward on hover, a draggable 3D amp-sim volume fader, vintage `888` 7-segment Radio LCD readouts, an illuminated red `CAMERA LIVE · STOP` switch, etched TV legends, a retro pixel cursor/pointer, and handwritten ripped-paper control notes pinned to an arcade-carpet board.
- **🖐️ Whole-Site Hands-Free Navigation:** The webcam stays live in the persistent CRT Camera Dock across the entire site with zero camera restarts. Steer the Air Cursor with your index finger, pinch or hover to launch games, and hold **W-shaped fingers** to jump back to the title screen or game shelf.
- **⚡ Real-Time Hybrid Computer Vision:** Runs neural hand detection once every 10 frames and tracks all 21 landmarks in between with pure-JavaScript **2-level pyramidal Lucas-Kanade optical flow** — fast enough for twitch reflexes, with automatic instant `RECOVER` if tracking ever slips.
- **🔒 100% Local & Private:** Zero backend, zero build tools, zero video uploaded anywhere. Every frame of computer vision runs locally on your own machine (and full keyboard + mouse support is always ready as backup).

---

## 🎮 Now Playing on the Shelf

### ⚔️ Silly Knight
An endless 60Hz pixel-art runner — leap over ground spiders and score a **`+2` bonus** every time you clear a flying spook!

| Action | Hand Gesture | Keyboard |
| :--- | :--- | :--- |
| **Start Run** | **Two Fingers Up** (index + middle) | `Spacebar` |
| **Jump** (`+2` over spooks!) | **One Finger Up** (index only; optional auto-hop) | `Spacebar` |
| **Back to Title / Shelf** | Hold **W-Shaped Fingers** (`~0.65s`) | `Esc` |

### 🚀 Space Shoota
A 60Hz `1200×720` arcade meteor shooter — bank your starfighter through rotating pixel-masked meteors and trigger 71-frame explosions!

| Action | Hand Gesture | Keyboard |
| :--- | :--- | :--- |
| **Start Run** | **Two Fingers Up** (index + middle) | `Spacebar` |
| **Fly Starfighter** | **Index Finger Only** (2D flight, knuckle-stabilized while clicking) | `WASD` / `Arrow Keys` |
| **Fire Laser** | **Bend / Self-Click Index Finger** (tap or hold, `400ms` cooldown) | `Spacebar` |
| **Back to Title / Shelf** | Hold **W-Shaped Fingers** (`~0.65s`) | `Esc` |

---

## 🧭 Global Cabinet Hand Controls

| Action | Hand Gesture | Mouse / Keyboard |
| :--- | :--- | :--- |
| **Move Air Cursor** | Point your **index finger** | Move mouse |
| **Click / Launch Case** | **Pinch** (thumb + index) or **Dwell** (`0.85s`) | Click |
| **Return to Shelf** | Hold **W-Shaped Fingers** (`~0.65s`) on any Title Screen | **← Back to Library** or `Esc` |

---

## 🧠 Under the Hood: How the Tracking Stays Fast

Running a full neural network on every single webcam frame can bog down browser games. Instead, R-Cade Vision uses a 3-stage hybrid pipeline:

1. **`DETECT` (1 in 10 frames):** Captures a mirrored `224×224` letterboxed frame and runs MediaPipe `HandLandmarker` to pinpoint all 21 hand landmarks.
2. **`TRACK` (intermediate frames):** Propagates all 21 landmarks smoothly across frames using a custom **2-level Lucas-Kanade optical flow** pyramid in JavaScript, keeping FPS high and latency low.
3. **`RECOVER` (instant fallback):** If fewer than 16 landmarks survive optical flow, the tracker immediately triggers a fresh MediaPipe detection on the very next frame — no frozen hands.

---

## ▶️ Run Locally

Because webcam access (`getUserMedia`) and ES modules require a local HTTP server (or HTTPS):

```bash
python -m http.server 8000
```

Open `http://localhost:8000` in Chrome, Edge, or Firefox, hit the red **ENABLE CAMERA** switch, and pick a game off the shelf!
