import { describe, expect, it } from "vitest"
import {
  block,
  combine,
  createScene,
  dotScreen,
  moving,
  newHit,
  newRay,
  painted,
  setRay,
  shapeSource,
  sphere,
  type Material,
} from "../src/core/index.js"

/** The pieces added for a display: a square grid, blocks, paint, light a surface gives off, and movement. */

describe("a square grid", () => {
  it("has exactly `across` columns, one place at the middle of each square", () => {
    const g = dotScreen({ across: 8, grid: "square" }).grid(80, 50)
    expect(g.count).toBe(8 * 5)
    expect(g.spacing).toBe(10)
    expect([g.x[0], g.y[0]]).toEqual([5, 5])
    expect([g.x[9], g.y[9]]).toEqual([15, 15])
  })

  it("a cell with light 1 gets a dot of exactly the square cell's area", () => {
    const r = dotScreen({ grid: "square", maxSize: 1 }).radius(1, 10)
    expect(Math.PI * r * r).toBeCloseTo(100, 6)
  })
})

describe("square dots on a canvas", () => {
  /** A canvas that only writes down what is filled: each rectangle, and the strength it was filled at. */
  const canvas = () => {
    const filled: { x: number; y: number; w: number; h: number; alpha: number }[] = []
    let path: [number, number, number, number][] = []
    const g = {
      canvas: { width: 80, height: 40 },
      globalAlpha: 1,
      fillStyle: "",
      setTransform() {},
      clearRect() {},
      fillRect() {},
      beginPath() {
        path = []
      },
      rect(x: number, y: number, w: number, h: number) {
        path.push([x, y, w, h])
      },
      fill() {
        for (const [x, y, w, h] of path) filled.push({ x, y, w, h, alpha: g.globalAlpha })
      },
    }
    return { g: g as unknown as CanvasRenderingContext2D, filled }
  }
  const SQRT_PI = Math.sqrt(Math.PI)
  /** a frame of dots, each given as [x, y, the width of its square in screen pixels] */
  const frameOf = (dots: [number, number, number][], pixelRatio = 1) => ({
    count: dots.length,
    x: Float32Array.from(dots.map((d) => d[0])),
    y: Float32Array.from(dots.map((d) => d[1])),
    r: Float32Array.from(dots.map((d) => d[2] / SQRT_PI / pixelRatio)),
    color: new Uint8Array(dots.length),
    palette: [null],
    width: 80,
    height: 40,
  })
  const theme = { ink: "oklch(1 0 0)", paper: "oklch(0 0 0)" }
  /** the light a list of fills gives off: area times strength, with a rim's overlap on its own full square left out */
  const light = (filled: ReturnType<typeof canvas>["filled"]) => {
    const full = filled.filter((f) => f.alpha === 1).reduce((s, f) => s + f.w * f.h, 0)
    const rims = filled.filter((f) => f.alpha < 1).reduce((s, f) => s + f.alpha * (f.w * f.h - (f.w - 1) * (f.h - 1)), 0)
    return full + rims
  }

  it("every square is on whole screen pixels, and gives the light of the true square", async () => {
    const { drawFrame } = await import("../src/canvas/draw.js")
    for (const across of [0.4, 0.75, 1, 1.5, 3, 5.4, 6.75]) {
      const { g, filled } = canvas()
      drawFrame(g, frameOf([[18, 10, across]]), theme, 1, false, "square")
      for (const f of filled) for (const v of [f.x, f.y, f.w, f.h]) expect(Number.isInteger(v), `${across}: ${v}`).toBe(true)
      // to within one step of strength over the rim
      const n = Math.floor(across)
      expect(Math.abs(light(filled) - across * across), `${across}`).toBeLessThanOrEqual((2 * n + 1) / 64 + 1e-9)
    }
  })

  it("a square under a pixel across is one screen pixel at the share it covers; a whole number across has no rim", async () => {
    const { drawFrame } = await import("../src/canvas/draw.js")
    const small = canvas()
    drawFrame(small.g, frameOf([[18, 10, 0.5]]), theme, 1, false, "square")
    expect(small.filled).toEqual([{ x: 18, y: 10, w: 1, h: 1, alpha: 0.25 }])
    const whole = canvas()
    drawFrame(whole.g, frameOf([[18, 10, 3]]), theme, 1, false, "square")
    // three across, round a middle that sits between pixels 17 and 18: pixels 17, 18 and 19
    expect(whole.filled).toEqual([{ x: 17, y: 9, w: 3, h: 3, alpha: 1 }])
  })

  it("dots of one size are drawn the same wherever they are, and a square grows without a jump", async () => {
    const { drawFrame } = await import("../src/canvas/draw.js")
    // four dots of one size, four pixels apart: the same fills, four pixels apart
    const row = canvas()
    drawFrame(row.g, frameOf([[2, 2, 2.6], [6, 2, 2.6], [10, 2, 2.6], [14, 2, 2.6]]), theme, 1, false, "square")
    const full = row.filled.filter((f) => f.alpha === 1), rims = row.filled.filter((f) => f.alpha < 1)
    expect(full.map((f) => f.x - full[0].x)).toEqual([0, 4, 8, 12])
    expect(rims.map((f) => f.x - rims[0].x)).toEqual([0, 4, 8, 12])
    expect(new Set(rims.map((f) => f.alpha)).size).toBe(1)
    // each size up holds the one before it
    let before = { x: 18, y: 10, w: 1, h: 1 }
    for (const across of [2, 3, 4, 5, 6, 7]) {
      const { g, filled } = canvas()
      drawFrame(g, frameOf([[18, 10, across]]), theme, 1, false, "square")
      const now = filled[0]
      expect(now.x).toBeLessThanOrEqual(before.x)
      expect(now.y).toBeLessThanOrEqual(before.y)
      expect(now.x + now.w).toBeGreaterThanOrEqual(before.x + before.w)
      expect(now.y + now.h).toBeGreaterThanOrEqual(before.y + before.h)
      before = now
    }
  })

  it("at double density a display pixel nine screen pixels wide is drawn on whole screen pixels too", async () => {
    const { drawFrame } = await import("../src/canvas/draw.js")
    const { g, filled } = canvas()
    // a display pixel 4.5 wide on the page, its middle at 2.25: screen pixel 4.5, the middle of pixel 4
    drawFrame(g, frameOf([[2.25, 2.25, 6.75]], 2), theme, 2, false, "square")
    expect(filled[0]).toEqual({ x: 1, y: 1, w: 6, h: 6, alpha: 1 })
    expect(filled[1]).toMatchObject({ x: 1, y: 1, w: 7, h: 7 })
    expect(filled[1].alpha).toBeCloseTo((6.75 * 6.75 - 36) / 13, 1)
  })
})

describe("blocks, paint and a surface's own light", () => {
  const hitOf = (shape: ReturnType<typeof block>, o: [number, number, number], d: [number, number, number]) => {
    const h = newHit()
    return shape.intersect(setRay(newRay(), ...o, ...d), 0, Infinity, h) ? h : null
  }

  it("a block is met on the face the ray enters by, wherever the block sits", () => {
    const b = block([2, 3, 0], [5, 4, 2])
    const h = hitOf(b, [3, 3.5, 10], [0, 0, -1])!
    expect(h.t).toBeCloseTo(8)
    expect(h.nz).toBeCloseTo(1)
    expect(hitOf(b, [6, 3.5, 10], [0, 0, -1])).toBeNull()
    expect(hitOf(b, [10, 3.5, 1], [-1, 0, 0])!.nx).toBeCloseTo(1)
  })

  it("many shapes combined are met the same as when tried one by one", () => {
    // 40 blocks in a row go through the tree; the same ray must find the same nearest block
    const blocks = Array.from({ length: 40 }, (_, i) => block([i * 2, 0, 0], [i * 2 + 1, 1 + (i % 5), 1 + (i % 3)]))
    const tree = combine(...blocks)
    for (const [o, d] of [
      [[-5, 0.5, 0.5], [1, 0, 0]],
      [[31.5, 0.5, 9], [0, 0, -1]],
      [[90, 2.5, 0.5], [-1, 0.01, 0]],
      [[20.4, 9, 0.5], [0.3, -1, 0]],
    ] as [[number, number, number], [number, number, number]][]) {
      let best = Infinity
      for (const b of blocks) {
        const h = hitOf(b, o, d)
        if (h && h.t < best) best = h.t
      }
      const h = hitOf(tree, o, d)
      if (best === Infinity) expect(h).toBeNull()
      else expect(h!.t).toBeCloseTo(best, 9)
    }
  })

  it("paint changes the material by place, and a surface's own light shows with no lamp at all", () => {
    const glow: Material = { emission: 1 }
    const dark: Material = { albedo: 0 }
    const half = painted(block([-1, -1, -1], [1, 1, 0]), (x) => (x < 0 ? glow : dark))
    const scene = createScene({ camera: { position: [0, 0, 5], projection: "orthographic", height: 2 }, lights: [] })
    const h = shapeSource(half).homes({ scene, screen: dotScreen({ across: 4, grid: "square", samples: 1, coverage: false, maxSize: 1 }), view: { width: 40, height: 40 } }, 0)
    for (let i = 0; i < h.count; i++) {
      if (h.x[i] < 20) expect(h.r[i]).toBeGreaterThan(5)
      else expect(h.r[i]).toBe(0)
    }
  })
})

describe("movement", () => {
  it("a shape given as a function of time is sent rays afresh as it moves", () => {
    const ball = moving((t) => sphere({ radius: 0.5, center: [t, 0, 0] }))
    const ctx = { scene: createScene(), screen: dotScreen({ across: 30 }), view: { width: 200, height: 200 } }
    const mean = (h: ReturnType<typeof ball.homes>) => h.x.reduce((s, v) => s + v, 0) / h.count
    const a = mean(ball.homes(ctx, -0.6)), b = mean(ball.homes(ctx, 0.6))
    expect(b - a).toBeGreaterThan(20)
    expect(ball.moving).toBe(true)
  })

  it("with a moment, rays are sent again only when the moment changes", () => {
    let built = 0
    const src = moving(
      (t) => {
        built++
        return sphere({ radius: 0.5, center: [Math.floor(t), 0, 0] })
      },
      { moment: (t) => Math.floor(t) },
    )
    const ctx = { scene: createScene(), screen: dotScreen({ across: 30 }), view: { width: 200, height: 200 } }
    for (const t of [0.1, 0.4, 0.9]) src.homes(ctx, t)
    expect(built).toBe(1)
    src.homes(ctx, 1.2)
    expect(built).toBe(2)
  })
})
