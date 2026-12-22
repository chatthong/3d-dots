import type { Material } from "../material.js"
import { mesh } from "./mesh.js"
import type { Shape } from "./shape.js"

/**
 * Read an STL file (binary or text) into its triangles: 9 numbers per triangle.
 * STL holds only triangles. It has no colours, no materials and no pose: one file is one still shape.
 */
export function parseStl(data: ArrayBuffer | Uint8Array): Float32Array {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength >= 84) {
    const n = view.getUint32(80, true)
    if (84 + n * 50 === bytes.byteLength) {
      const out = new Float32Array(n * 9)
      for (let i = 0; i < n; i++) {
        const base = 84 + i * 50 + 12 // skip the stored normal; it is often wrong, and we work it out
        for (let k = 0; k < 9; k++) out[i * 9 + k] = view.getFloat32(base + k * 4, true)
      }
      return out
    }
  }
  const text = new TextDecoder().decode(bytes)
  const nums: number[] = []
  const re = /vertex\s+([-+.\deE]+)\s+([-+.\deE]+)\s+([-+.\deE]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) nums.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]))
  if (nums.length === 0 || nums.length % 9 !== 0) throw new Error("3d-dots: this is not an STL file (no triangles found)")
  return Float32Array.from(nums)
}

/** Write triangles as a binary STL. */
export function writeStl(positions: Float32Array): Uint8Array {
  const n = Math.floor(positions.length / 9)
  const out = new Uint8Array(84 + n * 50)
  const view = new DataView(out.buffer)
  view.setUint32(80, n, true)
  for (let i = 0; i < n; i++) {
    const base = 84 + i * 50 + 12
    for (let k = 0; k < 9; k++) view.setFloat32(base + k * 4, positions[i * 9 + k], true)
  }
  return out
}

export interface StlOptions {
  /** Which axis is up in the file. Most STL files (and Blender's STL export) use "z". Default "z". */
  up?: "z" | "y"
  /** Centre the model and size it so its largest side is this long. Default 2, like the ready shapes. 0 keeps the file's own size. */
  fit?: number
  /** Smooth shading crease angle in degrees, or false for flat triangles. Default 40. */
  smooth?: false | number
  material?: Material
}

/** Turn an STL file into a shape, ready to light and change like any other. */
export function stl(data: ArrayBuffer | Uint8Array, opts: StlOptions = {}): Shape {
  const p = parseStl(data)
  if ((opts.up ?? "z") === "z") {
    // Z up to Y up: (x, y, z) -> (x, z, -y)
    for (let i = 0; i < p.length; i += 3) {
      const y = p[i + 1]
      p[i + 1] = p[i + 2]
      p[i + 2] = -y
    }
  }
  const fit = opts.fit ?? 2
  if (fit > 0) fitInPlace(p, fit)
  return mesh(p, { material: opts.material, smooth: opts.smooth })
}

/** Centre triangles on the origin and scale them so the largest side is `size`. */
export function fitInPlace(p: Float32Array, size: number): void {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i])
    y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1])
    z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2])
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2
  const s = size / (Math.max(x1 - x0, y1 - y0, z1 - z0) || 1)
  for (let i = 0; i < p.length; i += 3) {
    p[i] = (p[i] - cx) * s
    p[i + 1] = (p[i + 1] - cy) * s
    p[i + 2] = (p[i + 2] - cz) * s
  }
}

/** Triangles of a ball, for tests and samples: an icosahedron split `detail` times. */
export function icosphere(detail = 3, radius = 1): Float32Array {
  const t = (1 + Math.sqrt(5)) / 2
  let verts: number[][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2])
    return [v[0] / l, v[1] / l, v[2] / l]
  })
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
    [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5],
    [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ]
  for (let d = 0; d < detail; d++) {
    const mid = new Map<string, number>()
    const midpoint = (a: number, b: number) => {
      const k = a < b ? `${a},${b}` : `${b},${a}`
      let i = mid.get(k)
      if (i === undefined) {
        const v = [(verts[a][0] + verts[b][0]) / 2, (verts[a][1] + verts[b][1]) / 2, (verts[a][2] + verts[b][2]) / 2]
        const l = Math.hypot(v[0], v[1], v[2])
        i = verts.length
        verts.push([v[0] / l, v[1] / l, v[2] / l])
        mid.set(k, i)
      }
      return i
    }
    const next: number[][] = []
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a)
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
    }
    faces = next
  }
  verts = verts.map((v) => v.map((x) => x * radius))
  const out = new Float32Array(faces.length * 9)
  faces.forEach((f, i) => f.forEach((vi, k) => out.set(verts[vi], i * 9 + k * 3)))
  return out
}
