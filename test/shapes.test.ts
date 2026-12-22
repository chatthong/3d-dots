import { describe, expect, it } from "vitest"
import {
  box,
  combine,
  cone,
  cylinder,
  newHit,
  newRay,
  place,
  prism,
  setRay,
  sphere,
  torus,
} from "../src/core/index.js"

const hitOf = (shape: ReturnType<typeof sphere>, o: [number, number, number], d: [number, number, number]) => {
  const r = setRay(newRay(), ...o, ...d)
  const h = newHit()
  return shape.intersect(r, 0, Infinity, h) ? h : null
}

describe("rays meeting shapes", () => {
  it("meets a ball at its near surface, normal facing the ray", () => {
    const h = hitOf(sphere({ radius: 1 }), [0, 0, 5], [0, 0, -1])!
    expect(h.t).toBeCloseTo(4)
    expect([h.nx, h.ny, h.nz]).toEqual([0, 0, 1])
  })

  it("misses a ball it passes beside", () => {
    expect(hitOf(sphere({ radius: 1 }), [1.01, 0, 5], [0, 0, -1])).toBeNull()
  })

  it("works with a direction that is not unit length", () => {
    const h = hitOf(sphere({ radius: 1 }), [0, 0, 5], [0, 0, -2])!
    expect(h.t).toBeCloseTo(2)
  })

  it("meets a box on the face it enters by", () => {
    const h = hitOf(box({ size: [2, 2, 2] }), [5, 0.2, 0.3], [-1, 0, 0])!
    expect(h.t).toBeCloseTo(4)
    expect(h.nx).toBeCloseTo(1)
  })

  it("meets a closed cylinder on its lid and on its side", () => {
    const c = cylinder({ radius: 0.5, height: 2 })
    const top = hitOf(c, [0, 5, 0], [0, -1, 0])!
    expect(top.t).toBeCloseTo(4)
    expect(top.ny).toBeCloseTo(1)
    const side = hitOf(c, [5, 0, 0], [-1, 0, 0])!
    expect(side.t).toBeCloseTo(4.5)
    expect(side.nx).toBeCloseTo(1)
  })

  it("an open bucket lets a ray in to its floor, and shows the inside wall from within", () => {
    const b = cylinder({ top: 1, foot: 0.5, height: 2, open: "top" })
    const floor = hitOf(b, [0, 5, 0], [0, -1, 0])!
    expect(floor.t).toBeCloseTo(6)
    expect(floor.ny).toBeCloseTo(1)
    // a slanted ray through the opening meets the far inside wall, its normal turned toward the ray
    const wall = hitOf(b, [0, 3, 0], [0.5, -1, 0])!
    expect(wall).not.toBeNull()
    expect(wall.nx).toBeLessThan(0)
  })

  it("a cone narrows to its point", () => {
    const c = cone({ radius: 1, height: 2 })
    // at mid height the radius is half
    const h = hitOf(c, [5, 0, 0], [-1, 0, 0])!
    expect(h.t).toBeCloseTo(4.5)
  })

  it("meets a ring on its tube and passes through its hole", () => {
    const t = torus({ radius: 1, tube: 0.25 })
    const h = hitOf(t, [1, 5, 0], [0, -1, 0])!
    expect(h.t).toBeCloseTo(4.75, 4)
    expect(h.ny).toBeCloseTo(1, 4)
    expect(hitOf(t, [0, 5, 0], [0, -1, 0])).toBeNull()
  })

  it("a prism is its outline pushed out to a thickness", () => {
    const p = prism([[0, 0], [1, 0], [0, 1]], { thickness: 0.2 })
    const h = hitOf(p, [0.2, 0.2, 5], [0, 0, -1])!
    expect(h.t).toBeCloseTo(4.9)
    expect(hitOf(p, [0.8, 0.8, 5], [0, 0, -1])).toBeNull()
  })

  it("combine returns the nearest of several", () => {
    const s = combine(sphere({ radius: 1, center: [0, 0, -3] }), sphere({ radius: 1, center: [0, 0, 0] }))
    expect(hitOf(s, [0, 0, 5], [0, 0, -1])!.t).toBeCloseTo(4)
  })

  it("place moves, turns and sizes, and turns the normal with it", () => {
    const b = place(box({ size: [1, 1, 1] }), { position: [3, 0, 0], rotation: [0, Math.PI / 4, 0], scale: 2 })
    const h = hitOf(b, [3, 0, 10], [0, 0, -1])!
    // a cube of side 2 turned 45 degrees: its near edge is at sqrt(2) from the centre
    expect(h.t).toBeCloseTo(10 - Math.SQRT2)
    expect(Math.hypot(h.nx, h.ny, h.nz)).toBeCloseTo(1)
  })
})
