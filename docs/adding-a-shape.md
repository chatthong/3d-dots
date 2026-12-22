# Adding a shape

There are four ways, from least to most work.

## Combine the shapes that exist

Most new shapes are a mix of the ones there: `sphere`, `box`, `cylinder` (which may taper, and may be
open at either end), `cone`, `torus`, and `prism` (any convex outline pushed out to a thickness).
`place` moves, turns and sizes; `combine` joins; `paint` gives a material.

```ts
import { combine, cylinder, place, sphere } from "3d-dots"

const snowman = combine(
  place(sphere({ radius: 0.7 }), { position: [0, -0.5, 0] }),
  place(sphere({ radius: 0.45 }), { position: [0, 0.55, 0] }),
  place(cylinder({ radius: 0.25, height: 0.4 }), { position: [0, 1.15, 0] }),
)
```

The ready shapes in `src/core/shapes/library.ts` are built exactly this way, about 2 units across, so
they change into each other without a jump in size. Keep new ready shapes to that size.

Three more pieces for building:

- `block(min, max)` is a box given by two corners, placed directly. Use it for many upright bars: it
  needs no `place` round each one. More than a dozen shapes in one `combine` are sorted into a tree, so
  a ray only tries the few along its way.
- `painted(shape, (x, y, z) => material)` changes what a surface does with light from place to place:
  lettering on a panel, a line across it.
- `moving((t) => shape)` is a shape that moves: build it from the same pieces, with `t` turning and
  shifting the parts. A material's `emission` is light the surface gives off by itself.

## Load a model file

An STL file from any 3D tool, or from an AI model generator, becomes a shape with `stl(bytes, options)`.
Its corners are joined and the facing directions averaged (smooth shading), edges sharper than
`smooth` degrees stay sharp, and it is centred and sized to 2 units. Set `up` to the file's up axis:
`"z"` for most STL files and for Blender's STL export, `"y"` otherwise.

```ts
const dog = place(stl(await (await fetch("/dog.stl")).arrayBuffer(), { up: "z" }), { rotation: [0, -1.2, 0] })
```

In the playground: "Source", then "3D model (.stl)".

An STL file holds one still pose. A dog sitting down is two files and a change of shape between them.

## A word or a drawing as a solid

Any mask (a grid of cover, 0 to 1) can be pushed into a lit 3D solid with `relief(mask, options)`:
`depth` is its thickness and `round` how far in from the edge the surface rolls over.

- `dotTextMask(text)` spells text in the 5 by 7 dot font (no browser needed).
- `strokeMask(strokes, { width, height, lineWidth })` draws lines (no browser needed).
- `textMask(text, { font })` uses any font the page has (browser).
- `pathMask(svgPath, { width, height })` fills or strokes an SVG path (browser).

## Write a new primitive

A shape is anything that answers one question: where does this ray first meet the surface, and which
way does the surface face there.

```ts
interface Shape {
  kind: string
  bounds: { min: Vec3; max: Vec3 }
  intersect(ray: Ray, tMin: number, tMax: number, hit: Hit): boolean
}
```

Fill `hit.t`, a unit normal facing the ray (`faceForward` does it), and `hit.material`. The ray's
direction need not be unit length. Add a test in `test/shapes.test.ts` that a ray meets it where the
maths says it should. Nothing else changes: light, shadows, the dot screen and every change of shape
work at once.

Two things keep a primitive quick:

- `intersect` runs for every ray, many thousands of times a frame. Create nothing in it: no arrays, no
  objects, no inner functions. Use plain numbers.
- If the shape is a solid that bulges everywhere, so it can never shadow itself, set
  `selfShadows: false`. The renderer then sends no shadow rays and no sky rays for it. Leave it unset
  for anything with a hollow, a hole or separate parts.

## A flat source

Not every source is 3D. `pictureSource` (a picture), `clipSource` (a converted video) and `dotText` /
`pointsSource` (loose dots at their own places) give homes directly. Their dots sit on the plane facing
the camera through the scene's centre, so they still travel in 3D to and from any shape. A new flat
source implements `Source.homes(context, time)`.
