import { dotTextCells } from "./font.js"
import type { Picture } from "./picture.js"

/**
 * A mask: a flat drawing as a grid of cover, 0 (empty) to 1 (filled). A mask can be shown flat
 * (as a picture) or pushed into a real 3D relief and lit like any other shape.
 */
export interface Mask extends Picture {
  data: Float32Array
  channels: 1
}

export function createMask(width: number, height: number): Mask {
  return { width, height, data: new Float32Array(width * height), channels: 1 }
}

/** A text in the 5 by 7 dot font as a mask, `cell` pixels per font dot, with a margin of one dot. */
export function dotTextMask(text: string, cell = 8): Mask {
  const { cells, columns, rows } = dotTextCells(text)
  const m = createMask((columns + 2) * cell, (rows + 2) * cell)
  for (const [c, r] of cells) {
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) m.data[((r + 1) * cell + y) * m.width + (c + 1) * cell + x] = 1
    }
  }
  return m
}

/**
 * Draw lines into a mask: each stroke is a list of [x, y] points in mask pixels, drawn with round ends
 * and a smooth edge. This is how a drawing is made in code, with no browser.
 */
export function strokeMask(strokes: [number, number][][], opts: { width: number; height: number; lineWidth?: number }): Mask {
  const m = createMask(opts.width, opts.height)
  const half = (opts.lineWidth ?? 8) / 2
  for (const s of strokes) {
    for (let i = 0; i < Math.max(1, s.length - 1); i++) {
      const [ax, ay] = s[i]
      const [bx, by] = s[Math.min(i + 1, s.length - 1)]
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half - 1))
      const x1 = Math.min(m.width - 1, Math.ceil(Math.max(ax, bx) + half + 1))
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - half - 1))
      const y1 = Math.min(m.height - 1, Math.ceil(Math.max(ay, by) + half + 1))
      const dx = bx - ax, dy = by - ay
      const ll = dx * dx + dy * dy
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5
          const t = ll > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / ll)) : 0
          const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
          const cover = Math.max(0, Math.min(1, half + 0.5 - d))
          const i = y * m.width + x
          if (cover > m.data[i]) m.data[i] = cover
        }
      }
    }
  }
  return m
}

/**
 * Exact Euclidean distance, in pixels, from each pixel to the nearest pixel where `inside(i)` is false
 * (Felzenszwalb and Huttenlocher). Pixels outside get 0.
 */
export function distanceInside(width: number, height: number, inside: (i: number) => boolean): Float32Array {
  const INF = 1e20
  const f = new Float64Array(width * height)
  for (let i = 0; i < f.length; i++) f[i] = inside(i) ? INF : 0
  const n = Math.max(width, height)
  const v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n), g = new Float64Array(n)
  const pass = (get: (k: number) => number, set: (k: number, val: number) => void, len: number) => {
    for (let q = 0; q < len; q++) g[q] = get(q)
    let k = 0
    v[0] = 0
    z[0] = -INF
    z[1] = INF
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      while (s <= z[k]) {
        k--
        s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      }
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++
      d[q] = (q - v[k]) * (q - v[k]) + g[v[k]]
    }
    for (let q = 0; q < len; q++) set(q, d[q])
  }
  for (let x = 0; x < width; x++) pass((y) => f[y * width + x], (y, val) => (f[y * width + x] = val), height)
  for (let y = 0; y < height; y++) pass((x) => f[y * width + x], (x, val) => (f[y * width + x] = val), width)
  const out = new Float32Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(f[i])
  return out
}
