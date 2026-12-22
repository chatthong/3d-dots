import type { Material } from "../material.js"
import { combine, paint, place } from "./compose.js"
import { box as boxShape, cylinder, cone, prism, sphere, torus } from "./primitives.js"
import type { Shape } from "./shape.js"

/**
 * Ready shapes, each about 2 units across so they fill the same space and change into each other
 * without a jump in size. All are built from real surfaces; none is a picture of a shape.
 */

export function ball(opts: { radius?: number; material?: Material } = {}): Shape {
  return sphere({ radius: opts.radius ?? 1, material: opts.material })
}

export function cube(opts: { size?: number; material?: Material } = {}): Shape {
  const s = opts.size ?? 1.35
  return place(boxShape({ size: [s, s, s], material: opts.material }), { rotation: [0.42, 0.62, 0] })
}

export function ring(opts: { radius?: number; tube?: number; material?: Material } = {}): Shape {
  // stood up and turned a little toward the camera, so its hole and its round tube both show
  return place(torus({ radius: opts.radius ?? 0.72, tube: opts.tube ?? 0.28, material: opts.material }), {
    rotation: [1.2, 0, 0.35],
  })
}

/** An open tapered cylinder with a floor: a bucket. The inside wall is seen through the opening. */
export function bucket(opts: { top?: number; foot?: number; height?: number; material?: Material } = {}): Shape {
  const height = opts.height ?? 1.5
  // tipped toward the camera so the opening shows its depth: the inside wall, the floor, and the
  // shadow the rim throws into it
  return place(
    cylinder({ top: opts.top ?? 0.92, foot: opts.foot ?? 0.66, height, open: "top", material: opts.material }),
    { rotation: [0.5, 0, 0] },
  )
}

/** A rocket: a body, a nose cone, a nozzle and fins. */
export function rocket(opts: { fins?: number; material?: Material } = {}): Shape {
  const r = 0.36
  const bodyH = 1.3
  const noseH = 0.7
  const parts: Shape[] = [
    cylinder({ radius: r, height: bodyH }),
    place(cone({ radius: r, height: noseH }), { position: [0, bodyH / 2 + noseH / 2, 0] }),
    place(cylinder({ top: r * 0.72, foot: r * 0.95, height: 0.18, open: "bottom" }), {
      position: [0, -bodyH / 2 - 0.09, 0],
    }),
  ]
  const n = opts.fins ?? 3
  // A fin: a right triangle against the body, pointing down and out.
  const finOutline: [number, number][] = [
    [0, 0],
    [0.5, -0.4],
    [0.5, -0.12],
    [0, 0.5],
  ]
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4
    parts.push(
      place(prism(finOutline, { thickness: 0.06 }), {
        position: [Math.cos(a) * r * 0.9, -bodyH / 2 + 0.05, -Math.sin(a) * r * 0.9],
        rotation: [0, a, 0],
      }),
    )
  }
  const body = combine(...parts)
  const shape = place(body, { position: [0, -0.1, 0], rotation: [0.32, 0, -0.42], scale: 1.05 })
  return opts.material ? paint(shape, opts.material) : shape
}

/** A cone standing on its base. */
export function spike(opts: { material?: Material } = {}): Shape {
  return place(cone({ radius: 0.85, height: 1.7, material: opts.material }), { rotation: [0.25, 0, 0] })
}
