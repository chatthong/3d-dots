import type { Hit, Ray } from "../ray.js"
import { newRay } from "../ray.js"
import type { Material } from "../material.js"
import {
  applyMat3,
  IDENTITY,
  rotationXYZ,
  transpose3,
  type Mat3,
  type Vec3,
} from "../vec.js"
import { boundsCorners, rayBounds, unionBounds, type Shape } from "./shape.js"

/**
 * Several shapes as one. The ray meets whichever is nearest.
 *
 * A few shapes are tried one after another. Many shapes (a chart of bars, a field of blocks) are
 * sorted into a tree of boxes first, so a ray only tries the few that lie along it.
 */
export function combine(...shapes: Shape[]): Shape {
  const list = shapes.flat()
  const bounds = unionBounds(list.map((s) => s.bounds))
  // two shapes can shadow each other; one alone keeps its own answer
  const selfShadows = list.length === 1 ? list[0].selfShadows : true
  if (list.length > 12) return combineTree(list, bounds)
  return {
    kind: "combine",
    selfShadows,
    bounds,
    intersect(r, tMin, tMax, hit) {
      let best = tMax
      let found = false
      for (const s of list) {
        const span = rayBounds(r, s.bounds, tMin, best)
        if (!span) continue
        if (s.intersect(r, tMin, best, hit)) {
          best = hit.t
          found = true
        }
      }
      return found
    },
  }
}

/** `combine` for many shapes: a tree of boxes over them, split at the middle of the longest side. */
function combineTree(list: Shape[], bounds: Shape["bounds"]): Shape {
  const n = list.length
  const order = Int32Array.from({ length: n }, (_, i) => i)
  const cx = list.map((s) => (s.bounds.min[0] + s.bounds.max[0]) / 2)
  const cy = list.map((s) => (s.bounds.min[1] + s.bounds.max[1]) / 2)
  const cz = list.map((s) => (s.bounds.min[2] + s.bounds.max[2]) / 2)
  const box = new Float64Array(2 * n * 6)
  // leaf: first place in `order` and how many; inner: the left child (the right is left + 1) and 0
  const first = new Int32Array(2 * n)
  const count = new Int32Array(2 * n)
  let used = 1
  const LEAF = 3
  const work: [number, number, number][] = [[0, 0, n]]
  while (work.length) {
    const [node, start, len] = work.pop()!
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    let ax0 = Infinity, ay0 = Infinity, az0 = Infinity, ax1 = -Infinity, ay1 = -Infinity, az1 = -Infinity
    for (let k = start; k < start + len; k++) {
      const i = order[k], b = list[i].bounds
      if (b.min[0] < x0) x0 = b.min[0]
      if (b.min[1] < y0) y0 = b.min[1]
      if (b.min[2] < z0) z0 = b.min[2]
      if (b.max[0] > x1) x1 = b.max[0]
      if (b.max[1] > y1) y1 = b.max[1]
      if (b.max[2] > z1) z1 = b.max[2]
      if (cx[i] < ax0) ax0 = cx[i]
      if (cy[i] < ay0) ay0 = cy[i]
      if (cz[i] < az0) az0 = cz[i]
      if (cx[i] > ax1) ax1 = cx[i]
      if (cy[i] > ay1) ay1 = cy[i]
      if (cz[i] > az1) az1 = cz[i]
    }
    box.set([x0, y0, z0, x1, y1, z1], node * 6)
    if (len <= LEAF) {
      first[node] = start
      count[node] = len
      continue
    }
    const ex = ax1 - ax0, ey = ay1 - ay0, ez = az1 - az0
    const axis = ex >= ey && ex >= ez ? cx : ey >= ez ? cy : cz
    const slice = Array.from(order.subarray(start, start + len)).sort((a, b) => axis[a] - axis[b])
    order.set(slice, start)
    const half = len >> 1
    first[node] = used
    count[node] = 0
    work.push([used, start, half], [used + 1, start + half, len - half])
    used += 2
  }
  const stack = new Int32Array(96)
  return {
    kind: "combine",
    selfShadows: true,
    bounds,
    intersect(r, tMin, tMax, hit) {
      let best = tMax
      let found = false
      const ox = r.ox, oy = r.oy, oz = r.oz
      const ix = 1 / r.dx, iy = 1 / r.dy, iz = 1 / r.dz
      let sp = 0
      stack[sp++] = 0
      while (sp > 0) {
        const node = stack[--sp]
        const b = node * 6
        // does the ray pass through this node's box before the nearest meeting so far?
        let t0 = tMin, t1 = best
        let tn = (box[b] - ox) * ix, tf = (box[b + 3] - ox) * ix
        if (tn !== tn || tf !== tf) {
          if (ox < box[b] || ox > box[b + 3]) continue
        } else {
          if (tn > tf) { const s = tn; tn = tf; tf = s }
          if (tn > t0) t0 = tn
          if (tf < t1) t1 = tf
        }
        tn = (box[b + 1] - oy) * iy; tf = (box[b + 4] - oy) * iy
        if (tn !== tn || tf !== tf) {
          if (oy < box[b + 1] || oy > box[b + 4]) continue
        } else {
          if (tn > tf) { const s = tn; tn = tf; tf = s }
          if (tn > t0) t0 = tn
          if (tf < t1) t1 = tf
        }
        tn = (box[b + 2] - oz) * iz; tf = (box[b + 5] - oz) * iz
        if (tn !== tn || tf !== tf) {
          if (oz < box[b + 2] || oz > box[b + 5]) continue
        } else {
          if (tn > tf) { const s = tn; tn = tf; tf = s }
          if (tn > t0) t0 = tn
          if (tf < t1) t1 = tf
        }
        if (t0 > t1) continue
        const c = count[node]
        if (c > 0) {
          const start = first[node]
          for (let k = start; k < start + c; k++) {
            if (list[order[k]].intersect(r, tMin, best, hit)) {
              best = hit.t
              found = true
            }
          }
        } else if (sp + 2 <= stack.length) {
          stack[sp++] = first[node] + 1
          stack[sp++] = first[node]
        }
      }
      return found
    },
  }
}

export interface Placement {
  /** Move the shape here. */
  position?: Vec3
  /** Turn it: Euler angles in radians, X then Y then Z, or a ready rotation matrix. */
  rotation?: Vec3 | Mat3
  /** Grow or shrink it evenly. */
  scale?: number
}

/** Move, turn and size a shape in the scene. */
export function place(shape: Shape, p: Placement): Shape {
  const pos = p.position ?? [0, 0, 0]
  const rot: Mat3 = p.rotation
    ? p.rotation.length === 9
      ? (p.rotation as Mat3)
      : rotationXYZ(p.rotation[0], p.rotation[1], (p.rotation as Vec3)[2])
    : IDENTITY
  const inv = transpose3(rot)
  const s = p.scale ?? 1
  const corners = boundsCorners(shape.bounds).map((c) => {
    const w = applyMat3(rot, c)
    return [w[0] * s + pos[0], w[1] * s + pos[1], w[2] * s + pos[2]] as Vec3
  })
  const bounds = unionBounds(corners.map((c) => ({ min: c, max: c })))
  const local: Ray = newRay()
  return {
    kind: "place",
    selfShadows: shape.selfShadows,
    bounds,
    intersect(r, tMin, tMax, hit) {
      // Into the shape's own space. The same t holds on both sides because the map is linear.
      const ox = (r.ox - pos[0]) / s, oy = (r.oy - pos[1]) / s, oz = (r.oz - pos[2]) / s
      local.ox = inv[0] * ox + inv[1] * oy + inv[2] * oz
      local.oy = inv[3] * ox + inv[4] * oy + inv[5] * oz
      local.oz = inv[6] * ox + inv[7] * oy + inv[8] * oz
      const dx = r.dx / s, dy = r.dy / s, dz = r.dz / s
      local.dx = inv[0] * dx + inv[1] * dy + inv[2] * dz
      local.dy = inv[3] * dx + inv[4] * dy + inv[5] * dz
      local.dz = inv[6] * dx + inv[7] * dy + inv[8] * dz
      if (!shape.intersect(local, tMin, tMax, hit)) return false
      const nx = hit.nx, ny = hit.ny, nz = hit.nz
      hit.nx = rot[0] * nx + rot[1] * ny + rot[2] * nz
      hit.ny = rot[3] * nx + rot[4] * ny + rot[5] * nz
      hit.nz = rot[6] * nx + rot[7] * ny + rot[8] * nz
      return true
    },
  }
}

/**
 * Paint a shape: `paint` is asked for the material at each point of its surface, by where the point
 * is. Lettering on a panel, a line drawn across it, a dark patch: the surface stays one real surface,
 * lit and shadowed like any other, and only what it does with the light changes from place to place.
 *
 * Return the same material object for the same paint (make them once, outside `paint`): the renderer
 * tells materials apart by object. Returning null leaves the shape's own material.
 */
export function painted(shape: Shape, paint: (x: number, y: number, z: number) => Material | null): Shape {
  return {
    kind: shape.kind,
    selfShadows: shape.selfShadows,
    bounds: shape.bounds,
    intersect(r: Ray, tMin: number, tMax: number, hit: Hit) {
      if (!shape.intersect(r, tMin, tMax, hit)) return false
      const m = paint(r.ox + r.dx * hit.t, r.oy + r.dy * hit.t, r.oz + r.dz * hit.t)
      if (m) hit.material = m
      return true
    },
  }
}

/** Give a shape a material wherever it has none of its own. */
export function paint(shape: Shape, material: Material): Shape {
  return {
    kind: shape.kind,
    selfShadows: shape.selfShadows,
    bounds: shape.bounds,
    intersect(r: Ray, tMin: number, tMax: number, hit: Hit) {
      if (!shape.intersect(r, tMin, tMax, hit)) return false
      if (!hit.material) hit.material = material
      return true
    },
  }
}
