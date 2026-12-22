import type { Hit, Ray } from "../ray.js"
import { faceForward, normalizeHit } from "../ray.js"
import type { Material } from "../material.js"
import type { Vec3 } from "../vec.js"
import { rayBounds, type Bounds, type Shape, type ShapeOptions } from "./shape.js"

const EPS = 1e-9

function finish(hit: Hit, r: Ray, t: number, nx: number, ny: number, nz: number, m: Material | undefined) {
  hit.t = t
  hit.nx = nx
  hit.ny = ny
  hit.nz = nz
  normalizeHit(hit)
  faceForward(hit, r)
  hit.material = m ?? null
}

/** A ball. */
export function sphere(opts: { radius?: number; center?: Vec3 } & ShapeOptions = {}): Shape {
  const R = opts.radius ?? 1
  const c = opts.center ?? [0, 0, 0]
  const m = opts.material
  return {
    kind: "sphere",
    selfShadows: false,
    bounds: { min: [c[0] - R, c[1] - R, c[2] - R], max: [c[0] + R, c[1] + R, c[2] + R] },
    intersect(r, tMin, tMax, hit) {
      const ox = r.ox - c[0], oy = r.oy - c[1], oz = r.oz - c[2]
      const a = r.dx * r.dx + r.dy * r.dy + r.dz * r.dz
      const b = ox * r.dx + oy * r.dy + oz * r.dz
      const cc = ox * ox + oy * oy + oz * oz - R * R
      const disc = b * b - a * cc
      if (disc < 0) return false
      const s = Math.sqrt(disc)
      let t = (-b - s) / a
      if (t <= tMin || t >= tMax) {
        t = (-b + s) / a
        if (t <= tMin || t >= tMax) return false
      }
      finish(hit, r, t, ox + t * r.dx, oy + t * r.dy, oz + t * r.dz, m)
      return true
    },
  }
}

/** A box, centred on the origin. `size` is its full width, height and depth. */
export function box(opts: { size?: Vec3 } & ShapeOptions = {}): Shape {
  const s = opts.size ?? [1.4, 1.4, 1.4]
  const hx = s[0] / 2, hy = s[1] / 2, hz = s[2] / 2
  const bounds: Bounds = { min: [-hx, -hy, -hz], max: [hx, hy, hz] }
  const m = opts.material
  return {
    kind: "box",
    selfShadows: false,
    bounds,
    intersect(r, tMin, tMax, hit) {
      // Slab test, remembering which face we enter and leave by. Written out axis by axis, with no
      // arrays, because this runs for every ray.
      let t0 = -Infinity, t1 = Infinity
      let n0 = -1, n1 = -1
      if (Math.abs(r.dx) < EPS) {
        if (r.ox < -hx || r.ox > hx) return false
      } else {
        const inv = 1 / r.dx
        let tn = (-hx - r.ox) * inv, tf = (hx - r.ox) * inv
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) { t0 = tn; n0 = 0 }
        if (tf < t1) { t1 = tf; n1 = 0 }
        if (t0 > t1) return false
      }
      if (Math.abs(r.dy) < EPS) {
        if (r.oy < -hy || r.oy > hy) return false
      } else {
        const inv = 1 / r.dy
        let tn = (-hy - r.oy) * inv, tf = (hy - r.oy) * inv
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) { t0 = tn; n0 = 1 }
        if (tf < t1) { t1 = tf; n1 = 1 }
        if (t0 > t1) return false
      }
      if (Math.abs(r.dz) < EPS) {
        if (r.oz < -hz || r.oz > hz) return false
      } else {
        const inv = 1 / r.dz
        let tn = (-hz - r.oz) * inv, tf = (hz - r.oz) * inv
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) { t0 = tn; n0 = 2 }
        if (tf < t1) { t1 = tf; n1 = 2 }
        if (t0 > t1) return false
      }
      let t: number, axis: number
      if (t0 > tMin && t0 < tMax) {
        t = t0
        axis = n0
      } else if (t1 > tMin && t1 < tMax) {
        t = t1
        axis = n1
      } else return false
      const p = axis === 0 ? r.ox + t * r.dx : axis === 1 ? r.oy + t * r.dy : r.oz + t * r.dz
      const s = p > 0 ? 1 : -1
      finish(hit, r, t, axis === 0 ? s : 0, axis === 1 ? s : 0, axis === 2 ? s : 0, m)
      return true
    },
  }
}

/**
 * A box given by two opposite corners, its sides along the axes. The same solid as `box`, but placed
 * directly: a scene of many upright bars (a chart, a skyline) needs no `place` round each one, which
 * makes every ray cheaper.
 */
export function block(min: Vec3, max: Vec3, opts: ShapeOptions = {}): Shape {
  const x0 = min[0], y0 = min[1], z0 = min[2], x1 = max[0], y1 = max[1], z1 = max[2]
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2
  const m = opts.material
  return {
    kind: "block",
    selfShadows: false,
    bounds: { min, max },
    intersect(r, tMin, tMax, hit) {
      let t0 = -Infinity, t1 = Infinity
      let n0 = -1, n1 = -1
      if (Math.abs(r.dx) < EPS) {
        if (r.ox < x0 || r.ox > x1) return false
      } else {
        const inv = 1 / r.dx
        let tn = (x0 - r.ox) * inv, tf = (x1 - r.ox) * inv
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) { t0 = tn; n0 = 0 }
        if (tf < t1) { t1 = tf; n1 = 0 }
        if (t0 > t1) return false
      }
      if (Math.abs(r.dy) < EPS) {
        if (r.oy < y0 || r.oy > y1) return false
      } else {
        const inv = 1 / r.dy
        let tn = (y0 - r.oy) * inv, tf = (y1 - r.oy) * inv
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) { t0 = tn; n0 = 1 }
        if (tf < t1) { t1 = tf; n1 = 1 }
        if (t0 > t1) return false
      }
      if (Math.abs(r.dz) < EPS) {
        if (r.oz < z0 || r.oz > z1) return false
      } else {
        const inv = 1 / r.dz
        let tn = (z0 - r.oz) * inv, tf = (z1 - r.oz) * inv
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) { t0 = tn; n0 = 2 }
        if (tf < t1) { t1 = tf; n1 = 2 }
        if (t0 > t1) return false
      }
      let t: number, axis: number
      if (t0 > tMin && t0 < tMax) {
        t = t0
        axis = n0
      } else if (t1 > tMin && t1 < tMax) {
        t = t1
        axis = n1
      } else return false
      const px = r.ox + t * r.dx - cx, py = r.oy + t * r.dy - cy, pz = r.oz + t * r.dz - cz
      const s = (axis === 0 ? px : axis === 1 ? py : pz) > 0 ? 1 : -1
      finish(hit, r, t, axis === 0 ? s : 0, axis === 1 ? s : 0, axis === 2 ? s : 0, m)
      return true
    },
  }
}

/**
 * A cylinder along Y, centred on the origin, which may taper: `foot` is the radius at the bottom,
 * `top` the radius at the top. With `top: 0` it is a cone. `open` leaves an end without a lid, and
 * then the inside wall shows, as in a real bucket.
 */
export function cylinder(
  opts: {
    radius?: number
    top?: number
    foot?: number
    height?: number
    open?: "none" | "top" | "bottom" | "both"
  } & ShapeOptions = {},
): Shape {
  const h = opts.height ?? 1.6
  const foot = opts.foot ?? opts.radius ?? 0.8
  const top = opts.top ?? opts.radius ?? 0.8
  const open = opts.open ?? "none"
  const y0 = -h / 2, y1 = h / 2
  const slope = (top - foot) / h
  const a0 = foot + slope * (h / 2) // radius at y = 0
  const rmax = Math.max(foot, top)
  const m = opts.material
  const capBottom = (open === "none" || open === "top") && foot > 0
  const capTop = (open === "none" || open === "bottom") && top > 0
  return {
    kind: "cylinder",
    // closed, it is a solid that bulges everywhere; open, its inside wall can be shadowed by its rim
    selfShadows: open !== "none",
    bounds: { min: [-rmax, y0, -rmax], max: [rmax, y1, rmax] },
    intersect(r, tMin, tMax, hit) {
      let best = tMax
      let bx = 0, by = 0, bz = 0
      let found = false
      // side: x^2 + z^2 = (a0 + slope * y)^2
      const ox = r.ox, oy = r.oy, oz = r.oz, dx = r.dx, dy = r.dy, dz = r.dz
      const ry0 = a0 + slope * oy
      const A = dx * dx + dz * dz - slope * slope * dy * dy
      const B = 2 * (ox * dx + oz * dz - slope * dy * ry0)
      const C = ox * ox + oz * oz - ry0 * ry0
      // Up to two meetings with the side. Written out with no helper functions, because a function
      // made on every call is garbage on every ray.
      let ta = NaN, tb = NaN
      if (Math.abs(A) > EPS) {
        const disc = B * B - 4 * A * C
        if (disc >= 0) {
          const s = Math.sqrt(disc)
          ta = (-B - s) / (2 * A)
          tb = (-B + s) / (2 * A)
        }
      } else if (Math.abs(B) > EPS) {
        ta = -C / B
      }
      for (let pass = 0; pass < 2; pass++) {
        const t = pass === 0 ? ta : tb
        if (!(t > tMin && t < best)) continue
        const y = oy + t * dy
        if (y < y0 || y > y1) continue
        const rad = a0 + slope * y
        if (rad < 0) continue
        best = t
        bx = ox + t * dx
        by = -slope * rad
        bz = oz + t * dz
        found = true
      }
      // lids
      if (Math.abs(dy) >= EPS) {
        if (capBottom) {
          const t = (y0 - oy) / dy
          if (t > tMin && t < best) {
            const x = ox + t * dx, z = oz + t * dz
            if (x * x + z * z <= foot * foot) {
              best = t
              bx = 0
              by = -1
              bz = 0
              found = true
            }
          }
        }
        if (capTop) {
          const t = (y1 - oy) / dy
          if (t > tMin && t < best) {
            const x = ox + t * dx, z = oz + t * dz
            if (x * x + z * z <= top * top) {
              best = t
              bx = 0
              by = 1
              bz = 0
              found = true
            }
          }
        }
      }
      if (!found) return false
      finish(hit, r, best, bx, by, bz, m)
      return true
    },
  }
}

/** A cone along Y, its point at the top. */
export function cone(opts: { radius?: number; height?: number; open?: boolean } & ShapeOptions = {}): Shape {
  return cylinder({
    foot: opts.radius ?? 0.8,
    top: 0,
    height: opts.height ?? 1.6,
    open: opts.open ? "bottom" : "none",
    material: opts.material,
  })
}

/**
 * A ring (a torus) lying flat round the Y axis. `radius` is from the centre to the middle of the
 * tube; `tube` is the tube's own radius.
 */
export function torus(opts: { radius?: number; tube?: number } & ShapeOptions = {}): Shape {
  const R = opts.radius ?? 0.8
  const rt = opts.tube ?? 0.3
  const m = opts.material
  const e = R + rt
  const bounds: Bounds = { min: [-e, -rt, -e], max: [e, rt, e] }
  const eps = 1e-6 * e
  const sdf = (x: number, y: number, z: number) => {
    const q = Math.hypot(x, z) - R
    return Math.hypot(q, y) - rt
  }
  return {
    kind: "torus",
    bounds,
    intersect(r, tMin, tMax, hit) {
      const span = rayBounds(r, bounds, tMin, tMax)
      if (!span) return false
      const s0 = span[0], s1 = span[1]
      const len = Math.hypot(r.dx, r.dy, r.dz)
      // First the direct way: the meetings of a ray and a ring are the roots of a fourth-degree
      // equation, solved in closed form. Worked in units of the ring's radius, with a unit direction.
      const count = torusRoots(r.ox / R, r.oy / R, r.oz / R, r.dx / len, r.dy / len, r.dz / len, rt / R, ROOTS)
      let best = Infinity
      for (let i = 0; i < count; i++) {
        const tr = (ROOTS[i] * R) / len
        if (tr > tMin && tr < tMax && tr < best) best = tr
      }
      if (best < Infinity) {
        const x = r.ox + best * r.dx, y = r.oy + best * r.dy, z = r.oz + best * r.dz
        // trust the root only if it really lies on the surface; otherwise fall through to stepping
        if (Math.abs(sdf(x, y, z)) < 1e-4 * e) {
          const rho = Math.hypot(x, z)
          const k = rho > 0 ? 1 - R / rho : 0
          finish(hit, r, best, x * k, y, z * k, m)
          return true
        }
      } else if (count >= 0) {
        // the equation has no root in range: the ray misses
        return false
      }
      // The slow, always-safe way, for the rare ray the closed form could not settle. Sphere tracing:
      // the ring's distance is exact, so each step is safe.
      let t = Math.max(s0, tMin)
      const tEnd = s1
      let x = r.ox + t * r.dx, y = r.oy + t * r.dy, z = r.oz + t * r.dz
      let d = sdf(x, y, z)
      // a shadow ray starting on the surface: step off it first
      if (d < 0 && t <= tMin + 1e-9) {
        // inside the tube (should not happen for rays leaving the surface outward); march out
        return false
      }
      for (let i = 0; i < 256 && t <= tEnd; i++) {
        if (d < eps) {
          if (t <= tMin) return false
          const rho = Math.hypot(x, z)
          const k = rho > 0 ? 1 - R / rho : 0
          finish(hit, r, t, x * k, y, z * k, m)
          return true
        }
        t += d / len
        x = r.ox + t * r.dx
        y = r.oy + t * r.dy
        z = r.oz + t * r.dz
        d = sdf(x, y, z)
      }
      return false
    },
  }
}

const ROOTS = new Float64Array(4)

/**
 * The meetings of a ray with a ring of radius 1 and tube radius `ra` round the Y axis, for a unit
 * direction: the real roots of the fourth-degree equation, by the resolvent-cubic method as written
 * out by Inigo Quilez. Writes up to four distances into `out` and returns how many; returns -1 when the
 * numbers could not be trusted, so the caller falls back to stepping. Some entries may be NaN (a pair
 * of roots that does not exist); the caller's comparisons skip those.
 */
function torusRoots(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, ra: number, out: Float64Array): number {
  let po = 1
  const ra2 = ra * ra
  const m = ox * ox + oy * oy + oz * oz
  const n = ox * dx + oy * dy + oz * dz
  const k = (m + 1 - ra2) / 2
  let k3 = n
  let k2 = n * n - (dx * dx + dz * dz) + k
  let k1 = n * k - (dx * ox + dz * oz)
  let k0 = k * k - (ox * ox + oz * oz)
  if (Math.abs(k3 * (k3 * k3 - k2) + k1) < 0.01) {
    // near this case the usual form loses precision; solve for 1/t instead
    po = -1
    const tmp = k1
    k1 = k3
    k3 = tmp
    k0 = 1 / k0
    k1 = k1 * k0
    k2 = k2 * k0
    k3 = k3 * k0
  }
  let c2 = k2 * 2 - 3 * k3 * k3
  let c1 = k3 * (k3 * k3 - k2) + k1
  let c0 = k3 * (k3 * (c2 + 2 * k2) - 8 * k1) + 4 * k0
  c2 /= 3
  c1 *= 2
  c0 /= 3
  const Q = c2 * c2 + c0
  const Rr = c2 * c2 * c2 - 3 * c2 * c0 + c1 * c1
  let h = Rr * Rr - Q * Q * Q
  if (!Number.isFinite(h)) return -1
  if (h >= 0) {
    h = Math.sqrt(h)
    const v = Math.cbrt(Rr + h)
    const u = Math.cbrt(Rr - h)
    const sx = v + u + 4 * c2, sy = (v - u) * Math.sqrt(3)
    const y = Math.sqrt(0.5 * (Math.hypot(sx, sy) + sx))
    const x = (0.5 * sy) / y
    const rr = (2 * c1) / (x * x + y * y)
    const t1 = x - rr - k3
    const t2 = -x - rr - k3
    out[0] = po < 0 ? 2 / t1 : t1
    out[1] = po < 0 ? 2 / t2 : t2
    return 2
  }
  const sQ = Math.sqrt(Q)
  const w = sQ * Math.cos(Math.acos(-Rr / (sQ * Q)) / 3)
  const d2 = -(w + c2)
  if (d2 < 0) return 0
  const d1 = Math.sqrt(d2)
  const h1 = Math.sqrt(w - 2 * c2 + c1 / d1)
  const h2 = Math.sqrt(w - 2 * c2 - c1 / d1)
  const t1 = -d1 - h1 - k3
  const t2 = -d1 + h1 - k3
  const t3 = d1 - h2 - k3
  const t4 = d1 + h2 - k3
  out[0] = po < 0 ? 2 / t1 : t1
  out[1] = po < 0 ? 2 / t2 : t2
  out[2] = po < 0 ? 2 / t3 : t3
  out[3] = po < 0 ? 2 / t4 : t4
  return 4
}

/** One flat side of a convex solid: points p with n·p <= d are inside. */
export interface Plane {
  n: Vec3
  d: number
}

/**
 * A convex solid cut out by flat sides. The fins of the rocket are built this way; so is any wedge
 * or prism.
 */
export function convex(planes: Plane[], opts: ShapeOptions & { bounds: Bounds }): Shape {
  const m = opts.material
  return {
    kind: "convex",
    selfShadows: false,
    bounds: opts.bounds,
    intersect(r, tMin, tMax, hit) {
      let t0 = -Infinity, t1 = Infinity
      let n0: Vec3 | null = null, n1: Vec3 | null = null
      for (const p of planes) {
        const dn = p.n[0] * r.dx + p.n[1] * r.dy + p.n[2] * r.dz
        const on = p.n[0] * r.ox + p.n[1] * r.oy + p.n[2] * r.oz
        if (Math.abs(dn) < EPS) {
          if (on > p.d) return false
          continue
        }
        const t = (p.d - on) / dn
        if (dn < 0) {
          if (t > t0) {
            t0 = t
            n0 = p.n
          }
        } else if (t < t1) {
          t1 = t
          n1 = p.n
        }
        if (t0 > t1) return false
      }
      if (t0 > tMin && t0 < tMax && n0) {
        finish(hit, r, t0, n0[0], n0[1], n0[2], m)
        return true
      }
      if (t1 > tMin && t1 < tMax && n1 && t0 <= tMin) {
        finish(hit, r, t1, n1[0], n1[1], n1[2], m)
        return true
      }
      return false
    },
  }
}

/**
 * A flat convex outline (in X and Y, counter-clockwise) pushed out along Z to `thickness`.
 * The rocket's fins are triangles made this way.
 */
export function prism(outline: [number, number][], opts: { thickness?: number } & ShapeOptions = {}): Shape {
  const th = (opts.thickness ?? 0.1) / 2
  const planes: Plane[] = [
    { n: [0, 0, 1], d: th },
    { n: [0, 0, -1], d: th },
  ]
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity
  for (let i = 0; i < outline.length; i++) {
    const [ax, ay] = outline[i]
    const [bx, by] = outline[(i + 1) % outline.length]
    // outward normal of a counter-clockwise edge
    let nx = by - ay, ny = -(bx - ax)
    const l = Math.hypot(nx, ny)
    nx /= l
    ny /= l
    planes.push({ n: [nx, ny, 0], d: nx * ax + ny * ay })
    minx = Math.min(minx, ax)
    miny = Math.min(miny, ay)
    maxx = Math.max(maxx, ax)
    maxy = Math.max(maxy, ay)
  }
  return convex(planes, { material: opts.material, bounds: { min: [minx, miny, -th], max: [maxx, maxy, th] } })
}
