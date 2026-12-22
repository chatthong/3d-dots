import type { Homes } from "./homes.js"
import { linearLight, pictureHomes, type PictureOptions } from "./picture.js"
import { cameraKey } from "./scene.js"
import type { Source } from "./source.js"

/**
 * A dot clip: a video kept as small grey frames. It holds the light, not the dots, so the same clip
 * plays at any grain. Made by the converter from any video, for example a scene lit and rendered in
 * Blender or any other 3D tool.
 */
export interface Clip {
  fps: number
  width: number
  height: number
  /** one grey sRGB byte per pixel, one array per frame */
  frames: Uint8Array[]
}

const MAGIC = "DOT3DCLIP"
const VERSION = 1

/** Pack a clip into one binary file (".dotclip"). */
export function encodeClip(clip: Clip): Uint8Array {
  const header = new TextEncoder().encode(
    JSON.stringify({ fps: clip.fps, width: clip.width, height: clip.height, count: clip.frames.length }),
  )
  const frameSize = clip.width * clip.height
  const out = new Uint8Array(MAGIC.length + 1 + 4 + header.length + frameSize * clip.frames.length)
  out.set(new TextEncoder().encode(MAGIC), 0)
  out[MAGIC.length] = VERSION
  new DataView(out.buffer).setUint32(MAGIC.length + 1, header.length, true)
  out.set(header, MAGIC.length + 5)
  let o = MAGIC.length + 5 + header.length
  for (const f of clip.frames) {
    out.set(f.subarray(0, frameSize), o)
    o += frameSize
  }
  return out
}

export function decodeClip(data: ArrayBuffer | Uint8Array): Clip {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  const magic = new TextDecoder().decode(bytes.subarray(0, MAGIC.length))
  if (magic !== MAGIC) throw new Error("3d-dots: not a dot clip")
  if (bytes[MAGIC.length] !== VERSION) throw new Error(`3d-dots: dot clip version ${bytes[MAGIC.length]} is not known`)
  const len = new DataView(bytes.buffer, bytes.byteOffset).getUint32(MAGIC.length + 1, true)
  const h = JSON.parse(new TextDecoder().decode(bytes.subarray(MAGIC.length + 5, MAGIC.length + 5 + len)))
  const frameSize = h.width * h.height
  const frames: Uint8Array[] = []
  let o = MAGIC.length + 5 + len
  for (let i = 0; i < h.count; i++) {
    frames.push(bytes.slice(o, o + frameSize))
    o += frameSize
  }
  return { fps: h.fps, width: h.width, height: h.height, frames }
}

export interface ClipOptions extends PictureOptions {
  /** Start over at the end. Default true. */
  loop?: boolean
  /** Play faster or slower. Default 1. */
  speed?: number
}

/**
 * Which frame of a clip shows `seconds` after it started. The small nudge keeps frame i on frame i
 * when i / fps * fps comes out a hair under i in floating point.
 */
export function clipFrameIndex(clip: Clip, seconds: number, opts: { loop?: boolean; speed?: number } = {}): number {
  const n = clip.frames.length
  const i = Math.floor(seconds * (opts.speed ?? 1) * clip.fps + 1e-6)
  return (opts.loop ?? true) ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))
}

/** A clip as a source: each frame of the video shown on the dot screen, in time with the player. */
export function clipSource(clip: Clip, opts: ClipOptions = {}): Source {
  const lin = new Map<number, Float32Array>()
  let key = ""
  const cache = new Map<number, Homes>()
  const loop = opts.loop ?? true
  const speed = opts.speed ?? 1
  // the player's time at which this clip started; its first frame shows then
  let start = 0
  return {
    kind: "clip",
    moving: true,
    begin(t) {
      start = t
    },
    homes(ctx, t) {
      const i = clipFrameIndex(clip, t - start, { loop, speed })
      const k = `${ctx.view.width}x${ctx.view.height}|${ctx.screen.key}|${cameraKey(ctx.scene.camera)}`
      if (k !== key) {
        cache.clear()
        key = k
      }
      let h = cache.get(i)
      if (!h) {
        let l = lin.get(i)
        const pic = { width: clip.width, height: clip.height, data: clip.frames[i], channels: 1 as const }
        if (!l) {
          l = linearLight(pic)
          lin.set(i, l)
        }
        h = pictureHomes(pic, l, ctx, opts)
        if (cache.size > 240) cache.clear()
        cache.set(i, h)
      }
      return h
    },
  }
}

/** How long a clip runs, in seconds. */
export const clipSeconds = (clip: Clip) => clip.frames.length / clip.fps
