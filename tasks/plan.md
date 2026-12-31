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
- [ ] T2 Scaffold app, data layer (parts contract, catalog, search, tree, URL codec) + unit tests
- [ ] T3 Scene: canvas, batched parts, streaming loader, camera, GPU picking, stats probe
- [ ] T4 Shell UI: tree with search, inspector, status strip, shortcuts
### Checkpoint A: real bike loads, pick/inspect works, tests pass
- [ ] T5 Hide/isolate/undo, display modes (shaded, ghost others, wireframe)
- [ ] T6 Section plane, measure (distance, angle)
- [ ] T7 Explode by assembly
### Checkpoint B
- [ ] T8 checks.json builder + Checks panel (brake sweep, shared volumes pair isolate, seals/kits, fits)
- [ ] T9 Bookmarks, URL state, parts list CSV, screenshot
- [ ] T10 Rig panel from rig.json (fixture rig for tests)
### Checkpoint C
- [ ] T11 Blender exporter + fake-bpy tests + mac-export-prompt + scripts zip
- [ ] T12 Fixture generator, Playwright + axe e2e, README

## Risks
| Risk | Impact | Mitigation |
| --- | --- | --- |
| 8.1 M triangles under SwiftShader e2e | slow tests | e2e on bbox fixture; real model only for screenshots |
| Rig needs Blender evaluation | rig absent until export | rig panel disabled with a note; fixture rig.json for tests |
| Viewer precision 1/16 mm | measurements rounded | stated in the inspector/README |
