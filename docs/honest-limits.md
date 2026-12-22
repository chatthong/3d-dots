# Honest limits

What this library does not do, said plainly.

- **No dog comes with it.** The engine draws, lights and changes any STL model, so dog to ball to
  bucket to rocket works the moment there is a dog model. A dog built from maths shapes would be a fake
  dog, so none is included. Bring an STL (from Blender, from a model site, or from an AI model
  generator; most export STL, or Blender converts in one step).
- **An STL file is one still pose.** A dog going from standing to sitting is two files and a change of
  shape between them. A dog that walks would need one file per pose, or a model format with a
  skeleton (glTF), which is not read.
- **STL has no colours or materials.** Give the shape a material in code (`albedo`, `specular`,
  `roughness`, and a dot `color`).
- **The films are directed work.** The library draws any shape as dots and changes one into another.
  It does not supply the shapes, the story, or the timing against a voice.
- **The exact feel of the films' swirl is taste.** The mechanism (clumps that break off, travel large
  and bright, and snap into place) is built and tunable in the playground; the final feel needs an eye
  on it.
- **The tool that made the reference films is not known.** Their frames look like a real 3D scene
  behind a dot screen, and this library is built that way, but that is a reading of the frames, not a
  fact about them.
- **Black on white shows the lit side as the bigger dots.** A dot's size is the light in both colour
  schemes, so on white paper the lit side is the darker, denser side. That is the rule "size is light"
  kept as it is; it reads like a negative.
- **A change into a turning shape or a playing clip can hop at the edge.** Each dot follows its home
  by its honeycomb cell. When that cell turns out of view mid-flight, the dot goes to the nearest home
  instead, a hop of up to two dot spacings at the shape's edge. A still target has no hops.
- **A converted video is flat.** A clip's dots sit on the screen plane. It changes to and from 3D
  shapes through that plane, but it has no depth of its own.
- **Captions in a video file use the built-in 5 by 7 dot font.** The ffmpeg found on this Mac has no
  text drawing, so the library draws captions itself. In the browser, captions use any page font.
- **Video output and the converter need ffmpeg** installed. Everything else needs nothing.
