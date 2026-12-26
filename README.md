# Silly Knight — Camera Gesture Web Edition

Client-side web port of **Silly Knight** controlled via webcam hand gestures (using **MediaPipe HandLandmarker** every 10 frames + **2-level Lucas-Kanade optical flow** tracking with instant `RECOVER`) as well as **Spacebar** keyboard controls.

## Controls

| Action | Hand Gesture (1 Hand) | Keyboard Backup |
| :--- | :--- | :--- |
| **Start Game** | **Two Fingers Up** (index + middle open; ring & pinky folded) | `Space` |
| **Jump** | **One Finger Up** (index open; middle, ring & pinky folded) | `Space` |
| **Back to Title Screen** | **W-Shaped Fingers** (index, middle, ring, pinky up with middle & ring entwined/crossed in the center; hold ~0.65s) | `Esc` |

## Run Locally

Start a static HTTP server from `D:\sillyknight`:

```powershell
python -m http.server 8000 -d D:\sillyknight
```

Then open `http://localhost:8000` in Chrome, Edge, or Firefox and click **Enable Camera** (or press `Space` to play immediately with keyboard).

## Deploy

This is a 100% static site with no build step—deploy directly to **Vercel** (`vercel.json` is included) or **GitHub Pages** (HTTPS is provided automatically, which browsers require for webcam access).
