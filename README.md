<h1 align="center">3d-dots</h1>

<p align="center">
  <b>Real 3D shapes, shown as dots.</b><br />
  One shape becomes another by moving the dots. Nothing fades in, nothing fades out.
</p>

<p align="center">
  <img src="docs/images/hero.gif" alt="A ball of dots becomes a bucket, then a rocket, then a ring, then the word 3D-DOTS, then a ball again, each time by the same dots flying to their new places, while a lamp is carried round" width="720" />
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-blue" />
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-brightgreen" />
  <img alt="A ball on a canvas is 14.6 kB gzipped" src="https://img.shields.io/badge/a%20ball%20on%20a%20canvas-14.6%20kB%20gzipped-brightgreen" />
  <img alt="No graphics card needed" src="https://img.shields.io/badge/graphics%20card-not%20needed-lightgrey" />
</p>

<p align="center">
  <a href="#the-idea">The idea</a> ·
  <a href="#see-it">See it</a> ·
  <a href="#the-tool">The tool</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#docs">Docs</a> ·
  <a href="#honest-limits">Honest limits</a>
</p>

## The idea

- **A shape is a real 3D object** in a real 3D scene, lit by real lights you place where you want,
  as in 3D software.
- **The dots are only the screen** the scene is shown on. A dot's size is how much light falls on
  that part of the shape.
- **A change of shape is the same dots** leaving their places on one shape, traveling, and landing
  in their places on the next.
- **Light on the page.** It stops when nothing moves, runs only while on screen, and holds still
  for people who ask for less motion.

Two jobs, kept apart everywhere: a dot's **position** carries the shape and the change of shape; a
dot's **size** carries the light.

## See it

### Ready shapes

Five of the shapes that come with it, each a real solid under one lamp. Join them into new ones, or
bring your own model.

![A ball, a cube, a ring, a bucket and a rocket, each made of dots and lit from the upper left](docs/images/shapes.png)

### Size is light

Nothing in this picture moves except one lamp. No dot leaves its place; each one swells and shrinks
with the light that reaches it. The shadow inside the bucket and under the rocket's fins is a real
shadow, found with real rays.

<p align="center">
  <img src="docs/images/light.gif" alt="A bucket, a ring and a rocket made of dots stand still while a lamp is carried round them; the dots change size with the light and never move" width="720" />
</p>

### A change moves the dots

A ball becoming a bucket, every twelfth of a second. Every dot of the ball is still there in the
bucket. Spare dots share a place; when more places are needed, a dot splits where it stands. Five
paths come with it (`drift`, `swirl`, `burst`, `smear`, `straight`), and a new one is one small
function.

![Eight frames of a ball changing into a bucket by moving its dots](docs/images/ball-to-bucket.png)

### Any grain

The grain is a setting, not a quality level. The same ball from 3 dots across to 300:

![One ball at grains of 3, 6, 12, 24, 48, 120 and 300 dots across](docs/images/grains.png)

### A video, as dots

Any video can be the source. One command turns it into a clip: no dot moves, and each one swells and
shrinks with the light in the picture. These three are a few seconds each of a flower opening, a
cabin with a fire, and a train window.

<p align="center">
  <img src="docs/images/clip-lilac.gif" alt="A lilac opening over its leaves, shown as white dots of changing size on black" width="800" /><br />
  A flower opening
</p>

<p align="center">
  <img src="docs/images/clip-cabin.gif" alt="A cabin room with a fire and strings of lamps, shown as white dots of changing size on black" width="800" /><br />
  A cabin with a fire
</p>

<p align="center">
  <img src="docs/images/clip-train.gif" alt="A train carriage with the view passing its window, shown as white dots of changing size on black" width="800" /><br />
  A train window
</p>

```bash
node dist/node/cli.js convert flower.mov --out flower.dotclip --video flower-dots.mp4 --across 130
```

### A video becomes a shape

A clip is one more source of dots, so it changes to and from a 3D shape like anything else: the
flower's dots fly off and land as a rocket, the rocket's as the cabin, the cabin's as a ring.

<p align="center">
  <img src="docs/images/video-to-shape.gif" alt="The lilac in dots breaks up and its dots land as a rocket; the rocket becomes the cabin room, the room a ring, the ring the train carriage, and the carriage a ball" width="600" />
</p>

```json
{ "steps": [
  { "to": { "clip": "flower.dotclip" }, "hold": 2.6 },
  { "to": "rocket", "change": { "path": "drift" }, "hold": 1.2 },
  { "to": { "clip": "cabin.dotclip" }, "change": { "path": "swirl" }, "hold": 2.6 },
  { "to": "ring", "change": { "path": "burst" }, "hold": 1.2 }
] }
```

## The tool

The playground is where a scene is put together: bring your own model, picture or video, pick a
shape, drag the light on the picture, set the grain and the camera, choose how the dots travel, and
record the film.

<p align="center">
  <img src="docs/images/tool-shapes.png" alt="The playground: a rocket made of white dots lit from the upper left, on a stage; on the right a panel that begins with Source (3D model, Picture, Video to dots) and Shape" width="860" />
</p>

- **Your own things first.** A 3D model (STL), a picture or a video goes in at the top of the panel
  and joins the ready shapes.
- **Drag the light.** Inside the circle the lamp is in front of the shape; outside, it goes round
  behind.
- **Every setting has a control**: the light, the dot screen, the camera, and how a change of shape
  travels.
- **Export**, at the top of the page, records the film to a video file and saves the settings.

## Quick start

```bash
git clone https://github.com/chatthong/3d-dots.git
cd 3d-dots
pnpm install
pnpm dev
```

Then open `http://localhost:2200`: the playground, where you place the light, pick shapes, set the
grain, run changes, load an STL model, a picture or a video, and play and record a film.

## Use it

3d-dots is not on npm yet. To use it in another project today, build it (`pnpm build`) and add this
folder as a dependency.

### In a page

```ts
import { createScene, dotScreen, ball, bucket, rocket } from "3d-dots"
import { play } from "3d-dots/canvas"

const scene = createScene({
  camera: { position: [0, 0.9, 6] },
  lights: [
    { kind: "lamp", position: [-3.2, 2.4, 3], strength: 1, orbit: { axis: [0, 0, 1], period: 3 } },
    { kind: "sky", strength: 0.1 },
  ],
})
const stage = play(scene, dotScreen({ across: 48 }), document.querySelector("canvas")!)

stage.show(ball())
await stage.change(bucket(), { path: "drift", seconds: 0.6 })
await stage.change(rocket(), { path: "swirl", seconds: 0.7 })
```

The stage looks after itself. At rest, with nothing moving, it draws once and stops. It runs only
while it is on screen and the tab is visible, holds one still frame under reduced motion, and
`whenNear` sets it up only when it comes near the screen.

### In React

```tsx
import { DotStage } from "3d-dots/react"
import { ball } from "3d-dots"

<DotStage shape={ball()} screen={{ across: 40 }} change={{ path: "drift" }} />
```

Changing the `shape` prop moves the dots to the new shape.

### Your own shape

Join the shapes that exist, or load an STL file from any 3D tool:

```ts
import { combine, cylinder, place, sphere, stl } from "3d-dots"

const snowman = combine(
  place(sphere({ radius: 0.7 }), { position: [0, -0.5, 0] }),
  place(sphere({ radius: 0.45 }), { position: [0, 0.55, 0] }),
  place(cylinder({ radius: 0.25, height: 0.4 }), { position: [0, 1.15, 0] }),
)

const dog = stl(await (await fetch("/dog.stl")).arrayBuffer(), { up: "z" })
```

### As a film

Shapes on a timeline with captions, written to a video file frame by frame. The picture at the top
of this page is one of these.

```ts
import { timeline, ball, bucket, rocket, dotText, createScene, dotScreen } from "3d-dots"
import { writeFilm } from "3d-dots/node"

const film = timeline([
  { to: ball(), caption: "A ball, lit by a real lamp.", hold: 2.5 },
  { to: bucket(), change: { path: "drift", seconds: 0.6 }, caption: "The same dots become a bucket.", hold: 2 },
  { to: rocket(), change: { path: "swirl", seconds: 0.7 }, caption: "Then a rocket.", hold: 2 },
  { to: dotText("3D-DOTS"), change: { path: "burst" }, caption: "Then a word.", hold: 1.5 },
])

await writeFilm("film.mp4", film, createScene(), dotScreen({ across: 48 }), { width: 720, height: 900, fps: 30 })
```

### From the command line

```bash
pnpm build
node dist/node/cli.js still bucket --across 48 --out bucket.png
node dist/node/cli.js film examples/ball-bucket-rocket.json --out film.mp4
node dist/node/cli.js convert render.mp4 --out render.dotclip --video render-dots.mp4 --across 60
```

`film` and `convert` need ffmpeg installed. `convert` makes a gray clip that plays inside the 3D
engine and changes to and from 3D shapes: a scene rendered in Blender, for example.

## Small, and idle when it can be

Everything is worked out on the processor; the canvas only fills circles. Measured on an Apple M1
Pro in Node, at 600 by 600 pixels, with a lamp carried round the shape and a sky light:

| Grain (dots across) | Dots | Frame at rest, light moving | Frame during a change |
| --- | --- | --- | --- |
| 48 | about 850 | 0.4 to 0.6 ms | about 1 ms |
| 120 | about 5,000 | 0.9 to 1.7 ms | 2 to 3 ms |
| 300 | about 31,000 | 1.9 to 3 ms | 4 to 6 ms |

A frame at 60 a second has 16.7 ms. With no light moving and no change under way the cost is
nothing: the stage has stopped. On the wire, a ball on a canvas is 14.6 kB gzipped; with the bucket,
the rocket and changes of shape, 17.2 kB. The full table, and how to measure it again, is in
[Using it in a site](docs/using-in-a-site.md).

## What is in it

| Part | Where | Job |
| --- | --- | --- |
| Scene | `src/core/scene.ts` | The camera and the lights. Plain data. |
| Shapes | `src/core/shapes/` | Real 3D objects: ball, cube, ring, bucket, rocket, cone, any mix of them, STL model files, words and drawings pushed into relief. |
| Light | `src/core/light.ts`, `src/core/render.ts` | Sun, lamp and sky lights; real shadows; matte and shiny surfaces; surfaces that give off their own light. |
| Dot screen | `src/core/screen.ts` | The honeycomb or the square grid, its grain, and the one tone curve. |
| Flat sources | `src/core/picture.ts`, `clip.ts`, `points.ts` | Pictures, converted video clips, words in loose dots. |
| Dot set and changes | `src/core/match.ts`, `transition.ts`, `player.ts` | Which dot goes where, the path, the timing. |
| Timeline | `src/core/timeline.ts` | Several shapes in order, with captions. |
| Outputs | `src/canvas/`, `src/node/` | A live canvas; a PNG; an MP4 or WebM through ffmpeg. |
| React | `src/react/` | `<DotStage>`. |
| Playground | `playground/` | The app (React, Tailwind and shadcn). |

The core depends on nothing: no DOM, no Node, no packages. Browser code, Node code and React each
live in their own folder and are imported only when used.

## Docs

| Page | What it covers |
| --- | --- |
| [How it works](docs/how-it-works.md) | From rays to dots, and how the dots travel. |
| [Using it in a site](docs/using-in-a-site.md) | The canvas, React, a design system, and what it costs. |
| [Adding a shape](docs/adding-a-shape.md) | A new 3D shape. |
| [Adding a change](docs/adding-a-change.md) | A new path for the dots to travel. |
| [Films](docs/films.md) | Timelines, captions, the film file and video output. |
| [The converter](docs/converter.md) | A video as a gray clip inside the 3D engine. |
| [Honest limits](docs/honest-limits.md) | What it does not do. |

## Honest limits

Said plainly, because a README that only shows the good frames is half a README:

- **No models come with it** beyond the six ready shapes. Bring an STL file.
- **An STL file is one still pose**, with no colors. A walking figure would need a pose per step.
- **A change into a turning shape can hop at its edge**, by up to two dot spacings. A still target
  has no hops.
- **A converted video is flat and gray.** A clip's dots sit on the screen plane; it has no depth and
  no color of its own.
- **Video output and the command line converter need ffmpeg.** Everything else needs nothing.

The whole list is in [Honest limits](docs/honest-limits.md).

## A video in its own colors

Turning a video into code that plays as pixels, dots or ASCII was once part of this project. It is
now its own: [aesthetic-video](https://github.com/chatthong/aesthetic-video). The two share no code.

## Working on it

```bash
pnpm test         # the math, the player, the browser stage, the playground
pnpm typecheck
pnpm build        # the library into dist/
pnpm bench        # time per frame, after a build
pnpm size         # bytes shipped
```

## License

[MIT](LICENSE)
