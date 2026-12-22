/**
 * The dot screen: a honeycomb of dot places that the scene is shown on, and the one tone curve that
 * turns light into dot size. The tone curve is the only place a look is chosen, and it is the same
 * for every shape.
 *
 * The rule of the curve: a dot covers the share of its honeycomb cell that matches the light in that
 * cell. A cell with light 0.5 is half covered, so the screen gives off the same light as the scene
 * would. Light past 1 (over-exposed) grows the dot further, past touching, up to `maxSize`, so the
 * brightest parts merge into solid ink.
 */

export interface DotScreenOptions {
  /** The grain: how many dots fit across the viewport. Any number from 1 up. Default 40. */
  across?: number
  /**
   * Rays per dot along one side of its cell: 1 sends one ray through the dot's centre; 3 sends about
   * nine spread over the cell and takes their average light. "auto" picks by grain. Default "auto".
   */
  samples?: number | "auto"
  /** Multiplies all light before it becomes dot size, like a camera's exposure. Default 1. */
  exposure?: number
  /** The biggest a dot may grow, as a share of the distance between dots. 0.5 is touching. Default 0.62. */
  maxSize?: number
  /**
   * When true (the default) a dot at the edge of a shape is sized by the light in its whole cell,
   * counting the part of the cell that misses the shape as dark. Silhouettes then hold at a coarse grain.
   */
  coverage?: boolean
  /**
   * How the dot places are laid out. "honeycomb" (the default) packs them like a honeycomb, which
   * suits round forms. "square" lines them up in rows and columns, like the pixels of a display: an
   * upright bar or a letter keeps a clean straight edge. With "square", `across` is exactly the number
   * of columns, and the first row and column start at the viewport's top left corner.
   */
  grid?: "honeycomb" | "square"
}

export interface DotScreen {
  readonly options: Readonly<Required<DotScreenOptions>>
  /** The honeycomb laid over a viewport. */
  grid(width: number, height: number): Grid
  /** Sub-sample offsets inside one cell, in units of the dot spacing. */
  subsamples(across: number): Float32Array
  /** Dot radius in pixels for a light value, given the spacing in pixels. */
  radius(value: number, spacing: number): number
  /** A key that changes whenever the screen would lay out or sample differently. */
  readonly key: string
}

export interface Grid {
  count: number
  /** distance between neighbouring dots, in pixels */
  spacing: number
  x: Float32Array
  y: Float32Array
  /** the column and row of each cell (row is centred on the viewport's middle) */
  col: Int32Array
  row: Int32Array
  width: number
  height: number
}

/** Share of a honeycomb cell a circle of radius 1 covers when the spacing is 1: sqrt(3)/2 is the cell area. */
const CELL_AREA = Math.sqrt(3) / 2
/** The radius whose circle has exactly a cell's area, for spacing 1. */
export const FULL_RADIUS = Math.sqrt(CELL_AREA / Math.PI)

export function dotScreen(opts: DotScreenOptions = {}): DotScreen {
  const options: Required<DotScreenOptions> = {
    across: Math.max(1, opts.across ?? 40),
    samples: opts.samples ?? "auto",
    exposure: opts.exposure ?? 1,
    maxSize: opts.maxSize ?? 0.62,
    coverage: opts.coverage ?? true,
    grid: opts.grid ?? "honeycomb",
  }
  const square = options.grid === "square"
  const subCache = new Map<number, Float32Array>()
  const sideFor = (across: number) => {
    if (options.samples !== "auto") return Math.max(1, Math.min(6, Math.round(options.samples)))
    if (across <= 24) return 4
    if (across <= 60) return 3
    if (across <= 120) return 2
    return 1
  }
  return {
    options,
    key: JSON.stringify(options),
    grid(width, height) {
      if (square) {
        // rows and columns of a display: every place sits at the middle of its own square
        const s = width / options.across
        const cols = Math.round(options.across)
        const rows = Math.max(1, Math.round(height / s))
        const n = cols * rows
        const x = new Float32Array(n), y = new Float32Array(n)
        const col = new Int32Array(n), row = new Int32Array(n)
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const k = j * cols + i
            x[k] = (i + 0.5) * s
            y[k] = (j + 0.5) * s
            col[k] = i
            row[k] = j
          }
        }
        return { count: n, spacing: s, x, y, col, row, width, height }
      }
      const s = width / options.across
      const dy = (s * Math.sqrt(3)) / 2
      const cx = width / 2, cy = height / 2
      const rows = Math.ceil(height / 2 / dy) + 1
      const cols = Math.ceil(width / 2 / s) + 1
      const xs: number[] = [], ys: number[] = [], cs: number[] = [], rs: number[] = []
      for (let j = -rows; j <= rows; j++) {
        const y = cy + j * dy
        if (y < -s || y > height + s) continue
        const shift = (j & 1) !== 0 ? s / 2 : 0
        for (let i = -cols; i <= cols; i++) {
          const x = cx + i * s + shift
          if (x < -s / 2 || x > width + s / 2) continue
          xs.push(x)
          ys.push(y)
          cs.push(i)
          rs.push(j)
        }
      }
      return {
        count: xs.length,
        spacing: s,
        x: Float32Array.from(xs),
        y: Float32Array.from(ys),
        col: Int32Array.from(cs),
        row: Int32Array.from(rs),
        width,
        height,
      }
    },
    subsamples(across) {
      const m = sideFor(across)
      const hit = subCache.get(m)
      if (hit) return hit
      const out = square ? squareSubsamples(m) : honeycombSubsamples(m)
      subCache.set(m, out)
      return out
    },
    radius(value, spacing) {
      const area = Math.max(0, value * options.exposure)
      // a square cell is a little larger than a honeycomb cell, so a full dot is a little larger too
      const r = (square ? FULL_RADIUS_SQUARE : FULL_RADIUS) * Math.sqrt(area) * spacing
      return Math.min(r, options.maxSize * spacing)
    },
  }
}

/** The radius whose circle has exactly a square cell's area, for spacing 1. */
export const FULL_RADIUS_SQUARE = Math.sqrt(1 / Math.PI)

/** m by m points spread evenly over a square cell, in units of the dot spacing. */
export function squareSubsamples(m: number): Float32Array {
  if (m <= 1) return Float32Array.from([0, 0])
  const out: number[] = []
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) out.push((i + 0.5) / m - 0.5, (j + 0.5) / m - 0.5)
  return Float32Array.from(out)
}

/**
 * Points of a finer honeycomb (m times finer) that fall in the cell round (0, 0). The finer lattice
 * tiles the plane the same way as the dots, so every cell holds exactly m * m points: each dot
 * averages the light over its whole cell, and the cells together cover the screen with no gap and no
 * overlap.
 */
export function honeycombSubsamples(m: number): Float32Array {
  if (m <= 1) return Float32Array.from([0, 0])
  const f = 1 / m
  const fdy = (f * Math.sqrt(3)) / 2
  // a small shift off the cell borders, so no point sits exactly between two cells
  const ox = f * 0.173, oy = fdy * 0.291
  const dy = Math.sqrt(3) / 2
  const nb = [
    [1, 0], [-1, 0], [0.5, dy], [-0.5, dy], [0.5, -dy], [-0.5, -dy],
  ]
  const out: number[] = []
  const n = m + 2
  for (let j = -2 * n; j <= 2 * n; j++) {
    for (let i = -2 * n; i <= 2 * n; i++) {
      const x = (i + ((j & 1) !== 0 ? 0.5 : 0)) * f + ox
      const y = j * fdy + oy
      const d0 = x * x + y * y
      let mine = true
      for (const [nx, ny] of nb) {
        const d = (x - nx) * (x - nx) + (y - ny) * (y - ny)
        if (d < d0) {
          mine = false
          break
        }
      }
      if (mine) out.push(x, y)
    }
  }
  // centre the pattern so its average is exactly the dot centre
  let mx = 0, my = 0
  const k = out.length / 2
  for (let i = 0; i < k; i++) {
    mx += out[2 * i]
    my += out[2 * i + 1]
  }
  mx /= k
  my /= k
  for (let i = 0; i < k; i++) {
    out[2 * i] -= mx
    out[2 * i + 1] -= my
  }
  return Float32Array.from(out)
}
