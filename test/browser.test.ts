// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest"

/**
 * The browser side, run in a simulated page: the canvas stage, and the playground page itself. The
 * simulated page has no real 2D drawing, so the canvas context records the calls made to it.
 */

const calls: string[] = []
let arcs = 0

beforeAll(() => {
  const ctx = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "canvas") return { width: 300, height: 300 }
        if (prop === "measureText") return (s: string) => ({ width: s.length * 8 })
        if (prop === "getImageData") return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
        if (prop === "arc") return () => void arcs++
        return (..._a: unknown[]) => void calls.push(prop)
      },
      set() {
        return true
      },
    },
  )
  // @ts-expect-error simulated canvas
  HTMLCanvasElement.prototype.getContext = function () {
    return ctx
  }
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 })
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 300 })
  // @ts-expect-error simulated
  globalThis.Path2D = class {}
  // @ts-expect-error simulated
  globalThis.IntersectionObserver = class {
    constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.cb([{ isIntersecting: true }])
    }
    disconnect() {}
  }
  // @ts-expect-error simulated
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number)
  globalThis.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof cancelAnimationFrame
})

describe("the canvas stage", () => {
  it("draws dots, runs while visible, and holds still under reduced motion", async () => {
    const { play } = await import("../src/canvas/index.js")
    const { createScene, dotScreen, ball, bucket } = await import("../src/core/index.js")
    const canvas = document.createElement("canvas")
    document.body.append(canvas)
    // a lamp carried round the shape: something moves, so the stage runs
    const moving = createScene({ lights: [{ kind: "lamp", position: [-3, 1, 2], orbit: { period: 3 } }] })
    const stage = play(moving, dotScreen({ across: 30 }), canvas, { reducedMotion: false })
    stage.show(ball())
    await new Promise((r) => setTimeout(r, 80))
    expect(arcs).toBeGreaterThan(100)
    expect(stage.time).toBeGreaterThan(0)
    expect(stage.running).toBe(true)
    const done = stage.change(bucket(), { seconds: 0.1 })
    await done
    stage.destroy()

    // a still scene: one frame is drawn, then the stage stops entirely and draws nothing more
    const rest = play(createScene(), dotScreen({ across: 30 }), canvas, { reducedMotion: false })
    rest.show(ball())
    await new Promise((r) => setTimeout(r, 60))
    expect(rest.running).toBe(false)
    const drawn = arcs
    await new Promise((r) => setTimeout(r, 120))
    expect(arcs).toBe(drawn)
    // a change wakes it, and it stops again once every dot has landed
    await rest.change(bucket(), { seconds: 0.1 })
    expect(arcs).toBeGreaterThan(drawn)
    await new Promise((r) => setTimeout(r, 60))
    expect(rest.running).toBe(false)
    rest.destroy()

    const still = play(createScene(), dotScreen({ across: 30 }), canvas, { reducedMotion: true })
    still.show(ball())
    await new Promise((r) => setTimeout(r, 60))
    expect(still.time).toBe(0)
    // under reduced motion a change jumps straight to the new shape
    await still.change(bucket())
    expect(still.player.changing).toBe(false)
    still.destroy()
  })
})

describe("the React component", () => {
  it("sets up when near the screen and moves the dots when the shape prop changes", async () => {
    const React = await import("react")
    const { createRoot } = await import("react-dom/client")
    const { act } = await import("react")
    const { DotStage } = await import("../src/react/index.js")
    type Handle = import("../src/react/index.js").DotStageHandle
    const { ball, bucket } = await import("../src/core/index.js")
    // React asks for this flag before it lets `act` run outside a test renderer
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const host = document.createElement("div")
    document.body.append(host)
    const root = createRoot(host)
    const ref = React.createRef<Handle>()
    const first = ball()
    await act(async () => root.render(React.createElement(DotStage, { ref, shape: first, change: { seconds: 0.1 } })))
    expect(ref.current?.stage).toBeTruthy()
    const before = arcs
    await act(async () => root.render(React.createElement(DotStage, { ref, shape: bucket(), change: { seconds: 0.1 } })))
    await act(async () => new Promise((r) => setTimeout(r, 150)))
    expect(arcs).toBeGreaterThan(before)
    await act(async () => root.unmount())
  })
})

describe("the playground app", () => {
  it("builds the tool's controls and changes a shape without an error", async () => {
    document.body.innerHTML = `<div id="root"></div>`
    const errors: unknown[] = []
    const onErr = (e: unknown) => errors.push(e)
    window.addEventListener("error", onErr)
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    await import("../playground/main.js")
    // the app puts the picture on the page, then starts the tool, which says what its controls are
    for (let i = 0; i < 100 && document.querySelectorAll("[data-slot=slider]").length < 16; i++) await new Promise((r) => setTimeout(r, 20))
    await new Promise((r) => setTimeout(r, 120))
    expect(errors).toEqual([])
    // one page, one tool: its name at the top, its picture on the stage
    expect(document.querySelector("header h1")?.textContent).toBe("3d-dots")
    expect(document.getElementById("stage")).toBeInstanceOf(HTMLCanvasElement)
    const panel = document.getElementById("stage")!.closest("[data-slot=workbench]")!.querySelector("aside")!
    // The 3D tool's sections, each a part of the panel that opens and shuts, in the order the tool is
    // used: what goes in, how it is shown, how it moves, what comes out, and what stands beside the work.
    expect([...panel.querySelectorAll("[data-slot=accordion-trigger]")].map((t) => t.textContent)).toEqual([
      "Source", "Shape", "Light", "Dot screen", "Camera", "Change of shape", "Film", "Compare", "Settings",
    ])
    // your own things come first: a model, a picture, a video
    expect([...panel.querySelectorAll("[data-slot=field-label]")].slice(0, 3).map((l) => l.textContent)).toEqual(["3D model (.stl)", "Picture", "Video to dots"])
    // a few words about a control are behind a "?" beside its name, not written out on the panel
    expect(panel.querySelector('button[aria-label="About 3D model (.stl)"]')).toBeTruthy()
    expect(panel.querySelector('button[aria-label="About shape"]')).toBeTruthy()
    expect([...panel.querySelectorAll("[data-slot=field-description]")].map((d) => d.textContent).filter(Boolean)).toEqual([])
    expect(panel.querySelectorAll("[data-slot=slider]").length).toBeGreaterThan(15)
    expect(panel.querySelectorAll("button").length).toBeGreaterThan(10)
    const button = (name: string) => [...panel.querySelectorAll("button")].find((b) => b.textContent === name)!
    expect(button("ball").getAttribute("aria-pressed")).toBe("true")
    // click "bucket": the change runs by moving dots
    button("bucket").click()
    await new Promise((r) => setTimeout(r, 100))
    expect(button("bucket").getAttribute("aria-pressed")).toBe("true")
    expect(button("ball").getAttribute("aria-pressed")).toBe("false")
    expect(document.getElementById("stats")!.textContent).toMatch(/dots on screen/)
    // the grain buttons work down to three dots across
    button("3").click()
    await new Promise((r) => setTimeout(r, 60))
    expect(button("3").getAttribute("aria-pressed")).toBe("true")
    // what the tool hands over to take away is not on the panel: Export, at the top of the page, opens it
    expect(button("Record to a file")).toBeUndefined()
    expect(button("Save to a file")).toBeUndefined()
    ;[...document.querySelectorAll("header button")].find((b) => b.textContent === "Export")!.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    await new Promise((r) => setTimeout(r, 40))
    const exported = document.querySelector("[data-slot=dialog-content]")!
    expect(exported.querySelector("[data-slot=dialog-title]")?.textContent).toBe("Export")
    expect([...exported.querySelectorAll("[data-slot=accordion-trigger]")].map((t) => t.textContent)).toEqual(["The film as a video", "The settings"])
    expect([...exported.querySelectorAll("button")].map((b) => b.textContent).filter((t) => t === "Record to a file" || t === "Save to a file")).toEqual(["Record to a file", "Save to a file"])
    expect(errors).toEqual([])
    // (the app's parts are many files, read here for the first time: allow for that)
  }, 30_000)
})
