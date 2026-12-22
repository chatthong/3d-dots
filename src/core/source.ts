import type { DotScreen } from "./screen.js"
import type { Homes } from "./homes.js"
import type { Scene } from "./scene.js"
import type { Shape } from "./shapes/shape.js"

export interface View {
  width: number
  height: number
}

export interface RenderContext {
  scene: Scene
  screen: DotScreen
  view: View
}

/**
 * Anything that can give dots their homes: a 3D shape lit in the scene, a picture, a frame of video,
 * a word. The player only ever deals in sources, so every kind can change into every other kind.
 */
export interface Source {
  readonly kind: string
  /** The homes at time `t`, in seconds. */
  homes(ctx: RenderContext, t: number): Homes
  /**
   * True when the homes' places (not only their sizes) can change from frame to frame, for example a
   * shape turning on a turntable or a video playing.
   */
  readonly moving?: boolean
  /**
   * Called by the player when this source starts being shown or changed to, with the player's time.
   * A clip starts playing from its first frame here.
   */
  begin?(t: number): void
}

export function isSource(x: unknown): x is Source {
  return typeof x === "object" && x !== null && typeof (x as Source).homes === "function"
}

export type Showable = Shape | Source
