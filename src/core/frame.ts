/**
 * One drawable frame: every dot's place, size and colour. This is all an output ever sees, so any
 * output (a canvas, a still picture, a video file) draws the same thing.
 */
export interface Frame {
  count: number
  x: Float32Array
  y: Float32Array
  r: Float32Array
  /** index into `palette`; 0 is the screen's ink */
  color: Uint8Array
  palette: (string | null)[]
  width: number
  height: number
}

export function frameFromHomes(
  h: { count: number; x: Float32Array; y: Float32Array; r: Float32Array; color: Uint8Array; palette: (string | null)[] },
  width: number,
  height: number,
): Frame {
  return { count: h.count, x: h.x, y: h.y, r: h.r, color: h.color, palette: h.palette, width, height }
}
