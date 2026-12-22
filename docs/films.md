# Films

A film is several shapes on a timeline, each with a caption, saved as a video.

## In code

```ts
import { timeline, ball, bucket, rocket, dotText, createScene, dotScreen } from "3d-dots"
import { writeFilm } from "3d-dots/node"

const tl = timeline([
  { to: ball(), caption: "A ball, lit by a real lamp.", hold: 2.5 },
  { to: bucket(), change: { path: "drift", seconds: 0.6 }, caption: "The same dots become a bucket.", hold: 2 },
  { to: rocket(), change: { path: "swirl", seconds: 0.7 }, caption: "Then a rocket.", hold: 2 },
  { to: dotText("3D-DOTS"), change: { path: "burst" }, caption: "Then a word.", hold: 1.5 },
])

await writeFilm("film.mp4", tl, createScene(), dotScreen({ across: 48 }), { width: 720, height: 900, fps: 30 })
```

Each step changes to its shape by moving the dots (the first step cuts in, since there are no dots
yet), then holds for `hold` seconds. `cut: true` cuts instead of moving. `lights` changes the scene's
lights from that step on.

Captions are read word by word over the first two thirds of the step: words already read are full ink,
words still to come are dim, as in the reference films. They sit in a band under the picture
(`captionBand`, a share of the height, default 0.2).

The film is written frame by frame, exactly: every frame is worked out at its own time, so the video
is the same however long each frame takes to draw. No graphics card is used. The example film (12.5
seconds at 720 by 900, 30 frames a second) took 3.2 seconds to write on an Apple M1 Pro.

## The film file

The command line reads the same thing from JSON:

```bash
node dist/node/cli.js film examples/ball-bucket-rocket.json --out film.mp4
```

```json
{
  "size": [720, 900],
  "fps": 30,
  "theme": "white-on-black",
  "screen": { "across": 48 },
  "camera": { "position": [0, 0.9, 6] },
  "lights": [
    { "kind": "lamp", "position": [-3.6, 0.6, 1.0], "strength": 1.2, "orbit": { "axis": [0, 0.2, 1], "period": 4 } },
    { "kind": "sky", "strength": 0.1 }
  ],
  "steps": [
    { "to": "ball", "caption": "A ball.", "hold": 2 },
    { "to": { "stl": "dog.stl", "up": "z" }, "change": { "path": "drift" }, "caption": "A dog.", "hold": 2 },
    { "to": { "text": "HELLO" }, "change": { "path": "burst" }, "hold": 1.5 },
    { "to": { "relief": "HI" }, "change": { "path": "swirl" }, "hold": 1.5 },
    { "to": { "clip": "render.dotclip" }, "change": { "path": "straight" }, "hold": 4 }
  ]
}
```

Shapes: `"ball"`, `"cube"`, `"ring"`, `"bucket"`, `"rocket"`, `"spike"`; `{ "stl": path }`;
`{ "text": "..." }` (loose dots); `{ "relief": "..." }` (the word as a lit solid); `{ "clip": path }` (a
converted video). Paths are relative to the film file. A `.webm` output name writes VP9 instead of
H.264.

## In the browser

The playground's "Film" section plays a timeline live with captions, and "Record to a file", under
Export at the top of the page, saves it as WebM in real time (`recordCanvas` in `3d-dots/canvas`).
