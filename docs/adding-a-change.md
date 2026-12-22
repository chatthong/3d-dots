# Adding a change

A change of shape has three settings, each in one place.

## Which dot goes to which home

`src/core/match.ts`, `pair(from, to, rule)`. It returns, for every dot, the point it starts from and
the home it lands on. A new rule orders the two sets of points so that the dots meant to pair sit at
the same rank, then `stretch` makes both lists the same length (that is where spare dots share a home
and where dots split). Keep that last step: it is what guarantees that no dot appears or vanishes.

## The path

`src/core/transition.ts`, in two parts:

- `pathWander(kind, clumpX, clumpY, id, ...)` runs once per dot when the change starts, and writes up
  to three numbers that make that dot's wander its own. All reading of noise and random numbers
  belongs here. Anything shared by a clump (a current, a direction) is read from `clumpX`, `clumpY`,
  so clumps move together; anything a dot does on its own is read from its `id`.
- `pathPoint(kind, p0, p1, e, ..., w0, w1, w2, out)` runs for every dot in the air on every frame.
  Given the dot's old and new 3D homes, its progress `e` (0 at the start, 1 at the end, past 1 a
  little while it overshoots) and its three numbers, it writes where the dot is. Keep it to plain
  arithmetic.

Rules every path keeps:

- At `e = 0` the dot is at `p0`, at `e = 1` at `p1`.
- The wander grows with the length of the trip (`amp`), so a dot whose home does not move stays put.

Add the new name to `PathKind`, to the playground's "Path" list in `playground/shapes.ts`, and to the
paths in `docs/how-it-works.md`.

## The timing

`departure` (when each dot leaves, from smooth noise so neighbours leave together), `localProgress`
(each dot's own 0 to 1 within the change), `ease` (the curve, with the overshoot), and `travelRadius`
(the size along the trip). These are all small pure functions with tests in `test/change.test.ts`.

## Trying it

Run `pnpm dev`, pick the path, and change between shapes. The playground keeps your settings, and
"Save to a file" writes them out. Watch at full speed and also frame by frame: `.work/change.mjs`
style sheets (rendered with `dist/node/raster.js`) show a change at 20 frames a second, which is how a
half-second change is judged.
