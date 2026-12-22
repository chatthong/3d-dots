import { mkdirSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { describe, expect, it } from "vitest"
import {
  ball,
  bucket,
  clipFrameIndex,
  clipSource,
  createScene,
  dotScreen,
  dotText,
  icosphere,
  newHit,
  newRay,
  place,
  Player,
  rocket,
  setRay,
  shapeSource,
  stl,
  timeline,
  writeStl,
} from "../src/core/index.js"
import { openVideoWriter } from "../src/node/video.js"
import { pixelCoverage } from "../src/node/raster.js"

/** Bugs found by the independent review, each held down by a test. */

const view = { width: 400, height: 400 }
const make = () => new Player(createScene(), dotScreen({ across: 40 }), view)

describe("no dot vanishes, even when the target has nothing on screen", () => {
  for (const [name, empty] of [
    ["an empty word", () => dotText("")],
    ["a shape out of view", () => place(ball(), { position: [50, 0, 0] })],
  ] as const) {
    it(`${name}: the dots hold their place, and the change back moves them`, () => {
      const p = make()
      p.show(ball())
      const start = p.frame(0).count
      p.change(empty(), { seconds: 0.5 })
      for (const t of [0.25, 0.5, 0.6, 2]) expect(p.frame(t).count).toBe(start)
      p.change(ball(), { seconds: 0.5 }, 2)
      expect(p.changing).toBe(true)
      expect(p.frame(2.2).count).toBeGreaterThanOrEqual(start)
      expect(p.frame(3).count).toBe(start)
    })
  }
})

it("an option given as undefined counts as unset", () => {
  const p = make()
  p.show(ball())
  p.frame(0)
  let done = false
  p.change(bucket(), { seconds: undefined, stagger: undefined, path: undefined }).then(() => (done = true))
  const mid = p.frame(0.3)
  for (let i = 0; i < mid.count; i++) {
    expect(Number.isFinite(mid.x[i])).toBe(true)
    expect(Number.isFinite(mid.r[i])).toBe(true)
  }
  p.frame(0.7)
  expect(p.changing).toBe(false)
  return Promise.resolve().then(() => expect(done).toBe(true))
})

it("changing into a turning shape: no dot jumps across the screen", () => {
  const jumpOf = (target: Parameters<Player["change"]>[0]) => {
    const p = make()
    p.show(ball())
    p.frame(0)
    p.change(target, { seconds: 0.6, path: "straight", stagger: 0 })
    let prev = p.frame(0)
    let worst = 0
    // in flight only: at rest a frame lists homes, not dots, so index i is no longer the same dot
    for (let t = 0.01; t < 0.595; t += 0.01) {
      const f = p.frame(t)
      for (let i = 0; i < Math.min(f.count, prev.count); i++) worst = Math.max(worst, Math.hypot(f.x[i] - prev.x[i], f.y[i] - prev.y[i]))
      prev = f
    }
    return worst
  }
  const still = jumpOf(rocket())
  const turning = jumpOf(shapeSource(rocket(), { spin: 0.1 }))
  // one 10 ms step of a 0.6 s trip; the dot spacing is 10 px
  expect(still).toBeLessThan(15)
  expect(turning).toBeLessThan(25)
})

it("a clip shows frame i at exactly i / fps, at any frame rate", () => {
  for (const fps of [24, 25, 29.97, 30, 60]) {
    const clip = { fps, width: 1, height: 1, frames: Array.from({ length: 2000 }, () => new Uint8Array(1)) }
    for (let i = 0; i < 2000; i++) expect(clipFrameIndex(clip, i / fps, { loop: false })).toBe(i)
  }
})

it("a clip starts from its first frame when it is shown, not from the player's clock", () => {
  const white = new Uint8Array(16).fill(255), black = new Uint8Array(16)
  const src = clipSource({ fps: 10, width: 4, height: 4, frames: [white, black, black] }, { loop: false })
  const p = make()
  p.show(ball())
  p.frame(3)
  p.change(src, { seconds: 0 }, 3)
  const ctx = { scene: createScene(), screen: dotScreen({ across: 40 }), view }
  expect(src.homes(ctx, 3).count).toBeGreaterThan(0)
  expect(src.homes(ctx, 3.15).count).toBe(0)
})

it("a model shaded with a crease of 0 has every facing direction set", () => {
  const s = stl(writeStl(icosphere(3)), { up: "y", smooth: 0 })
  const h = newHit()
  let bad = 0
  for (let y = -0.9; y <= 0.9; y += 0.05) {
    for (let x = -0.9; x <= 0.9; x += 0.05) {
      if (!s.intersect(setRay(newRay(), x, y, 5, 0, 0, -1), 0, Infinity, h)) continue
      if (Math.abs(Math.hypot(h.nx, h.ny, h.nz) - 1) > 1e-3) bad++
    }
  }
  expect(bad).toBe(0)
})

it("playing a film again starts with the lights it first had", () => {
  const p = make()
  const first = p.scene.lights
  const tl = timeline([
    { to: ball(), hold: 1 },
    { to: bucket(), lights: [{ kind: "sun", position: [1, 1, 1] }], hold: 1 },
  ])
  tl.drive(p, 0)
  tl.drive(p, 1.5)
  expect(p.scene.lights[0].kind).toBe("sun")
  tl.reset()
  tl.drive(p, 0)
  expect(p.scene.lights).toEqual(first)
})

it("a frame handed out is not changed by later frames", () => {
  const scene = createScene({ lights: [{ kind: "lamp", position: [-3, 1, 2], orbit: { period: 3 } }] })
  const p = new Player(scene, dotScreen({ across: 30 }), view)
  p.show(ball())
  const a = p.frame(0)
  const kept = Float32Array.from(a.r)
  const b = p.frame(1.5)
  expect(Array.from(a.r)).toEqual(Array.from(kept))
  expect(a.r).not.toBe(b.r)
})

it("a small dot keeps its true light wherever it falls on the pixel grid", () => {
  for (const r of [0.2, 0.3, 0.6, 1.3, 3]) {
    for (const [ox, oy] of [[0.5, 0.5], [0, 0], [0.25, 0.8], [0.9, 0.1]]) {
      const cx = 10 + ox, cy = 10 + oy
      let sum = 0
      for (let y = 5; y < 16; y++) for (let x = 5; x < 16; x++) sum += pixelCoverage(x, y, cx, cy, r)
      expect(Math.abs(sum - Math.PI * r * r) / (Math.PI * r * r)).toBeLessThan(0.02)
    }
  }
})

describe("video output fails loudly", () => {
  it("when ffmpeg is missing", async () => {
    const w = openVideoWriter(".work/never.mp4", 4, 4, 30, "/nonexistent/ffmpeg")
    await expect((async () => {
      for (let i = 0; i < 5; i++) await w.write(new Uint8Array(48))
      await w.close()
    })()).rejects.toThrow(/ffmpeg/)
  })

  const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0
  it.skipIf(!hasFfmpeg)("an odd size is padded to even and the file is written", async () => {
    mkdirSync(".work", { recursive: true })
    const w = openVideoWriter(".work/test-odd.mp4", 21, 9, 30)
    for (let i = 0; i < 10; i++) await w.write(new Uint8Array(21 * 9 * 3).fill(i * 20))
    await w.close()
    const probe = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=width,height,nb_read_frames", "-of", "csv=p=0", ".work/test-odd.mp4"])
    expect(String(probe.stdout).trim()).toBe("22,10,10")
  })
})
