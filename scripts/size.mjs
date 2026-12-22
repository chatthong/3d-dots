// How many bytes a site ships for typical uses, minified and gzipped: `pnpm size`.
import { build } from "vite"
import { gzipSync } from "node:zlib"
import { mkdirSync, writeFileSync } from "node:fs"

mkdirSync(".work/size", { recursive: true })
const cases = {
  "a ball on a canvas": `import { createScene, dotScreen, ball } from "../../src/core/index.ts"; import { play } from "../../src/canvas/index.ts"; const s = play(createScene(), dotScreen(), document.querySelector("canvas")); s.show(ball())`,
  "ball, bucket, rocket and changes": `import { createScene, dotScreen, ball, bucket, rocket } from "../../src/core/index.ts"; import { play } from "../../src/canvas/index.ts"; const s = play(createScene(), dotScreen(), document.querySelector("canvas")); s.show(ball()); s.change(bucket()).then(() => s.change(rocket()))`,
  "everything in core and canvas":`import * as a from "../../src/core/index.ts"; import * as b from "../../src/canvas/index.ts"; console.log(a, b)`,
}
for (const [name, code] of Object.entries(cases)) {
  const entry = `.work/size/${name.replace(/[^a-z]+/g, "-")}.ts`
  writeFileSync(entry, code)
  const out = await build({ configFile: false, logLevel: "silent", build: { write: false, minify: true, lib: { entry, formats: ["es"] } } })
  const js = (Array.isArray(out) ? out[0] : out).output[0].code
  console.log(`${name}: ${(js.length / 1024).toFixed(1)} kB minified, ${(gzipSync(js).length / 1024).toFixed(1)} kB gzipped`)
}
