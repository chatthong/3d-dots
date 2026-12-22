# How it works

## From a shape to dots

A **source** gives the dots their **homes**. A 3D shape is turned into a source by `shapeSource`, which
does this for every dot of the screen:

1. Rays go from the camera through the dot's honeycomb cell into the scene: one ray, or several spread
   over the cell (`samples`). The sub-sample points come from a finer honeycomb, so every cell holds
   exactly the same number and the cells together cover the screen with no gap and no overlap.
2. Where a ray meets the shape, the cell is a home. The meeting point and the way the surface faces
   there are kept. These two steps are worked out once per camera, viewport and grain, and kept.
3. The light at each meeting is worked out from the scene's lights:
   - **sun**: parallel light from a direction, `strength` is the light a surface facing it squarely gets;
   - **lamp**: light from a point, falling off with the square of the distance; `strength` is the light
     at the scene's centre;
   - **sky**: light from every direction of the sky; parts the shape hides from the sky (inside the
     bucket, under the fins) get less. Worked out with real rays, once per geometry, from one point
     per dot (sky light changes slowly over a surface).

   A second ray toward each sun or lamp finds real shadows: if anything of the shape is in the way,
   that light does not arrive. A light with a `size` gives soft shadows, each ray of a cell aiming at a
   different point of the light.

   A shape that can never shadow itself (a ball, a box, a closed cylinder: `selfShadows: false`) needs
   none of those rays. Whether a ray toward the light is blocked is then known from the way the
   surface faces, exactly, so no shadow ray and no sky ray is sent for it.

   Surfaces are matte (Lambert) with an optional shiny part (GGX, the model most renderers use):
   `albedo`, `specular`, `roughness`.
4. The cell's light is the average over its rays, counting rays that miss the shape as dark when
   `coverage` is on. That average becomes the dot's size through the tone curve.

## The tone curve

The only place a look is chosen. It belongs to the screen and is the same for every shape.

- A dot covers the share of its cell that matches the light: light 0.5, half the cell. So the screen
  gives off the light the scene would.
- `exposure` multiplies the light first, like a camera's exposure.
- Light past 1 keeps growing the dot, past touching, up to `maxSize` (a share of the spacing; 0.5 is
  touching). The brightest parts then merge into solid ink.

## Grain

`across` is how many dots fit across the viewport. Three works; three hundred works. The rays per dot
rise as the grain gets coarser (`samples: "auto"`), so a coarse screen still shows the true average
light of each cell.

## The dot set

The player holds one set of dots. At rest each dot sits on a home. The set has a fixed size that only
grows:

- More dots than homes: spare dots share a home with a neighbour and land on top of each other.
- More homes than dots: a dot splits in place. The two halves sit on exactly the same spot, so nothing
  appears; they then travel to different homes.

No dot ever appears from nothing or vanishes. When the target has no homes at all (a shape out of
view, an empty word, a dark picture), the dots hold where they are until there is somewhere to go.
(`show` is a cut and starts a new set; `change` moves the set you have. Options given as `undefined`
count as unset.)

## A change of shape

`player.change(target, options)` pairs every dot with a home on the target, then moves each dot from
where it is to that home.

- **Which dot goes where** (`match`): `near` gives short trips (the pairing is improved by swapping
  targets between neighbours whenever that shortens both trips); `shape` sends the top of one shape to
  the top of the next whatever their sizes; `mixed` crosses dots over the whole shape; `sweep` goes row
  by row.
- **The path** (`path`): `straight`; `swirl`, round the shapes' upright axis through real 3D space;
  `burst`, out from the centre then gathered in; `drift`, clumps riding their own currents, as in the
  reference film; `smear`, a wipe: dots leave in order along `direction`, so the first are landing
  while the last are still at rest and the shape smears across into the next (a high `stagger`, 0.7
  or more, makes the smear longer). A dot with nowhere to go does not wander: the wander grows with
  the length of the trip.
- **The timing**: `seconds`; `stagger` spreads departures so clumps leave at different moments (the
  departure time comes from smooth noise, so neighbours leave together); `settle` is a small overshoot
  that gives the snap into place.
- **Size in flight**: a dot grows to `travelSize` as it leaves and takes its lit size as it lands, so
  travelling dots stay large and bright.

Dots travel in 3D and are projected through the camera, so a swirl passes in front of and behind the
shape. They still leave from exactly their old screen place and land on exactly their new one.

A change started while another is under way starts from wherever the dots are in flight.

When the target is moving (a shape on a turntable, a playing clip) or its layout changes mid-flight (a
new camera), each dot follows its home by its honeycomb cell, or goes to the nearest home if that cell
is gone. A new viewport size or a new screen lands a change at once, since its pixel places belong to
the old layout.

## Movement is not a change of shape

Two different things, never to be mixed:

- **Movement**: the object itself moves in the scene. Give `moving((t) => shape)` a function of time;
  each frame says how the object stands now, rays are sent at it afresh and it is lit afresh. No dots
  are paired and nothing breaks apart. A light can move the same way (`orbit`).
- **A change of shape** (`change`): one thing's dots fly through space and become another thing.

A shape that only changes now and then (a chart that ticks five times a second) gives `moment`: a
value that changes when the shape does. Rays are then sent again only at those moments, not on every
frame.

## A display

For a picture that is a display (letters, bars, a chart), three things keep it as crisp as one:

- `dotScreen({ grid: "square", samples: 1, coverage: false })` lines the dots up in rows and columns,
  one ray through the middle of each, with hard edges. Upright bars and letters keep straight sides.
- `dot: "square"` on the stage draws each dot as a square of the same area, on whole screen pixels: a
  full square of whole pixels, and round it a rim one pixel wide at the strength that makes up the rest
  of the area. A square under one pixel across is one screen pixel at the share it covers. So a faint
  grid is even and a pool of light fades smoothly, in any browser. For this to hold, size the canvas so
  that each display pixel is a whole number of screen pixels; at 4.7 screen pixels to a display pixel
  no drawing can be even.
- A lit pixel gives off its own light (`emission`), so it always reads at full strength. Flat marks are
  `painted` on a panel; bars are `block`s standing off it. A lamp held close over the panel then shows
  as real light on the faint unlit grid, and each bar throws a real shadow.

## What is kept, and what is worked out each frame

| Work | When it is done |
| --- | --- |
| Rays from the camera (which cells are homes, where, facing which way) | Once per shape, camera, viewport and grain. A shape object keeps it, so showing the same shape again costs nothing. `prepare` does it ahead of time. |
| Sky light | Once per geometry. |
| Light and shadow rays | Only on a frame where a light has moved. |
| Pairing dots with homes, each dot's wander | Once, when a change starts. |
| Each dot's place and size in flight | Every frame of a change, only for dots in the air: a dot that has not left or has landed is copied, not computed. |
| Drawing | Only on a frame where something moved. At rest the stage draws once and stops. |

The code that runs for every ray (the meeting of a ray with each shape, the bounds check) makes no
garbage: no arrays or functions are created per ray.

## Frames and outputs

The player is pure: `player.frame(t)` gives every dot's place, size and colour at time `t`. Every
output draws that same frame: the canvas stage, the PNG writer, the video writer. So a film written
frame by frame is the same as the one played live.
