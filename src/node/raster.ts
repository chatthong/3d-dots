import type { Frame } from "../core/frame.js"
import { linearToSrgb8, oklchToLinearSrgb, parseOklch, WHITE_ON_BLACK, type Theme } from "../core/color.js"

/**
 * The share of the pixel square [px, px + 1] x [py, py + 1] that a circle covers. Pixels wholly inside
 * or outside are answered at once; a pixel on the edge is integrated across its width (the circle's
 * height over each of 8 columns), so even a dot smaller than a pixel keeps its true area wherever it
 * falls on the pixel grid.
 */
export function pixelCoverage(px: number, py: number, cx: number, cy: number, r: number): number {
  const nx = Math.max(px - cx, 0, cx - (px + 1))
  const ny = Math.max(py - cy, 0, cy - (py + 1))
  const r2 = r * r
  if (nx * nx + ny * ny >= r2) return 0
  const fx = Math.max(Math.abs(px - cx), Math.abs(px + 1 - cx))
  const fy = Math.max(Math.abs(py - cy), Math.abs(py + 1 - cy))
  if (fx * fx + fy * fy <= r2) return 1
  const a = Math.max(px, cx - r), b = Math.min(px + 1, cx + r)
  if (b <= a) return 0
  const N = 8
  const step = (b - a) / N
  let sum = 0
  for (let k = 0; k < N; k++) {
    const x = a + (k + 0.5) * step - cx
    const h = Math.sqrt(Math.max(0, r2 - x * x))
    sum += Math.max(0, Math.min(py + 1, cy + h) - Math.max(py, cy - h))
  }
  return Math.min(1, sum * step)
}

/**
 * Draw a frame into pixels with no browser: each dot is a filled circle, each pixel covered by the
 * share of it the circle really covers. Colours mix in linear light, as they do on a screen.
 */
export function rasterize(
  frame: Frame,
  theme: Theme = WHITE_ON_BLACK,
  pixelRatio = 1,
  /** A taller picture than the frame, for a caption band under it. Default: the frame's own height. */
  canvasHeight = frame.height,
  /** "square" draws each dot as a square of the same area, for the pixels of a display. */
  shape: "round" | "square" = "round",
): { width: number; height: number; rgb: Uint8Array } {
  const W = Math.round(frame.width * pixelRatio)
  const H = Math.round(Math.max(canvasHeight, frame.height) * pixelRatio)
  const paper = oklchToLinearSrgb(parseOklch(theme.paper))
  const cover = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) {
    cover[3 * i] = paper[0]
    cover[3 * i + 1] = paper[1]
    cover[3 * i + 2] = paper[2]
  }
  const inks = frame.palette.map((c) => oklchToLinearSrgb(parseOklch(c ?? theme.ink)))
  for (let d = 0; d < frame.count; d++) {
    const r = frame.r[d] * pixelRatio
    if (r <= 0) continue
    const cx = frame.x[d] * pixelRatio, cy = frame.y[d] * pixelRatio
    const ink = inks[frame.color[d]] ?? inks[0]
    // a square dot has the same area as the round one: half its side is r * sqrt(pi) / 2
    const half = shape === "square" ? (r * Math.sqrt(Math.PI)) / 2 : r
    const x0 = Math.max(0, Math.floor(cx - half)), x1 = Math.min(W - 1, Math.floor(cx + half))
    const y0 = Math.max(0, Math.floor(cy - half)), y1 = Math.min(H - 1, Math.floor(cy + half))
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        // the share of this pixel the dot covers: for a square, the overlap of two rectangles
        const a =
          shape === "square"
            ? Math.max(0, Math.min(x + 1, cx + half) - Math.max(x, cx - half)) * Math.max(0, Math.min(y + 1, cy + half) - Math.max(y, cy - half))
            : pixelCoverage(x, y, cx, cy, r)
        if (a <= 0) continue
        const i = 3 * (y * W + x)
        cover[i] += (ink[0] - cover[i]) * a
        cover[i + 1] += (ink[1] - cover[i + 1]) * a
        cover[i + 2] += (ink[2] - cover[i + 2]) * a
      }
    }
  }
  const rgb = new Uint8Array(W * H * 3)
  for (let i = 0; i < rgb.length; i++) rgb[i] = linearToSrgb8(cover[i])
  return { width: W, height: H, rgb }
}
