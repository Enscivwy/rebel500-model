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
- Steering and fork-stroke rig (needs `rig.json` from the Blender export; otherwise the bike is shown at rest)
- Checks layer: cross-assembly shared-volume pairs (teal / orange isolate with previous / next and filter), brake hose sweep, seals and gasket kits, engine fits — all labelled as model-study estimates
- URL state, bookmarks, parts-list CSV export, PNG screenshot, stats panel (FPS, draw calls, triangles, parts shown)

## Stack

Angular 22 (standalone, signals, zoneless defaults), angular-three, three.js, Tailwind CSS 4, Vitest, Playwright + axe.

## Run

Requires Node 22.12+.

```sh
npm ci
npm start              # http://localhost:4200, loads public/models
npm run build          # production build in dist/
```

Use a desktop browser with WebGL 2. The full bike is about 45 MB of compressed geometry.

## Test

```sh
npm run typecheck
npm test               # unit tests (Vitest)
npm run fixture        # generate the bounding-box fixture in public/models-fixture
npm run e2e            # Playwright + axe, runs on the fixture
npm run test:py        # exporter (fake bpy) and shared id rule tests
```

## Data pipeline

All producers write the same contract into `public/models/`:

| File | Content |
| --- | --- |
| `groups/*.glb` | one meshopt GLB per assembly (split under 45 MB), nodes named by part id |
| `parts.json` | every feature: id, name, assembly, part number, finish, bounds, flags |
| `checks.json` | engineering checks built from the model's own tables (`npm run checks`) |
| `rig.json`, `rig-deform.glb` | steering × fork rig and flexible-line morphs (Blender export only) |

Part ids are `p` + the first 10 hex digits of sha256(feature name), shared by every producer (`tools/data/model_common.py`), so URLs and bookmarks survive a re-export.

### Current assets (interim)

The committed geometry was decoded from the model author's standalone viewer (`npm run convert`, `tools/data/viewer_to_glb.py`). Positions are rounded to 1/16 mm and each finish is one flat colour. There is no rig yet.

### Full-fidelity export from Blender

`tools/blender/export_rebel.py` exports assemblies with materials, `parts.json`, the rig and morphs straight from the `.blend` (Blender 5.3.1). `tools/blender/check_export.py` validates the output folder, and `tools/blender/OUTPUTS.md` describes each file. `docs/mac-export-prompt.txt` holds plain-text steps any coding agent can follow on a desktop machine. After the export, compress it with `npm run compress`, rebuild `checks.json` with `npm run checks`, and replace `public/models/`.

Source `.blend` files, engineering archives and the author's HTML viewers are never committed.

## Limitations

- Interim geometry is rounded to 1/16 mm; measurements inherit that rounding.
- The rig assumes rigid parts move as steering × fork; the exporter verifies this against Blender at five combined poses.
- Shared-volume figures measure modelled overlap, not physical interference, and must not be summed.
- No pin-to-pin circuits, actual clearances or seal compression are verified.
