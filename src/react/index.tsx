import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react"
import { dotScreen, type DotScreenOptions } from "../core/screen.js"
import { createScene, type Scene } from "../core/scene.js"
import type { Showable } from "../core/source.js"
import type { ChangeOptions } from "../core/transition.js"
import type { Theme } from "../core/color.js"
import { play, whenNear, type Stage, type StageOptions } from "../canvas/stage.js"

export interface DotStageProps {
  /** What to show. Changing it moves the dots to the new shape (or cuts, the first time). */
  shape: Showable
  /** How the dots move when `shape` changes. */
  change?: ChangeOptions
  /** Camera and lights. Default: the library's default scene. */
  scene?: Scene
  /** Grain and tone of the dot screen. */
  screen?: DotScreenOptions
  theme?: Theme
  transparent?: boolean
  reducedMotion?: StageOptions["reducedMotion"]
  /** How near the screen the stage must come before it sets itself up. Default "200px". */
  nearMargin?: string
  className?: string
  style?: CSSProperties
  /** A text for people who cannot see the picture. */
  label?: string
}

export interface DotStageHandle {
  readonly stage: Stage | null
  change(shape: Showable, options?: ChangeOptions): Promise<void>
}

/**
 * The dot stage as a React component. It sets itself up only when it comes near the screen, runs only
 * while on screen with the tab visible, and holds a still frame under reduced motion.
 */
export const DotStage = forwardRef<DotStageHandle, DotStageProps>(function DotStage(props, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const shown = useRef<Showable | null>(null)
  const latest = useRef(props)
  latest.current = props
  const screenKey = JSON.stringify(props.screen ?? {})

  useImperativeHandle(ref, () => ({
    get stage() {
      return stageRef.current
    },
    change(shape, options) {
      const s = stageRef.current
      shown.current = shape
      return s ? s.change(shape, options ?? latest.current.change) : Promise.resolve()
    },
  }))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let stage: Stage | null = null
    const cancel = whenNear(
      canvas,
      () => {
        const p = latest.current
        stage = play(p.scene ?? createScene(), dotScreen(p.screen), canvas, {
          theme: p.theme,
          transparent: p.transparent,
          reducedMotion: p.reducedMotion,
        })
        stage.show(p.shape)
        shown.current = p.shape
        stageRef.current = stage
      },
      props.nearMargin,
    )
    return () => {
      cancel()
      stage?.destroy()
      stageRef.current = null
    }
    // set up once per canvas; later prop changes are applied below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const s = stageRef.current
    if (!s || shown.current === props.shape) return
    shown.current = props.shape
    void s.change(props.shape, props.change)
  }, [props.shape, props.change])

  useEffect(() => {
    if (props.theme) stageRef.current?.setTheme(props.theme)
  }, [props.theme])

  useEffect(() => {
    if (props.scene) stageRef.current?.setScene(props.scene)
  }, [props.scene])

  useEffect(() => {
    stageRef.current?.setScreen(dotScreen(latest.current.screen))
  }, [screenKey])

  return <canvas ref={canvasRef} className={props.className} style={props.style} role="img" aria-label={props.label ?? "A shape drawn in dots"} />
})
