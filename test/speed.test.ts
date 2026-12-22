import { describe, expect, it } from "vitest"
import {
  ball,
  box,
  bucket,
  CHANGE_DEFAULTS,
  createScene,
  cube,
  cylinder,
  dotScreen,
  pair,
  pathWander,
  place,
  Player,
  rocket,
  shapeSource,
  sphere,
  toSource,
  type Shape,
} from "../src/core/index.js"

/** The shortcuts taken for speed must not change the picture. */

const view = { width: 240, height: 240 }
const ctxFor = (lights: ReturnType<typeof createScene>["lights"]) => ({
  scene: createScene({ lights }),
  screen: dotScreen({ across: 36 }),
  view,
})

describe("a shape that cannot shadow itself is lit without shadow rays, and looks the same", () => {
  const forceRays = (s: Shape): Shape => ({ kind: s.kind, bounds: s.bounds, intersect: s.intersect.bind(s), selfShadows: true })
  for (const [name, make] of [
    ["ball", () => sphere({ radius: 1 })],
    ["box", () => place(box({ size: [1.3, 1.3, 1.3] }), { rotation: [0.4, 0.6, 0] })],
    ["closed cylinder", () => place(cylinder({ radius: 0.7, height: 1.5 }), { rotation: [0.5, 0, 0.3] })],
  ] as const) {
    for (const [lightName, lights] of [
      ["a hard lamp", [{ kind: "lamp" as const, position: [-3, 2, 3] as [number, number, number] }]],
      ["a soft lamp", [{ kind: "lamp" as const, position: [-3, 2, 3] as [number, number, number], size: 1.2 }]],
      ["a sun and a sky", [{ kind: "sun" as const, position: [1, 0.2, 0.3] as [number, number, number] }, { kind: "sky" as const, strength: 0.2 }]],
    ] as const) {
      it(`${name} under ${lightName}`, () => {
        const shape = make()
        expect(shape.selfShadows).toBe(false)
        const quick = shapeSource(shape).homes(ctxFor([...lights]), 0)
        const full = shapeSource(forceRays(shape)).homes(ctxFor([...lights]), 0)
        expect(quick.count).toBe(full.count)
        let worst = 0, sum = 0
        for (let i = 0; i < quick.count; i++) {
          const d = Math.abs(quick.r[i] - full.r[i])
          worst = Math.max(worst, d)
          sum += d
        }
        if (lightName === "a soft lamp") {
          // Under a soft light the two differ in a few dots at the very edge of the light, and the
          // quick way is the exact one: a ray that heads back through the surface is blocked. The
          // ray-sending way starts each ray a hair above the surface so it cannot hit its own
          // starting point, and at the edge of the light a few such rays slip past the curve.
          expect(worst).toBeLessThan(0.3)
          expect(sum / quick.count).toBeLessThan(0.01)
        } else {
          // the same picture to within a hundredth of a pixel
          expect(worst).toBeLessThan(0.01)
        }
      })
    }
  }

  it("shapes that can shadow themselves are not marked: an open bucket, a rocket", () => {
    expect(bucket().selfShadows).not.toBe(false)
    expect(rocket().selfShadows).not.toBe(false)
    expect(ball().selfShadows).toBe(false)
    expect(cube().selfShadows).toBe(false)
  })
})

it("sky light still reaches less of the inside of a bucket than its outside", () => {
  const h = shapeSource(bucket()).homes(ctxFor([{ kind: "sky", strength: 1 }]), 0)
  // the opening is in the upper part of the picture, the outside wall in the lower part
  let inside = 0, insideN = 0, outside = 0, outsideN = 0
  for (let i = 0; i < h.count; i++) {
    if (Math.abs(h.x[i] - 120) > 25) continue
    if (h.y[i] < 95) { inside += h.r[i]; insideN++ }
    else if (h.y[i] > 150) { outside += h.r[i]; outsideN++ }
  }
  expect(insideN).toBeGreaterThan(3)
  expect(outsideN).toBeGreaterThan(3)
  expect(inside / insideN).toBeLessThan((outside / outsideN) * 0.9)
})

describe("work is kept, not repeated", () => {
  it("a shape keeps its source, so its rays are sent once", () => {
    const b = ball()
    expect(toSource(b)).toBe(toSource(b))
    const ctx = ctxFor(createScene().lights)
    expect(toSource(b).homes(ctx, 0)).toBe(toSource(b).homes(ctx, 0))
  })

  it("a prepared shape is ready: the change to it pairs with the homes already made", () => {
    const p = new Player(createScene(), dotScreen({ across: 36 }), view)
    const a = ball(), b = bucket()
    p.show(a)
    p.frame(0)
    p.prepare(b)
    const ready = toSource(b).homes({ scene: p.scene, screen: p.screen, view: p.view }, 0)
    p.change(b, { seconds: 0.4 })
    p.frame(0.5)
    expect(toSource(b).homes({ scene: p.scene, screen: p.screen, view: p.view }, 0.5)).toBe(ready)
  })

  it("a dot's wander is fixed for the whole flight and the same for the same seed", () => {
    const o = { ...CHANGE_DEFAULTS }
    const a = new Float32Array(3), b = new Float32Array(3)
    pathWander("drift", 1.3, 2.7, 5, o, a, 0)
    pathWander("drift", 1.3, 2.7, 5, o, b, 0)
    expect(Array.from(a)).toEqual(Array.from(b))
    expect(a.some((v) => v !== 0)).toBe(true)
    pathWander("drift", 1.3, 2.7, 5, { ...o, seed: 2 }, b, 0)
    expect(Array.from(a)).not.toEqual(Array.from(b))
  })
})

it("pairing thirty thousand dots still fills every home and uses every dot", () => {
  const n = 30000
  const pts = (shift: number) => ({
    count: n,
    x: Float32Array.from({ length: n }, (_, i) => (i % 200) * 3 + shift),
    y: Float32Array.from({ length: n }, (_, i) => Math.floor(i / 200) * 3 + shift),
  })
  const t0 = performance.now()
  const p = pair(pts(0), pts(40), "near")
  const ms = performance.now() - t0
  expect(new Set(p.from).size).toBe(n)
  expect(new Set(p.to).size).toBe(n)
  // generous: it takes about 40 ms on an M1; the point is that it is not seconds
  expect(ms).toBeLessThan(1500)
})
