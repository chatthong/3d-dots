import type { Material } from "../material.js"
import { faceForward } from "../ray.js"
import type { Bounds, Shape } from "./shape.js"

/**
 * A shape made of triangles, such as a model from 3D software. Rays find their triangle through a
 * bounding volume tree, so a model of many thousands of triangles stays quick.
 *
 * `positions` holds 9 numbers per triangle (three corners). The surface can be shaded smooth: the
 * corners shared between triangles are joined and their facing directions averaged, as "shade smooth"
 * does in 3D software. Edges sharper than `crease` degrees stay sharp.
 */
export interface MeshOptions {
  material?: Material
  /** Smooth shading: false for flat triangles, or the crease angle in degrees. Default 40. */
  smooth?: false | number
}

export function mesh(positions: Float32Array, opts: MeshOptions = {}): Shape {
  const triCount = Math.floor(positions.length / 9)
  const normals = opts.smooth === false ? faceNormals(positions) : smoothNormals(positions, opts.smooth ?? 40)
  const bvh = buildBvh(positions, triCount)
  const m = opts.material ?? null
  const stack = new Int32Array(128)
  return {
    kind: "mesh",
    bounds: bvh.bounds,
    intersect(r, tMin, tMax, hit) {
      let best = tMax
      let bestTri = -1, bu = 0, bv = 0
      const ox = r.ox, oy = r.oy, oz = r.oz, dx = r.dx, dy = r.dy, dz = r.dz
      const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz
      let sp = 0
      stack[sp++] = 0
      const nb = bvh.nodeBox, nl = bvh.nodeLeft, nc = bvh.nodeCount, order = bvh.order
      while (sp > 0) {
        const n = stack[--sp]
        // slab test against the node's box
        const b = n * 6
        let t0 = tMin, t1 = best
        let tn = (nb[b] - ox) * ix, tf = (nb[b + 3] - ox) * ix
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) t0 = tn
        if (tf < t1) t1 = tf
        tn = (nb[b + 1] - oy) * iy; tf = (nb[b + 4] - oy) * iy
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) t0 = tn
        if (tf < t1) t1 = tf
        tn = (nb[b + 2] - oz) * iz; tf = (nb[b + 5] - oz) * iz
        if (tn > tf) { const s = tn; tn = tf; tf = s }
        if (tn > t0) t0 = tn
        if (tf < t1) t1 = tf
        if (!(t0 <= t1)) continue
        const count = nc[n]
        if (count > 0) {
          const first = nl[n]
          for (let k = first; k < first + count; k++) {
            const tri = order[k]
            const p = tri * 9
            // Möller–Trumbore
            const ax = positions[p], ay = positions[p + 1], az = positions[p + 2]
            const e1x = positions[p + 3] - ax, e1y = positions[p + 4] - ay, e1z = positions[p + 5] - az
            const e2x = positions[p + 6] - ax, e2y = positions[p + 7] - ay, e2z = positions[p + 8] - az
            const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x
            const det = e1x * px + e1y * py + e1z * pz
            if (det > -1e-12 && det < 1e-12) continue
            const inv = 1 / det
            const tx = ox - ax, ty = oy - ay, tz = oz - az
            const u = (tx * px + ty * py + tz * pz) * inv
            if (u < 0 || u > 1) continue
            const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x
            const v = (dx * qx + dy * qy + dz * qz) * inv
            if (v < 0 || u + v > 1) continue
            const t = (e2x * qx + e2y * qy + e2z * qz) * inv
            if (t > tMin && t < best) {
              best = t
              bestTri = tri
              bu = u
              bv = v
            }
          }
        } else {
          const left = nl[n]
          if (sp + 2 >= stack.length) continue
          stack[sp++] = left + 1
          stack[sp++] = left
        }
      }
      if (bestTri < 0) return false
      const q = bestTri * 9
      const w = 1 - bu - bv
      let nx = normals[q] * w + normals[q + 3] * bu + normals[q + 6] * bv
      let ny = normals[q + 1] * w + normals[q + 4] * bu + normals[q + 7] * bv
      let nz = normals[q + 2] * w + normals[q + 5] * bu + normals[q + 8] * bv
      const l = Math.hypot(nx, ny, nz) || 1
      nx /= l; ny /= l; nz /= l
      hit.t = best
      hit.nx = nx
      hit.ny = ny
      hit.nz = nz
      faceForward(hit, r)
      hit.material = m
      return true
    },
  }
}

interface Bvh {
  bounds: Bounds
  nodeBox: Float32Array
  /** leaf: index of the first triangle in `order`; inner: index of the left child (right is left + 1) */
  nodeLeft: Int32Array
  /** leaf: number of triangles; inner: 0 */
  nodeCount: Int32Array
  order: Int32Array
}

function buildBvh(pos: Float32Array, n: number): Bvh {
  const cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n)
  const tb = new Float32Array(n * 6)
  for (let i = 0; i < n; i++) {
    const p = i * 9
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let k = 0; k < 3; k++) {
      const x = pos[p + 3 * k], y = pos[p + 3 * k + 1], z = pos[p + 3 * k + 2]
      if (x < x0) x0 = x
      if (y < y0) y0 = y
      if (z < z0) z0 = z
      if (x > x1) x1 = x
      if (y > y1) y1 = y
      if (z > z1) z1 = z
    }
    tb.set([x0, y0, z0, x1, y1, z1], i * 6)
    cx[i] = (x0 + x1) / 2
    cy[i] = (y0 + y1) / 2
    cz[i] = (z0 + z1) / 2
  }
  const order = Int32Array.from({ length: n }, (_, i) => i)
  const maxNodes = Math.max(1, 2 * n)
  const nodeBox = new Float32Array(maxNodes * 6)
  const nodeLeft = new Int32Array(maxNodes)
  const nodeCount = new Int32Array(maxNodes)
  let used = 1
  const LEAF = 4
  const work: [number, number, number][] = [[0, 0, n]]
  while (work.length) {
    const [node, start, count] = work.pop()!
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    let c0x = Infinity, c0y = Infinity, c0z = Infinity, c1x = -Infinity, c1y = -Infinity, c1z = -Infinity
    for (let k = start; k < start + count; k++) {
      const i = order[k], b = i * 6
      if (tb[b] < x0) x0 = tb[b]
      if (tb[b + 1] < y0) y0 = tb[b + 1]
      if (tb[b + 2] < z0) z0 = tb[b + 2]
      if (tb[b + 3] > x1) x1 = tb[b + 3]
      if (tb[b + 4] > y1) y1 = tb[b + 4]
      if (tb[b + 5] > z1) z1 = tb[b + 5]
      if (cx[i] < c0x) c0x = cx[i]
      if (cy[i] < c0y) c0y = cy[i]
      if (cz[i] < c0z) c0z = cz[i]
      if (cx[i] > c1x) c1x = cx[i]
      if (cy[i] > c1y) c1y = cy[i]
      if (cz[i] > c1z) c1z = cz[i]
    }
    nodeBox.set([x0, y0, z0, x1, y1, z1], node * 6)
    if (count <= LEAF) {
      nodeLeft[node] = start
      nodeCount[node] = count
      continue
    }
    const ex = c1x - c0x, ey = c1y - c0y, ez = c1z - c0z
    const axis = ex >= ey && ex >= ez ? cx : ey >= ez ? cy : cz
    // split at the median along the longest axis of the centres
    const slice = Array.from(order.subarray(start, start + count))
    slice.sort((a, b) => axis[a] - axis[b])
    order.set(slice, start)
    const half = count >> 1
    const left = used
    used += 2
    nodeLeft[node] = left
    nodeCount[node] = 0
    work.push([left, start, half], [left + 1, start + half, count - half])
  }
  return {
    bounds: { min: [nodeBox[0], nodeBox[1], nodeBox[2]], max: [nodeBox[3], nodeBox[4], nodeBox[5]] },
    nodeBox,
    nodeLeft,
    nodeCount,
    order,
  }
}

function faceNormal(p: Float32Array, i: number): [number, number, number] {
  const q = i * 9
  const e1x = p[q + 3] - p[q], e1y = p[q + 4] - p[q + 1], e1z = p[q + 5] - p[q + 2]
  const e2x = p[q + 6] - p[q], e2y = p[q + 7] - p[q + 1], e2z = p[q + 8] - p[q + 2]
  // not normalised: its length is twice the triangle's area, which weights the average
  return [e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x]
}

function faceNormals(p: Float32Array): Float32Array {
  const n = Math.floor(p.length / 9)
  const out = new Float32Array(n * 9)
  for (let i = 0; i < n; i++) {
    const f = faceNormal(p, i)
    const l = Math.hypot(f[0], f[1], f[2]) || 1
    for (let k = 0; k < 3; k++) out.set([f[0] / l, f[1] / l, f[2] / l], i * 9 + 3 * k)
  }
  return out
}

/** Join corners that sit on the same spot and average the facing of the triangles that meet there. */
function smoothNormals(p: Float32Array, creaseDeg: number): Float32Array {
  const n = Math.floor(p.length / 9)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i])
    y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1])
    z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2])
  }
  const tol = Math.max(x1 - x0, y1 - y0, z1 - z0) * 1e-5 || 1e-9
  const key = (i: number) => `${Math.round(p[i] / tol)},${Math.round(p[i + 1] / tol)},${Math.round(p[i + 2] / tol)}`
  const faces = new Array<[number, number, number]>(n)
  const unit = new Array<[number, number, number]>(n)
  for (let i = 0; i < n; i++) {
    faces[i] = faceNormal(p, i)
    const l = Math.hypot(...faces[i]) || 1
    unit[i] = [faces[i][0] / l, faces[i][1] / l, faces[i][2] / l]
  }
  const shared = new Map<string, number[]>()
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const kk = key(i * 9 + 3 * k)
      let list = shared.get(kk)
      if (!list) shared.set(kk, (list = []))
      list.push(i)
    }
  }
  const cosCrease = Math.cos((creaseDeg * Math.PI) / 180)
  const out = new Float32Array(n * 9)
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const list = shared.get(key(i * 9 + 3 * k))!
      let sx = 0, sy = 0, sz = 0
      for (const j of list) {
        // a triangle always counts itself, even at a crease of 0 where rounding could leave it out
        const c = unit[i][0] * unit[j][0] + unit[i][1] * unit[j][1] + unit[i][2] * unit[j][2]
        if (j !== i && c < cosCrease) continue
        sx += faces[j][0]
        sy += faces[j][1]
        sz += faces[j][2]
      }
      const l = Math.hypot(sx, sy, sz) || 1
      out.set([sx / l, sy / l, sz / l], i * 9 + 3 * k)
    }
  }
  return out
}
