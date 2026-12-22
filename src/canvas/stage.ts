import { Player } from "../core/player.js"
import { lightMoves } from "../core/light.js"
import type { Scene } from "../core/scene.js"
import type { DotScreen } from "../core/screen.js"
import type { Showable } from "../core/source.js"
import type { ChangeOptions } from "../core/transition.js"
import type { Frame } from "../core/frame.js"
import { WHITE_ON_BLACK, type Theme } from "../core/color.js"
import { drawFrame } from "./draw.js"

export interface StageOptions {
  /** The two colours: the dots and what is behind them. Default white on black. */
  theme?: Theme
  /** Leave the canvas clear behind the dots instead of filling it with the paper colour. */
  transparent?: boolean
  /** The outline of each dot: "round" (the default), or "square" for the pixels of a display. */
  dot?: "round" | "square"
  /**
   * Pixel density. Default: the device's, up to 2. Beyond 2 the eye gains little from round dots and
   * the canvas costs more than twice the memory and fill.
   */
  pixelRatio?: number
  /**
   * Reduced motion: "auto" (the default) follows the visitor's system setting. When on, the stage
   * holds one still frame, and a change of shape jumps straight to the new shape.
   */
  reducedMotion?: "auto" | boolean
  /** Draw at most this many frames a second. Default: as fast as the display. */
  maxFps?: number
  /**
   * Keep drawing every frame even when nothing in the scene moves. Default false: the stage stops
   * entirely at rest. Turn it on when you move things yourself each frame in `onFrame`.
   */
  continuous?: boolean
  /** Called before each drawn frame, with the stage's own clock in seconds. */
  onFrame?: (t: number, stage: Stage) => void
  /** Called after the dots of each frame are drawn: for captions or anything else drawn on top. */
  onDraw?: (g: CanvasRenderingContext2D, t: number, frame: Frame) => void
  /** Keep a band free at the bottom, as a share of the height (for captions). Default 0. */
  bandBottom?: number
}

/**
 * A live canvas showing a player. It does as little as it can:
 * - at rest, with nothing moving (no change under way, no light carried round, no turning shape, no
 *   playing clip), it draws once and stops: no frames, no processor or graphics time at all;
 * - it runs only while it is on screen and the tab is visible;
 * - under reduced motion it holds one still frame;
 * - its clock counts running time only, so a light carried round the shape picks up where it left off.
 */
export interface Stage {
  readonly player: Player
  readonly canvas: HTMLCanvasElement
  /** The stage's clock, in seconds of running time. It stands still while the stage is at rest. */
  readonly time: number
  /** True while the stage is drawing frames (something moves and it is on screen). */
  readonly running: boolean
  show(target: Showable): void
  change(target: Showable, options?: ChangeOptions): Promise<void>
  /**
   * Get a shape ready ahead of time, so a later change to it starts at once (see `Player.prepare`).
   */
  prepare(target: Showable): void
  /** New camera or lights. After changing a scene object in place, call this (or `redraw`). */
  setScene(scene: Scene): void
  setScreen(screen: DotScreen): void
  setTheme(theme: Theme): void
  /** Keep a band free at the bottom for captions, as a share of the height. 0 removes it. */
  setBandBottom(share: number): void
  /** Keep drawing every frame (true), or stop at rest (false, the default). */
  setContinuous(on: boolean): void
  /** Draw now, even at rest or while paused (for a still frame after a setting changes). */
  redraw(): void
  /** Hold the picture where it is. */
  pause(): void
  resume(): void
  destroy(): void
}

export function play(scene: Scene, screen: DotScreen, canvas: HTMLCanvasElement, opts: StageOptions = {}): Stage {
  // an opaque canvas (when the paper is filled anyway) lets the browser skip blending it with the page
  const g = canvas.getContext("2d", { alpha: !!opts.transparent })
  if (!g) throw new Error("3d-dots: this canvas has no 2D context")
  let theme = opts.theme ?? WHITE_ON_BLACK
  let band = opts.bandBottom ?? 0
  let continuous = !!opts.continuous
  const ratio = () => opts.pixelRatio ?? Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1)
  // the canvas's size on the page; while it has none (hidden, not yet in the page) keep the size it
  // has, read back from its pixels, so it does not grow on every draw
  const measure = () => ({
    width: Math.max(1, canvas.clientWidth || canvas.width / ratio()),
    height: Math.max(1, canvas.clientHeight || canvas.height / ratio()),
  })
  // Reading the size asks the browser for layout. With a resize observer it is read only when it
  // changes, not on every frame.
  let css = measure()
  const watchesSize = typeof ResizeObserver === "function"
  // the part of the canvas the dots use: all of it, less the caption band
  const view = () => ({ width: css.width, height: Math.max(1, Math.round(css.height * (1 - band))) })
  const player = new Player(scene, screen, view())

  const motionQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null
  const reduced = () => (opts.reducedMotion === "auto" || opts.reducedMotion === undefined ? !!motionQuery?.matches : opts.reducedMotion)

  let onScreen = true
  let tabVisible = typeof document === "undefined" ? true : document.visibilityState !== "hidden"
  let paused = false
  let raf = 0
  let clock = 0
  let last = -1
  let lastDraw = -Infinity
  let destroyed = false
  // false until `play` has built the stage; observers that call back early must not draw before then
  let ready = false
  const minGap = opts.maxFps ? 1000 / opts.maxFps : 0

  const fit = () => {
    if (!watchesSize) css = measure()
    const v = view()
    const r = ratio()
    const w = Math.round(css.width * r), h = Math.round(css.height * r)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const cur = player.view
    if (cur.width !== v.width || cur.height !== v.height) player.setView(v)
  }

  const render = () => {
    fit()
    opts.onFrame?.(clock, stage)
    const f = player.frame(clock)
    drawFrame(g, f, theme, ratio(), opts.transparent, opts.dot)
    opts.onDraw?.(g, clock, f)
  }

  /** Does anything move by itself? If not, one drawn frame is the whole job. */
  const animated = () =>
    continuous || player.changing || lightMoves(player.scene.lights) || !!player.showing?.moving
  const running = () => onScreen && tabVisible && !paused && !destroyed && !reduced() && animated()

  const tick = (now: number) => {
    raf = 0
    if (!running()) {
      last = -1
      return
    }
    raf = requestAnimationFrame(tick)
    if (minGap && now - lastDraw < minGap - 1) return
    // A frame that took long (a change starting, a new shape's rays) does not make the picture skip
    // ahead: the clock moves at most a twentieth of a second per frame.
    if (last >= 0) clock += Math.min(0.05, (now - last) / 1000)
    last = now
    lastDraw = now
    render()
  }

  /** Something changed: start the loop if anything now moves, else draw the one still frame. */
  const wake = () => {
    if (destroyed || !ready) return
    if (running()) {
      if (!raf) raf = requestAnimationFrame(tick)
    } else render()
  }

  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          for (const e of entries) onScreen = e.isIntersecting
          if (onScreen) wake()
        })
      : null
  io?.observe(canvas)
  const ro = watchesSize
    ? new ResizeObserver(() => {
        css = measure()
        if (!raf) wake()
      })
    : null
  ro?.observe(canvas)
  const onVis = () => {
    tabVisible = document.visibilityState !== "hidden"
    // the time spent hidden is not running time: the clock picks up where it stopped
    if (!tabVisible) last = -1
    else wake()
  }
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis)
  const onMotion = () => wake()
  motionQuery?.addEventListener?.("change", onMotion)

  const stage: Stage = {
    player,
    canvas,
    get time() {
      return clock
    },
    get running() {
      return raf !== 0
    },
    show(target) {
      player.show(target)
      wake()
    },
    change(target, options) {
      const p = player.change(target, reduced() ? { ...options, seconds: 0 } : options, clock)
      wake()
      return p
    },
    prepare(target) {
      fit()
      player.prepare(target)
    },
    setScene(s) {
      player.setScene(s)
      wake()
    },
    setScreen(s) {
      player.setScreen(s)
      wake()
    },
    setTheme(t) {
      theme = t
      wake()
    },
    setBandBottom(share) {
      band = Math.max(0, Math.min(0.6, share))
      wake()
    },
    setContinuous(on) {
      continuous = on
      wake()
    },
    redraw() {
      if (!destroyed) render()
    },
    pause() {
      paused = true
    },
    resume() {
      paused = false
      wake()
    },
    destroy() {
      destroyed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      io?.disconnect()
      ro?.disconnect()
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis)
      motionQuery?.removeEventListener?.("change", onMotion)
    },
  }
  // The first draw waits until `play` has returned, so `onFrame` and `onDraw` never run before the
  // caller holds the stage they may refer to.
  void Promise.resolve().then(() => {
    ready = true
    wake()
  })
  return stage
}

/**
 * Run `setup` once, when `element` first comes near the screen (within `margin`), not on page load.
 * Returns a function that cancels it.
 */
export function whenNear(element: Element, setup: () => void, margin = "200px"): () => void {
  if (typeof IntersectionObserver !== "function") {
    setup()
    return () => {}
  }
  let done = false
  const io = new IntersectionObserver(
    (entries) => {
      if (done || !entries.some((e) => e.isIntersecting)) return
      done = true
      io.disconnect()
      setup()
    },
    { rootMargin: margin },
  )
  io.observe(element)
  return () => io.disconnect()
}
