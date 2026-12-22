import { describe, expect, it } from "vitest"
import {
  combine,
  createScene,
  dotScreen,
  FULL_RADIUS,
  honeycombSubsamples,
  lightPositionAt,
  shapeSource,
  sphere,
  box,
  place,
} from "../src/core/index.js"

const view = { width: 200, height: 200 }

describe("the dot screen", () => {
  it("lays every cell's sub-samples so each cell holds m * m of them", () => {
    for (const m of [1, 2, 3, 4, 5]) {
      expect(honeycombSubsamples(m).length / 2).toBe(m * m)
    }
  })

  it("a cell with light 1 gets a dot of exactly the cell's area", () => {
    const s = dotScreen({ across: 10 })
    const spacing = 20
    const r = s.radius(1, spacing)
    const cellArea = (Math.sqrt(3) / 2) * spacing * spacing
    expect(Math.PI * r * r).toBeCloseTo(cellArea, 6)
    expect(r).toBeCloseTo(FULL_RADIUS * spacing)
  })

  it("area follows light: a quarter of the light gives a quarter of the area", () => {
    const s = dotScreen()
    const a1 = s.radius(1, 10) ** 2, aq = s.radius(0.25, 10) ** 2
    expect(aq / a1).toBeCloseTo(0.25)
  })

  it("over-exposed light grows the dot past touching, up to the cap", () => {
    const s = dotScreen({ maxSize: 0.62 })
    expect(s.radius(100, 10)).toBeCloseTo(6.2)
    expect(s.radius(1.15, 10)).toBeGreaterThan(5) // touching is 5 for spacing 10
  })

  it("the grid is a honeycomb: rows are sqrt(3)/2 apart and every other row is shifted half a dot", () => {
    const g = dotScreen({ across: 10 }).grid(100, 100)
    expect(g.spacing).toBe(10)
    const centre = [...g.x.keys()].filter((i) => g.row[i] === 0)
    const next = [...g.x.keys()].filter((i) => g.row[i] === 1)
    expect(g.y[next[0]] - g.y[centre[0]]).toBeCloseTo((10 * Math.sqrt(3)) / 2)
    expect(((g.x[next[0]] - g.x[centre[0]]) % 10 + 10) % 10).toBeCloseTo(5)
  })
})

describe("real light on a ball", () => {
  const sun = (position: [number, number, number]) =>
    createScene({ camera: { position: [0, 0, 6] }, lights: [{ kind: "sun", position, strength: 1 }] })

  const homesFor = (scene: ReturnType<typeof createScene>, across = 30) =>
    shapeSource(sphere({ radius: 1, material: { albedo: 1 } })).homes(
      { scene, screen: dotScreen({ across, samples: 1, coverage: false }), view },
      0,
    )

  it("the dot facing a sun squarely is as big as a fully lit cell", () => {
    const h = homesFor(sun([0, 0, 1]))
    // the home closest to the centre of the view
    let best = 0, bd = Infinity
    for (let i = 0; i < h.count; i++) {
      const d = (h.x[i] - 100) ** 2 + (h.y[i] - 100) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    }
    expect(h.r[best]).toBeCloseTo(FULL_RADIUS * h.spacing, 1)
  })

  it("the side away from the sun gets no light at all", () => {
    const h = homesFor(sun([1, 0, 0]))
    let leftLit = 0, rightLit = 0
    for (let i = 0; i < h.count; i++) {
      if (h.x[i] < 90 && h.r[i] > 0) leftLit++
      if (h.x[i] > 110 && h.r[i] > 0) rightLit++
    }
    expect(leftLit).toBe(0)
    expect(rightLit).toBeGreaterThan(10)
  })

  it("a lamp falls off with distance: the near side is brighter than under a sun of the same strength", () => {
    const lamp = createScene({
      camera: { position: [0, 0, 6] },
      lights: [{ kind: "lamp", position: [0, 0, 2], strength: 1 }],
    })
    const h = homesFor(lamp)
    const centre = [...h.r.keys()].reduce((a, i) => ((h.x[i] - 100) ** 2 + (h.y[i] - 100) ** 2 < (h.x[a] - 100) ** 2 + (h.y[a] - 100) ** 2 ? i : a), 0)
    // the lamp is 1 unit from the front of the ball but its strength holds at the centre, 2 units away:
    // irradiance there is 4 times, so the dot area is the cap
    expect(h.r[centre]).toBeCloseTo(0.62 * h.spacing, 1)
  })

  it("a second shape in the way throws a real shadow", () => {
    // a bar between the sun and the ball, off to the side and out of the camera's view; it runs
    // front to back so it covers the side of the ball the camera sees
    const blocker = place(box({ size: [0.5, 0.5, 3] }), { position: [2.6, 0, 0] })
    const scene = createScene({ camera: { position: [0, 0, 6] }, lights: [{ kind: "sun", position: [1, 0, 0], strength: 1 }] })
    const ctx = { scene, screen: dotScreen({ across: 40, samples: 1 }), view }
    const a = shapeSource(sphere({ radius: 1 })).homes(ctx, 0)
    const b = shapeSource(combine(sphere({ radius: 1 }), blocker)).homes(ctx, 0)
    // the band of the ball's lit side that faces the block goes dark
    const near = (h: typeof a, i: number) => Math.abs(h.y[i] - 100) < 8 && h.x[i] > 100
    const lit = (h: typeof a) => [...h.r.keys()].filter((i) => near(h, i)).reduce((s, i) => s + h.r[i] ** 2, 0)
    expect(lit(a)).toBeGreaterThan(0)
    expect(lit(b)).toBeLessThan(lit(a) * 0.2)
  })

  it("an orbiting light comes back to where it started after one period", () => {
    const l = { kind: "lamp" as const, position: [2, 1, 3] as [number, number, number], orbit: { period: 3, axis: [0, 1, 0] as [number, number, number] } }
    const p0 = lightPositionAt(l, 0)
    const p1 = lightPositionAt(l, 3)
    const half = lightPositionAt(l, 1.5)
    p0.forEach((v, i) => expect(p1[i]).toBeCloseTo(v))
    expect(half[0]).toBeCloseTo(-2)
    expect(half[2]).toBeCloseTo(-3)
  })

  it("holds at any grain: three dots across still gives a lit, non-empty picture", () => {
    for (const across of [3, 6, 200]) {
      const h = shapeSource(sphere({ radius: 1 })).homes(
        { scene: sun([-1, 1, 1]), screen: dotScreen({ across }), view },
        0,
      )
      expect(h.count).toBeGreaterThan(0)
      expect(Math.max(...h.r)).toBeGreaterThan(0)
    }
  })
})
