import { noise2, hash1 } from "./noise.js"
import { clamp, mix, smoothstep, type Vec3 } from "./vec.js"
import type { MatchRule } from "./match.js"

/** The way a dot travels from its old home to its new one. */
export type PathKind =
  /** A straight line. */
  | "straight"
  /** Round the shapes' upright axis, through real 3D space: dots pass in front and behind. */
  | "swirl"
  /** Out from the centre, then gathered in. */
  | "burst"
  /** Clumps break off and drift through the air on their own currents, as in the reference film. */
  | "drift"
  /**
   * A wipe: dots leave in order along a direction, the first ones already landing while the last are
   * still at rest, so the shape smears across into the next one.
   */
  | "smear"

/** Every setting of a change of shape. All have defaults; the names are what the playground shows. */
export interface ChangeOptions {
  /** Which dot goes to which home. Default "near". */
  match?: MatchRule
  /** The path. Default "drift". */
  path?: PathKind
  /** How long the whole change takes, in seconds. Default 0.6. */
  seconds?: number
  /**
   * How spread out the departures are, 0 to 0.9. At 0 every dot leaves together; at 0.6 the first
   * clumps are landing while the last are still leaving. Default 0.5.
   */
  stagger?: number
  /** How far a dot overshoots before it snaps into place. 0 is none. Default 1.2. */
  settle?: number
  /** How far the paths wander, as a share of the shape's size. Default 1. */
  amount?: number
  /** Swirl only: extra turns round the axis. Default 0.5. */
  turns?: number
  /** Size of a clump that leaves together, in dot spacings. Default 6. */
  clump?: number
  /** The size of a travelling dot, as a share of the dot spacing. Large and bright. Default 0.42. */
  travelSize?: number
  /** Seed for the randomness, so a change can be repeated exactly. Default 1. */
  seed?: number
  /** Smear only: the direction the wipe runs, in degrees on the screen. 0 is left to right, 90 top to bottom. Default 0. */
  direction?: number
}

export const CHANGE_DEFAULTS: Required<ChangeOptions> = {
  match: "near",
  path: "drift",
  seconds: 0.6,
  stagger: 0.5,
  settle: 1.2,
  amount: 1,
  turns: 0.5,
  clump: 6,
  travelSize: 0.42,
  seed: 1,
  direction: 0,
}

/**
 * The options with every unset one filled from the defaults. An option given as `undefined` counts as
 * unset (as `{ seconds: props.seconds }` gives when the prop is missing).
 */
export function changeOptions(options: ChangeOptions = {}): Required<ChangeOptions> {
  const o: Required<ChangeOptions> = { ...CHANGE_DEFAULTS }
  for (const k of Object.keys(options) as (keyof ChangeOptions)[]) {
    const v = options[k]
    if (v !== undefined) (o as Record<string, unknown>)[k] = v
  }
  return o
}

/** Progress along the path, 0 to 1, with an optional overshoot at the end (the snap into place). */
export function ease(u: number, settle: number): number {
  if (u <= 0) return 0
  if (u >= 1) return 1
  if (u < 0.5) return 4 * u * u * u
  const x = 2 * u - 1 - 1 // -1 .. 0
  const c = settle
  return 0.5 + 0.5 * (1 + (c + 1) * x * x * x + c * x * x)
}

/** Per-dot timing: when it leaves, as a share of the change, from smooth noise so clumps leave together. */
export function departure(sx: number, sy: number, spacing: number, o: Required<ChangeOptions>): number {
  const cell = Math.max(1, o.clump) * spacing
  const n = noise2(sx / cell, sy / cell, o.seed)
  // stretch the noise so departures use the whole window
  return clamp((n - 0.2) / 0.6, 0, 1)
}

/** The local progress of one dot at time `t` seconds into the change. */
export function localProgress(t: number, delay: number, o: Required<ChangeOptions>): number {
  const T = Math.max(1e-6, o.seconds)
  const st = clamp(o.stagger, 0, 0.95)
  const start = delay * st * T
  const dur = (1 - st) * T
  return clamp((t - start) / dur, 0, 1)
}

/**
 * The three numbers that make one dot's wander its own, worked out once when a change starts (they do
 * not change during the flight, so the noise is not read again on every frame). Anything shared by a
 * clump is read from `clumpX`, `clumpY`, so clumps move together; anything a dot does on its own is
 * read from its `id`. Written into `out` at `at`, `at + 1`, `at + 2`.
 */
export function pathWander(
  kind: PathKind,
  clumpX: number,
  clumpY: number,
  id: number,
  o: Required<ChangeOptions>,
  out: Float32Array,
  at: number,
): void {
  const s = o.seed
  if (kind === "swirl") {
    // how far this clump bobs up or down on its way round
    out[at] = (noise2(clumpX, clumpY, s + 3) - 0.5) * 2
  } else if (kind === "burst") {
    // how far out this dot is thrown
    out[at] = 0.6 + 0.8 * hash1(id, s)
  } else if (kind === "drift") {
    // each clump rides its own current; neighbours inside a clump move together, with a little
    // spread of their own so the clump loosens in flight
    out[at] = (noise2(clumpX, clumpY, s + 11) - 0.5) * 0.9 + (hash1(id, s + 1) - 0.5) * 0.2
    out[at + 1] = (noise2(clumpX, clumpY, s + 23) - 0.5) * 0.9 + (hash1(id, s + 2) - 0.5) * 0.2
    out[at + 2] = (noise2(clumpX, clumpY, s + 37) - 0.5) * 0.9 + (hash1(id, s + 3) - 0.5) * 0.2
  }
}

/**
 * Where a dot is along its path. p0 and p1 are its old and new 3D homes, `e` its progress, c the
 * centre the shapes turn round, `scale` the shapes' size, and w0, w1, w2 the dot's own wander from
 * `pathWander`.
 */
export function pathPoint(
  kind: PathKind,
  p0: Vec3,
  p1: Vec3,
  e: number,
  c: Vec3,
  scale: number,
  o: Required<ChangeOptions>,
  w0: number,
  w1: number,
  w2: number,
  out: [number, number, number],
): [number, number, number] {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2]
  const dist = Math.hypot(dx, dy, dz)
  // a dot with nowhere to go stays put: the wander grows with the length of the trip
  const amp = clamp(dist / (0.35 * scale), 0, 1) * o.amount
  const arc = Math.sin(Math.PI * clamp(e, 0, 1))
  out[0] = p0[0] + dx * e
  out[1] = p0[1] + dy * e
  out[2] = p0[2] + dz * e
  // a smear is straight; its look comes from the order of departures (see `departure`)
  if (kind === "straight" || kind === "smear" || amp === 0) return out
  if (kind === "swirl") {
    // turn round the upright axis through c, radius and height blended between the two homes
    const a0 = Math.atan2(p0[2] - c[2], p0[0] - c[0])
    const a1 = Math.atan2(p1[2] - c[2], p1[0] - c[0])
    let da = a1 - a0
    while (da > Math.PI) da -= Math.PI * 2
    while (da < -Math.PI) da += Math.PI * 2
    // every dot turns the same way, so the cloud reads as one swirl
    da += o.turns * Math.PI * 2 * amp
    const r0 = Math.hypot(p0[0] - c[0], p0[2] - c[2])
    const r1 = Math.hypot(p1[0] - c[0], p1[2] - c[2])
    const a = a0 + da * e
    const r = mix(r0, r1, e) + arc * 0.35 * scale * amp
    out[0] = c[0] + Math.cos(a) * r
    out[2] = c[2] + Math.sin(a) * r
    out[1] = mix(p0[1], p1[1], e) + arc * 0.12 * scale * amp * w0
    return out
  }
  if (kind === "burst") {
    // out from the centre along the line from c through the midpoint, then back in
    let mx = (p0[0] + p1[0]) / 2 - c[0], my = (p0[1] + p1[1]) / 2 - c[1], mz = (p0[2] + p1[2]) / 2 - c[2]
    const ml = Math.hypot(mx, my, mz) || 1
    mx /= ml
    my /= ml
    mz /= ml
    const k = arc * 0.7 * scale * amp * w0
    out[0] += mx * k
    out[1] += my * k
    out[2] += mz * k
    return out
  }
  // drift: the dot rides its clump's current out and back
  const k = arc * scale * amp
  out[0] += w0 * k
  out[1] += w1 * k + arc * 0.12 * scale * amp
  out[2] += w2 * k
  return out
}

/** The size of a dot along its trip: it grows to the travelling size as it leaves, and takes its lit size as it lands. */
export function travelRadius(u: number, r0: number, r1: number, rTravel: number): number {
  if (u <= 0) return r0
  if (u >= 1) return r1
  const rise = smoothstep(0, 0.18, u)
  const land = smoothstep(0.78, 1, u)
  return mix(mix(r0, rTravel, rise), r1, land)
}
