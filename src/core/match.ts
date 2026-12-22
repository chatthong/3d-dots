import { hilbert, rng } from "./noise.js"

/**
 * Which dot goes to which home. The dot set has a fixed size, and two shapes rarely have the same
 * number of homes, so one rule holds everywhere:
 *
 * - More dots than homes: spare dots share a home with a neighbour. They land on top of each other and
 *   look like one dot.
 * - More homes than dots: the dot set grows by splitting dots in place. A split dot is two dots on
 *   exactly the same spot, so nothing appears; the two then travel to different homes.
 *
 * No dot ever appears from nothing or vanishes.
 */
export type MatchRule =
  /** Short trips: each dot goes to a home near where it is. */
  | "near"
  /** Top of one shape to top of the next, left to left, whatever their sizes and places. */
  | "shape"
  /** Mixed: dots cross the whole shape. */
  | "mixed"
  /** Row by row, top to bottom. */
  | "sweep"

export interface Points2 {
  count: number
  x: ArrayLike<number>
  y: ArrayLike<number>
}

export interface Pairing {
  /** number of dots after the change */
  count: number
  /** for each dot: which source point it starts from */
  from: Int32Array
  /** for each dot: which target home it lands on */
  to: Int32Array
}

function bbox(p: Points2): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < p.count; i++) {
    const x = p.x[i], y = p.y[i]
    if (x < x0) x0 = x
    if (y < y0) y0 = y
    if (x > x1) x1 = x
    if (y > y1) y1 = y
  }
  return [x0, y0, x1, y1]
}

/**
 * The points in order of `key`. Each key is scaled to a 30-bit whole number and packed with its index
 * into one number, so the engine's own numeric sort does the work with no comparison callback: many
 * times quicker for tens of thousands of dots. Ties keep their index order.
 */
function orderBy(p: Points2, key: (i: number) => number): Int32Array {
  const n = p.count
  const keys = new Float64Array(n)
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < n; i++) {
    const k = key(i)
    keys[i] = k
    if (k < lo) lo = k
    if (k > hi) hi = k
  }
  const scale = hi > lo ? (2 ** 30 - 1) / (hi - lo) : 0
  const SHIFT = 2 ** 22
  if (n >= SHIFT) {
    // more points than the packing holds: fall back to the plain sort
    const idx = Array.from({ length: n }, (_, i) => i)
    idx.sort((a, b) => keys[a] - keys[b] || a - b)
    return Int32Array.from(idx)
  }
  const packed = new Float64Array(n)
  for (let i = 0; i < n; i++) packed[i] = Math.floor((keys[i] - lo) * scale) * SHIFT + i
  packed.sort()
  const out = new Int32Array(n)
  for (let i = 0; i < n; i++) out[i] = packed[i] % SHIFT
  return out
}

function hilbertOrder(p: Points2, box: [number, number, number, number]): Int32Array {
  const [x0, y0, x1, y1] = box
  const span = Math.max(x1 - x0, y1 - y0) || 1
  return orderBy(p, (i) => hilbert((p.x[i] - x0) / span, (p.y[i] - y0) / span))
}

/** Stretch an ordered list to length n, repeating entries evenly so neighbours stay neighbours. */
function stretch(order: Int32Array, n: number): Int32Array {
  const out = new Int32Array(n)
  const m = order.length
  for (let i = 0; i < n; i++) out[i] = order[Math.min(m - 1, Math.floor((i * m) / n))]
  return out
}

export function pair(from: Points2, to: Points2, rule: MatchRule = "near", seed = 1, minCount = 0): Pairing {
  const n = Math.max(from.count, to.count, minCount)
  if (from.count === 0 || to.count === 0) {
    return { count: from.count, from: Int32Array.from({ length: from.count }, (_, i) => i), to: new Int32Array(from.count).fill(-1) }
  }
  let fo: Int32Array, tOrd: Int32Array
  if (rule === "sweep") {
    fo = orderBy(from, (i) => from.y[i] * 1e6 + from.x[i])
    tOrd = orderBy(to, (i) => to.y[i] * 1e6 + to.x[i])
  } else if (rule === "shape") {
    fo = hilbertOrder(from, bbox(from))
    tOrd = hilbertOrder(to, bbox(to))
  } else {
    const a = bbox(from), b = bbox(to)
    const box: [number, number, number, number] = [
      Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3]),
    ]
    fo = hilbertOrder(from, box)
    tOrd = hilbertOrder(to, box)
  }
  const fromList = stretch(fo, n)
  const toList = stretch(tOrd, n)
  if (rule === "mixed") {
    const rand = rng(seed)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      const t = toList[i]
      toList[i] = toList[j]
      toList[j] = t
    }
  } else if (rule === "near") {
    improve(from, to, fromList, toList, seed)
  }
  return { count: n, from: fromList, to: toList }
}

/**
 * Shorten the trips: try swapping the targets of two dots that are near each other in the order, and
 * keep the swap when the two trips get shorter (sum of squared lengths). The result has no crossing
 * paths between close neighbours, which reads as an orderly flow rather than a scramble.
 */
function improve(from: Points2, to: Points2, fl: Int32Array, tl: Int32Array, seed: number) {
  const n = fl.length
  const rand = rng(seed ^ 0x5bd1e995)
  const fx = from.x, fy = from.y, tx = to.x, ty = to.y
  // enough tries to settle a few thousand dots; capped so a very fine grain does not stall the start
  const passes = Math.min(n * 16, 240_000)
  const win = 48
  for (let k = 0; k < passes; k++) {
    const i = Math.floor(rand() * n)
    let j = i + 1 + Math.floor(rand() * win)
    if (j >= n) j = Math.floor(rand() * n)
    if (i === j) continue
    const fi = fl[i], fj = fl[j], ti = tl[i], tj = tl[j]
    const ax = fx[fi], ay = fy[fi], bx = fx[fj], by = fy[fj]
    const cx = tx[ti], cy = ty[ti], dx = tx[tj], dy = ty[tj]
    const before = (ax - cx) * (ax - cx) + (ay - cy) * (ay - cy) + (bx - dx) * (bx - dx) + (by - dy) * (by - dy)
    const after = (ax - dx) * (ax - dx) + (ay - dy) * (ay - dy) + (bx - cx) * (bx - cx) + (by - cy) * (by - cy)
    if (after < before) {
      tl[i] = tj
      tl[j] = ti
    }
  }
}
