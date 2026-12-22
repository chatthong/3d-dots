import { expect, it } from "vitest"
import { newHit, newRay, rng, setRay, torus } from "../src/core/index.js"

/**
 * The ring's ray meeting is solved directly from its fourth-degree equation. This checks the answer
 * for many random rays against the ring's true surface, found the slow way: by walking along the ray
 * and reading the exact distance to the ring.
 */
it("the ring's direct solution agrees with its true surface on 20,000 random rays", () => {
  const R = 0.8, tube = 0.3
  const shape = torus({ radius: R, tube })
  const sdf = (x: number, y: number, z: number) => Math.hypot(Math.hypot(x, z) - R, y) - tube
  const rand = rng(7)
  const ray = newRay(), hit = newHit()
  let hits = 0, wrongPlace = 0, missedHit = 0, falseHit = 0, earlier = 0
  for (let i = 0; i < 20000; i++) {
    // from a point on a sphere round the ring, toward a point near it
    const a = rand() * Math.PI * 2, b = Math.acos(2 * rand() - 1)
    const ox = 4 * Math.sin(b) * Math.cos(a), oy = 4 * Math.cos(b), oz = 4 * Math.sin(b) * Math.sin(a)
    const tx = (rand() - 0.5) * 2.6, ty = (rand() - 0.5) * 1, tz = (rand() - 0.5) * 2.6
    let dx = tx - ox, dy = ty - oy, dz = tz - oz
    const l = Math.hypot(dx, dy, dz)
    // some rays keep a direction that is not unit length, as rays through `place` do
    const s = i % 3 === 0 ? 2.5 : 1
    dx = (dx / l) * s; dy = (dy / l) * s; dz = (dz / l) * s
    setRay(ray, ox, oy, oz, dx, dy, dz)
    const got = shape.intersect(ray, 0, Infinity, hit)
    // the truth: walk the ray by the exact distance (safe steps), to a fine tolerance
    let t = 0, truth = -1, closest = Infinity
    for (let k = 0; k < 2000 && t * s < 9; k++) {
      const d = sdf(ox + t * dx, oy + t * dy, oz + t * dz)
      if (d < closest) closest = d
      if (d < 1e-7) {
        truth = t
        break
      }
      t += d / s
    }
    if (got) {
      hits++
      const d = sdf(ox + hit.t * dx, oy + hit.t * dy, oz + hit.t * dz)
      if (Math.abs(d) > 1e-4) wrongPlace++
      if (truth < 0 && closest > 1e-3) falseHit++
      if (truth >= 0 && hit.t - truth > 1e-3) earlier++
      expect(Math.hypot(hit.nx, hit.ny, hit.nz)).toBeCloseTo(1, 6)
    } else if (truth >= 0) {
      // a real meeting, not a graze: just past it the ray is inside the tube
      const past = truth + 2e-3 / s
      if (sdf(ox + past * dx, oy + past * dy, oz + past * dz) < -1e-5) missedHit++
    }
  }
  expect(hits).toBeGreaterThan(5000)
  expect(wrongPlace).toBe(0)
  expect(falseHit).toBe(0)
  expect(earlier).toBe(0)
  expect(missedHit).toBe(0)
})
