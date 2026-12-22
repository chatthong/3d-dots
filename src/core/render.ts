import { cameraBasis, cameraRay, project, type CameraBasis } from "./camera.js"
import type { Homes } from "./homes.js"
import { lightMoves, lightPositionAt, type Light } from "./light.js"
import { resolveMaterial, type Material } from "./material.js"
import { newHit, newRay, type Ray } from "./ray.js"
import { cameraKey } from "./scene.js"
import type { RenderContext, Showable, Source } from "./source.js"
import { isSource } from "./source.js"
import { place } from "./shapes/compose.js"
import { boundsCenter, boundsCorners, type Shape } from "./shapes/shape.js"
import type { Vec3 } from "./vec.js"

/**
 * How a shape becomes dots, with no faking:
 * 1. For each dot of the screen, rays go from the camera through the dot's cell into the scene.
 * 2. Where a ray meets the shape, that cell is a home for a dot. The 3D place and the way the surface
 *    faces there are kept.
 * 3. The light at each meeting is worked out from the scene's lights: how squarely the surface faces
 *    each light, how far a lamp is, and whether the shape itself stands in the way (a second ray, sent
 *    toward the light, gives real shadows).
 * 4. The dot's size is the cell's average light, through the screen's one tone curve.
 *
 * Steps 1 and 2 are kept between frames; only the light is worked out again when a light moves.
 */

const GOLDEN = 2.399963229728653

/** Geometry kept for one viewport and one camera. */
interface Geometry {
  key: string
  homes: Homes
  /** per home: first sample index and number of samples (hits and misses) */
  start: Int32Array
  samplesPerHome: number
  /** per hit sample */
  hitCount: number
  sx: Float32Array; sy: Float32Array; sz: Float32Array
  snx: Float32Array; sny: Float32Array; snz: Float32Array
  svx: Float32Array; svy: Float32Array; svz: Float32Array
  smat: Uint16Array
  /** sample -> hit index, or -1 for a miss */
  sampleHit: Int32Array
  materials: ReturnType<typeof resolveMaterial>[]
  /** per home: the hit nearest the dot's centre, where the sky rays leave from */
  rep: Int32Array
  /** per home: the share of the sky it can see; worked out only when the scene has a sky light */
  ao: Float32Array | null
  scale: number
}

export interface ShapeSourceOptions {
  /** Turn the shape round the vertical axis, in turns per second. 0 (the default) keeps it still. */
  spin?: number
  /**
   * For a shape given as a function of time: a value that changes only when the shape itself does.
   * Rays are then sent again only when this value changes, not on every frame. A chart whose candles
   * tick five times a second gives its tick number here, and costs five ray passes a second, not
   * sixty. Without it, a moving shape is taken to move on every frame.
   */
  moment?: (t: number) => number | string
}

/**
 * Light a 3D shape in the scene and show it on the dot screen.
 *
 * Give a function of time instead of a shape and the shape really moves: each frame the function says
 * how the object stands now (a lid at this angle, a cog turned this far), rays are sent at it afresh,
 * and it is lit afresh. That is movement. It is not a change of shape: no dots are paired and nothing
 * breaks apart; the dots are simply the screen showing a thing that moves.
 */
export function shapeSource(shape: Shape | ((t: number) => Shape), opts: ShapeSourceOptions = {}): Source {
  let geo: Geometry | null = null
  let shadeKey = ""
  const spin = opts.spin ?? 0
  const pose = typeof shape === "function" ? shape : null
  // the shape as last built, kept while nothing about it has changed
  let kept: Shape | null = null
  return {
    kind: "shape",
    moving: spin !== 0 || pose !== null,
    homes(ctx, t) {
      const when = pose && opts.moment ? opts.moment(t) : t
      const gk = `${ctx.view.width}x${ctx.view.height}|${ctx.screen.key}|${cameraKey(ctx.scene.camera)}|${spin ? t : pose ? when : 0}`
      let posed: Shape
      if (pose && !spin && geo && geo.key === gk && kept) posed = kept
      else {
        const now = pose ? pose(t) : (shape as Shape)
        posed = spin ? place(now, { rotation: [0, t * spin * Math.PI * 2, 0] }) : now
        kept = posed
      }
      const needSky = ctx.scene.lights.some((l) => l.kind === "sky")
      if (!geo || geo.key !== gk) {
        geo = buildGeometry(posed, ctx, gk)
        shadeKey = ""
      }
      if (needSky && !geo.ao) geo.ao = ambientOcclusion(posed, geo)
      const sk = JSON.stringify(ctx.scene.lights) + (lightMoves(ctx.scene.lights) ? `|${t}` : "")
      if (sk !== shadeKey) {
        shade(posed, geo, ctx, t)
        shadeKey = sk
      }
      return geo.homes
    },
  }
}

/**
 * A shape that moves: `pose(t)` gives the shape as it stands at time t, in seconds. Build it from the
 * same pieces as any shape, with `place` turning and moving the parts by t.
 *
 * ```ts
 * const cog = moving((t) => place(gear, { rotation: [0, 0, t * 0.8] }))
 * stage.show(cog)
 * ```
 */
export function moving(pose: (t: number) => Shape, opts: Pick<ShapeSourceOptions, "moment"> = {}): Source {
  return shapeSource(pose, opts)
}

const sources = new WeakMap<Shape, Source>()

/**
 * The source for something showable. A shape keeps its source, and with it the rays already sent, so
 * showing or changing to the same shape object again costs nothing but the light.
 */
export function toSource(x: Showable): Source {
  if (isSource(x)) return x
  let s = sources.get(x)
  if (!s) sources.set(x, (s = shapeSource(x)))
  return s
}

function screenBox(b: CameraBasis, shape: Shape, pad: number): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const out = { x: 0, y: 0, depth: 0 }
  for (const c of boundsCorners(shape.bounds)) {
    project(b, c[0], c[1], c[2], out)
    if (!b.ortho && out.depth <= 1e-6) return [-Infinity, -Infinity, Infinity, Infinity]
    if (out.x < x0) x0 = out.x
    if (out.y < y0) y0 = out.y
    if (out.x > x1) x1 = out.x
    if (out.y > y1) y1 = out.y
  }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad]
}

function buildGeometry(shape: Shape, ctx: RenderContext, key: string): Geometry {
  const { width, height } = ctx.view
  const grid = ctx.screen.grid(width, height)
  const sub = ctx.screen.subsamples(ctx.screen.options.across)
  const k = sub.length / 2
  const s = grid.spacing
  const b = cameraBasis(ctx.scene.camera, width, height)
  const [bx0, by0, bx1, by1] = screenBox(b, shape, s)
  const ray: Ray = newRay()
  const hit = newHit()

  const materials: ReturnType<typeof resolveMaterial>[] = []
  const matIndex = new Map<Material | null, number>()
  const palette: (string | null)[] = [null]
  const paletteIndex = new Map<string, number>()
  const matColor: number[] = []
  const indexOf = (m: Material | null) => {
    let i = matIndex.get(m)
    if (i === undefined) {
      i = materials.length
      const rm = resolveMaterial(m)
      materials.push(rm)
      matIndex.set(m, i)
      let ci = 0
      if (rm.color) {
        ci = paletteIndex.get(rm.color) ?? palette.length
        if (ci === palette.length) {
          palette.push(rm.color)
          paletteIndex.set(rm.color, ci)
        }
      }
      matColor.push(ci)
    }
    return i
  }

  const hx: number[] = [], hy: number[] = [], hcell: number[] = [], hstart: number[] = []
  const hpx: number[] = [], hpy: number[] = [], hpz: number[] = [], hcol: number[] = []
  const sx: number[] = [], sy: number[] = [], sz: number[] = []
  const snx: number[] = [], sny: number[] = [], snz: number[] = []
  const svx: number[] = [], svy: number[] = [], svz: number[] = []
  const smat: number[] = []
  const sampleHit: number[] = []
  const hrep: number[] = []
  const local: number[] = new Array(k).fill(-1)

  for (let c = 0; c < grid.count; c++) {
    const gx = grid.x[c], gy = grid.y[c]
    if (gx < bx0 || gx > bx1 || gy < by0 || gy > by1) continue
    let hits = 0
    let cx = 0, cy = 0, cz = 0
    let bestColor = 0, bestD = Infinity, bestHit = -1
    for (let i = 0; i < k; i++) {
      const ox = sub[2 * i] * s, oy = sub[2 * i + 1] * s
      cameraRay(b, gx + ox, gy + oy, ray)
      hit.material = null
      if (shape.intersect(ray, 0, Infinity, hit)) {
        const px = ray.ox + ray.dx * hit.t, py = ray.oy + ray.dy * hit.t, pz = ray.oz + ray.dz * hit.t
        local[i] = sx.length
        sx.push(px); sy.push(py); sz.push(pz)
        snx.push(hit.nx); sny.push(hit.ny); snz.push(hit.nz)
        const l = Math.hypot(ray.dx, ray.dy, ray.dz)
        svx.push(-ray.dx / l); svy.push(-ray.dy / l); svz.push(-ray.dz / l)
        const mi = indexOf(hit.material)
        smat.push(mi)
        hits++
        cx += px; cy += py; cz += pz
        const d = ox * ox + oy * oy
        if (d < bestD) {
          bestD = d
          bestColor = matColor[mi]
          bestHit = local[i]
        }
      } else local[i] = -1
    }
    if (hits === 0) continue
    hstart.push(sampleHit.length)
    for (let i = 0; i < k; i++) sampleHit.push(local[i])
    hx.push(gx)
    hy.push(gy)
    hcell.push(c)
    hpx.push(cx / hits)
    hpy.push(cy / hits)
    hpz.push(cz / hits)
    hcol.push(bestColor)
    hrep.push(bestHit)
  }

  const count = hx.length
  const bb = shape.bounds
  const scale = Math.hypot(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]) || 1
  const homes: Homes = {
    count,
    x: Float32Array.from(hx),
    y: Float32Array.from(hy),
    r: new Float32Array(count),
    px: Float32Array.from(hpx),
    py: Float32Array.from(hpy),
    pz: Float32Array.from(hpz),
    cell: Int32Array.from(hcell),
    color: Uint8Array.from(hcol),
    palette,
    spacing: s,
    center: boundsCenter(bb),
  }
  return {
    key,
    homes,
    start: Int32Array.from(hstart),
    samplesPerHome: k,
    hitCount: sx.length,
    sx: Float32Array.from(sx), sy: Float32Array.from(sy), sz: Float32Array.from(sz),
    snx: Float32Array.from(snx), sny: Float32Array.from(sny), snz: Float32Array.from(snz),
    svx: Float32Array.from(svx), svy: Float32Array.from(svy), svz: Float32Array.from(svz),
    smat: Uint16Array.from(smat),
    sampleHit: Int32Array.from(sampleHit),
    materials,
    rep: Int32Array.from(hrep),
    ao: null,
    scale,
  }
}

/**
 * The share of the sky each dot can see, cosine weighted. Rays leave from the hit nearest the dot's
 * centre. Sent once per geometry; it does not depend on the lights. Sky light changes slowly over a
 * surface, so one point per dot is enough, and at a fine grain (many small dots) fewer rays per dot
 * are needed for the same picture: each dot turns its rays differently, so neighbours average out.
 * A shape that cannot shadow itself sees the whole sky everywhere, and no ray is sent.
 */
function ambientOcclusion(shape: Shape, g: Geometry): Float32Array {
  const count = g.homes.count
  const out = new Float32Array(count)
  if (shape.selfShadows === false) return out.fill(1)
  const N = Math.max(4, Math.min(16, Math.round(48000 / Math.max(1, count))))
  const ray = newRay()
  const bias = 1e-4 * g.scale
  for (let home = 0; home < count; home++) {
    const h = g.rep[home]
    const nx = g.snx[h], ny = g.sny[h], nz = g.snz[h]
    const [tx, ty, tz, bx, by, bz] = tangentBasis(nx, ny, nz)
    let open = 0
    const rot = (home * GOLDEN) % (Math.PI * 2)
    ray.ox = g.sx[h] + nx * bias
    ray.oy = g.sy[h] + ny * bias
    ray.oz = g.sz[h] + nz * bias
    for (let i = 0; i < N; i++) {
      // cosine-weighted directions on the hemisphere round the normal
      const u = (i + 0.5) / N
      const rr = Math.sqrt(u)
      const a = i * GOLDEN + rot
      const lx = rr * Math.cos(a), ly = rr * Math.sin(a), lz = Math.sqrt(1 - u)
      ray.dx = tx * lx + bx * ly + nx * lz
      ray.dy = ty * lx + by * ly + ny * lz
      ray.dz = tz * lx + bz * ly + nz * lz
      if (!shape.intersect(ray, 0, Infinity, scratchHit)) open++
    }
    out[home] = open / N
  }
  return out
}

const scratchHit = newHit()

function tangentBasis(nx: number, ny: number, nz: number): [number, number, number, number, number, number] {
  // any unit vector at right angles to n, then a third to complete the set
  let tx: number, ty: number, tz: number
  if (Math.abs(nx) < 0.9) {
    tx = 0; ty = -nz; tz = ny
  } else {
    tx = nz; ty = 0; tz = -nx
  }
  const l = Math.hypot(tx, ty, tz)
  tx /= l; ty /= l; tz /= l
  return [tx, ty, tz, ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx]
}

interface LitLight {
  kind: "sun" | "lamp" | "sky"
  x: number; y: number; z: number
  strength: number
  size: number
  /** lamp: squared distance to the scene centre, so `strength` holds there */
  ref2: number
}

function resolveLights(lights: readonly Light[], t: number): LitLight[] {
  return lights.map((l): LitLight => {
    if (l.kind === "sky") return { kind: "sky", x: 0, y: 0, z: 0, strength: l.strength ?? 0.15, size: 0, ref2: 1 }
    const p = lightPositionAt(l, t)
    const strength = l.strength ?? 1
    if (l.kind === "sun") {
      const len = Math.hypot(p[0], p[1], p[2]) || 1
      return { kind: "sun", x: p[0] / len, y: p[1] / len, z: p[2] / len, strength, size: l.size ?? 0, ref2: 1 }
    }
    const ref2 = Math.max(p[0] * p[0] + p[1] * p[1] + p[2] * p[2], 1e-6)
    return { kind: "lamp", x: p[0], y: p[1], z: p[2], strength, size: l.size ?? 0, ref2 }
  })
}

function shade(shape: Shape, g: Geometry, ctx: RenderContext, t: number) {
  const lights = resolveLights(ctx.scene.lights, t)
  const coverage = ctx.screen.options.coverage
  const k = g.samplesPerHome
  const homes = g.homes
  const ray = newRay()
  const bias = 1e-4 * g.scale
  // a shape that cannot shadow itself (a ball, a box) needs no shadow rays at all
  const shadows = shape.selfShadows !== false
  // a fresh array each time, so a frame handed out earlier keeps the sizes it was drawn with
  const r = new Float32Array(homes.count)
  for (let h = 0; h < homes.count; h++) {
    const base = g.start[h]
    const sky = g.ao ? g.ao[h] : 1
    let sum = 0
    let hits = 0
    for (let i = 0; i < k; i++) {
      const s = g.sampleHit[base + i]
      if (s < 0) continue
      hits++
      sum += radiance(shape, g, s, i, k, lights, ray, bias, sky, shadows)
    }
    const value = hits === 0 ? 0 : coverage ? sum / k : sum / hits
    r[h] = ctx.screen.radius(value, homes.spacing)
  }
  homes.r = r
}

/** The light leaving one hit toward the camera, scaled so a white surface squarely under a strength-1 light gives 1. */
function radiance(
  shape: Shape,
  g: Geometry,
  s: number,
  sampleIndex: number,
  k: number,
  lights: LitLight[],
  ray: Ray,
  bias: number,
  sky: number,
  shadows: boolean,
): number {
  const px = g.sx[s], py = g.sy[s], pz = g.sz[s]
  const nx = g.snx[s], ny = g.sny[s], nz = g.snz[s]
  const vx = g.svx[s], vy = g.svy[s], vz = g.svz[s]
  const m = g.materials[g.smat[s]]
  const ndv = Math.max(1e-4, nx * vx + ny * vy + nz * vz)
  // the light the surface gives off by itself, before any light that falls on it
  let value = m.emission
  for (const L of lights) {
    if (L.kind === "sky") {
      value += m.albedo * L.strength * sky
      continue
    }
    // direction to the light, and the light arriving
    let lx: number, ly: number, lz: number, dist: number, E: number
    if (L.kind === "sun") {
      lx = L.x; ly = L.y; lz = L.z
      dist = Infinity
      E = L.strength
    } else {
      lx = L.x - px; ly = L.y - py; lz = L.z - pz
      const d2 = lx * lx + ly * ly + lz * lz
      dist = Math.sqrt(d2)
      lx /= dist; ly /= dist; lz /= dist
      E = (L.strength * L.ref2) / d2
    }
    const ndl = nx * lx + ny * ly + nz * lz
    if (ndl <= 0) continue
    // the shadow ray: a soft light is sampled at a different point of its disc for each ray of the cell
    let sdx = lx, sdy = ly, sdz = lz, sdist = dist
    if (L.size > 0) {
      const [tx, ty, tz, bx, by, bz] = tangentBasis(lx, ly, lz)
      const u = Math.sqrt((sampleIndex + 0.5) / k)
      const a = sampleIndex * GOLDEN
      const ex = u * Math.cos(a), ey = u * Math.sin(a)
      if (L.kind === "sun") {
        const rad = Math.tan(((L.size * Math.PI) / 180) / 2)
        sdx += (tx * ex + bx * ey) * rad
        sdy += (ty * ex + by * ey) * rad
        sdz += (tz * ex + bz * ey) * rad
      } else {
        const qx = L.x + (tx * ex + bx * ey) * L.size - px
        const qy = L.y + (ty * ex + by * ey) * L.size - py
        const qz = L.z + (tz * ex + bz * ey) * L.size - pz
        sdist = Math.hypot(qx, qy, qz)
        sdx = qx; sdy = qy; sdz = qz
      }
      const sl = Math.hypot(sdx, sdy, sdz)
      sdx /= sl; sdy /= sl; sdz /= sl
    }
    if (shadows) {
      ray.ox = px + nx * bias
      ray.oy = py + ny * bias
      ray.oz = pz + nz * bias
      ray.dx = sdx
      ray.dy = sdy
      ray.dz = sdz
      if (shape.intersect(ray, 0, sdist - bias, scratchHit)) continue
    } else if (L.size > 0 && nx * sdx + ny * sdy + nz * sdz <= 0) {
      // A shape that bulges everywhere blocks a ray only when the ray heads back through its own
      // surface; that is known from the facing direction alone, with no ray sent.
      continue
    }

    let f = m.albedo * (1 - m.specular)
    if (m.specular > 0) {
      // GGX microfacet highlight (Trowbridge-Reitz distribution, Smith shadowing, Schlick Fresnel)
      let hx = lx + vx, hy = ly + vy, hz = lz + vz
      const hl = Math.hypot(hx, hy, hz)
      hx /= hl; hy /= hl; hz /= hl
      const ndh = Math.max(0, nx * hx + ny * hy + nz * hz)
      const vdh = Math.max(0, vx * hx + vy * hy + vz * hz)
      const a = m.roughness * m.roughness
      const a2 = a * a
      const dd = ndh * ndh * (a2 - 1) + 1
      const D = a2 / (Math.PI * dd * dd)
      const kk = a / 2
      const G = (ndl / (ndl * (1 - kk) + kk)) * (ndv / (ndv * (1 - kk) + kk))
      const F = m.specular + (1 - m.specular) * Math.pow(1 - vdh, 5)
      // π because the matte part above is also scaled by π (white under strength 1 gives 1)
      f += (Math.PI * D * G * F) / (4 * ndl * ndv)
    }
    value += E * ndl * f
  }
  return value
}

/** Where a 3D point appears on the viewport. Exposed for paths and tools. */
export function projectPoint(ctx: RenderContext, p: Vec3): { x: number; y: number; depth: number } {
  const b = cameraBasis(ctx.scene.camera, ctx.view.width, ctx.view.height)
  return project(b, p[0], p[1], p[2], { x: 0, y: 0, depth: 0 })
}
