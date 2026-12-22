import { cameraBasis, unprojectToTargetPlane } from "./camera.js"
import type { Homes } from "./homes.js"
import { srgb8ToLinear } from "./color.js"
import { cameraKey } from "./scene.js"
import type { RenderContext, Source } from "./source.js"

/**
 * A picture: a grid of brightness. One channel (grey) or four (RGBA, as a canvas gives). 8-bit values
 * are sRGB, as pictures and video are stored; they are turned into linear light before use, so a dot's
 * area matches the light the picture really shows.
 */
export interface Picture {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray | Float32Array
  /** 1 for grey, 4 for RGBA. Default: worked out from the data length. */
  channels?: 1 | 4
}

export interface PictureOptions {
  /** How much of the viewport the picture fills, 0 to 1, keeping its shape. Default 1. */
  size?: number
  /** Where its centre sits, as a share of the viewport (0.5, 0.5 is the middle). */
  center?: [number, number]
  /** Cells darker than this (0 to 1, linear) are not homes: the dots go only where the picture has light. Default 0.01. */
  threshold?: number
  /** Swap light and dark, for a dark drawing on white paper. */
  invert?: boolean
  /** A colour for these dots (OKLCH). Unset uses the screen's ink. */
  color?: string
}

const channelsOf = (p: Picture) => p.channels ?? (p.data.length >= p.width * p.height * 4 ? 4 : 1)

/** The linear light of a picture at a point given in picture pixels, smoothly between pixels. */
function sample(p: Picture, lin: Float32Array, x: number, y: number): number {
  // outside the picture's own area there is no light; inside, an edge pixel holds its value to the edge
  if (x < -0.5 || y < -0.5 || x > p.width - 0.5 || y > p.height - 0.5) return 0
  x = Math.min(Math.max(x, 0), p.width - 1)
  y = Math.min(Math.max(y, 0), p.height - 1)
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const x1 = Math.min(p.width - 1, x0 + 1), y1 = Math.min(p.height - 1, y0 + 1)
  const fx = x - x0, fy = y - y0
  const a = lin[y0 * p.width + x0], b = lin[y0 * p.width + x1]
  const c = lin[y1 * p.width + x0], d = lin[y1 * p.width + x1]
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/** The picture as linear light, one number per pixel. */
export function linearLight(p: Picture): Float32Array {
  const n = p.width * p.height
  const ch = channelsOf(p)
  const out = new Float32Array(n)
  const isFloat = p.data instanceof Float32Array
  const lut = isFloat ? null : Float32Array.from({ length: 256 }, (_, i) => srgb8ToLinear(i))
  for (let i = 0; i < n; i++) {
    if (ch === 1) out[i] = isFloat ? p.data[i] : lut![p.data[i]]
    else {
      const r = p.data[i * 4], g = p.data[i * 4 + 1], b = p.data[i * 4 + 2], a = p.data[i * 4 + 3] / (isFloat ? 1 : 255)
      // Rec. 709 luminance in linear light, then the alpha as cover
      const lr = isFloat ? r : lut![r], lg = isFloat ? g : lut![g], lb = isFloat ? b : lut![b]
      out[i] = (0.2126 * lr + 0.7152 * lg + 0.0722 * lb) * a
    }
  }
  return out
}

/** Place a picture on the dot screen. Each dot takes the average light of its cell. */
export function pictureHomes(p: Picture, lin: Float32Array, ctx: RenderContext, opts: PictureOptions): Homes {
  const { width, height } = ctx.view
  const grid = ctx.screen.grid(width, height)
  const sub = ctx.screen.subsamples(ctx.screen.options.across)
  const k = sub.length / 2
  const s = grid.spacing
  const fill = opts.size ?? 1
  const scale = Math.min((width * fill) / p.width, (height * fill) / p.height)
  const [cxs, cys] = opts.center ?? [0.5, 0.5]
  const ox = width * cxs - (p.width * scale) / 2
  const oy = height * cys - (p.height * scale) / 2
  const threshold = opts.threshold ?? 0.01
  const b = cameraBasis(ctx.scene.camera, width, height)
  const xs: number[] = [], ys: number[] = [], rs: number[] = [], cells: number[] = []
  const px: number[] = [], py: number[] = [], pz: number[] = []
  for (let c = 0; c < grid.count; c++) {
    const gx = grid.x[c], gy = grid.y[c]
    if (gx < ox - s || gy < oy - s || gx > ox + p.width * scale + s || gy > oy + p.height * scale + s) continue
    let sum = 0
    for (let i = 0; i < k; i++) {
      const sx = (gx + sub[2 * i] * s - ox) / scale - 0.5
      const sy = (gy + sub[2 * i + 1] * s - oy) / scale - 0.5
      let v = sample(p, lin, sx, sy)
      if (opts.invert) v = sx < -0.5 || sy < -0.5 || sx > p.width - 0.5 || sy > p.height - 0.5 ? 0 : 1 - v
      sum += v
    }
    const value = sum / k
    if (value <= threshold) continue
    xs.push(gx)
    ys.push(gy)
    rs.push(ctx.screen.radius(value, s))
    cells.push(c)
    const w = unprojectToTargetPlane(ctx.scene.camera, b, gx, gy)
    px.push(w[0])
    py.push(w[1])
    pz.push(w[2])
  }
  const count = xs.length
  const palette: (string | null)[] = opts.color ? [null, opts.color] : [null]
  return {
    count,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    r: Float32Array.from(rs),
    px: Float32Array.from(px),
    py: Float32Array.from(py),
    pz: Float32Array.from(pz),
    cell: Int32Array.from(cells),
    color: new Uint8Array(count).fill(opts.color ? 1 : 0),
    palette,
    spacing: s,
    center: ctx.scene.camera.target ?? [0, 0, 0],
  }
}

/**
 * A flat picture as a source. Its dots sit on the plane that faces the camera through the scene's
 * centre, so they can travel in 3D to and from any shape.
 */
export function pictureSource(p: Picture, opts: PictureOptions = {}): Source {
  const lin = linearLight(p)
  let key = ""
  let cached: Homes | null = null
  return {
    kind: "picture",
    homes(ctx) {
      const k = `${ctx.view.width}x${ctx.view.height}|${ctx.screen.key}|${cameraKey(ctx.scene.camera)}`
      if (!cached || k !== key) {
        cached = pictureHomes(p, lin, ctx, opts)
        key = k
      }
      return cached
    },
  }
}
