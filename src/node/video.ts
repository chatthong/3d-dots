import { spawn } from "node:child_process"
import type { Clip } from "../core/clip.js"
import type { Frame } from "../core/frame.js"
import { WHITE_ON_BLACK, type Theme } from "../core/color.js"
import { Player } from "../core/player.js"
import type { Scene } from "../core/scene.js"
import type { DotScreen } from "../core/screen.js"
import type { Timeline } from "../core/timeline.js"
import { rasterize } from "./raster.js"
import { drawCaptionRgb } from "./caption.js"

/**
 * Video in and out through ffmpeg, which must be installed (it is not bundled). Nothing here needs a
 * graphics card: every frame is worked out and drawn on the processor.
 */

/**
 * A path as ffmpeg must read it: always a plain file. Without the prefix a name starting with "-" would
 * be taken as an option, and one like "http:..." as a network address.
 */
export const ffmpegFile = (path: string) => `file:${path}`

export interface VideoWriter {
  write(rgb: Uint8Array): Promise<void>
  close(): Promise<void>
}

/** Start an ffmpeg process that takes raw RGB frames and writes an H.264 MP4 (or a .webm with VP9). */
export function openVideoWriter(path: string, width: number, height: number, fps: number, ffmpeg = "ffmpeg"): VideoWriter {
  const webm = path.toLowerCase().endsWith(".webm")
  const args = [
    "-v", "error", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", String(fps), "-i", "-",
    // the video formats want even sides: an odd side gets one row or column of paper added
    "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
    ...(webm
      ? ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "30", "-pix_fmt", "yuv420p"]
      : ["-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]),
    ...(webm ? ["-f", "webm"] : ["-f", "mp4"]),
    ffmpegFile(path),
  ]
  const proc = spawn(ffmpeg, args, { stdio: ["pipe", "ignore", "pipe"] })
  let err = ""
  // set once ffmpeg has gone (or never started); every write after that, and every write waiting
  // for room, fails with it
  let failure: Error | null = null
  let exited = false
  const waiting = new Set<(e: Error) => void>()
  const fail = (e: Error) => {
    if (!failure) failure = e
    for (const reject of waiting) reject(failure)
    waiting.clear()
  }
  proc.stderr.on("data", (d) => (err += d))
  proc.stdin.on("error", (e) => fail(new Error(`3d-dots: ffmpeg stopped taking frames (${e.message}). ${err.trim()}`)))
  const done = new Promise<void>((resolve, reject) => {
    proc.on("error", (e) => {
      exited = true
      const f = new Error(`3d-dots: could not start ffmpeg (${e.message}). Is it installed?`)
      fail(f)
      reject(f)
    })
    proc.on("close", (code) => {
      exited = true
      if (code === 0) {
        fail(new Error(`3d-dots: ffmpeg finished before all frames were written. ${err.trim()}`))
        resolve()
      } else {
        const f = failure ?? new Error(`3d-dots: ffmpeg failed (${code}): ${err.trim()}`)
        fail(f)
        reject(f)
      }
    })
  })
  done.catch(() => {})
  let closing = false
  return {
    write(rgb) {
      if (failure) return Promise.reject(failure)
      if (exited) return Promise.reject(new Error("3d-dots: ffmpeg is not running"))
      return new Promise((resolve, reject) => {
        const settle = () => {
          waiting.delete(reject)
          resolve()
        }
        waiting.add(reject)
        if (proc.stdin.write(rgb)) settle()
        else proc.stdin.once("drain", settle)
      })
    },
    async close() {
      if (failure && !closing) throw failure
      closing = true
      proc.stdin.end()
      await done
    },
  }
}

/**
 * Read a video into a dot clip: small grey frames, `width` pixels wide (height follows the video's
 * shape), at `fps` frames a second. This is the converter: anything rendered in Blender or any 3D tool
 * becomes a clip that plays as dots at any grain.
 */
export async function readVideoAsClip(
  path: string,
  opts: { width?: number; fps?: number; start?: number; seconds?: number; ffmpeg?: string } = {},
): Promise<Clip> {
  const ff = opts.ffmpeg ?? "ffmpeg"
  const width = opts.width ?? 160
  const fps = opts.fps ?? 24
  const size = await probeSize(path, ff.replace(/ffmpeg$/, "ffprobe"))
  const height = Math.max(2, Math.round((size.height / size.width) * width / 2) * 2)
  const args = ["-v", "error"]
  if (opts.start) args.push("-ss", String(opts.start))
  args.push("-i", ffmpegFile(path))
  if (opts.seconds) args.push("-t", String(opts.seconds))
  args.push("-vf", `fps=${fps},scale=${width}:${height}:flags=area,format=gray`, "-f", "rawvideo", "-pix_fmt", "gray", "-")
  const chunks: Buffer[] = []
  await new Promise<void>((resolve, reject) => {
    const p = spawn(ff, args, { stdio: ["ignore", "pipe", "pipe"] })
    let err = ""
    p.stdout.on("data", (d: Buffer) => chunks.push(d))
    p.stderr.on("data", (d) => (err += d))
    p.on("error", (e) => reject(new Error(`3d-dots: could not start ffmpeg (${e.message})`)))
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`3d-dots: ffmpeg failed (${code}): ${err.trim()}`))))
  })
  const all = Buffer.concat(chunks)
  const frameSize = width * height
  const frames: Uint8Array[] = []
  for (let o = 0; o + frameSize <= all.length; o += frameSize) frames.push(new Uint8Array(all.subarray(o, o + frameSize)))
  return { fps, width, height, frames }
}

/** A video's width and height in pixels, asked of ffprobe. */
export async function probeSize(path: string, ffprobe: string): Promise<{ width: number; height: number }> {
  const out = await new Promise<string>((resolve, reject) => {
    const p = spawn(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", ffmpegFile(path)])
    let s = ""
    p.stdout.on("data", (d) => (s += d))
    p.on("error", (e) => reject(new Error(`3d-dots: could not start ffprobe (${e.message})`)))
    p.on("close", (code) => (code === 0 ? resolve(s) : reject(new Error(`3d-dots: ffprobe could not read ${path}`))))
  })
  const [w, h] = out.trim().split(",").map(Number)
  if (!w || !h) throw new Error(`3d-dots: no video stream in ${path}`)
  return { width: w, height: h }
}

export interface FilmOptions {
  width: number
  height: number
  fps?: number
  theme?: Theme
  /** Draw each step's caption under the picture, in the dot font. Default true. */
  captions?: boolean
  /** Height of the caption band under the picture, as a share of the whole height. Default 0.2. */
  captionBand?: number
  /** Supersample: draw at this many times the size and the video is that sharp. Default 1. */
  pixelRatio?: number
  /** Called after each frame with its number and the total. */
  onProgress?: (frame: number, total: number) => void
}

/** Play a timeline frame by frame, exactly, and write it to a video file. */
export async function writeFilm(path: string, tl: Timeline, scene: Scene, screen: DotScreen, opts: FilmOptions): Promise<void> {
  const fps = opts.fps ?? 30
  const ratio = opts.pixelRatio ?? 1
  const theme = opts.theme ?? WHITE_ON_BLACK
  const W = Math.round(opts.width * ratio), H = Math.round(opts.height * ratio)
  const out = openVideoWriter(path, W, H, fps)
  const captions = opts.captions !== false && tl.steps.some((s) => s.caption)
  // the picture sits above, the caption band below it, as in the reference films
  const band = captions ? Math.round(opts.height * (opts.captionBand ?? 0.2)) : 0
  const player = new Player(scene, screen, { width: opts.width, height: opts.height - band })
  tl.reset()
  const total = Math.ceil(tl.duration * fps)
  for (let i = 0; i < total; i++) {
    const t = i / fps
    tl.drive(player, t)
    const frame: Frame = player.frame(t)
    const img = rasterize(frame, theme, ratio, opts.height)
    if (captions) {
      const now = tl.at(t)
      if (now.caption) {
        drawCaptionRgb(img.rgb, img.width, img.height, now.caption, now.reveal, theme, {
          bottom: Math.round((band * ratio) / 2 - 8 * ratio),
          cell: Math.max(2, Math.round((opts.width * ratio) / 180)),
        })
      }
    }
    await out.write(img.rgb)
    opts.onProgress?.(i + 1, total)
  }
  await out.close()
}

/** Write a dot clip as a dot video: each frame of the clip shown on the dot screen. */
export async function writeClipVideo(path: string, frames: (t: number) => Frame, seconds: number, opts: FilmOptions): Promise<void> {
  const fps = opts.fps ?? 30
  const ratio = opts.pixelRatio ?? 1
  const theme = opts.theme ?? WHITE_ON_BLACK
  const out = openVideoWriter(path, Math.round(opts.width * ratio), Math.round(opts.height * ratio), fps)
  const total = Math.ceil(seconds * fps)
  for (let i = 0; i < total; i++) {
    const img = rasterize(frames(i / fps), theme, ratio)
    await out.write(img.rgb)
    opts.onProgress?.(i + 1, total)
  }
  await out.close()
}
