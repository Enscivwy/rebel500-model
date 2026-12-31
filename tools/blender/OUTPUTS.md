# Model files: contract and producers

Two producers write the same files, so the app does not care which made them:

| Producer | Where it runs | Geometry | Rig |
| --- | --- | --- | --- |
| `tools/data/viewer_to_glb.py` | anywhere with Python 3.10+ and NumPy | the source viewer's payload, rounded to 1/16 mm, int16 positions (`KHR_mesh_quantization`) | none |
| `tools/blender/export_rebel.py` | Blender 5.3.1, headless | evaluated Blender vertices at frame 1, float32 | `rig.json` and `rig-deform.glb` |

`tools/data/build_checks.py` then writes `checks.json` from the engineering tables for
either producer. `npm run compress` quantises every GLB in `public/models/` (16-bit
positions per part, 8-bit normals, morph targets included) and packs it with meshopt,
checking each vertex against the export (0.02 mm geometry, 0.05 mm morph files; already
compressed files are skipped). `npm run rig` slims `rig.json` (below).

## Frames and ids

- glTF Y-up metres. Blender `(x, y, z)` mm becomes `(x, z, -y) / 1000`: +X forward,
  +Y up, +Z to the bike's right side.
- Part id: `'p'` + the first 10 hex digits of `sha256(Blender object name)`
  (`tools/data/model_common.py`). Both producers fail on a collision.
- Features: every `MESH`, `CURVE` and `FONT` object whose first collection does not
  start with `Z`, sorted by collection then name (the source project's own rule).

## `parts.json`

```jsonc
{
  "schema": 1,
  "model": { "label", "code", "revision", "source": "viewer" | "blender" | "fixture", "precision", "frame", "units": "m" },
  "assemblies": [ { "key": "01  Front wheel", "code": "01", "label": "Front wheel", "slug": "01-front-wheel",
                    "kind": "chassis" | "engine", "files": ["groups/01-front-wheel.glb"], "parts": 66, "triangles": 268036 } ],
  "diagrams": { "F-14": "https://…" },             // fiche group -> parts diagram
  "parts": [ {
    "id": "p1a2b3c4d5e", "name": "Axle distance collar", "assembly": "01  Front wheel",
    "kind": "MESH", "finish": "steel", "triangles": 1234, "bbox": [minX, minY, minZ, maxX, maxY, maxZ],
    "file": "groups/01-front-wheel.glb",
    "partNo"?: "44620-K87-A00",          // Blender: "Related Honda reference"
    "fiche"?: "F-14 / 5",                // "Fiche"
    "catalogLabel"?: "…",                // "OEM label"
    "kit"?: "A", "sealZone"?: "…",       // "Gasket kit", "Seal zone"
    "refits"?: { "R21": "Front return" }, // "Refit R13" … "Refit R21"
    "electrical"?: { "group", "role", "port" } // "R9 group", "R9 item", "Interface name"
  } ]
}
```

Text properties holding a local path (`/Users/…`) or a `.blend` name are dropped.

## `groups/<slug>[-NN].glb`

One GLB per assembly; an assembly larger than `--budget-mb` (default 45) continues in
`<slug>-02.glb` and so on. Each part is one node named by its id, with extras
`{ id, name }`, one primitive (POSITION, NORMAL, indices) and one material per finish
(double-sided PBR metallic-roughness from the material's viewport colour and its
Principled BSDF metallic and roughness).

## `rig.json` (Blender export only; full tables, schema 1)

```jsonc
{
  "schema": 1,
  "parameters": { "steer": { "property": "Steering deg", "min": -35, "max": 35, "unit": "deg" },
                  "fork":  { "property": "Fork stroke mm", "min": 0, "max": 121, "unit": "mm" } },
  "steerSamples": [-35, …, 35],     // 1° steps
  "forkSamples": [0, …, 121],       // 1 mm steps
  "tracks": [ { "steer": [m16, …], "fork": [m16, …] } ],  // column-major glTF-frame deltas
  "parts": { "<id>": <track index> },
  "deform": { "file": "rig-deform.glb", "steer": [11 values], "fork": [4 values], "parts": ["<id>", …] } | null,
  "checkedErrorMm": 0.003,          // worst steer x fork error against Blender at the check poses
  "checkedPoses": [[-30, 100], …]
}
```

A rigid part's pose is `steerTable(steer) × forkTable(fork) × installed`. The exporter
finds moving parts by comparing world matrices at probe poses, samples both tables,
checks the product against Blender's own evaluation at combined poses and moves any
part that disagrees by more than 0.05 mm to the deform grid.

### Slimmed `rig.json` (schema 2, what the app reads)

The full tables are too heavy to load (21.5 MB on R21), and on R21 the 1,068 exported
tracks are two motions plus float noise of about 1e-7 m. `npm run rig`
(`tools/data/slim_rig.py --rig <export>/rig.json --parts <export>/parts.json --out public/models/rig.json`)
merges tracks that agree within 0.002 mm on their parts' box corners, drops table
samples that linear interpolation reproduces, and verifies the result against the full
tables on every moving part's 8 box corners at every steer sample × fork sample. It
fails above 0.01 mm. The app refuses a schema 1 rig with a note to run it.

```jsonc
{
  "schema": 2,
  "parameters": { …as schema 1… },
  "tracks": [ { "steer": { "at": [-35, …, 35], "m": [m16, …] },   // knots and their matrices
                "fork":  { "at": [0, 121], "m": [m16, m16] } } ], // one knot = constant (identity)
  "parts": { "<id>": <track index> },
  "deform": { …as schema 1… },
  "checkedErrorMm": 0.020895, "checkedPoses": [ … ],
  "slimming": { "method": "…", "maxErrorMm": 0.0004, "toleranceMm": 0.01,
                "sourceTracks": 1068, "verifiedParts": 1308, "verifiedPoses": 8662 }
}
```

## `rig-deform.glb`

Flexible parts (shape changes with the pose: curves, shape keys, modifiers, drivers):
one mesh per part on its own vertices, base shape at neutral, one morph target per
grid pose, target index `steerIndex × forkCount + forkIndex`. The app blends the four
targets around the pose bilinearly and hides the part's batched copy while posed.

## `manifest.json`

Exporter and Blender versions, feature, part, triangle and assembly counts, rig counts,
every file with bytes and sha256, stage timings, warnings and errors.

## `checks.json`

Built by `tools/data/build_checks.py --eng <Project> --parts parts.json --out checks.json`:
contact flags per part (Components21), interfaces, the brake hose sweep (BrakeChecks21,
HoseGrid21, ForkTravel21), cross-assembly shared volumes (CommonVolume21, Nested21),
seals and gasket kits (SealReview21, GasketKits21) and running fits (R21Fit, R21Bound),
each with its source table and scope text. Values are copied, never recalculated.
