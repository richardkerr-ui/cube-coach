# Cube coach

A Rubik's Cube solver that runs entirely in the browser. Show the camera each side in turn, any way up, fix any wrong sticker, then follow the solution on an animated 3D cube.

- **Beginner:** a layer by layer method you can learn, about 156 turns on average
- **Advanced:** a computer search (Kociemba's two-phase method), about 20 turns

Images stay on your device. There is no server and no build step.

## Run it locally

    python3 -m http.server 8000

Then open http://localhost:8000. The camera needs localhost or HTTPS.

## Files

- `cube.js`: cube model and beginner solver
- `fast.js`, `fast-worker.js`: advanced solver and the worker that runs it
- `scan.js`: reads sticker colors and works out how the six sides fit together
- `cube3d.js`: animated 3D cube
- `app.js`: scanning, color check and player

## Updating

Raise the `?v=` number on every link in `index.html` with each release. Browsers keep files for a few minutes, and the number stops them mixing old and new ones.
