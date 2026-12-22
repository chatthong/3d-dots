import { cameraBasis, unprojectToTargetPlane } from "./camera.js"
import { dotTextCells } from "./font.js"
import type { Homes } from "./homes.js"
import { cameraKey } from "./scene.js"
import type { Source } from "./source.js"

/**
 * Loose dots at places of their own, not on the honeycomb: words spelled in single dots, as in the
 * second reference film. Each point is a home; the dots have one size, given in light.
 */
export interface PointsOptions {
  /** Distance between neighbouring points, in dot spacings of the screen. Default 1. */
  pitch?: number
  /** The light each dot shows (1 fills a cell's area). Default 0.85. */
  light?: number
  /** Where the middle of the points sits, as a share of the viewport. Default the centre. */
  center?: [number, number]
  /** A colour for these dots (OKLCH). Unset uses the screen's ink. */
  color?: string
}

/** Points given as [column, row] on a square grid, centred on the viewport. */
export function pointsSource(cells: [number, number][], columns: number, rows: number, opts: PointsOptions = {}): Source {
  let key = ""
  let cached: Homes | null = null
  return {
    kind: "points",
    homes(ctx) {
      const k = `${ctx.view.width}x${ctx.view.height}|${ctx.screen.key}|${cameraKey(ctx.scene.camera)}`
      if (cached && k === key) return cached
      const { width, height } = ctx.view
      const s = width / ctx.screen.options.across
      let pitch = (opts.pitch ?? 1) * s
      // never wider than the view: shrink the pitch to fit
      pitch = Math.min(pitch, (width * 0.92) / Math.max(1, columns), (height * 0.92) / Math.max(1, rows))
      const [cx, cy] = opts.center ?? [0.5, 0.5]
      const x0 = width * cx - ((columns - 1) * pitch) / 2
      const y0 = height * cy - ((rows - 1) * pitch) / 2
      const b = cameraBasis(ctx.scene.camera, width, height)
      const n = cells.length
      const out: Homes = {
        count: n,
        x: new Float32Array(n),
        y: new Float32Array(n),
        r: new Float32Array(n),
        px: new Float32Array(n),
        py: new Float32Array(n),
        pz: new Float32Array(n),
        cell: new Int32Array(n).fill(-1),
        color: new Uint8Array(n).fill(opts.color ? 1 : 0),
        palette: opts.color ? [null, opts.color] : [null],
        spacing: pitch,
        center: ctx.scene.camera.target ?? [0, 0, 0],
      }
      const r = ctx.screen.radius(opts.light ?? 0.85, pitch)
      cells.forEach(([c, row], i) => {
        const x = x0 + c * pitch, y = y0 + row * pitch
        out.x[i] = x
        out.y[i] = y
        out.r[i] = r
        const w = unprojectToTargetPlane(ctx.scene.camera, b, x, y)
        out.px[i] = w[0]
        out.py[i] = w[1]
        out.pz[i] = w[2]
      })
      cached = out
      key = k
      return out
    },
  }
}

/** A word or a few lines spelled in loose dots, in the 5 by 7 dot font. */
export function dotText(text: string, opts: PointsOptions = {}): Source {
  const { cells, columns, rows } = dotTextCells(text)
  return pointsSource(cells, columns, rows, opts)
}
