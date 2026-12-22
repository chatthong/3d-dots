import type { Hit, Ray } from "../ray.js"
import { newHit } from "../ray.js"
import type { Material } from "../material.js"
import type { Vec3 } from "../vec.js"

/** An axis-aligned box that holds a shape. */
export interface Bounds {
  min: Vec3
  max: Vec3
}

/**
 * A real 3D object: anything a ray can meet. This is the generator contract. Every source of a shape
 * (maths, a model file, a drawing pushed into relief) answers the same question: where does this ray
 * first meet the surface, and which way does the surface face there.
 */
export interface Shape {
  readonly kind: string
  readonly bounds: Bounds
  /**
   * False when the shape can never throw a shadow on itself: a solid that bulges everywhere (a ball, a
   * box, a closed cylinder). The renderer then sends no shadow rays and no sky rays for it, which
   * about halves the work of lighting it. Unset or true means it might, and rays are sent.
   */
  readonly selfShadows?: boolean
  /**
   * Find the nearest meeting with t in (tMin, tMax). On success fill `hit` (t, a unit normal facing
   * the ray, the material) and return true. The ray direction need not be unit length.
   */
  intersect(ray: Ray, tMin: number, tMax: number, hit: Hit): boolean
}

const scratch = newHit()

/** True when anything of the shape lies on the ray between tMin and tMax. Used for shadow rays. */
export function occluded(shape: Shape, ray: Ray, tMin: number, tMax: number): boolean {
  return shape.intersect(ray, tMin, tMax, scratch)
}

const SPAN: [number, number] = [0, 0]

/**
 * Slab test: where the ray enters and leaves a box, or null when it misses.
 *
 * This runs for every ray against every part of a shape, so it makes no garbage: the pair it returns
 * is one shared array, overwritten by the next call. Read it at once.
 */
export function rayBounds(r: Ray, b: Bounds, tMin: number, tMax: number): [number, number] | null {
  let t0 = tMin, t1 = tMax
  const min = b.min, max = b.max
  // x
  let inv = 1 / r.dx
  let tn = (min[0] - r.ox) * inv
  let tf = (max[0] - r.ox) * inv
  if (tn !== tn || tf !== tf) {
    // direction is zero on this axis and the origin sits exactly on a face: inside if between the faces
    if (r.ox < min[0] || r.ox > max[0]) return null
  } else {
    if (tn > tf) { const s = tn; tn = tf; tf = s }
    if (tn > t0) t0 = tn
    if (tf < t1) t1 = tf
    if (t0 > t1) return null
  }
  // y
  inv = 1 / r.dy
  tn = (min[1] - r.oy) * inv
  tf = (max[1] - r.oy) * inv
  if (tn !== tn || tf !== tf) {
    if (r.oy < min[1] || r.oy > max[1]) return null
  } else {
    if (tn > tf) { const s = tn; tn = tf; tf = s }
    if (tn > t0) t0 = tn
    if (tf < t1) t1 = tf
    if (t0 > t1) return null
  }
  // z
  inv = 1 / r.dz
  tn = (min[2] - r.oz) * inv
  tf = (max[2] - r.oz) * inv
  if (tn !== tn || tf !== tf) {
    if (r.oz < min[2] || r.oz > max[2]) return null
  } else {
    if (tn > tf) { const s = tn; tn = tf; tf = s }
    if (tn > t0) t0 = tn
    if (tf < t1) t1 = tf
    if (t0 > t1) return null
  }
  SPAN[0] = t0
  SPAN[1] = t1
  return SPAN
}

export function unionBounds(list: Bounds[]): Bounds {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const b of list) {
    for (let i = 0; i < 3; i++) {
      if (b.min[i] < min[i]) min[i] = b.min[i]
      if (b.max[i] > max[i]) max[i] = b.max[i]
    }
  }
  return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] }
}

export function boundsCorners(b: Bounds): Vec3[] {
  const out: Vec3[] = []
  for (let i = 0; i < 8; i++) {
    out.push([i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]])
  }
  return out
}

export function boundsCenter(b: Bounds): Vec3 {
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]
}

/** Options every maths shape takes. */
export interface ShapeOptions {
  material?: Material
}
