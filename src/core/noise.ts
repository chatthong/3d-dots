/** Small, seeded randomness: the same seed always gives the same change of shape. */

export function hash2(x: number, y: number, seed = 0): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function hash1(i: number, seed = 0): number {
  return hash2(i, 0x51ed27, seed)
}

/** Smooth value noise in 2D, 0 to 1. Neighbouring points get similar values, so dots move in clumps. */
export function noise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

/** A seeded random number source (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Position of (x, y) in [0, 1) along a Hilbert curve: points close on the curve are close in the plane. */
export function hilbert(x: number, y: number, order = 16): number {
  const n = 1 << order
  let xi = Math.min(n - 1, Math.max(0, Math.floor(x * n)))
  let yi = Math.min(n - 1, Math.max(0, Math.floor(y * n)))
  let d = 0
  for (let s = n >> 1; s > 0; s >>= 1) {
    const rx = (xi & s) > 0 ? 1 : 0
    const ry = (yi & s) > 0 ? 1 : 0
    d += s * s * ((3 * rx) ^ ry)
    if (ry === 0) {
      if (rx === 1) {
        xi = s - 1 - xi
        yi = s - 1 - yi
      }
      const t = xi
      xi = yi
      yi = t
    }
  }
  return d / (n * n)
}
