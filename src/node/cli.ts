#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { clipSeconds, clipSource, decodeClip, encodeClip } from "../core/clip.js"
import { BLACK_ON_WHITE, WHITE_ON_BLACK } from "../core/color.js"
import { frameFromHomes } from "../core/frame.js"
import type { Light } from "../core/light.js"
import { Player } from "../core/player.js"
import { toSource } from "../core/render.js"
import { createScene, type Scene } from "../core/scene.js"
import { dotScreen, type DotScreenOptions } from "../core/screen.js"
import { timeline, type Step } from "../core/timeline.js"
import type { ChangeOptions } from "../core/transition.js"
import { encodePng } from "./png.js"
import { rasterize } from "./raster.js"
import { resolveShape, type ShapeSpec } from "./shapes.js"
import { readVideoAsClip, writeClipVideo, writeFilm } from "./video.js"

const HELP = `3d-dots: real 3D shapes as dots

  3d-dots still  <shape>  [--across 40] [--size 600] [--light x,y,z] [--sun] [--theme black-on-white] [--out still.png]
  3d-dots film   <film.json> [--out film.mp4]
  3d-dots convert <video> [--out clip.dotclip] [--width 160] [--fps 24] [--start s] [--seconds s]
                        [--video dots.mp4 --across 60 --size 720]

  convert makes a gray clip that plays inside the 3D engine and changes to and from 3D shapes. To
  turn a video into code that plays in its own colors, see aesthetic-video.

  <shape> is one of: ball, cube, ring, bucket, rocket, spike, or a path to an .stl file.
  A film file is JSON: see docs/films.md.
`

function args(argv: string[]) {
  const pos: string[] = []
  const opt: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("--")) {
      const k = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith("--")) opt[k] = "true"
      else {
        opt[k] = next
        i++
      }
    } else pos.push(a)
  }
  return { pos, opt }
}

const vec = (s: string) => s.split(",").map(Number) as [number, number, number]

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const { pos, opt } = args(rest)
  const theme = opt.theme === "black-on-white" ? BLACK_ON_WHITE : WHITE_ON_BLACK
  if (cmd === "still") {
    const name = pos[0] ?? "ball"
    const spec: ShapeSpec = name.toLowerCase().endsWith(".stl") ? { stl: name } : (name as ShapeSpec)
    const size = Number(opt.size ?? 600)
    const lights: Light[] = opt.light
      ? [{ kind: opt.sun ? "sun" : "lamp", position: vec(opt.light), strength: Number(opt.strength ?? 1.15) }]
      : createScene().lights
    const scene = createScene({ lights })
    const screen = dotScreen({ across: Number(opt.across ?? 40) })
    const h = toSource(resolveShape(spec)).homes({ scene, screen, view: { width: size, height: size } }, 0)
    const img = rasterize(frameFromHomes(h, size, size), theme)
    const out = opt.out ?? "still.png"
    writeFileSync(out, encodePng(img.width, img.height, img.rgb))
    console.log(`wrote ${out}: ${h.count} dots`)
    return
  }
  if (cmd === "film") {
    const file = pos[0]
    if (!file) throw new Error("3d-dots film: give a film file")
    const spec = JSON.parse(readFileSync(file, "utf8")) as FilmFile
    const base = dirname(file)
    const scene: Scene = createScene({ camera: spec.camera, lights: spec.lights })
    const screen = dotScreen(spec.screen ?? {})
    const steps: Step[] = spec.steps.map((s) => ({
      to: resolveShape(s.to, base),
      change: s.change,
      cut: s.cut,
      caption: s.caption,
      hold: s.hold,
      lights: s.lights,
    }))
    const tl = timeline(steps)
    // only the person running the command chooses where the video is written, never the film file
    const out = opt.out ?? "film.mp4"
    const [w, h] = spec.size ?? [720, 720]
    let lastPct = -1
    await writeFilm(out, tl, scene, screen, {
      width: w,
      height: h,
      fps: spec.fps ?? 30,
      theme: spec.theme === "black-on-white" ? BLACK_ON_WHITE : theme,
      captions: spec.captions ?? true,
      onProgress: (i, n) => {
        const pct = Math.floor((i / n) * 10)
        if (pct !== lastPct) {
          lastPct = pct
          process.stdout.write(`${pct * 10}% `)
        }
      },
    })
    console.log(`\nwrote ${out}: ${tl.duration.toFixed(1)} s`)
    return
  }
  if (cmd === "convert") {
    const input = pos[0]
    if (!input) throw new Error("3d-dots convert: give a video file")
    const clip = input.endsWith(".dotclip")
      ? decodeClip(readFileSync(input))
      : await readVideoAsClip(input, {
          width: Number(opt.width ?? 160),
          fps: Number(opt.fps ?? 24),
          start: opt.start ? Number(opt.start) : undefined,
          seconds: opt.seconds ? Number(opt.seconds) : undefined,
        })
    if (!input.endsWith(".dotclip")) {
      const out = opt.out ?? "clip.dotclip"
      writeFileSync(out, encodeClip(clip))
      console.log(`wrote ${out}: ${clip.frames.length} frames, ${clip.width} by ${clip.height}, ${clipSeconds(clip).toFixed(1)} s`)
    }
    if (opt.video) {
      const size = Number(opt.size ?? 720)
      const height = Math.round((size * clip.height) / clip.width / 2) * 2
      const scene = createScene()
      const screen = dotScreen({ across: Number(opt.across ?? 60) })
      const player = new Player(scene, screen, { width: size, height })
      player.show(clipSource(clip, { loop: false }))
      await writeClipVideo(opt.video, (t) => player.frame(t), clipSeconds(clip), {
        width: size,
        height,
        fps: clip.fps,
        theme,
      })
      console.log(`wrote ${opt.video}`)
    }
    return
  }
  process.stdout.write(HELP)
  if (cmd && cmd !== "help" && cmd !== "--help") process.exitCode = 1
}

interface FilmFile {
  size?: [number, number]
  fps?: number
  theme?: "white-on-black" | "black-on-white"
  captions?: boolean
  camera?: Scene["camera"]
  lights?: Light[]
  screen?: DotScreenOptions
  steps: { to: ShapeSpec; change?: ChangeOptions; cut?: boolean; caption?: string; hold?: number; lights?: Light[] }[]
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
