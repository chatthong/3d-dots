import { applyMat3, rotationAxis, type Vec3 } from "./vec.js"

/**
 * Carry a light round a centre, like a lamp walked round the object.
 * The light turns round `axis` (through `center`) once every `period` seconds.
 */
export interface Orbit {
  /** The axis it turns round. Default [0, 1, 0]: round the object, passing behind it. */
  axis?: Vec3
  /** Seconds for one full turn. Negative turns the other way. Default 3, as in the reference film. */
  period?: number
  /** Where it turns round. Default [0, 0, 0]. */
  center?: Vec3
  /** Where in the turn it starts, 0 to 1. */
  phase?: number
}

/**
 * A real light, as in 3D software.
 * - "sun": far away; every ray arrives parallel, from the direction of `position`.
 * - "lamp": a point at `position`; light falls off with the square of the distance.
 * - "sky": light from every direction of the sky; a part of the shape hidden from the sky (inside
 *   the bucket, under the rocket's fins) gets less of it. Worked out with real rays.
 */
export type Light = SunLight | LampLight | SkyLight

export interface SunLight {
  kind: "sun"
  /** The sun sits in this direction, seen from the scene's centre. */
  position: Vec3
  /** The light a surface facing the sun squarely receives. A white surface under strength 1 fills its dot cell. Default 1. */
  strength?: number
  /** How wide the sun looks, in degrees. 0 gives hard shadows; larger gives soft ones. Default 0. */
  size?: number
  orbit?: Orbit
}

export interface LampLight {
  kind: "lamp"
  position: Vec3
  /**
   * The light a surface facing the lamp squarely receives at the scene's centre. It still falls off
   * with distance across the object, exactly as a real lamp. Default 1.
   */
  strength?: number
  /** The lamp's radius in scene units. 0 gives hard shadows. Default 0. */
  size?: number
  orbit?: Orbit
}

export interface SkyLight {
  kind: "sky"
  /** The light a surface open to the whole sky receives. Default 0.15. */
  strength?: number
}

/** Where a light is at time `t` (seconds), after its orbit. */
export function lightPositionAt(light: SunLight | LampLight, t: number): Vec3 {
  const o = light.orbit
  if (!o) return light.position
  const period = o.period ?? 3
  if (!period) return light.position
  const c = o.center ?? [0, 0, 0]
  const angle = ((t / period + (o.phase ?? 0)) % 1) * Math.PI * 2
  const m = rotationAxis(o.axis ?? [0, 1, 0], angle)
  const rel = applyMat3(m, [light.position[0] - c[0], light.position[1] - c[1], light.position[2] - c[2]])
  return [rel[0] + c[0], rel[1] + c[1], rel[2] + c[2]]
}

export function lightMoves(lights: readonly Light[]): boolean {
  return lights.some((l) => l.kind !== "sky" && !!l.orbit && (l.orbit.period ?? 3) !== 0)
}
