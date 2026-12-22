import { cameraBasis, project } from "./camera.js"
import type { Frame } from "./frame.js"
import type { Homes } from "./homes.js"
import { pair } from "./match.js"
import { toSource } from "./render.js"
import type { DotScreen } from "./screen.js"
import { cameraKey, type Scene } from "./scene.js"
import type { RenderContext, Showable, Source, View } from "./source.js"
import {
  changeOptions,
  departure,
  ease,
  localProgress,
  pathPoint,
  pathWander,
  travelRadius,
  type ChangeOptions,
} from "./transition.js"
import type { Vec3 } from "./vec.js"

interface Transition {
  target: Source
  /** the target's homes when the dots were paired; `to` indexes these */
  frozen: Homes
  start: number
  o: Required<ChangeOptions>
  count: number
  /** start of each dot: screen place, 3D place, radius, colour (index into `palette`) */
  sx: Float32Array; sy: Float32Array
  p0x: Float32Array; p0y: Float32Array; p0z: Float32Array
  r0: Float32Array
  c0: Uint8Array
  /** the home (in `frozen`) each dot lands on, or -1 when the target had no homes at all */
  to: Int32Array
  delay: Float32Array
  /** three numbers per dot that make its wander its own, worked out once (see `pathWander`) */
  wander: Float32Array
  center: Vec3
  scale: number
  palette: (string | null)[]
  resolve: () => void
  /**
   * Where each dot's start, and each paired home, falls on screen through the camera. They do not
   * change during a flight unless the camera or viewport does, so they are worked out once and kept
   * under `projKey`.
   */
  projKey: string
  a0x: Float32Array; a0y: Float32Array
  h1x: Float32Array; h1y: Float32Array
}

/** Every dot as it is at one moment: where it is on screen and in 3D, its size and colour. */
interface DotState {
  count: number
  sx: Float32Array; sy: Float32Array
  px: Float32Array; py: Float32Array; pz: Float32Array
  r: Float32Array
  color: Uint8Array
  palette: (string | null)[]
  spacing: number
  center: Vec3
}

const NONE = new Float32Array(0)

const stateOf = (h: Homes): DotState => ({
  count: h.count,
  sx: h.x, sy: h.y,
  px: h.px, py: h.py, pz: h.pz,
  r: h.r,
  color: h.color,
  palette: h.palette,
  spacing: h.spacing,
  center: h.center,
})

/**
 * The player holds one dot set and the source it is showing. It is pure: give it a time, it gives back
 * a frame. Outputs (a canvas, a picture writer, a video writer) call `frame(t)` and draw what comes back.
 */
export class Player {
  private ctx: RenderContext
  private current: Source | null = null
  private trans: Transition | null = null
  /** the size of the dot set; it only ever grows (by splitting dots in place) */
  private dots = 0
  /**
   * The dots as they last stood with somewhere to stand. When what is shown has no homes at all (a
   * shape out of view, a dark picture), the dots hold here: a dot never vanishes.
   */
  private hold: DotState | null = null
  private lastT = 0

  constructor(scene: Scene, screen: DotScreen, view: View) {
    this.ctx = { scene, screen, view }
  }

  get scene(): Scene {
    return this.ctx.scene
  }
  get screen(): DotScreen {
    return this.ctx.screen
  }
  get view(): View {
    return this.ctx.view
  }
  /** How many dots the set holds. */
  get dotCount(): number {
    return this.dots
  }
  /** True while a change of shape is under way. */
  get changing(): boolean {
    return this.trans !== null
  }
  /** What is shown now, or the target of the change under way. */
  get showing(): Source | null {
    return this.trans?.target ?? this.current
  }

  /** New camera or lights. A change under way carries on and lands where the target now is. */
  setScene(scene: Scene) {
    this.ctx = { ...this.ctx, scene }
  }

  /**
   * A new viewport size. The screen is laid out again, so a change under way lands at once: its
   * pixel places belong to the old layout.
   */
  setView(view: View) {
    if (view.width === this.ctx.view.width && view.height === this.ctx.view.height) return
    this.land()
    this.hold = null
    this.ctx = { ...this.ctx, view }
  }

  /** A new grain or tone. The dot set is laid out again from the new screen. */
  setScreen(screen: DotScreen) {
    this.land()
    this.hold = null
    this.ctx = { ...this.ctx, screen }
    this.dots = 0
  }

  /**
   * Get a shape ready ahead of time: send its rays for this screen and viewport now, so that showing
   * it or changing to it later starts at once. Worth calling for the next shape while the current one
   * rests, or for every shape of a page when it loads.
   */
  prepare(target: Showable): void {
    toSource(target).homes(this.ctx, this.lastT)
  }

  /** Show a shape at once, with no change. Use it for the first picture. */
  show(target: Showable): void {
    this.trans?.resolve()
    this.trans = null
    this.current = toSource(target)
    this.current.begin?.(this.lastT)
    this.dots = 0
    this.hold = null
  }

  /**
   * Change to another shape by moving the dots. Resolves when every dot has landed. A change started
   * while another is under way starts from wherever the dots are in flight.
   */
  change(target: Showable, options: ChangeOptions = {}, at?: number): Promise<void> {
    const t = at ?? this.lastT
    const src = toSource(target)
    const o = changeOptions(options)
    return new Promise<void>((resolve) => {
      const from = this.snapshot(t)
      this.trans?.resolve()
      this.trans = null
      src.begin?.(t)
      if (!from || from.count === 0 || o.seconds <= 0) {
        // nothing to move yet (the first picture), or no time to move in (reduced motion): cut
        if (from && from.count > 0) this.hold = from
        this.current = src
        this.dots = Math.max(this.dots, from?.count ?? 0)
        resolve()
        return
      }
      const targetHomes = src.homes(this.ctx, t)
      const pairing = pair(
        { count: from.count, x: from.sx, y: from.sy },
        { count: targetHomes.count, x: targetHomes.x, y: targetHomes.y },
        o.match,
        o.seed,
        this.dots,
      )
      const n = pairing.count
      const tr: Transition = {
        target: src,
        frozen: targetHomes,
        start: t,
        o,
        count: n,
        sx: new Float32Array(n), sy: new Float32Array(n),
        p0x: new Float32Array(n), p0y: new Float32Array(n), p0z: new Float32Array(n),
        r0: new Float32Array(n),
        c0: new Uint8Array(n),
        to: pairing.to,
        delay: new Float32Array(n),
        wander: new Float32Array(n * 3),
        center: [0, 0, 0],
        scale: 1,
        palette: [...from.palette],
        resolve,
        projKey: "",
        a0x: new Float32Array(n), a0y: new Float32Array(n),
        h1x: new Float32Array(targetHomes.count), h1y: new Float32Array(targetHomes.count),
      }
      const spacing = targetHomes.spacing || from.spacing
      const cellSize = Math.max(1, o.clump) * spacing
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
      const grow = (x: number, y: number, z: number) => {
        if (x < x0) x0 = x
        if (y < y0) y0 = y
        if (z < z0) z0 = z
        if (x > x1) x1 = x
        if (y > y1) y1 = y
        if (z > z1) z1 = z
      }
      for (let i = 0; i < n; i++) {
        const f = pairing.from[i]
        tr.sx[i] = from.sx[f]
        tr.sy[i] = from.sy[f]
        tr.p0x[i] = from.px[f]
        tr.p0y[i] = from.py[f]
        tr.p0z[i] = from.pz[f]
        tr.r0[i] = from.r[f]
        tr.c0[i] = from.color[f]
        tr.delay[i] = departure(from.sx[f], from.sy[f], spacing, o)
        pathWander(o.path, from.sx[f] / cellSize, from.sy[f] / cellSize, i, o, tr.wander, i * 3)
        grow(from.px[f], from.py[f], from.pz[f])
      }
      for (let j = 0; j < targetHomes.count; j++) grow(targetHomes.px[j], targetHomes.py[j], targetHomes.pz[j])
      if (o.path === "smear") {
        // a wipe: each dot leaves when the sweep line reaches it
        const a = (o.direction * Math.PI) / 180
        const ux = Math.cos(a), uy = Math.sin(a)
        let lo = Infinity, hi = -Infinity
        for (let i = 0; i < n; i++) {
          const k = tr.sx[i] * ux + tr.sy[i] * uy
          tr.delay[i] = k
          if (k < lo) lo = k
          if (k > hi) hi = k
        }
        const span = hi - lo || 1
        for (let i = 0; i < n; i++) tr.delay[i] = (tr.delay[i] - lo) / span
      }
      tr.scale = Number.isFinite(x0) ? Math.max(0.25, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2) : 1
      const c1 = targetHomes.count > 0 ? targetHomes.center : from.center
      tr.center = [(from.center[0] + c1[0]) / 2, (from.center[1] + c1[1]) / 2, (from.center[2] + c1[2]) / 2]
      this.trans = tr
      this.current = src
      this.dots = n
    })
  }

  /** The frame at time `t`, in seconds. Times should not run backward while a change is under way. */
  frame(t: number): Frame {
    this.lastT = t
    const tr = this.trans
    const { width, height } = this.ctx.view
    if (!tr) {
      if (!this.current) return emptyFrame(this.ctx.view)
      const h = this.current.homes(this.ctx, t)
      if (h.count === 0) {
        const held = this.hold
        if (!held) return emptyFrame(this.ctx.view)
        return { count: held.count, x: held.sx, y: held.sy, r: held.r, color: held.color, palette: held.palette, width, height }
      }
      this.hold = stateOf(h)
      this.dots = Math.max(this.dots, h.count)
      return { count: h.count, x: h.x, y: h.y, r: h.r, color: h.color, palette: h.palette, width, height }
    }
    const local = t - tr.start
    if (local >= tr.o.seconds) {
      // every dot has landed; with nowhere to land, they hold where they are
      const live = tr.target.homes(this.ctx, t)
      if (live.count === 0) this.hold = this.evaluate(tr, t, true)
      this.trans = null
      tr.resolve()
      return this.frame(t)
    }
    const s = this.evaluate(tr, t)
    return { count: s.count, x: s.sx, y: s.sy, r: s.r, color: s.color, palette: s.palette, width, height }
  }

  /** End a change at once, landing every dot. */
  private land() {
    const tr = this.trans
    if (!tr) return
    this.trans = null
    this.current = tr.target
    tr.resolve()
  }

  /**
   * Where every dot of a change is at time t, on screen and in 3D.
   *
   * Each dot flies to its home. When the target's homes are the very ones it was paired with (a still
   * shape, even under a moving light), the home is used as it is. When they have been laid out again
   * (a shape on a turntable, a playing clip, a new camera), the dot follows its home by its honeycomb
   * cell, or to the nearest home if that cell is gone, so it never jumps across the screen.
   */
  private evaluate(tr: Transition, t: number, want3d = false): DotState {
    const n = tr.count
    const local = t - tr.start
    const { width, height } = this.ctx.view
    const b = cameraBasis(this.ctx.scene.camera, width, height)
    const live = tr.target.homes(this.ctx, t)
    const same = live === tr.frozen
    const find = locator(tr.frozen, live)
    const out: DotState = {
      count: n,
      sx: new Float32Array(n), sy: new Float32Array(n),
      // the 3D places are only needed when a new change starts from this one
      px: want3d ? new Float32Array(n) : NONE, py: want3d ? new Float32Array(n) : NONE, pz: want3d ? new Float32Array(n) : NONE,
      r: new Float32Array(n),
      color: new Uint8Array(n),
      palette: tr.palette,
      spacing: live.count > 0 ? live.spacing : tr.frozen.spacing,
      center: live.count > 0 ? live.center : tr.frozen.center,
    }
    // Where the starts and the paired homes fall on screen: the same on every frame of the flight
    // unless the camera or viewport changes, so they are worked out once.
    const projKey = `${cameraKey(this.ctx.scene.camera)}|${width}x${height}`
    if (tr.projKey !== projKey) {
      const q = { x: 0, y: 0, depth: 0 }
      for (let i = 0; i < n; i++) {
        project(b, tr.p0x[i], tr.p0y[i], tr.p0z[i], q)
        tr.a0x[i] = q.x
        tr.a0y[i] = q.y
      }
      const f = tr.frozen
      for (let k = 0; k < f.count; k++) {
        project(b, f.px[k], f.py[k], f.pz[k], q)
        tr.h1x[k] = q.x
        tr.h1y[k] = q.y
      }
      tr.projKey = projKey
    }
    // the target's colours, added to the palette as they are first seen
    const mapPalette = (pal: (string | null)[]) =>
      pal.map((c) => {
        let i = tr.palette.indexOf(c)
        if (i < 0) {
          i = tr.palette.length
          tr.palette.push(c)
        }
        return i
      })
    const liveMap = mapPalette(live.palette)
    const frozenMap = same ? liveMap : mapPalette(tr.frozen.palette)
    const rTravel = tr.o.travelSize * out.spacing
    const pr = { x: 0, y: 0, depth: 0 }
    const a1 = { x: 0, y: 0, depth: 0 }
    const p = [0, 0, 0] as [number, number, number]
    // two scratch points, written afresh for each dot, so the loop makes no garbage
    const p0 = [0, 0, 0] as [number, number, number]
    const p1 = [0, 0, 0] as [number, number, number]
    const path = tr.o.path, settle = tr.o.settle, wander = tr.wander
    for (let i = 0; i < n; i++) {
      const k = tr.to[i]
      const u = localProgress(local, tr.delay[i], tr.o)
      if (k < 0 || u <= 0) {
        // Not yet left (or, with k < 0, the target had no homes at all and a dot may not vanish):
        // the dot is exactly where it started.
        out.sx[i] = tr.sx[i]
        out.sy[i] = tr.sy[i]
        if (want3d) {
          out.px[i] = tr.p0x[i]
          out.py[i] = tr.p0y[i]
          out.pz[i] = tr.p0z[i]
        }
        out.r[i] = tr.r0[i]
        out.color[i] = tr.c0[i]
        continue
      }
      // the home to land on: the live one when it can be found, else the one paired with
      const j = find(k)
      const h = j >= 0 ? live : tr.frozen
      const hi = j >= 0 ? j : k
      if (u >= 1) {
        // landed: the dot is exactly on its home
        out.sx[i] = h.x[hi]
        out.sy[i] = h.y[hi]
        if (want3d) {
          out.px[i] = h.px[hi]
          out.py[i] = h.py[hi]
          out.pz[i] = h.pz[hi]
        }
        out.r[i] = h.r[hi]
        out.color[i] = (j >= 0 ? liveMap : frozenMap)[h.color[hi]] ?? 0
        continue
      }
      const e = ease(u, settle)
      p0[0] = tr.p0x[i]
      p0[1] = tr.p0y[i]
      p0[2] = tr.p0z[i]
      p1[0] = h.px[hi]
      p1[1] = h.py[hi]
      p1[2] = h.pz[hi]
      pathPoint(path, p0, p1, e, tr.center, tr.scale, tr.o, wander[i * 3], wander[i * 3 + 1], wander[i * 3 + 2], p)
      project(b, p[0], p[1], p[2], pr)
      // Travel happens in 3D, but a dot must leave from exactly its old screen place and land on
      // exactly its new one; this correction fades from one to the other along the way.
      let a1x: number, a1y: number
      if (same || j < 0) {
        a1x = tr.h1x[k]
        a1y = tr.h1y[k]
      } else {
        project(b, p1[0], p1[1], p1[2], a1)
        a1x = a1.x
        a1y = a1.y
      }
      const w = Math.min(1, Math.max(0, e))
      out.sx[i] = pr.x + (tr.sx[i] - tr.a0x[i]) * (1 - w) + (h.x[hi] - a1x) * w
      out.sy[i] = pr.y + (tr.sy[i] - tr.a0y[i]) * (1 - w) + (h.y[hi] - a1y) * w
      if (want3d) {
        out.px[i] = p[0]
        out.py[i] = p[1]
        out.pz[i] = p[2]
      }
      out.r[i] = travelRadius(u, tr.r0[i], h.r[hi], rTravel)
      out.color[i] = u < 0.5 ? tr.c0[i] : (j >= 0 ? liveMap : frozenMap)[h.color[hi]] ?? 0
    }
    return out
  }

  /** Every dot as it is at time t. */
  private snapshot(t: number): DotState | null {
    const tr = this.trans
    if (tr) return this.evaluate(tr, t, true)
    if (!this.current) return null
    const h = this.current.homes(this.ctx, t)
    if (h.count === 0) return this.hold
    return stateOf(h)
  }
}

/**
 * For a home of `frozen`, the index of the same home in `live`: by honeycomb cell, else the nearest
 * home on screen, else -1 when `live` is empty. When `live` is `frozen`, the index itself.
 */
function locator(frozen: Homes, live: Homes): (k: number) => number {
  if (live === frozen) return (k) => k
  if (live.count === 0) return () => -1
  const byCell = new Map<number, number>()
  for (let j = 0; j < live.count; j++) if (live.cell[j] >= 0) byCell.set(live.cell[j], j)
  // buckets of live homes, two spacings wide, for the nearest-home search
  const size = Math.max(1e-3, (live.spacing || 1) * 2)
  const buckets = new Map<string, number[]>()
  for (let j = 0; j < live.count; j++) {
    const key = `${Math.floor(live.x[j] / size)},${Math.floor(live.y[j] / size)}`
    let list = buckets.get(key)
    if (!list) buckets.set(key, (list = []))
    list.push(j)
  }
  const cache = new Map<number, number>()
  return (k) => {
    const hit = cache.get(k)
    if (hit !== undefined) return hit
    let j = frozen.cell[k] >= 0 ? byCell.get(frozen.cell[k]) ?? -1 : -1
    if (j >= 0 && Math.abs(live.x[j] - frozen.x[k]) + Math.abs(live.y[j] - frozen.y[k]) > size * 2) j = -1
    if (j < 0) {
      const x = frozen.x[k], y = frozen.y[k]
      const bx = Math.floor(x / size), by = Math.floor(y / size)
      let best = Infinity
      for (let ring = 0; ring < 64 && j < 0; ring++) {
        for (let dy = -ring; dy <= ring; dy++) {
          for (let dx = -ring; dx <= ring; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue
            const list = buckets.get(`${bx + dx},${by + dy}`)
            if (!list) continue
            for (const c of list) {
              const d = (live.x[c] - x) ** 2 + (live.y[c] - y) ** 2
              if (d < best) {
                best = d
                j = c
              }
            }
          }
        }
      }
      if (j < 0) {
        for (let c = 0; c < live.count; c++) {
          const d = (live.x[c] - x) ** 2 + (live.y[c] - y) ** 2
          if (d < best) {
            best = d
            j = c
          }
        }
      }
    }
    cache.set(k, j)
    return j
  }
}

function emptyFrame(view: View): Frame {
  return {
    count: 0,
    x: new Float32Array(0),
    y: new Float32Array(0),
    r: new Float32Array(0),
    color: new Uint8Array(0),
    palette: [null],
    width: view.width,
    height: view.height,
  }
}
