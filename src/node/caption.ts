import { dotTextCells } from "../core/font.js"
import { linearToSrgb8, oklchToLinearSrgb, parseOklch, type Theme } from "../core/color.js"
import { splitCaption } from "../core/timeline.js"

/**
 * Draw a caption into 8-bit RGB pixels in the 5 by 7 dot font, centred near the bottom. Words already
 * read are full ink; words still to come are dim, as in the reference films.
 */
export function drawCaptionRgb(
  rgb: Uint8Array,
  width: number,
  height: number,
  caption: string,
  reveal: number,
  theme: Theme,
  opts: { cell?: number; bottom?: number; maxColumns?: number } = {},
): void {
  const { read, coming } = splitCaption(caption, reveal)
  const full = read + coming
  const cell = opts.cell ?? Math.max(2, Math.round(width / 160))
  // wrap into lines that fit
  const maxCols = opts.maxColumns ?? Math.floor((width * 0.86) / (cell * 6))
  const words = full.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ""
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (next.length > maxCols && line) {
      lines.push(line)
      line = w
    } else line = next
  }
  if (line) lines.push(line)
  const readWords = read.split(/\s+/).filter(Boolean).length
  const ink = oklchToLinearSrgb(parseOklch(theme.ink))
  const paper = oklchToLinearSrgb(parseOklch(theme.paper))
  const dim = ink.map((v, i) => paper[i] + (v - paper[i]) * 0.38)
  const lineH = 9 * cell
  const top = height - (opts.bottom ?? Math.round(height * 0.12)) - lines.length * lineH
  let wordIndex = 0
  lines.forEach((ln, li) => {
    const { cells, columns } = dotTextCells(ln)
    const x0 = Math.round((width - columns * cell) / 2)
    const y0 = top + li * lineH
    // which column each word of this line starts at, so read words can be told from coming ones
    const starts: number[] = []
    let col = 0
    for (const w of ln.split(" ")) {
      starts.push(col)
      col += (w.length + 1) * 6
    }
    for (const [c, r] of cells) {
      let wi = 0
      while (wi + 1 < starts.length && c >= starts[wi + 1]) wi++
      const colour = wordIndex + wi < readWords ? ink : dim
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const px = x0 + c * cell + x, py = y0 + r * cell + y
          if (px < 0 || py < 0 || px >= width || py >= height) continue
          const i = 3 * (py * width + px)
          rgb[i] = linearToSrgb8(colour[0])
          rgb[i + 1] = linearToSrgb8(colour[1])
          rgb[i + 2] = linearToSrgb8(colour[2])
        }
      }
    }
    wordIndex += ln.split(" ").length
  })
}
