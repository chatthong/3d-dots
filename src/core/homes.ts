import type { Vec3 } from "./vec.js"

/**
 * The homes a source gives to dots: one per honeycomb cell where the source has something to show.
 * Position is the cell's place on the screen; `r` is the dot radius the light gives there; the 3D
 * point is where that part of the shape sits in the scene, so dots can travel through real space.
 */
export interface Homes {
  count: number
  /** screen place of each home, pixels */
  x: Float32Array
  y: Float32Array
  /** dot radius at rest, pixels */
  r: Float32Array
  /** the 3D point behind each home */
  px: Float32Array
  py: Float32Array
  pz: Float32Array
  /** honeycomb cell of each home (an index into the screen's grid) */
  cell: Int32Array
  /** index into `palette`; 0 means the screen's own ink */
  color: Uint8Array
  /** colours used, as CSS strings; entry 0 is always null (the ink) */
  palette: (string | null)[]
  /** dot spacing in pixels */
  spacing: number
  /** the 3D centre of the shape, for paths that swirl round it */
  center: Vec3
}

export function emptyHomes(spacing: number): Homes {
  return {
    count: 0,
    x: new Float32Array(0),
    y: new Float32Array(0),
    r: new Float32Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    pz: new Float32Array(0),
    cell: new Int32Array(0),
    color: new Uint8Array(0),
    palette: [null],
    spacing,
    center: [0, 0, 0],
  }
}
