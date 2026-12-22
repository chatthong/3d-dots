import { describe, expect, it } from "vitest"
import {
  clipSource,
  createScene,
  decodeClip,
  distanceInside,
  dotScreen,
  dotText,
  dotTextCells,
  dotTextMask,
  encodeClip,
  icosphere,
  newHit,
  newRay,
  parseStl,
  pictureSource,
  relief,
  setRay,
  splitCaption,
  stl,
  strokeMask,
  timeline,
  writeStl,
  Player,
  ball,
  bucket,
} from "../src/core/index.js"

const ctx = () => ({ scene: createScene(), screen: dotScreen({ across: 40 }), view: { width: 200, height: 200 } })

describe("STL model files", () => {
  it("reads back what it writes, binary", () => {
    const tris = icosphere(1)
    const back = parseStl(writeStl(tris))
    expect(back.length).toBe(tris.length)
    expect(back[5]).toBeCloseTo(tris[5])
  })

  it("reads a text STL", () => {
    const text = `solid t
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid t`
    expect(Array.from(parseStl(new TextEncoder().encode(text)))).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0])
  })

  it("a meshed ball meets a ray where the true ball does, and smooth shading faces outward", () => {
    const s = stl(writeStl(icosphere(4)), { up: "y", fit: 2 })
    const h = newHit()
    expect(s.intersect(setRay(newRay(), 0.3, 0.2, 5, 0, 0, -1), 0, Infinity, h)).toBe(true)
    const z = Math.sqrt(1 - 0.3 * 0.3 - 0.2 * 0.2)
    expect(h.t).toBeCloseTo(5 - z, 2)
    // the smooth normal at that point is the ball's own normal
    expect(h.nx).toBeCloseTo(0.3, 1)
    expect(h.ny).toBeCloseTo(0.2, 1)
    expect(s.intersect(setRay(newRay(), 1.2, 0, 5, 0, 0, -1), 0, Infinity, h)).toBe(false)
  })

  it("turns a Z-up file to stand upright", () => {
    // a thin triangle reaching up the Z axis
    const tri = Float32Array.from([0, 0, 0, 0.1, 0, 0, 0, 0, 1])
    const s = stl(writeStl(tri), { up: "z", fit: 0 })
    expect(s.bounds.max[1]).toBeCloseTo(1)
    expect(s.bounds.max[2]).toBeCloseTo(0)
  })
})

describe("words and drawings", () => {
  it("the dot font spells each letter in 5 by 7 cells", () => {
    const { cells, columns, rows } = dotTextCells("I")
    expect(columns).toBe(5)
    expect(rows).toBe(7)
    expect(cells.length).toBe(3 + 5 + 3)
  })

  it("a loose-dot word gives one home per font dot", () => {
    const h = dotText("I").homes(ctx(), 0)
    expect(h.count).toBe(11)
  })

  it("distance inside a shape grows toward its middle", () => {
    const m = dotTextMask("I", 10)
    const d = distanceInside(m.width, m.height, (i) => m.data[i] > 0.5)
    // the stem of the I is 10 px wide: its middle is about 5 px from the edge
    const max = Math.max(...d)
    expect(max).toBeGreaterThan(4)
    expect(max).toBeLessThan(8)
  })

  it("a relief is solid where the mask is filled and empty where it is not", () => {
    const m = strokeMask([[[10, 50], [90, 50]]], { width: 100, height: 100, lineWidth: 20 })
    const s = relief(m, { width: 2, depth: 0.4, round: 0 })
    const h = newHit()
    // through the middle of the stroke, front face at z = 0.2
    expect(s.intersect(setRay(newRay(), 0, 0, 5, 0, 0, -1), 0, Infinity, h)).toBe(true)
    expect(h.t).toBeCloseTo(4.8, 2)
    expect(h.nz).toBeCloseTo(1, 3)
    // above the stroke there is nothing
    expect(s.intersect(setRay(newRay(), 0, 0.6, 5, 0, 0, -1), 0, Infinity, h)).toBe(false)
  })
})

describe("pictures and clips", () => {
  it("a picture's dots grow with its light, and dark parts get no dots", () => {
    const pic = { width: 2, height: 1, data: Uint8Array.from([0, 255]), channels: 1 as const }
    const h = pictureSource(pic, { size: 1 }).homes(ctx(), 0)
    expect(h.count).toBeGreaterThan(0)
    // the picture spans 0..200 px; light ramps smoothly from the dark pixel's centre (50) to the
    // light pixel's centre (150)
    let left = 0, right = 0
    for (let i = 0; i < h.count; i++) {
      expect(h.x[i]).toBeGreaterThan(45)
      if (h.x[i] < 90) left = Math.max(left, h.r[i])
      if (h.x[i] > 160) right = Math.max(right, h.r[i])
    }
    expect(right).toBeGreaterThan(left)
  })

  it("a clip survives packing to a file and back", () => {
    const clip = { fps: 12, width: 3, height: 2, frames: [Uint8Array.from([1, 2, 3, 4, 5, 6]), Uint8Array.from([6, 5, 4, 3, 2, 1])] }
    const back = decodeClip(encodeClip(clip))
    expect(back.fps).toBe(12)
    expect(Array.from(back.frames[1])).toEqual([6, 5, 4, 3, 2, 1])
  })

  it("a clip plays its frames in time", () => {
    const white = new Uint8Array(16).fill(255), black = new Uint8Array(16)
    const src = clipSource({ fps: 10, width: 4, height: 4, frames: [white, black] })
    expect(src.homes(ctx(), 0).count).toBeGreaterThan(0)
    expect(src.homes(ctx(), 0.15).count).toBe(0)
  })
})

describe("timeline", () => {
  it("adds up the steps and fires each at its start", async () => {
    const tl = timeline([
      { to: ball(), caption: "One ball", hold: 1 },
      { to: bucket(), change: { seconds: 0.5 }, caption: "becomes a bucket", hold: 1 },
    ])
    expect(tl.duration).toBeCloseTo(2.5)
    expect(tl.starts).toEqual([0, 1])
    const p = new Player(createScene(), dotScreen({ across: 30 }), { width: 200, height: 200 })
    tl.drive(p, 0)
    p.frame(0)
    tl.drive(p, 1.2)
    p.frame(1.2)
    expect(p.changing).toBe(true)
    expect(tl.at(1.2).caption).toBe("becomes a bucket")
  })

  it("a film started part-way through a player's clock fires its steps at the right times", () => {
    const tl = timeline([
      { to: ball(), hold: 1 },
      { to: bucket(), change: { seconds: 0.5 }, hold: 1 },
    ])
    const p = new Player(createScene(), dotScreen({ across: 30 }), { width: 200, height: 200 })
    const offset = 37
    tl.drive(p, offset, offset)
    p.frame(offset)
    tl.drive(p, offset + 0.9, offset)
    p.frame(offset + 0.9)
    expect(p.changing).toBe(false)
    tl.drive(p, offset + 1.1, offset)
    p.frame(offset + 1.1)
    // the change began at offset + 1, so 0.1 s in it is still under way
    expect(p.changing).toBe(true)
    p.frame(offset + 1.6)
    expect(p.changing).toBe(false)
  })

  it("reads a caption word by word", () => {
    expect(splitCaption("dog trainers do not", 0.5)).toEqual({ read: "dog trainers ", coming: "do not" })
    expect(splitCaption("dog trainers", 1).coming).toBe("")
  })
})
