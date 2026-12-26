# Gesture Arcade — Retro CRT Hand-Controlled Web Game Hub

A 100% client-side, **2000s retro dark-wood & dual-CRT arcade console** in the browser where both the **website interface** and **playable games** can be controlled hands-free with your webcam — powered by **MediaPipe HandLandmarker** + **2-level Lucas-Kanade optical flow** tracking.

Currently featuring **Silly Knight** (60Hz endless pixel runner with `+2 pts` over flying spooks) and **Space Shoota** (60Hz 1200×720 meteor shooter steered with just your index finger & bend/self-click laser fire), built on a modular game-shelf architecture ready for future gesture-controlled arcade games.

---

## Highlights

- **100% Hands-Free Website & Gameplay:** Steer a floating cyan **Air Cursor** with your index finger, pinch or dwell to launch a game case off the shelf, and use per-game hand gestures once inside the CRT TV. Full keyboard & mouse support is always available alongside webcam controls.
- **Fast Hybrid Computer Vision Pipeline:** Runs MediaPipe `HandLandmarker` (`224×224` letterbox) once every 10 frames (`DETECT`) and tracks all 21 hand landmarks between frames with **2-level pyramidal Lucas-Kanade optical flow** (`TRACK`), with instant `RECOVER` whenever fewer than 16 landmarks survive.
- **2000s Retro Hardware UI:**
  - Unified black/dark-grey wood console housing & trim strips
  - Physical **3D game cases** on the shelf that tilt downward out of the rack on hover or hand-hover
  - Persistent **3D amp-sim volume fader** paired with an authentic **`888` 7-segment Radio LCD** (`%`)
  - **Dual blended CRT TVs** — main gameplay CRT + persistent live webcam & 21-point skeleton monitor with a live 7-segment FPS / `GAME MODE` LCD
  - **3D illuminated red lamp button** (`CAMERA LIVE · STOP`), 3D cyan Air Cursor pilot lamp, etched TV chassis legends, and taped/pinned handwritten ripped-paper control notes
- **Zero Backend, Zero Build Step:** Pure ES modules + HTML5 Canvas + Web Audio/Media APIs. All webcam inference runs locally in your browser; no video ever leaves your device.

---

## Controls

### Global Website Hand Navigation (Game Library)

| Action | Hand Gesture | Mouse / Keyboard |
| :--- | :--- | :--- |
| **Aim Cursor** | Point your **index finger** | Move mouse |
| **Select / Launch** | **Pinch** (thumb + index) or **Dwell** (`0.85s`) | Click |
| **Back to Library** | Hold **W-shaped fingers** (`0.65s`) on a game's title screen | Click **← Back to Library** or press `Esc` |

### Silly Knight (Playable Now)

| Action | Hand Gesture | Keyboard |
| :--- | :--- | :--- |
| **Start Game** | **Two Fingers Up** (index + middle, ring & pinky folded) | `Spacebar` |
| **Jump** (`+2` over flying spooks!) | **One Finger Up** (index only; optional auto-hop toggle) | `Spacebar` |
| **Back to Title / Library** | **W-Shaped Fingers** (4 fingers up, middle & ring entwined, hold `~0.65s`) | `Esc` |

### Space Shoota (Playable Now)

| Action | Hand Gesture | Keyboard |
| :--- | :--- | :--- |
| **Start Game** | **Two Fingers Up** (index + middle) on Title Screen | `Spacebar` |
| **Steer Starfighter** | **Index Finger Only** (point & move in 2D; knuckle-stabilized while clicking) | `WASD` or `Arrow Keys` |
| **Fire Laser** (`400ms` cooldown) | **Bend / Self-Click Index Finger** (tap or hold like a trigger) | `Spacebar` |
| **Back to Title / Library** | **W-Shaped Fingers** (hold `~0.65s`) | `Esc` |

---

## How the Hand Tracking Works

1. **Detect (`1 / 10` frames):** Captures a mirrored webcam frame into a `224×224` letterboxed canvas and runs MediaPipe `HandLandmarker` to locate 21 3D hand landmarks.
2. **Track (intermediate frames):** Propagates the 21 landmarks smoothly across frames using a custom **2-level Lucas-Kanade optical flow** tracker in JavaScript (`core/hand_tracker.js`), keeping frame rates high without running neural inference on every frame.
3. **Instant Recover:** If optical flow loses confidence (`< 16` valid landmarks), the tracker immediately forces a fresh MediaPipe detection on the next frame.
4. **Shared Gesture Primitives:** Finger-extension states, pinch distance, index-tip Air Cursor coordinates, and W-shaped finger detection are computed in `core/gestures.js` and routed either to the Air Cursor (in the Library / Title Screen) or to the active game module.

---

## Project Structure

```text
.
├── index.html                  # Dual-view 2000s Retro Dark-Wood & CRT Console
├── styles.css                  # Retro hardware styling, 3D fader, 3D cases, ripped papers
├── app.js                      # View router, persistent camera loop, 3D fader & LCD wiring
├── game.js                     # Silly Knight 60Hz HTML5 Canvas engine (+2 flying spook bonus)
├── assets/
│   ├── ui/                     # Dark-grey wood, wood trim, TV chassis & CRT bezel textures
│   └── space-shooter/          # Space Shoota sprites, 71-frame explosions & audio tracks
├── core/
│   ├── gestures.js             # Shared gesture primitives (pinch, 1/2 fingers, W-shaped, etc.)
│   ├── hand_tracker.js         # Persistent MediaPipe + 2-level Lucas-Kanade tracker
│   ├── air_cursor.js           # Hand-steered Air Cursor (point + pinch/dwell to click)
│   ├── audio_manager.js        # Master volume & mute state persisted in localStorage
│   └── lcd_digits.js           # Dynamic 888 7-segment retro Radio LCD SVG renderer
├── games/
│   ├── registry.js             # Central game shelf catalog (Silly Knight + Space Shoota)
│   ├── game_interface.js       # Shared game module contract for plug-and-play games
│   ├── silly-knight/game.js    # Silly Knight adapter + custom 3D case spine art
│   ├── space-shooter/          # Space Shoota 60Hz engine.js + hand-gesture adapter game.js
│   └── pong/game.js            # Prepared module slot for future Gesture Pong
├── graphics/, audio/, fonts/   # Silly Knight assets + MayhartWindah, m5x7, Supercharge & Oxanium fonts
└── vercel.json                 # Clean static Vercel configuration
```

### Adding New Games

Any HTML5 Canvas game can plug into the shelf by exporting `{ id, title, controls, spineArt, create(host) }` and registering it in `games/registry.js`. The persistent webcam stream, 3D volume fader, Air Cursor, and W-shaped back navigation work automatically with zero camera restarts.

---

## Run Locally

Because webcam access (`getUserMedia`) and ES modules require a local server (or HTTPS):

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in Chrome, Edge, or Firefox and click the red **CAMERA LIVE · STOP** lamp switch to enable hand tracking.

---

## Deploy to Vercel

This project is a pure static site with `vercel.json` (`{ "cleanUrls": true }`).

1. Push the repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/).
3. Leave **Framework Preset** as `Other`, **Build Command** empty, and **Output Directory** empty.
4. Click **Deploy** — Vercel serves over HTTPS automatically so browser webcam permissions work out of the box.
