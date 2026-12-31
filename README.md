# Rebel 500 workbench

An interactive 3D workbench for a millimetre-scale model study of a 2018 Honda Rebel 500 ABS (CMX500A AC), revision R21: 54 assemblies, 9,002 features, about 8.1 M triangles.

> **Model study only.** The model is a reconstruction without factory CAD, scans or measurements of a real motorcycle. Brake routing, electrical assignments, seal geometry and running fits are estimates. Do not use anything here for repairs, manufacture or safety decisions.

## Features

- Full-viewport viewer, streamed per assembly (meshopt GLBs), render on demand, GPU id picking
- Assembly / part tree and search by name, Honda part number (with or without dashes) or feature id
- Inspector: part number, catalogue label, finish, size, refit history, contact flags, shared-volume pairs
- Hide, isolate, undo, show all; shaded, x-ray and wireframe modes; context ghosts for hidden parts
- Section plane with capped cut face; distance and angle measurement with surface snapping
- Explode by assembly
- Steering and fork-stroke rig from the model's own Blender drivers: 1,308 rigid parts follow the steering and fork tables, and 15 flexible hoses and leads blend morph targets sampled on an 11 × 4 steer × fork grid
- Checks layer: cross-assembly shared-volume pairs (teal / orange isolate with previous / next and filter), brake hose sweep, seals and gasket kits, engine fits — all labelled as model-study estimates
- URL state, bookmarks, parts-list CSV export, PNG screenshot
- Debug stats window (see below)

## Debug stats window

Open it with the toolbar's **Stats** button, the backtick (`` ` ``) or `S`, or a link with `?debug=1` (the open state is kept in the URL like the rest of the view). It floats over the view: drag it by its title, or focus its grip and use the arrow keys (Shift for bigger steps, Home to put it back); **Reset** returns it to its place, the chevron collapses it, and **Copy JSON** copies the full snapshot (the same figures, plus the frame-time series) to the clipboard.

| Group | Figures |
| --- | --- |
| Frame | frame rate while drawing, frame time average / p95 / max over the last 2 s with a sparkline, CPU time per frame, frames over 50 ms |
| Renderer | draw calls, triangles, points and lines summed over every pass of the last frame (solid, paint, ghost); geometries, textures and programs held; pixel ratio, canvas and drawing-buffer size, WebGL version, GPU vendor and renderer (unmasked when the browser allows), max texture size, the extensions the app cares about, lost contexts |
| Memory | JS heap used and limit (`performance.memory`, Chromium only; otherwise n/a), an estimate of GPU buffer bytes from every geometry's attributes and index |
| Scene | group files loaded out of the catalogue, bytes downloaded, total load time and the three slowest files, batches, parts total / loaded / visible / hidden / isolated, triangles loaded against drawn, view mode, explode factor, section plane |
| Picking | last id pass (CPU) and round-trip time, pick count, last picked and hovered part ids, batch pick slots and instance ids against what a pick id carries, the reserved flexible-line slot and its mesh count |
| Rig | steer and fork, tracks moved at this pose, rigid parts placed by the last pose update, flexible lines drawn with a morph influence, pose update time |
| Camera | position, target, field of view, near and far planes, distance to the target |

It costs nothing while closed. While open, two frame hooks bracket the bike's passes (renderer counters are summed per frame with `info.autoReset` off, and handed back when the window closes) and the figures refresh four times a second. The canvas draws on demand, so with nothing moving the frame group reads idle; orbit the view to measure. Under a software renderer the CPU time per frame can be far below the frame time, since drawing is queued to the GPU.

## Stack

Angular 22 (standalone, signals, zoneless defaults), angular-three, three.js, Tailwind CSS 4, Vitest, Playwright + axe.

## Run

Requires Node 22.12+.

```sh
npm ci
npm start              # http://localhost:4200, loads public/models
npm run build          # production build in dist/
```

Use a desktop browser with WebGL 2. The full bike is about 43 MB of compressed geometry, plus 3.8 MB of flexible-line morphs loaded the first time the rig moves.

## Test

```sh
npm run typecheck
npm test               # unit tests (Vitest)
npm run fixture        # generate the bounding-box fixture (synthetic rig and flexible lines) in public/models-fixture
npm run e2e            # Playwright + axe, runs on the fixture (npx playwright install chromium first)
npm run test:py        # exporter (fake bpy), shared id rule and rig slimmer tests
```

## Data pipeline

All producers write the same contract into `public/models/`:

| File | Content |
| --- | --- |
| `groups/*.glb` | one meshopt GLB per assembly (split under 45 MB), nodes named by part id |
| `parts.json` | every feature: id, name, assembly, part number, finish, bounds, flags |
| `checks.json` | engineering checks built from the model's own tables (`npm run checks`) |
| `rig.json`, `rig-deform.glb` | steering × fork rig, slimmed by `npm run rig`, and flexible-line morphs (Blender export only) |

Part ids are `p` + the first 10 hex digits of sha256(feature name), shared by every producer (`tools/data/model_common.py`), so URLs and bookmarks survive a re-export.

### Current assets

Everything in `public/models/` comes from the Blender export of the R21 model (exporter 1.1.0, Blender 5.3.1): 54 assembly GLBs, 9,002 parts, 8,138,012 triangles, one PBR material per finish.

| File | Size | Precision |
| --- | --- | --- |
| `groups/*.glb` (54) | 42.6 MB, largest 4.9 MB | evaluated Blender vertices stored as 16-bit positions per part and 8-bit normals; largest difference from the float32 export 0.011 mm |
| `rig.json` | 46 kB (from 21.5 MB) | 1,068 exported tracks merged to 2, steer knots every 1°, fork knots at 0 and 121 mm; largest difference from the full tables 0.0004 mm, checked on every moving part's box corners at all 71 × 122 sampled poses |
| `rig-deform.glb` | 3.8 MB | 15 flexible parts × 44 morph targets; largest difference from the export 0.014 mm |
| `parts.json`, `checks.json` | 3.1 MB, 0.2 MB | `checks.json` rebuilt against the export's `parts.json`: every name resolves |

The exporter checked the rig's steer × fork rule against Blender's own evaluation at five combined poses: largest error 0.021 mm.

The earlier interim set, decoded from the model author's standalone viewer at 1/16 mm (`npm run convert`, `tools/data/viewer_to_glb.py`), is no longer used; the converter stays as a fallback producer.

### Full-fidelity export from Blender

`tools/blender/export_rebel.py` exports assemblies with materials, `parts.json`, the rig and morphs straight from the `.blend` (Blender 5.3.1). `tools/blender/check_export.py` validates the output folder, and `tools/blender/OUTPUTS.md` describes each file. `docs/mac-export-prompt.txt` holds plain-text steps any coding agent can follow on a desktop machine. After the export, copy its `groups/`, `parts.json` and `rig-deform.glb` into `public/models/`, compress them with `npm run compress`, slim the rig with `npm run rig -- --rig <export>/rig.json --parts <export>/parts.json --out public/models/rig.json`, and rebuild `checks.json` with `npm run checks -- --eng <Project> --parts public/models/parts.json --out public/models/checks.json`. The raw export, its `manifest.json` (sizes and hashes of the uncompressed files) and the full `rig.json` are not committed.

Source `.blend` files, engineering archives and the author's HTML viewers are never committed.

## Limitations

- Geometry is the Blender export at frame 1 with the rig neutral, stored to within 0.011 mm (16-bit positions per part); measurements inherit that and the model's own estimates.
- The rig assumes rigid parts move as steering × fork; the exporter verifies this against Blender at five combined poses (0.021 mm). Between 1° steer knots the rotation is blended element-wise, which is near-rigid but not exact.
- Flexible hoses and leads are sampled on an 11 × 4 steer × fork grid and blended bilinearly between grid poses.
- The scene also has a `Rear bump mm` property that the exporter does not export yet, so rear-end movement is not shown; the rear sits as modelled at frame 1.
- Shared-volume figures measure modelled overlap, not physical interference, and must not be summed.
- No pin-to-pin circuits, actual clearances or seal compression are verified.
