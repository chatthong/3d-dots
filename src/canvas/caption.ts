import type { Theme } from "../core/color.js"
import { splitCaption } from "../core/timeline.js"

/**
 * Draw a caption on a canvas under the picture: words already read in the ink, words still to come
 * dim, as the reference films show them. Wraps to fit.
 */
export function drawCaption(
  g: CanvasRenderingContext2D,
  caption: string,
  reveal: number,
  theme: Theme,
  box: { x: number; y: number; width: number; height: number },
  opts: { font?: string; size?: number; dim?: number } = {},
): void {
  const size = opts.size ?? Math.max(12, Math.round(box.width / 22))
  g.save()
  g.font = `600 ${size}px ${opts.font ?? "ui-monospace, Menlo, monospace"}`
  g.textBaseline = "middle"
  const { read } = splitCaption(caption, reveal)
  const readCount = read.split(/\s+/).filter(Boolean).length
  const words = caption.split(/\s+/).filter(Boolean)
  const space = g.measureText(" ").width
  const lines: { words: string[]; width: number; first: number }[] = []
  let cur: string[] = []
  let w = 0
  let first = 0
  words.forEach((word, i) => {
    const ww = g.measureText(word).width
    if (cur.length && w + space + ww > box.width * 0.9) {
      lines.push({ words: cur, width: w, first })
      cur = []
      w = 0
      first = i
    }
    w += (cur.length ? space : 0) + ww
    cur.push(word)
  })
  if (cur.length) lines.push({ words: cur, width: w, first })
  const lh = size * 1.3
  const top = box.y + box.height / 2 - (lines.length * lh) / 2 + lh / 2
  lines.forEach((ln, li) => {
    let x = box.x + (box.width - ln.width) / 2
    ln.words.forEach((word, k) => {
      g.fillStyle = theme.ink
      g.globalAlpha = ln.first + k < readCount ? 1 : opts.dim ?? 0.38
      g.fillText(word, x, top + li * lh)
      x += g.measureText(word).width + space
    })
  })
  g.restore()
}
