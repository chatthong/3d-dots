import type { Material } from "./material.js"

/** A ray: origin and direction. Mutable on purpose, so the hot loops make no garbage. */
export interface Ray {
  ox: number
  oy: number
  oz: number
  dx: number
  dy: number
  dz: number
}

/** Where a ray meets a surface. The normal faces the side the ray came from. */
export interface Hit {
  t: number
  nx: number
  ny: number
  nz: number
  material: Material | null
}

export const newRay = (): Ray => ({ ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 })
export const newHit = (): Hit => ({ t: Infinity, nx: 0, ny: 0, nz: 1, material: null })

export function setRay(r: Ray, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): Ray {
  r.ox = ox
  r.oy = oy
  r.oz = oz
  r.dx = dx
  r.dy = dy
  r.dz = dz
  return r
}

/**
 * Turn the hit normal so it faces against the ray. A thin shell (the wall of a bucket) is seen from
 * both sides; the side the ray arrives on is the side that is lit or not.
 */
export function faceForward(hit: Hit, r: Ray): void {
  if (hit.nx * r.dx + hit.ny * r.dy + hit.nz * r.dz > 0) {
    hit.nx = -hit.nx
    hit.ny = -hit.ny
    hit.nz = -hit.nz
  }
}

export function normalizeHit(hit: Hit): void {
  const l = Math.hypot(hit.nx, hit.ny, hit.nz)
  if (l > 0) {
    hit.nx /= l
    hit.ny /= l
    hit.nz /= l
  }
}
