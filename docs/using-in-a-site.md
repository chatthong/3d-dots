# Using it in a site

## Plain canvas

```ts
import { createScene, dotScreen, ball } from "3d-dots"
import { play, whenNear } from "3d-dots/canvas"

const canvas = document.querySelector<HTMLCanvasElement>("#hero")!
whenNear(canvas, () => {
  const stage = play(createScene(), dotScreen({ across: 40 }), canvas, {
    theme: { ink: "oklch(1 0 0)", paper: "oklch(0 0 0)" },
  })
  stage.show(ball())
})
```

Size the canvas with CSS; the stage follows its size and the device's pixel density.

The rules for a live picture are built in:

- at rest, with nothing moving, it draws one frame and stops: no frames, no processor or graphics
  time. It starts again by itself for a change of shape, a light carried round, a turning shape or a
  playing clip, and stops again when they end;
- it runs only while it is on screen and the tab is visible, and its clock counts running time only;
- under reduced motion (the visitor's system setting, or `reducedMotion: true`) it holds one still
  frame, and a change of shape jumps straight to the new shape;
- `whenNear` sets it up only when it comes near the screen (200 px by default), not on page load.

`transparent: true` leaves the canvas clear so the page shows behind the dots. Colours are OKLCH.

## React

```tsx
import { DotStage } from "3d-dots/react"
import { ball, bucket, createScene } from "3d-dots"

const scene = createScene()

export function Hero({ open }: { open: boolean }) {
  return (
    <DotStage
      shape={open ? bucket() : ball()}
      scene={scene}
      screen={{ across: 40 }}
      change={{ path: "drift", seconds: 0.6 }}
      style={{ width: "100%", aspectRatio: "1" }}
      label="A ball drawn in dots"
    />
  )
}
```

Create shapes once (outside the render, or with `useMemo`): a new shape object on every render would
count as a change of shape each time.

## A design system

To give a design system its dot ball, take the library as a dependency and wrap `DotStage` in the
design system's own component, with its colours passed from the design system's tokens as `theme`. The
library itself has no colours of its own beyond white on black and black on white.

## Cost

Everything is worked out on the processor; the canvas only fills circles. Measured on an Apple M1 Pro
in Node, at 600 by 600 pixels, with a lamp carried round the shape and a sky light:

| Grain (dots across) | Dots | Frame at rest, light moving | Frame during a change | Starting a change, shape prepared | Starting a change, shape new |
| --- | --- | --- | --- | --- | --- |
| 48 | about 850 | 0.4 to 0.6 ms | about 1 ms | 4 to 5 ms | 13 to 25 ms |
| 120 | about 5,000 | 0.9 to 1.7 ms | 2 to 3 ms | 9 to 11 ms | 32 to 46 ms |
| 300 | about 31,000 | 1.9 to 3 ms | 4 to 6 ms | 34 to 38 ms | 79 to 92 ms |

The ranges cover two pairs of shapes (ball to rocket, bucket to ring) over two runs; `pnpm build &&
pnpm bench` measures them again. Drawing the dots on the canvas comes on top and is the browser's
work; it was not measured here.

A frame at 60 a second has 16.7 ms, so every grain leaves most of the frame free. With no light
moving and no change under way, the cost is nothing: the stage has stopped.

On the wire, a ball on a canvas is 14.6 kB gzipped (43.1 kB minified); with the bucket, the rocket and
changes of shape, 17.2 kB. Only what a page imports is shipped.

To keep it smooth:

- **Make shapes once and keep them.** A shape object keeps the rays sent for it. `ball()` called again
  on every change makes a new object and sends the rays again.
- **Prepare the next shape.** `stage.prepare(shape)` sends a shape's rays ahead of time (while the page
  is idle, or while the current shape rests), so the change to it starts in a few milliseconds.
- **Leave the pixel density alone.** It follows the device up to 2. Round dots gain little beyond
  that, and a canvas at density 3 has more than twice the pixels to fill.
- **Moving the light is cheap; turning the shape is not.** A light carried round re-lights the dots.
  A shape on a turntable (`spin`) sends its rays again on every frame.
- **`maxFps`** caps the frame rate (30 halves the work of a slow light). **`continuous: true`** keeps
  the stage drawing every frame, for when you move things yourself in `onFrame`.
- After changing a scene object in place, call `stage.setScene(scene)` or `stage.redraw()`: a stopped
  stage does not look for changes.
