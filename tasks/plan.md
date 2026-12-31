# Implementation plan: Rebel 500 workbench

## Overview
A desktop-first Angular 22 + angular-three workbench for the CMX500A AC R21 model
study: the whole bike streamed per assembly, an assembly/part tree with search, an
inspector, display modes, a section plane, measurement, explode by assembly, the
front-end rig (steering and fork stroke) and a Checks layer that surfaces the
model's own engineering tables as model-study estimates.

## Architecture decisions
- **One model, 54 assemblies.** No car/model/view switcher (unlike the 530i
  workbench); the tree's top level is the assembly collection.
- **Two producers, one contract.** `tools/data/viewer_to_glb.py` decodes the source
  viewer's embedded geometry (1/16 mm) now; `tools/blender/export_rebel.py` writes
  the same files from the .blend on a desktop machine later. Both share
  `tools/data/model_common.py` (ids, slugs, finishes).
- **Part id** = `p` + sha256(name)[:10]; stable across both producers and in URLs.
- **checks.json** is built separately (`tools/data/build_checks.py`) from the
  engineering CSV/JSON tables and parts.json, so it works for either producer.
- **Rendering**: BatchedMesh per finish (from the 530i workbench), GPU id picking,
  render on demand, no shadows, no auto-spin. Section plane and ghost/x-ray are
  wanted here (unlike the 530i rules).
- **Rig** only from the Blender export (`rig.json`); without it the rig panel says so.

## Task list
### Phase 1: foundation
- [x] T1 Converter: viewer payload -> per-assembly GLBs + parts.json (meshopt)
- [x] T2 Scaffold app, data layer (parts contract, catalog, search, tree, URL codec) + unit tests
- [x] T3 Scene: canvas, batched parts, streaming loader, camera, GPU picking, stats probe
- [x] T4 Shell UI: tree with search, inspector, status strip, shortcuts
### Checkpoint A: real bike loads, pick/inspect works, tests pass
- [x] T5 Hide/isolate/undo, display modes (shaded, ghost others, wireframe)
- [x] T6 Section plane, measure (distance, angle)
- [x] T7 Explode by assembly
### Checkpoint B
- [x] T8 checks.json builder + Checks panel (brake sweep, shared volumes pair isolate, seals/kits, fits)
- [x] T9 Bookmarks, URL state, parts list CSV, screenshot
- [x] T10 Rig panel from rig.json (fixture rig for tests)
### Checkpoint C
- [x] T11 Blender exporter + fake-bpy tests + mac-export-prompt + scripts zip
- [x] T12 Fixture generator, Playwright + axe e2e, README
### Phase 2: full-fidelity Blender export
- [x] T13 Quantise and meshopt the export (16-bit positions per part, 8-bit normals, error-checked): 42.6 MB, ≤ 0.011 mm
- [x] T14 Rig slimmer (`npm run rig`) and the schema 2 rig contract: 21.5 MB -> 46 kB, ≤ 0.0004 mm from the full tables
- [x] T15 Swap in the export and the real rig (1,308 rigid parts, 15 morph-target lines); drop the interim notes

## Risks
| Risk | Impact | Mitigation |
| --- | --- | --- |
| 8.1 M triangles under SwiftShader e2e | slow tests | e2e on bbox fixture; real model only for screenshots |
| Rig needs Blender evaluation | rig absent until export | done: exported, slimmed and verified; fixture rig.json for tests |
| Viewer precision 1/16 mm | measurements rounded | replaced by the Blender export (≤ 0.011 mm), stated in the inspector/README |
