import type { Clip } from "../core/clip.js"
import { createMask, type Mask } from "../core/mask.js"
import type { Picture } from "../core/picture.js"

/** A 2D canvas to draw on, offscreen when the browser has one. */
function scratch(width: number, height: number): { g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } {
  if (typeof OffscreenCanvas === "function") {
    const c = new OffscreenCanvas(width, height)
    const g = c.getContext("2d", { willReadFrequently: true })
    if (g) return { g }
  }
  const c = document.createElement("canvas")
  c.width = width
  c.height = height
  const g = c.getContext("2d", { willReadFrequently: true })
  if (!g) throw new Error("3d-dots: no 2D canvas available")
  return { g }
}

function maskFrom(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number): Mask {
  const data = g.getImageData(0, 0, w, h).data
  const m = createMask(w, h)
  for (let i = 0; i < w * h; i++) m.data[i] = data[i * 4 + 3] / 255
  return m
}

/**
 * Text in any font the page has, as a mask. Use it flat (`pictureSource`) or pushed into a lit solid
 * (`relief`). `size` is the font size in mask pixels; the mask is as wide as the text needs.
 */
export function textMask(text: string, opts: { font?: string; weight?: string | number; size?: number; lineHeight?: number } = {}): Mask {
  const size = opts.size ?? 160
  const font = `${opts.weight ?? 700} ${size}px ${opts.font ?? "system-ui, sans-serif"}`
  const lines = text.split("\n")
  const measure = scratch(8, 8).g
  measure.font = font
  const width = Math.ceil(Math.max(...lines.map((l) => measure.measureText(l).width)) + size * 0.4)
  const lh = size * (opts.lineHeight ?? 1.15)
  const height = Math.ceil(lh * lines.length + size * 0.4)
  const { g } = scratch(width, height)
  g.font = font
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillStyle = "oklch(0 0 0)"
  lines.forEach((l, i) => g.fillText(l, width / 2, size * 0.2 + lh * (i + 0.5)))
  return maskFrom(g, width, height)
}

/** An SVG path ("M 10 10 L ...") as a mask, filled, or stroked when `lineWidth` is given. */
export function pathMask(d: string, opts: { width: number; height: number; lineWidth?: number }): Mask {
  const { g } = scratch(opts.width, opts.height)
  const p = new Path2D(d)
  g.fillStyle = "oklch(0 0 0)"
  g.strokeStyle = "oklch(0 0 0)"
  if (opts.lineWidth) {
    g.lineWidth = opts.lineWidth
    g.lineCap = "round"
    g.lineJoin = "round"
    g.stroke(p)
  } else g.fill(p)
  return maskFrom(g, opts.width, opts.height)
}

/** Anything the canvas can draw (an image, a video frame, a canvas) as a picture of `width` pixels across. */
export function pictureFrom(image: CanvasImageSource, opts: { width?: number } = {}): Picture {
  const iw = "naturalWidth" in image ? (image as HTMLImageElement).naturalWidth : "videoWidth" in image ? (image as HTMLVideoElement).videoWidth : (image as { width: number }).width
  const ih = "naturalHeight" in image ? (image as HTMLImageElement).naturalHeight : "videoHeight" in image ? (image as HTMLVideoElement).videoHeight : (image as { height: number }).height
  const width = Math.max(1, Math.round(opts.width ?? Math.min(iw, 320)))
  const height = Math.max(1, Math.round((ih / iw) * width))
  const { g } = scratch(width, height)
  g.drawImage(image, 0, 0, width, height)
  const data = g.getImageData(0, 0, width, height).data
  return { width, height, data: new Uint8Array(data.buffer.slice(0)), channels: 4 }
}

/**
 * The converter in the browser: read a video file into a dot clip by seeking through it frame by
 * frame. Works on any video the browser can play.
 */
export async function videoToClip(
  video: HTMLVideoElement,
  opts: { width?: number; fps?: number; start?: number; seconds?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<Clip> {
  if (video.readyState < 1) await new Promise((r) => video.addEventListener("loadedmetadata", r, { once: true }))
  const fps = opts.fps ?? 24
  const width = opts.width ?? 160
  const height = Math.max(2, Math.round((video.videoHeight / video.videoWidth) * width))
  const start = opts.start ?? 0
  const end = Math.min(video.duration, start + (opts.seconds ?? video.duration))
  const total = Math.max(1, Math.floor((end - start) * fps))
  const { g } = scratch(width, height)
  const frames: Uint8Array[] = []
  video.pause()
  for (let i = 0; i < total; i++) {
    video.currentTime = start + i / fps
    await new Promise((r) => video.addEventListener("seeked", r, { once: true }))
    g.drawImage(video, 0, 0, width, height)
    const d = g.getImageData(0, 0, width, height).data
    const f = new Uint8Array(width * height)
    // grey in the picture's own (sRGB) values; the clip turns them into linear light when played
    for (let p = 0; p < f.length; p++) f[p] = Math.round(0.2126 * d[p * 4] + 0.7152 * d[p * 4 + 1] + 0.0722 * d[p * 4 + 2])
    frames.push(f)
    opts.onProgress?.(i + 1, total)
  }
  return { fps, width, height, frames }
}

/**
 * Record a canvas to a video file in the browser (WebM). Resolves with the file when `until` settles.
 * The recording runs in real time.
 */
export async function recordCanvas(canvas: HTMLCanvasElement, until: Promise<unknown>, opts: { fps?: number; bitsPerSecond?: number } = {}): Promise<Blob> {
  const stream = canvas.captureStream(opts.fps ?? 60)
  const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? ""
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: opts.bitsPerSecond ?? 12_000_000 })
  const parts: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data)
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()))
  rec.start()
  await until
  rec.stop()
  await stopped
  stream.getTracks().forEach((t) => t.stop())
  return new Blob(parts, { type: type || "video/webm" })
}
