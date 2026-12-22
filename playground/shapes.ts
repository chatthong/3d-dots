import {
  ball,
  BLACK_ON_WHITE,
  bucket,
  CHANGE_DEFAULTS,
  clipSource,
  createScene,
  cube,
  dotScreen,
  dotText,
  lightPositionAt,
  place,
  pictureSource,
  relief,
  ring,
  rocket,
  shapeSource,
  spike,
  stl,
  strokeMask,
  timeline,
  WHITE_ON_BLACK,
  type ChangeOptions,
  type Light,
  type MatchRule,
  type PathKind,
  type Scene,
  type Shape,
  type Showable,
  type Timeline,
  type Vec3,
} from "../src/core/index.js"
import { drawCaption, pictureFrom, play, recordCanvas, textMask, videoToClip } from "../src/canvas/index.js"
import { Panel, type ButtonItem } from "./panel.js"

/**
 * The 3D shapes tool: a shape lit by a real light and shown as dots, changed to another by moving the
 * dots. It finds its canvas on the page (`#stage`) and says what its controls are; the app (app.tsx)
 * puts both on screen.
 */

// ---------------------------------------------------------------- settings

interface Settings {
  shape: string
  theme: "white-on-black" | "black-on-white"
  screen: { across: number; samples: number; exposure: number; maxSize: number; coverage: boolean }
  light: {
    kind: "lamp" | "sun"
    position: [number, number, number]
    strength: number
    size: number
    orbit: boolean
    axis: "view" | "upright" | "tilted"
    period: number
  }
  sky: number
  camera: { elevation: number; azimuth: number; distance: number; fov: number; ortho: boolean }
  change: Required<ChangeOptions>
  spin: number
  marker: boolean
  text: string
  textMode: "loose" | "solid"
  stlUp: "z" | "y"
  stlTurn: number
}

const DEFAULTS: Settings = {
  shape: "ball",
  theme: "white-on-black",
  screen: { across: 40, samples: 0, exposure: 1, maxSize: 0.62, coverage: true },
  light: { kind: "lamp", position: [-3.2, 2.4, 3], strength: 1.05, size: 0, orbit: false, axis: "view", period: 3 },
  sky: 0.1,
  camera: { elevation: 8.5, azimuth: 0, distance: 6.07, fov: 30, ortho: false },
  change: { ...CHANGE_DEFAULTS },
  spin: 0,
  marker: true,
  text: "3D-DOTS",
  textMode: "loose",
  stlUp: "z",
  stlTurn: 0,
}

// (the name the project had when settings were first kept: left as it was, so nobody's settings are lost)
const STORE = "dot3d-playground"
function load(): Settings {
  try {
    const raw = localStorage.getItem(STORE)
    if (!raw) return structuredClone(DEFAULTS)
    const s = JSON.parse(raw)
    return {
      ...structuredClone(DEFAULTS),
      ...s,
      screen: { ...DEFAULTS.screen, ...s.screen },
      light: { ...DEFAULTS.light, ...s.light },
      camera: { ...DEFAULTS.camera, ...s.camera },
      change: { ...DEFAULTS.change, ...s.change },
    }
  } catch {
    return structuredClone(DEFAULTS)
  }
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(S))
  } catch {
    // storage blocked: settings still work for this visit
  }
}
let S = load()

// ---------------------------------------------------------------- scene from settings

const AXES: Record<Settings["light"]["axis"], Vec3> = {
  view: [0, 0, 1],
  upright: [0, 1, 0],
  tilted: [0.35, 1, 0.45],
}

function cameraPosition(): Vec3 {
  const e = (S.camera.elevation * Math.PI) / 180
  const a = (S.camera.azimuth * Math.PI) / 180
  const d = S.camera.distance
  return [d * Math.cos(e) * Math.sin(a), d * Math.sin(e), d * Math.cos(e) * Math.cos(a)]
}

function viewAxis(): Vec3 {
  const p = cameraPosition()
  const l = Math.hypot(...p)
  return [p[0] / l, p[1] / l, p[2] / l]
}

function buildScene(): Scene {
  const lights: Light[] = []
  const axis = S.light.axis === "view" ? viewAxis() : AXES[S.light.axis]
  lights.push({
    kind: S.light.kind,
    position: S.light.position,
    strength: S.light.strength,
    size: S.light.size,
    orbit: S.light.orbit ? { axis, period: S.light.period } : undefined,
  })
  if (S.sky > 0) lights.push({ kind: "sky", strength: S.sky })
  return createScene({
    camera: {
      position: cameraPosition(),
      target: [0, 0, 0],
      fov: S.camera.fov,
      projection: S.camera.ortho ? "orthographic" : "perspective",
      height: 2 * S.camera.distance * Math.tan(((S.camera.fov * Math.PI) / 180) / 2),
    },
    lights,
  })
}

function buildScreen() {
  return dotScreen({
    across: S.screen.across,
    samples: S.screen.samples === 0 ? "auto" : S.screen.samples,
    exposure: S.screen.exposure,
    maxSize: S.screen.maxSize,
    coverage: S.screen.coverage,
  })
}

// ---------------------------------------------------------------- shapes

const READY: Record<string, () => Shape> = { ball, cube, ring, bucket, rocket, cone: spike }
const extra = new Map<string, () => Showable>()

const zigzag = () =>
  place(
    relief(strokeMask([[[20, 100], [60, 30], [100, 100], [140, 30], [180, 100]]], { width: 200, height: 130, lineWidth: 22 }), {
      width: 2.4,
      depth: 0.35,
      round: 0.15,
    }),
    { rotation: [-0.3, 0.4, 0] },
  )
extra.set("drawing", zigzag)

function textShape(): Showable {
  if (S.textMode === "loose") return dotText(S.text || " ")
  const m = textMask(S.text || " ", { size: 120 })
  return place(relief(m, { width: 2.6, depth: 0.4, round: 0.1 }), { rotation: [-0.2, 0.35, 0] })
}

/**
 * Shapes are made once and kept. A kept shape keeps the rays already sent for it, so changing back to
 * a shape seen before starts at once.
 */
const made = new Map<string, { key: string; shape: Showable }>()

function makeShape(name: string): Showable {
  const key = `${S.spin}|${name === "text" ? `${S.text}|${S.textMode}` : ""}|${S.stlUp}|${S.stlTurn}`
  const kept = made.get(name)
  if (kept && kept.key === key) return kept.shape
  let s: Showable | undefined
  if (READY[name]) s = READY[name]()
  else if (name === "text") s = textShape()
  else s = extra.get(name)?.()
  if (!s) s = ball()
  if (S.spin && !("homes" in s)) s = shapeSource(s as Shape, { spin: S.spin })
  made.set(name, { key, shape: s })
  return s
}

/**
 * Get the ready shapes prepared while the page is idle, one at a time, so the first change to each
 * starts as quickly as the later ones. Run again after the grain or the camera changes, since the
 * rays depend on both.
 */
let warmTimer = 0
function warmUp() {
  clearTimeout(warmTimer)
  warmTimer = window.setTimeout(() => {
    const names = Object.keys(READY).filter((n) => n !== S.shape)
    const idle = (fn: () => void) => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 1500 })
      else setTimeout(fn, 60)
    }
    const next = () => {
      const n = names.shift()
      if (!n || film || S.spin) return
      if (!stage.player.changing) stage.prepare(makeShape(n))
      else names.unshift(n)
      idle(next)
    }
    idle(next)
  }, 500)
}

// ---------------------------------------------------------------- stage

const canvas = document.getElementById("stage") as HTMLCanvasElement
let film: { tl: Timeline; start: number } | null = null
const theme = () => (S.theme === "black-on-white" ? BLACK_ON_WHITE : WHITE_ON_BLACK)
let frameMs = 0

const stage = play(buildScene(), buildScreen(), canvas, {
  theme: theme(),
  onFrame(t) {
    if (film) {
      film.tl.drive(stage.player, t, film.start)
      if (t - film.start > film.tl.duration) stopFilm()
    }
  },
  onDraw(g, t, frame) {
    const ratio = canvas.width / canvas.clientWidth
    if (film) {
      const now = film.tl.at(t - film.start)
      if (now.caption) {
        g.setTransform(ratio, 0, 0, ratio, 0, 0)
        const h = canvas.clientHeight
        const top = stage.player.view.height
        drawCaption(g, now.caption, now.reveal, theme(), { x: 0, y: top, width: canvas.clientWidth, height: h - top })
      }
    } else if (S.marker) drawMarker(g, t, ratio)
    stats(frame.count)
  },
})
stage.show(makeShape(S.shape))
warmUp()

// The line of numbers is text on the page; writing it on every frame would cost more than the dots.
// It is written at most four times a second, and once more shortly after the last frame.
let statsAt = 0
let statsTimer = 0
function stats(count: number) {
  const write = () => {
    const el = document.getElementById("stats")!
    const state = stage.player.changing ? "changing" : stage.running ? "at rest, light moving" : "at rest, stopped: no frames drawn"
    el.textContent = `${count} dots on screen · dot set ${stage.player.dotCount} · ${frameMs.toFixed(1)} ms for the last change of setting · ${state}`
  }
  clearTimeout(statsTimer)
  statsTimer = window.setTimeout(write, 300)
  const now = performance.now()
  if (now - statsAt < 250) return
  statsAt = now
  write()
}

function refreshScene() {
  stage.setScene(buildScene())
  save()
  warmUp()
}
function refreshScreen() {
  const t0 = performance.now()
  stage.setScreen(buildScreen())
  stage.show(makeShape(S.shape))
  stage.redraw()
  frameMs = performance.now() - t0
  save()
  warmUp()
}

// ---------------------------------------------------------------- light: drag on the picture

/**
 * Drag maps the picture to the whole sphere of directions round the shape: the middle circle is the
 * half in front (the centre is straight from the camera), the ring outside it is the half behind.
 */
function camBasis() {
  const a = viewAxis()
  const f: Vec3 = [-a[0], -a[1], -a[2]]
  const up: Vec3 = [0, 1, 0]
  let r: Vec3 = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]
  const rl = Math.hypot(...r)
  r = [r[0] / rl, r[1] / rl, r[2] / rl]
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
  return { f, r, u }
}

const discRadius = () => Math.min(canvas.clientWidth, stage.player.view.height) * 0.3

function lightFromPointer(x: number, y: number) {
  const cx = canvas.clientWidth / 2, cy = stage.player.view.height / 2
  const R = discRadius()
  const dx = (x - cx) / R, dy = -(y - cy) / R
  const rho = Math.min(1.98, Math.hypot(dx, dy))
  const theta = (rho * Math.PI) / 2
  const phi = Math.atan2(dy, dx)
  const { f, r, u } = camBasis()
  const back: Vec3 = [-f[0], -f[1], -f[2]]
  const s = Math.sin(theta), c = Math.cos(theta)
  const dir: Vec3 = [
    r[0] * s * Math.cos(phi) + u[0] * s * Math.sin(phi) + back[0] * c,
    r[1] * s * Math.cos(phi) + u[1] * s * Math.sin(phi) + back[1] * c,
    r[2] * s * Math.cos(phi) + u[2] * s * Math.sin(phi) + back[2] * c,
  ]
  const dist = Math.hypot(...S.light.position) || 4.5
  S.light.position = [dir[0] * dist, dir[1] * dist, dir[2] * dist]
  refreshScene()
  syncControls()
}

function drawMarker(g: CanvasRenderingContext2D, t: number, ratio: number) {
  const L = stage.player.scene.lights[0]
  if (!L || L.kind === "sky") return
  const p = lightPositionAt(L, t)
  const l = Math.hypot(...p) || 1
  const { f, r, u } = camBasis()
  const d = [p[0] / l, p[1] / l, p[2] / l]
  const back = -(d[0] * f[0] + d[1] * f[1] + d[2] * f[2])
  const theta = Math.acos(Math.max(-1, Math.min(1, back)))
  const phi = Math.atan2(d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * r[0] + d[1] * r[1] + d[2] * r[2])
  const R = discRadius()
  const rho = (theta / (Math.PI / 2)) * R
  const cx = canvas.clientWidth / 2, cy = stage.player.view.height / 2
  g.setTransform(ratio, 0, 0, ratio, 0, 0)
  g.save()
  g.strokeStyle = S.theme === "black-on-white" ? "oklch(0.55 0.15 70)" : "oklch(0.86 0.17 95)"
  g.lineWidth = 1.5
  g.setLineDash([3, 5])
  g.globalAlpha = 0.5
  g.beginPath()
  g.arc(cx, cy, R, 0, Math.PI * 2)
  g.stroke()
  g.globalAlpha = 1
  g.setLineDash(theta > Math.PI / 2 ? [2, 3] : [])
  g.beginPath()
  g.arc(cx + rho * Math.cos(phi), cy - rho * Math.sin(phi), 7, 0, Math.PI * 2)
  g.stroke()
  g.restore()
}

let dragging = false
canvas.addEventListener("pointerdown", (e) => {
  if (film) return
  dragging = true
  canvas.setPointerCapture(e.pointerId)
  lightFromPointer(e.offsetX, e.offsetY)
})
canvas.addEventListener("pointermove", (e) => dragging && lightFromPointer(e.offsetX, e.offsetY))
canvas.addEventListener("pointerup", () => (dragging = false))

// ---------------------------------------------------------------- the film (timeline)

function demoFilm(): Timeline {
  return timeline([
    { to: makeShape("ball"), caption: "A ball, lit by a real lamp.", hold: 2.5 },
    { to: makeShape("bucket"), change: { ...S.change }, caption: "The same dots become a bucket.", hold: 2 },
    { to: makeShape("rocket"), change: { ...S.change, path: "swirl" }, caption: "Then a rocket.", hold: 2 },
    { to: dotText("3D-DOTS"), change: { ...S.change, path: "burst" }, caption: "Then a word.", hold: 1.5 },
    { to: makeShape("ball"), change: { ...S.change }, caption: "And back to the ball.", hold: 2 },
  ])
}

function startFilm(): Timeline {
  const tl = demoFilm()
  stage.setBandBottom(0.2)
  film = { tl, start: stage.time }
  tl.reset()
  // a film has holds where nothing moves, but its clock must keep running to reach the next step
  stage.setContinuous(true)
  return tl
}
function stopFilm() {
  film = null
  stage.setContinuous(false)
  stage.setBandBottom(0)
  stage.show(makeShape(S.shape))
  syncControls()
}

// ---------------------------------------------------------------- controls

/** This tool's panel: said here as what the controls are, drawn by the app (components/control-panel.tsx). */
export const panel = new Panel("shapes")
const { h2, slider, select, check, buttons, file, textInput, hint, help } = panel
const syncControls = panel.sync

function changeTo(name: string) {
  if (film) stopFilm()
  S.shape = name
  save()
  const t0 = performance.now()
  void stage.change(makeShape(name), { ...S.change })
  frameMs = performance.now() - t0
  syncControls()
}

const applyTheme = () => {
  // the app follows the picture: dark for white dots on black, light for black dots on white
  document.documentElement.classList.toggle("dark", S.theme !== "black-on-white")
  stage.setTheme(theme())
}
applyTheme()

// The panel reads from the top down, the way the tool is used: what goes in (Source, Shape), how it
// is shown (Light, Dot screen, Camera), how it moves (Change of shape), what comes out (Film), and
// last what stands beside the work (Compare, Settings).

// Source: your own things, first
h2("Source")
file("3D model (.stl)", ".stl", async (f) => {
  const buf = await f.arrayBuffer()
  const name = f.name.replace(/\.stl$/i, "")
  extra.set(name, () => place(stl(buf.slice(0), { up: S.stlUp }), { rotation: [0, (S.stlTurn * Math.PI) / 180, 0] }))
  made.delete(name)
  changeTo(name)
})
help("Your own model as a shape, lit like any other: one still pose, with no colors. It joins the shapes below and is shown at once. Set its up axis and its turn first.")
file("Picture", "image/*", (f) => {
  const img = new Image()
  img.onload = () => {
    const pic = pictureFrom(img, { width: 240 })
    extra.set(f.name, () => pictureSource(pic, { size: 0.85 }))
    made.delete(f.name)
    changeTo(f.name)
  }
  img.src = URL.createObjectURL(f)
})
help("A picture as dots: the lighter a part, the larger its dots. It joins the shapes below and is shown at once.")
/** What the tool is doing with a file, said under the file controls. */
let status = ""
const say = (text: string) => {
  status = text
  syncControls()
}
file("Video to dots", "video/*", async (f) => {
  const v = document.createElement("video")
  v.muted = true
  v.src = URL.createObjectURL(f)
  say("Converting...")
  const clip = await videoToClip(v, {
    width: 180,
    fps: 24,
    seconds: 12,
    onProgress: (d, n) => say(`Converting: ${d} of ${n} frames`),
  })
  say(`Converted: ${clip.frames.length} frames.`)
  extra.set(f.name, () => clipSource(clip, { size: 0.95 }))
  made.delete(f.name)
  changeTo(f.name)
})
help("The first 12 seconds of a video, converted here, in the browser, and shown as dots that change size. For a video kept in its own colors, see the aesthetic-video project.")
hint(() => status, true)
select("STL up axis", [["z", "Z up (Blender, most STL)"], ["y", "Y up"]], () => S.stlUp, (v) => ((S.stlUp = v), save()))
help("Which way is up in the model's file. It is read when the file is chosen: set it, then choose the file.")
slider("STL turn", -180, 180, 5, () => S.stlTurn, (v) => {
  S.stlTurn = v
  save()
}, (v) => `${v}°`)
help("Turn the model about its upright axis. It is read when the file is chosen: set it, then choose the file.")

// Shape
h2("Shape")
const shapeNames = () => ["ball", "cube", "ring", "bucket", "rocket", "cone", "drawing", "text", ...[...extra.keys()].filter((k) => k !== "drawing")]
// (the list grows when a model, a picture or a video is added, so it is read again each time)
buttons(() => shapeNames().map((name): ButtonItem => [name, () => changeTo(name), () => S.shape === name]), "shape")
help("Click one: the dots move from the shape on screen to the one chosen. Nothing fades, and no dot appears or vanishes. What you add under Source joins this list.")
textInput("Text", () => S.text, (v) => {
  S.text = v
  if (S.shape === "text") changeTo("text")
  save()
})
select("Text as", [["loose", "loose dots"], ["solid", "lit 3D solid"]], () => S.textMode, (v) => {
  S.textMode = v
  if (S.shape === "text") changeTo("text")
  save()
})
slider("Turntable", -0.5, 0.5, 0.05, () => S.spin, (v) => {
  S.spin = v
  save()
  stage.show(makeShape(S.shape))
}, (v) => (v ? `${v} turn/s` : "still"))

// Light
h2("Light")
buttons([
  ["Film look", () => {
    // the second reference film's ball: a lamp about 60 degrees off the view, carried round the line
    // of sight once every 3 seconds, a weak sky, dots that touch but do not merge
    S.light = { ...S.light, kind: "lamp", position: [-3.4, 0.4, 2.2], strength: 1, orbit: true, axis: "view", period: 3 }
    S.sky = 0.1
    S.screen.maxSize = 0.52
    S.screen.exposure = 1
    refreshScene()
    refreshScreen()
    syncControls()
  }],
  ["Hard light, no sky", () => {
    S.sky = 0
    S.light.size = 0
    refreshScene()
    syncControls()
  }],
])
select("Kind", [["lamp", "lamp (a point)"], ["sun", "sun (far away)"]], () => S.light.kind, (v) => {
  S.light.kind = v
  refreshScene()
})
slider("Strength", 0, 4, 0.05, () => S.light.strength, (v) => {
  S.light.strength = v
  refreshScene()
})
slider("Distance", 1.5, 12, 0.1, () => Math.hypot(...S.light.position), (v) => {
  const l = Math.hypot(...S.light.position) || 1
  S.light.position = S.light.position.map((c) => (c / l) * v) as [number, number, number]
  refreshScene()
})
slider("Size (soft shadow)", 0, 2, 0.05, () => S.light.size, (v) => {
  S.light.size = v
  refreshScene()
})
check("Carry the light round the shape", () => S.light.orbit, (v) => {
  S.light.orbit = v
  refreshScene()
})
select("Round", [["view", "the line of sight (as in the film)"], ["upright", "the upright axis (passes behind)"], ["tilted", "a tilted axis"]], () => S.light.axis, (v) => {
  S.light.axis = v
  refreshScene()
})
slider("Seconds per turn", 1, 24, 0.5, () => S.light.period, (v) => {
  S.light.period = v
  refreshScene()
})
slider("Sky light", 0, 0.6, 0.01, () => S.sky, (v) => {
  S.sky = v
  refreshScene()
})
check("Show where the light is", () => S.marker, (v) => {
  S.marker = v
  save()
  stage.redraw()
})

// Screen
h2("Dot screen")
slider("Grain (dots across)", 3, 300, 1, () => S.screen.across, (v) => {
  S.screen.across = v
  refreshScreen()
})
buttons(
  [3, 6, 12, 24, 48, 96, 200].map((n) => [`${n}`, () => {
    S.screen.across = n
    refreshScreen()
    syncControls()
  }, () => S.screen.across === n] as [string, () => void, () => boolean]),
)
select("Rays per dot", [["0", "auto"], ["1", "1"], ["2", "4"], ["3", "9"], ["4", "16"]], () => String(S.screen.samples) as "0", (v) => {
  S.screen.samples = Number(v)
  refreshScreen()
})
slider("Exposure", 0.2, 3, 0.05, () => S.screen.exposure, (v) => {
  S.screen.exposure = v
  refreshScreen()
})
slider("Largest dot", 0.3, 0.9, 0.01, () => S.screen.maxSize, (v) => {
  S.screen.maxSize = v
  refreshScreen()
}, (v) => `${Math.round(v * 100)}%`)
check("Edge dots by area covered", () => S.screen.coverage, (v) => {
  S.screen.coverage = v
  refreshScreen()
})
select("Colours", [["white-on-black", "white on black"], ["black-on-white", "black on white"]], () => S.theme, (v) => {
  S.theme = v
  applyTheme()
  save()
})

// Camera
h2("Camera")
slider("Height", -60, 80, 0.5, () => S.camera.elevation, (v) => {
  S.camera.elevation = v
  refreshScene()
}, (v) => `${v}°`)
slider("Round", -180, 180, 1, () => S.camera.azimuth, (v) => {
  S.camera.azimuth = v
  refreshScene()
}, (v) => `${v}°`)
slider("Distance", 3, 14, 0.05, () => S.camera.distance, (v) => {
  S.camera.distance = v
  refreshScene()
})
slider("Lens (field of view)", 8, 70, 1, () => S.camera.fov, (v) => {
  S.camera.fov = v
  refreshScene()
}, (v) => `${v}°`)
check("Orthographic (no perspective)", () => S.camera.ortho, (v) => {
  S.camera.ortho = v
  refreshScene()
})

// Change
h2("Change of shape")
buttons([
  ["Ball, bucket, rocket and back", async () => {
    for (const n of ["ball", "bucket", "rocket", "bucket", "ball"]) {
      S.shape = n
      syncControls()
      await stage.change(makeShape(n), { ...S.change })
      await new Promise((r) => setTimeout(r, 900))
    }
    save()
  }],
])
select<PathKind>("Path", [["drift", "drift (clumps)"], ["swirl", "swirl"], ["burst", "burst"], ["smear", "smear (a wipe)"], ["straight", "straight"]], () => S.change.path, (v) => {
  S.change.path = v
  save()
})
slider("Smear direction", -180, 180, 5, () => S.change.direction, (v) => ((S.change.direction = v), save()), (v) => `${v}°`)
select<MatchRule>("Which dot goes where", [["near", "near (short trips)"], ["shape", "top to top"], ["mixed", "mixed (cross)"], ["sweep", "row by row"]], () => S.change.match, (v) => {
  S.change.match = v
  save()
})
slider("Seconds", 0.1, 3, 0.05, () => S.change.seconds, (v) => ((S.change.seconds = v), save()))
slider("Stagger", 0, 0.9, 0.05, () => S.change.stagger, (v) => ((S.change.stagger = v), save()))
slider("Settle (snap)", 0, 3, 0.1, () => S.change.settle, (v) => ((S.change.settle = v), save()))
slider("Wander", 0, 2.5, 0.05, () => S.change.amount, (v) => ((S.change.amount = v), save()))
slider("Clump size", 1, 20, 1, () => S.change.clump, (v) => ((S.change.clump = v), save()))
slider("Swirl turns", 0, 2, 0.05, () => S.change.turns, (v) => ((S.change.turns = v), save()))
slider("Travel size", 0.15, 0.7, 0.01, () => S.change.travelSize, (v) => ((S.change.travelSize = v), save()), (v) => `${Math.round(v * 100)}%`)

// Film
h2("Film")
buttons(
  [
    ["Play", () => void startFilm()],
    ["Stop", () => stopFilm()],
  ],
  "shapes on a timeline",
)
help("Several shapes in order, each with a caption: a ball, a bucket, a rocket, a word, and back, changed with the settings above. To save it as a video file, use Export at the top of the page.")

// Compare
h2("Compare")
file("Reference film", "video/*", (f) => {
  const box = document.getElementById("reference")!
  const v = document.getElementById("reference-video") as HTMLVideoElement
  v.src = URL.createObjectURL(f)
  box.hidden = false
  void v.play()
})
help("A video shown beside the picture, for comparing only. Nothing is made from it.")

// Settings
h2("Settings")
buttons([
  ["Reset", () => {
    S = structuredClone(DEFAULTS)
    save()
    applyTheme()
    refreshScene()
    refreshScreen()
    syncControls()
  }],
])
file("Load settings", "application/json,.json", async (f) => {
  try {
    const s = JSON.parse(await f.text())
    S = { ...structuredClone(DEFAULTS), ...s }
    save()
    applyTheme()
    refreshScene()
    refreshScreen()
    syncControls()
  } catch {
    say("That file is not 3d-dots settings.")
  }
})
help("A settings file saved before, with Export at the top of the page.")

// What comes out: these are not on the panel but in the app's Export dialog, opened from the top of
// the page.

/** Hand a file to the person's downloads. */
function download(data: Blob, name: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(data)
  a.download = name
  a.click()
}

h2("The film as a video", "export")
/** What the recording is doing, said in the dialog. */
let recording = ""
buttons(
  [
    ["Record to a file", async () => {
      const tl = startFilm()
      recording = `Recording: the film plays once, about ${Math.ceil(tl.duration)} seconds, and is then saved.`
      syncControls()
      try {
        download(await recordCanvas(canvas, new Promise((r) => setTimeout(r, tl.duration * 1000 + 300))), "3d-dots-film.webm")
        recording = "Saved."
      } catch {
        recording = "This browser could not record the picture."
      }
      syncControls()
    }],
  ],
  "the film",
)
help("The shapes on a timeline, with their captions (Film, on the panel), played once and saved as a video file (WebM).")
hint(() => recording, true)

h2("The settings", "export")
buttons([["Save to a file", () => download(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }), "3d-dots-settings.json")]], "these settings")
help("Everything set on the panel, as a file. Load it again under Settings, on the panel.")
