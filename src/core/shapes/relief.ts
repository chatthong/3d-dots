import type { Material } from "../material.js"
import { distanceInside, type Mask } from "../mask.js"
import { faceForward } from "../ray.js"
import { rayBounds, type Bounds, type Shape } from "./shape.js"

/**
 * A flat drawing or a word pushed out into a real 3D solid, front and back, lit like any other shape.
 * With `round` the edges roll over like a pillow; without, the sides are straight walls.
 */
export interface ReliefOptions {
  /** Width of the solid in scene units; its height follows the mask's shape. Default 2.2. */
  width?: number
  /** Thickness, front to back, in scene units. Default 0.3. */
  depth?: number
  /**
   * How far in from the edge the surface rolls over, in scene units. 0 gives straight walls; a larger
   * value gives a rounder, softer solid. Default 0.12.
   */
  round?: number
  material?: Material
}

export function relief(mask: Mask, opts: ReliefOptions = {}): Shape {
  const W = mask.width, H = mask.height
  const worldW = opts.width ?? 2.2
  const pix = worldW / W
  const worldH = H * pix
  const half = (opts.depth ?? 0.3) / 2
  const round = Math.max(0, opts.round ?? 0.12)
  const m = opts.material ?? null
  // half thickness at each pixel: full inside, rolling to nothing over `round` toward the edge
  const inside = (i: number) => mask.data[i] >= 0.5
  const dist = distanceInside(W, H, inside)
  const outsideDist = distanceInside(W, H, (i) => !inside(i))
  const h = new Float32Array(W * H)
  for (let i = 0; i < h.length; i++) {
    if (!inside(i)) continue
    // the pixel's own share of the edge: half a pixel in from the border counts as on it
    const d = (dist[i] - 0.5) * pix
    if (round <= 0) h[i] = half
    else {
      const x = Math.min(1, Math.max(0, d / round))
      h[i] = half * Math.sqrt(1 - (1 - x) * (1 - x))
      if (h[i] < half * 0.15) h[i] = half * 0.15
    }
  }
  const bounds: Bounds = { min: [-worldW / 2, -worldH / 2, -half], max: [worldW / 2, worldH / 2, half] }
  // height at a point in scene units, smoothly between pixel centres
  const heightAt = (x: number, y: number) => {
    const fx = (x + worldW / 2) / pix - 0.5
    const fy = (worldH / 2 - y) / pix - 0.5
    const x0 = Math.floor(fx), y0 = Math.floor(fy)
    const tx = fx - x0, ty = fy - y0
    const at = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : h[yy * W + xx])
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1)
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
  }
  const emptyAround = (x: number, y: number) => {
    const ix = Math.floor((x + worldW / 2) / pix), iy = Math.floor((worldH / 2 - y) / pix)
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return 0
    return Math.max(0, outsideDist[iy * W + ix] - 1.5) * pix
  }
  return {
    kind: "relief",
    bounds,
    intersect(r, tMin, tMax, hit) {
      const span = rayBounds(r, bounds, tMin, tMax)
      if (!span) return false
      let t = Math.max(span[0], tMin)
      const tEnd = span[1]
      const dxy = Math.hypot(r.dx, r.dy)
      const adz = Math.abs(r.dz)
      const stepXY = dxy > 1e-9 ? (0.4 * pix) / dxy : Infinity
      const stepZ = adz > 1e-9 ? (half * 0.25) / adz : Infinity
      const step = Math.min(stepXY, stepZ)
      let prevT = t
      let prevF = -1
      for (let i = 0; i < 4000 && t <= tEnd; i++) {
        const x = r.ox + t * r.dx, y = r.oy + t * r.dy, z = r.oz + t * r.dz
        const f = heightAt(x, y) - Math.abs(z)
        if (f >= 0 && t > tMin) {
          // refine between the last miss and this hit
          let lo = prevT, hi = t
          if (prevF < 0) {
            for (let k = 0; k < 10; k++) {
              const mid = (lo + hi) / 2
              const mx = r.ox + mid * r.dx, my = r.oy + mid * r.dy, mz = r.oz + mid * r.dz
              if (heightAt(mx, my) - Math.abs(mz) >= 0) hi = mid
              else lo = mid
            }
          }
          if (hi <= tMin || hi >= tMax) return false
          const px = r.ox + hi * r.dx, py = r.oy + hi * r.dy, pz = r.oz + hi * r.dz
          const e = pix * 0.75
          const hx = (heightAt(px + e, py) - heightAt(px - e, py)) / (2 * e)
          const hy = (heightAt(px, py + e) - heightAt(px, py - e)) / (2 * e)
          const sz = pz >= 0 ? 1 : -1
          hit.t = hi
          hit.nx = -hx
          hit.ny = -hy
          hit.nz = sz
          const l = Math.hypot(hit.nx, hit.ny, hit.nz) || 1
          hit.nx /= l
          hit.ny /= l
          hit.nz /= l
          faceForward(hit, r)
          hit.material = m
          return true
        }
        prevT = t
        prevF = f
        // far from any filled pixel, jump ahead by the distance to the nearest one
        const free = f < 0 ? emptyAround(x, y) : 0
        t += free > 0 && dxy > 1e-9 ? Math.max(step, free / dxy) : step
      }
      return false
    },
  }
}
