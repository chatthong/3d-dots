import { readFileSync } from "node:fs"
import { decodeClip } from "../core/clip.js"
import { clipSource } from "../core/clip.js"
import { dotText } from "../core/points.js"
import { dotTextMask } from "../core/mask.js"
import type { Showable } from "../core/source.js"
import { ball, bucket, cube, ring, rocket, spike } from "../core/shapes/library.js"
import { place } from "../core/shapes/compose.js"
import { relief } from "../core/shapes/relief.js"
import { stl } from "../core/shapes/stl.js"
import type { Material } from "../core/material.js"
import type { Vec3 } from "../core/vec.js"

export const READY_SHAPES = { ball, cube, ring, bucket, rocket, spike } as const

/**
 * A shape named in a JSON film file or on the command line:
 * - "ball", "cube", "ring", "bucket", "rocket", "spike"
 * - { "stl": "dog.stl", "up": "z", "rotation": [0, 1.2, 0] }
 * - { "text": "MEAT" }            loose dots in the dot font
 * - { "relief": "HELLO" }         the word as a lit 3D solid
 * - { "clip": "film.dotclip" }    a converted video
 * Any object may add "material": { "albedo", "specular", "roughness", "color" }.
 */
export type ShapeSpec =
  | keyof typeof READY_SHAPES
  | { stl: string; up?: "z" | "y"; rotation?: Vec3; smooth?: false | number; material?: Material }
  | { text: string; color?: string; pitch?: number }
  | { relief: string; depth?: number; rotation?: Vec3; material?: Material }
  | { clip: string; size?: number }

export function resolveShape(spec: ShapeSpec, baseDir = "."): Showable {
  const path = (p: string) => (p.startsWith("/") ? p : `${baseDir}/${p}`)
  if (typeof spec === "string") {
    const make = READY_SHAPES[spec]
    if (!make) throw new Error(`3d-dots: no ready shape called "${spec}". Known: ${Object.keys(READY_SHAPES).join(", ")}`)
    return make()
  }
  if ("stl" in spec) {
    const s = stl(readFileSync(path(spec.stl)), { up: spec.up, smooth: spec.smooth, material: spec.material })
    return spec.rotation ? place(s, { rotation: spec.rotation }) : s
  }
  if ("text" in spec) return dotText(spec.text, { color: spec.color, pitch: spec.pitch })
  if ("relief" in spec) {
    const s = relief(dotTextMask(spec.relief, 10), { depth: spec.depth, material: spec.material })
    return place(s, { rotation: spec.rotation ?? [-0.2, 0.35, 0] })
  }
  if ("clip" in spec) return clipSource(decodeClip(readFileSync(path(spec.clip))), { size: spec.size })
  throw new Error(`3d-dots: unknown shape ${JSON.stringify(spec)}`)
}
