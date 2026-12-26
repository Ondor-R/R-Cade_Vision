# Gesture Arcade Hub — 2000s Retro CRT & Hand-Controlled Game Library

A modular, 100% client-side retro arcade console where the **entire website and every game** can be controlled via webcam hand gestures using **MediaPipe HandLandmarker (1/10-frame detection)** + **2-level Lucas-Kanade optical flow** tracking with instant `RECOVER`.

## Project Structure

```text
D:\sillyknight\
├── index.html                  # 2000s Retro Dark-Wood & Dual CRT Console (Library + Game Stage)
├── styles.css                  # Dark-grey wood, 3D amp fader, 7-seg LCDs, 3D game case, ripped papers
├── app.js                      # Main router, 3D fader, 7-seg LCD updates, persistent camera & air cursor
├── game.js                     # Silly Knight 60Hz HTML5 Canvas engine (+2 over flying spooks)
├── assets/ui/                  # Web-optimized wood-dark, tv-chassis, wood-molding & crt-bezel textures
├── core/
│   ├── gestures.js             # Shared gesture primitives (pinch, 1/2 fingers, W-shaped, palm, fist)
│   ├── hand_tracker.js         # Persistent MediaPipe + 2-level Lucas-Kanade tracker
│   ├── air_cursor.js           # Hand-steered Air Cursor (point + pinch/dwell to click UI)
│   ├── audio_manager.js        # Shared master volume + mute persistence
│   └── lcd_digits.js           # Authentic 888 7-segment retro Radio LCD SVG renderer
├── games/
│   ├── registry.js             # Central catalog — currently lists Silly Knight on the shelf
│   ├── game_interface.js       # Shared game contract & interactive slot shell builder
│   ├── silly-knight/game.js    # Silly Knight (Playable Now, custom spine art + MayhartWindah font)
│   ├── pong/game.js            # Gesture Pong (kept on disk for future shelf addition)
│   └── space-shooter/game.js   # Space Shooter (kept on disk for future shelf addition)
├── graphics/, audio/, fonts/   # Game assets (loop_bg, logo, MayhartWindah, m5x7, sounds)
└── vercel.json                 # Clean static Vercel configuration
```

## FigCraft Design File

Saved at `C:\Users\Windows\Bruh\Dokumen\ArtCraft\Agents\FigCraft\Gesture-Arcade-Hub.figcraft` with:
1. **Screen 01 · Retro CRT Dark Wood (1440×920)** — Dark-grey wood game shelf with 3D cases (downward-tilt hover), 3D amp-sim volume fader, 7-segment Radio LCDs, etched camera CRT dock, and taped/pinned handwritten ripped papers.
2. **Screen 02 · Active Game Stage Retro CRT Dark Wood (1440×920)** — Main blended CRT TV running Silly Knight alongside the persistent volume fader, camera CRT dock, and compact 3-card pinned gesture board.

## Global Hand Navigation
- **Point Index Finger:** Steer the floating cyan Air Cursor across game cases and console controls.
- **Pinch (Thumb + Index) or Dwell (0.85s):** Click or launch the highlighted case/button.
- **W-Shaped Fingers (hold ~0.65s):** Return from gameplay to Title Screen, or back to the Game Library.

## Run Locally

```powershell
python -m http.server 8000 -d D:\sillyknight
```

Open `http://localhost:8000` in Chrome, Edge, or Firefox and click the **CAMERA LIVE · STOP** lamp switch.
