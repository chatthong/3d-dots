import { describe, expect, it } from "vitest"
import {
  ball,
  bucket,
  createScene,
  dotScreen,
  ease,
  pair,
  Player,
  rocket,
  travelRadius,
} from "../src/core/index.js"

const pts = (xy: number[][]) => ({ count: xy.length, x: xy.map((p) => p[0]), y: xy.map((p) => p[1]) })

describe("matching dots to homes", () => {
  it("with more dots than homes, every home gets a dot and spares share", () => {
    const from = pts([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]])
    const to = pts([[0, 1], [5, 1]])
    const p = pair(from, to, "near")
    expect(p.count).toBe(6)
    expect(new Set(p.to)).toEqual(new Set([0, 1]))
    expect(new Set(p.from).size).toBe(6)
  })

  it("with more homes than dots, the dot set grows by splitting: every home is filled", () => {
    const from = pts([[0, 0], [5, 0]])
    const to = pts([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]])
    const p = pair(from, to, "near")
    expect(p.count).toBe(6)
    expect(new Set(p.to).size).toBe(6)
    // every starting dot is used, none comes from nowhere
    for (const f of p.from) expect([0, 1]).toContain(f)
  })

  it("near keeps trips short", () => {
    const n = 200
    const a = Array.from({ length: n }, (_, i) => [i % 20, Math.floor(i / 20)])
    const b = a.map(([x, y]) => [x + 0.3, y + 0.2])
    const near = pair(pts(a), pts(b), "near")
    const mixed = pair(pts(a), pts(b), "mixed")
    const len = (p: ReturnType<typeof pair>) =>
      [...p.to.keys()].reduce((s, i) => s + Math.hypot(a[p.from[i]][0] - b[p.to[i]][0], a[p.from[i]][1] - b[p.to[i]][1]), 0)
    expect(len(near)).toBeLessThan(len(mixed) / 4)
  })

  it("the set never shrinks below the dots it already has", () => {
    const p = pair(pts([[0, 0]]), pts([[1, 1]]), "near", 1, 5)
    expect(p.count).toBe(5)
  })
})

describe("timing", () => {
  it("ease starts at 0, ends at 1, and overshoots before settling when asked", () => {
    expect(ease(0, 1.2)).toBe(0)
    expect(ease(1, 1.2)).toBe(1)
    const peak = Math.max(...Array.from({ length: 100 }, (_, i) => ease(i / 100, 1.2)))
    expect(peak).toBeGreaterThan(1)
    const flat = Math.max(...Array.from({ length: 100 }, (_, i) => ease(i / 100, 0)))
    expect(flat).toBeLessThanOrEqual(1)
  })

  it("a travelling dot is large in flight and lands at its lit size", () => {
    expect(travelRadius(0, 0, 3, 5)).toBe(0)
    expect(travelRadius(0.5, 0, 3, 5)).toBeCloseTo(5)
    expect(travelRadius(1, 0, 3, 5)).toBe(3)
  })
})

describe("the player", () => {
  const make = () => new Player(createScene(), dotScreen({ across: 30 }), { width: 200, height: 200 })

  it("moves the same dots: the count during a change is the larger of the two shapes, and never drops", () => {
    const p = make()
    p.show(ball())
    const rest = p.frame(0).count
    let done = false
    p.change(bucket(), { seconds: 0.5 }).then(() => (done = true))
    const mid = p.frame(0.25)
    expect(mid.count).toBeGreaterThanOrEqual(rest)
    const counts: number[] = []
    for (let t = 0; t <= 0.5; t += 0.05) counts.push(p.frame(t).count)
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(rest)
    p.frame(0.6)
    return Promise.resolve().then(() => expect(done).toBe(true))
  })

  it("a dot leaves from exactly its old place and lands exactly on its new home", () => {
    const p = make()
    p.show(ball())
    const before = p.frame(0)
    p.change(rocket(), { seconds: 0.5, stagger: 0 })
    const start = p.frame(0)
    // at t = 0 nothing has moved: every dot sits on a ball home
    const homes = new Set<string>()
    for (let i = 0; i < before.count; i++) homes.add(`${before.x[i].toFixed(2)},${before.y[i].toFixed(2)}`)
    for (let i = 0; i < start.count; i++) expect(homes.has(`${start.x[i].toFixed(2)},${start.y[i].toFixed(2)}`)).toBe(true)
    const end = p.frame(0.7)
    expect(p.changing).toBe(false)
    expect(end.count).toBeGreaterThan(0)
  })

  it("a smear leaves in order along its direction: left side first when it runs left to right", () => {
    const p = make()
    p.show(ball())
    p.frame(0)
    p.change(bucket(), { path: "smear", direction: 0, seconds: 1, stagger: 0.8 })
    const start = p.frame(0)
    const early = p.frame(0.15)
    let movedLeft = 0, movedRight = 0
    for (let i = 0; i < early.count; i++) {
      const moved = Math.hypot(early.x[i] - start.x[i], early.y[i] - start.y[i]) > 0.5
      if (!moved) continue
      if (start.x[i] < 100) movedLeft++
      else movedRight++
    }
    expect(movedLeft).toBeGreaterThan(0)
    expect(movedRight).toBe(0)
  })

  it("a model file changes to a maths shape and back by moving dots", async () => {
    const { stl, writeStl, icosphere, place } = await import("../src/core/index.js")
    const model = place(stl(writeStl(icosphere(2)), { up: "y" }), { scale: 0.8 })
    const p = make()
    p.show(model)
    const a = p.frame(0).count
    p.change(rocket(), { seconds: 0.4 })
    p.frame(0.2)
    p.frame(0.5)
    p.change(model, { seconds: 0.4 }, 0.5)
    const mid = p.frame(0.7)
    expect(mid.count).toBeGreaterThanOrEqual(a)
    p.frame(1)
    expect(p.changing).toBe(false)
  })

  it("a change started mid-flight starts from where the dots are", () => {
    const p = make()
    p.show(ball())
    p.frame(0)
    p.change(bucket(), { seconds: 1 })
    const mid = p.frame(0.4)
    p.change(rocket(), { seconds: 1 }, 0.4)
    const again = p.frame(0.4)
    expect(again.count).toBeGreaterThanOrEqual(mid.count)
    // the same places at the moment of the switch
    const set = new Set<string>()
    for (let i = 0; i < mid.count; i++) set.add(`${Math.round(mid.x[i])},${Math.round(mid.y[i])}`)
    let same = 0
    for (let i = 0; i < again.count; i++) if (set.has(`${Math.round(again.x[i])},${Math.round(again.y[i])}`)) same++
    expect(same / again.count).toBeGreaterThan(0.95)
  })
})
