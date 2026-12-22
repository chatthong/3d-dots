# The converter

Any video becomes dots. This is the most direct answer to "like 3D software": light and animate a
scene in Blender (or any tool), render it to a video, and convert it.

## What a clip is

A dot clip keeps the light, not the dots: small grey frames (160 pixels across by default). So one clip
plays at any grain, and its frames are shown on the same dot screen, through the same tone curve, as
every 3D shape. A clip is also a source like any other, so a shape can change into a clip and back by
moving dots.

The frames are stored as the video stores them (sRGB) and turned into linear light when played, so a
dot's area matches the light the picture really shows.

A clip is gray and plays inside the 3D engine. For a video in full color that a page plays by
itself, with play, pause and seek, see the sister project
[aesthetic-video](https://github.com/chatthong/aesthetic-video).

## Command line (needs ffmpeg)

```bash
# video to a clip file
node dist/node/cli.js convert render.mp4 --out render.dotclip --width 160 --fps 24

# a part of it
node dist/node/cli.js convert render.mp4 --start 4 --seconds 6 --out part.dotclip

# straight to a dot video as well
node dist/node/cli.js convert render.mp4 --out render.dotclip --video render-dots.mp4 --across 60 --size 720
```

## In the browser

`videoToClip(videoElement, { width, fps, start, seconds })` seeks through the video and builds the clip
in the page. The playground's "Video to dots" does this for the first 12 seconds of any file.

## In code

```ts
import { decodeClip, clipSource } from "3d-dots"

const clip = decodeClip(await (await fetch("/render.dotclip")).arrayBuffer())
stage.change(clipSource(clip, { size: 0.9, loop: true }))
```

A clip plays from its first frame from the moment it is shown or changed to, wherever the player's
clock stands, so a clip as the fifth step of a film starts at its own beginning.

## A Blender scene, step by step

1. Light the scene as you want it. Black world (or a weak world light for fill), white or grey
   materials: the dots carry brightness only.
2. Render the animation to a video (or an image sequence turned into a video with ffmpeg).
3. Convert it. The grain is chosen when the clip is played, not when it is made.

What a clip cannot do: its dots sit on the flat screen plane, so a clip has no depth to travel through.
A change between a clip and a 3D shape still works, through that plane.
