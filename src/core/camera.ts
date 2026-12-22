import { cross, normalize, sub, type Vec3 } from "./vec.js"
import type { Ray } from "./ray.js"

/** Where the scene is seen from. Plain data. */
export interface Camera {
  position: Vec3
  /** The point the camera looks at. Default [0, 0, 0]. */
  target?: Vec3
  /** Which way is up. Default [0, 1, 0]. */
  up?: Vec3
  /** "perspective" (default) or "orthographic" (no shrinking with distance). */
  projection?: "perspective" | "orthographic"
  /** Perspective only: the vertical field of view in degrees. Default 30. */
  fov?: number
  /** Orthographic only: how many scene units the view is tall. Default 3.2. */
  height?: number
}

/** The camera worked out for one viewport: a basis and the numbers to make rays and project points. */
export interface CameraBasis {
  px: number; py: number; pz: number
  /** forward */
  fx: number; fy: number; fz: number
  /** right */
  rx: number; ry: number; rz: number
  /** up */
  ux: number; uy: number; uz: number
  ortho: boolean
  /** perspective: tan(fov / 2); orthographic: half the view height in scene units */
  half: number
  width: number
  height: number
}

export function cameraBasis(cam: Camera, width: number, height: number): CameraBasis {
  const target = cam.target ?? [0, 0, 0]
  const up = cam.up ?? [0, 1, 0]
  const f = normalize(sub(target, cam.position))
  let r = normalize(cross(f, up))
  if (r[0] === 0 && r[1] === 0 && r[2] === 0) r = [1, 0, 0]
  const u = cross(r, f)
  const ortho = cam.projection === "orthographic"
  const half = ortho ? (cam.height ?? 3.2) / 2 : Math.tan((((cam.fov ?? 30) * Math.PI) / 180) / 2)
  return {
    px: cam.position[0], py: cam.position[1], pz: cam.position[2],
    fx: f[0], fy: f[1], fz: f[2],
    rx: r[0], ry: r[1], rz: r[2],
    ux: u[0], uy: u[1], uz: u[2],
    ortho, half, width, height,
  }
}

/** The ray from the camera through a point of the viewport, in pixels (y down). */
export function cameraRay(b: CameraBasis, x: number, y: number, out: Ray): Ray {
  const scale = b.height / 2
  const sx = (x - b.width / 2) / scale
  const sy = -(y - b.height / 2) / scale
  if (b.ortho) {
    const ox = sx * b.half, oy = sy * b.half
    out.ox = b.px + b.rx * ox + b.ux * oy
    out.oy = b.py + b.ry * ox + b.uy * oy
    out.oz = b.pz + b.rz * ox + b.uz * oy
    out.dx = b.fx
    out.dy = b.fy
    out.dz = b.fz
    return out
  }
  let dx = b.fx + (b.rx * sx + b.ux * sy) * b.half
  let dy = b.fy + (b.ry * sx + b.uy * sy) * b.half
  let dz = b.fz + (b.rz * sx + b.uz * sy) * b.half
  const l = Math.hypot(dx, dy, dz)
  dx /= l
  dy /= l
  dz /= l
  out.ox = b.px
  out.oy = b.py
  out.oz = b.pz
  out.dx = dx
  out.dy = dy
  out.dz = dz
  return out
}

/** Where a 3D point lands on the viewport, in pixels. `depth` is the distance along the view. */
export function project(b: CameraBasis, x: number, y: number, z: number, out: { x: number; y: number; depth: number }) {
  const vx = x - b.px, vy = y - b.py, vz = z - b.pz
  const depth = vx * b.fx + vy * b.fy + vz * b.fz
  const cr = vx * b.rx + vy * b.ry + vz * b.rz
  const cu = vx * b.ux + vy * b.uy + vz * b.uz
  const scale = b.height / 2
  const k = b.ortho ? 1 / b.half : 1 / (Math.max(depth, 1e-6) * b.half)
  out.x = b.width / 2 + cr * k * scale
  out.y = b.height / 2 - cu * k * scale
  out.depth = depth
  return out
}

/**
 * The 3D point under a viewport pixel, on the plane that faces the camera through its target.
 * Used to give flat sources (a picture, a video frame) a place in the scene, so their dots can
 * travel in 3D like any other.
 */
export function unprojectToTargetPlane(cam: Camera, b: CameraBasis, x: number, y: number): Vec3 {
  const t = cam.target ?? [0, 0, 0]
  const dist = (t[0] - b.px) * b.fx + (t[1] - b.py) * b.fy + (t[2] - b.pz) * b.fz
  const scale = b.height / 2
  const sx = (x - b.width / 2) / scale
  const sy = -(y - b.height / 2) / scale
  const k = b.ortho ? b.half : dist * b.half
  return [
    b.px + b.fx * dist + (b.rx * sx + b.ux * sy) * k,
    b.py + b.fy * dist + (b.ry * sx + b.uy * sy) * k,
    b.pz + b.fz * dist + (b.rz * sx + b.uz * sy) * k,
  ]
}
