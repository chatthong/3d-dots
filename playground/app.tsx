import "./tool.css"
import { useEffect, useState, type ReactNode } from "react"
import { ShareIcon } from "lucide-react"
import { ControlPanel } from "@/components/control-panel"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { Panel } from "./panel.js"

/**
 * The playground: a shape lit by a real light and shown as dots, changed to another by moving the
 * dots.
 *
 * The tool is its own script (shapes.ts) that finds its picture on the page and says what its
 * controls are. This file puts the picture on the page and draws the controls.
 *
 * The page is laid out as a workbench: the picture on a stage, its line of numbers docked under the
 * stage, and the controls in a panel at the side. How it looks is set in tool.css.
 */
type ShapesTool = typeof import("./shapes.js")

export function App() {
  const [shapes, setShapes] = useState<ShapesTool | null>(null)
  // The tool looks for its picture on the page, so it is started once the page has it.
  useEffect(() => {
    void import("./shapes.js").then(setShapes)
  }, [])
  return (
    // the app is exactly the window: its two halves scroll, the page never does
    <div className="flex h-svh flex-col overflow-hidden text-sm">
      <header className="flex h-12 shrink-0 items-center gap-5 border-b bg-card px-4">
        <div className="flex items-center gap-2">
          <Mark className="size-5 text-primary" />
          <h1 className="text-[0.95rem] font-semibold tracking-tight">3d-dots</h1>
        </div>
        <Export panel={shapes?.panel} />
      </header>
      <main className="min-h-0 flex-1">
        <Workbench
          panel={shapes?.panel}
          dock={
            <div className="flex h-9 shrink-0 items-center border-t bg-card px-4">
              <p id="stats" className="truncate font-mono text-xs text-muted-foreground tabular-nums" />
            </div>
          }
        >
          <div className="flex size-full min-h-0 items-center justify-center gap-4">
            <div className="aspect-square h-full max-w-full min-w-0">
              <canvas id="stage" className="block size-full cursor-crosshair touch-none rounded-xl ring-1 ring-foreground/10" aria-label="The scene shown as dots. Drag to move the light." />
            </div>
            <div id="reference" hidden className="w-80 shrink-0">
              <video id="reference-video" muted loop playsInline controls className="w-full rounded-lg ring-1 ring-foreground/10" />
              <p className="pt-2 text-xs text-muted-foreground">Reference film, for comparing only.</p>
            </div>
          </div>
          <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-xs text-muted-foreground">
            Drag on the picture to move the light. Inside the circle it is in front of the shape; outside, it goes round behind.
          </p>
        </Workbench>
      </main>
    </div>
  )
}

/**
 * The mark: a ball of dots lit from the upper left. A dot's size is the light that falls on it, which
 * is the library's whole idea, drawn in twenty-one dots.
 */
function Mark({ className }: { className?: string }) {
  const dots: ReactNode[] = []
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) / 2.3, y = (j - 2) / 2.3
      const rim = x * x + y * y
      if (rim > 1.05) continue
      // the ball's surface there, and how squarely the light meets it
      const light = Math.max(0, -0.6 * x - 0.62 * y + 0.5 * Math.sqrt(Math.max(0, 1 - rim)))
      dots.push(<circle key={`${i}-${j}`} cx={4 + i * 4} cy={4 + j * 4} r={0.5 + 1.45 * Math.min(1, light + 0.06)} />)
    }
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      {dots}
    </svg>
  )
}

/**
 * Export: what the tool hands over to take away, in a dialog opened from the top of the page: the
 * film as a video, and the settings. The tool says what they are, as it does its panel.
 */
function Export({ panel }: { panel?: Panel }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" className="ml-auto" disabled={!panel} />}>
        <ShareIcon data-icon="inline-start" />
        Export
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>Take the work away: the film as a video file, or the settings as they are now.</DialogDescription>
        </DialogHeader>
        {panel && <ControlPanel panel={panel} place="export" />}
      </DialogContent>
    </Dialog>
  )
}

/**
 * The tool's place on the page. On the left the stage, where the picture stands on a faint field of
 * dots, and under it the dock. On the right the panel, with the tool's controls.
 */
function Workbench({ panel, dock, children }: { panel?: Panel; dock?: ReactNode; children: ReactNode }) {
  return (
    <div data-slot="workbench" className="grid h-full grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <section className="stage-dots relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-8">{children}</section>
        {dock}
      </div>
      <aside className="min-h-0 border-l bg-card">
        <ScrollArea className="h-full">
          {/* `relative`: whatever in the panel is taken out of the flow (words kept for a screen reader,
              a slider's own hidden input) is placed within the panel, so it scrolls with it and never
              makes the page itself taller */}
          <div className="relative px-4 pb-10">{panel && <ControlPanel panel={panel} />}</div>
        </ScrollArea>
      </aside>
    </div>
  )
}
