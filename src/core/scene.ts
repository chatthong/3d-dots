import type { Camera } from "./camera.js"
import type { Light } from "./light.js"

/**
 * A scene: the camera and the lights. Plain data. A player reads it afresh on every frame it works
 * out; a stage at rest has stopped drawing, so after changing a scene in place, give it to
 * `stage.setScene` (or call `stage.redraw`) to see it.
 */
export interface Scene {
  camera: Camera
  lights: Light[]
}

export const DEFAULT_CAMERA: Camera = { position: [0, 0.9, 6], target: [0, 0, 0], fov: 30 }

/**
 * A lamp up and to the left, and a weak sky. The sky is what keeps faint dots on the dark side, as the
 * reference films show: their shapes never lose their outline entirely.
 */
export const DEFAULT_LIGHTS: Light[] = [
  { kind: "lamp", position: [-3.2, 2.4, 3], strength: 1.05 },
  { kind: "sky", strength: 0.1 },
]

export function createScene(init: Partial<Scene> = {}): Scene {
  return {
    camera: init.camera ?? { ...DEFAULT_CAMERA },
    lights: init.lights ?? DEFAULT_LIGHTS.map((l) => ({ ...l })),
  }
}

/** A stable text form of the camera, to know when geometry must be worked out again. */
export function cameraKey(c: Camera): string {
  return JSON.stringify([c.position, c.target, c.up, c.projection, c.fov, c.height])
}
