// Where the time goes: `pnpm build && pnpm bench`.
// 600 by 600 pixels, a lamp carried round the shape and a sky light, at three grains.
// Each number is from a cold start (first use in this process), as a page sees it.
import * as d from "../dist/core/index.js"

const view = { width: 600, height: 600 }
const scene = () =>
  d.createScene({
    lights: [
      { kind: "lamp", position: [-3.4, 0.4, 2.2], strength: 1, orbit: { axis: [0, 0, 1], period: 3 } },
      { kind: "sky", strength: 0.1 },
    ],
  })
const ms = (f, n = 1) => {
  const t = performance.now()
  for (let i = 0; i < n; i++) f(i)
  return (performance.now() - t) / n
}
const rows = []
for (const across of [48, 120, 300]) {
  for (const [name, a, b] of [
    ["ball to rocket", d.ball, d.rocket],
    ["bucket to ring", d.bucket, d.ring],
  ]) {
    const p = new d.Player(scene(), d.dotScreen({ across }), view)
    p.show(a())
    const first = ms(() => p.frame(0))
    const rest = ms((i) => p.frame(0.01 * (i + 1)), 30)
    const start = ms(() => {
      p.change(b(), { seconds: 100, path: "drift" }, 0.4)
    })
    const flight = ms((i) => p.frame(0.5 + 0.5 * i), 30)
    // a second player, with the target prepared ahead: what a change costs once a shape is ready
    const p2 = new d.Player(scene(), d.dotScreen({ across }), view)
    const b2 = b()
    p2.show(a())
    p2.frame(0)
    p2.prepare(b2)
    const ready = ms(() => {
      p2.change(b2, { seconds: 100, path: "drift" }, 0.4)
    })
    rows.push({
      "dots across": across,
      change: name,
      dots: p.dotCount,
      "first frame (ms)": first.toFixed(1),
      "frame at rest, light moving (ms)": rest.toFixed(2),
      "frame during a change (ms)": flight.toFixed(2),
      "start a change, shape prepared (ms)": ready.toFixed(1),
      "start a change, shape new (ms)": start.toFixed(1),
    })
  }
}
console.table(rows)
