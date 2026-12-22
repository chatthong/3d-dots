import type { Player } from "./player.js"
import type { Showable } from "./source.js"
import { changeOptions, type ChangeOptions } from "./transition.js"
import type { Light } from "./light.js"

/**
 * One step of a film: show a shape at once, or change to it by moving the dots, then hold it while a
 * caption is read.
 */
export interface Step {
  /** Change to this by moving the dots. The first step always cuts in, since there is nothing to move yet. */
  to: Showable
  /** How the dots move. */
  change?: ChangeOptions
  /** Cut straight to it instead of moving the dots. */
  cut?: boolean
  /** The caption shown during this step. */
  caption?: string
  /** Seconds to stay on the shape after the dots land. Default 2. */
  hold?: number
  /** The scene's lights from this step on. Unset keeps the lights as they are. */
  lights?: Light[]
}

export interface Timeline {
  steps: Step[]
  /** Total running time in seconds. */
  duration: number
  /** When each step starts, in seconds. */
  starts: number[]
  /** Which step is on at time t, and how far through its caption the reading has got (0 to 1). */
  at(t: number): { index: number; step: Step; caption: string | null; reveal: number }
  /**
   * Bring a player up to time t: issue every step whose start has passed. Steps fire at their exact
   * start time, so playing in real time and writing a video frame by frame give the same picture.
   * `offset` is the player's clock time at which the film began (0 when the film owns the clock).
   */
  drive(player: Player, t: number, offset?: number): void
  /** Forget what has been issued, to play again from the start. */
  reset(): void
}

export function timeline(steps: Step[]): Timeline {
  const starts: number[] = []
  let t = 0
  steps.forEach((s, i) => {
    starts.push(t)
    const move = i === 0 || s.cut ? 0 : changeOptions(s.change).seconds
    t += move + (s.hold ?? 2)
  })
  const duration = t
  let issued = -1
  // the lights the film began with, so playing it again starts as it first did
  let baseLights: Light[] | null = null
  return {
    steps,
    duration,
    starts,
    at(time) {
      let index = 0
      for (let i = 0; i < steps.length; i++) if (time >= starts[i]) index = i
      const step = steps[index]
      const begin = starts[index]
      const end = index + 1 < steps.length ? starts[index + 1] : duration
      // the caption is read over the first two thirds of the step, then stands complete
      const reveal = Math.max(0, Math.min(1, (time - begin) / Math.max(0.001, (end - begin) * 0.66)))
      return { index, step, caption: step.caption ?? null, reveal }
    },
    drive(player, time, offset = 0) {
      const local = time - offset
      while (issued + 1 < steps.length && local >= starts[issued + 1]) {
        issued++
        const s = steps[issued]
        if (issued === 0) {
          if (baseLights === null) baseLights = player.scene.lights
          else player.setScene({ ...player.scene, lights: baseLights })
        }
        if (s.lights) player.setScene({ ...player.scene, lights: s.lights })
        if (issued === 0 || s.cut) {
          player.show(s.to)
        } else {
          void player.change(s.to, s.change ?? {}, starts[issued] + offset)
        }
      }
    },
    reset() {
      issued = -1
    },
  }
}

/**
 * Split a caption into the part already read and the part still to come, by words, as the films show
 * it (the coming words stay dim).
 */
export function splitCaption(caption: string, reveal: number): { read: string; coming: string } {
  const words = caption.split(/(\s+)/)
  const total = words.filter((w) => w.trim()).length
  const shown = Math.ceil(total * reveal)
  let count = 0
  let cut = words.length
  for (let i = 0; i < words.length; i++) {
    if (words[i].trim()) {
      if (count === shown) {
        cut = i
        break
      }
      count++
    }
  }
  return { read: words.slice(0, cut).join(""), coming: words.slice(cut).join("") }
}
