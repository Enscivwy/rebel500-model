"""Shared rules for every producer of the workbench's model files.

Both the interim converter (``viewer_to_glb.py``) and the Blender exporter
(``tools/blender/export_rebel.py``) import these, so part ids, assembly slugs and
finish colours are identical whichever way the files were made.

Pure Python 3.10+, no third-party imports.
"""
from __future__ import annotations

import hashlib
import re

#: Version of the ``parts.json`` / ``rig.json`` / ``checks.json`` contract.
SCHEMA_VERSION = 1

#: Finish name -> (sRGB hex, metallic, roughness). Copied from the source project's
#: own palette (geom.py plus the additions its viewer script makes), so colours match
#: the model's materials. A finish missing here falls back to ``FALLBACK_FINISH``.
FINISHES: dict[str, tuple[str, float, float]] = {
    'iron': ('34373b', .56, .4), 'cast': ('57595d', .66, .39), 'black': ('191c21', .36, .32),
    'satin': ('27292e', .34, .43), 'rubber': ('1a1b1d', .02, .63), 'steel': ('999ca1', .85, .3),
    'alloy': ('c2c4c5', .72, .28), 'chrome': ('dedfdf', .96, .14), 'brass': ('c7a066', .72, .26),
    'copper': ('c87035', .67, .26), 'gasket': ('418482', .22, .44), 'red': ('aa2014', .2, .32),
    'white': ('ebebe4', .12, .25), 'blue': ('2277ad', .28, .27), 'oil': ('a95f29', .28, .29),
    'dark': ('090a0c', .05, .55), 'lacquer': ('a29f98', .7, .345), 'frame': ('191c21', .50, .25),
    'leather': ('212227', .01, .55), 'welt': ('464649', .05, .52), 'tread': ('222326', .01, .62),
    'graphite': ('393c40', .60, .34), 'amber': ('fa730a', .22, .23), 'stop': ('d21014', .25, .22),
    'lens': ('a8b4c1', .62, .19), 'mirror': ('92a6b3', .88, .1), 'cyan': ('9bddf7', .05, .28),
    'yellow': ('e9ab21', .1, .45), 'green': ('1c6456', .1, .45), 'muffler': ('333539', .55, .43),
    'paper': ('e0bf82', .07, .68), 'backdrop': ('d7dbdf', 0, .72),
    'LCD': ('222c42', .1, .24), 'segment': ('c9deff', .08, .35), 'warning': ('ff8837', .06, .31),
    'neutral': ('37f497', .02, .25), 'pcb': ('104b42', .08, .45), 'lampglass': ('acbaca', 0, .15),
}
FALLBACK_FINISH = ('808080', .2, .5)

#: Blender Z-up millimetres -> glTF Y-up metres: (x, y, z) mm -> (x, z, -y) / 1000.
MM_TO_M = 0.001


def part_id(name: str) -> str:
    """Stable id of a feature: ``'p'`` + the first 10 hex digits of sha256(name).

    Args:
        name: The Blender object name, exactly.
    Returns:
        An 11-character id, unique across the model's 9,002 names (checked by the
        producers, which fail on a collision).
    """
    return 'p' + hashlib.sha256(name.encode('utf-8')).hexdigest()[:10]


def assembly_slug(collection: str) -> str:
    """File slug of an assembly collection, e.g. ``'01  Front wheel'`` -> ``'01-front-wheel'``."""
    slug = re.sub(r'[^a-z0-9]+', '-', collection.lower()).strip('-')
    if not slug:
        raise ValueError(f'collection {collection!r} has no usable characters for a file name')
    return slug


def assembly_code(collection: str) -> tuple[str, str]:
    """Split ``'E02i  Spark plugs and caps'`` into (``'E02i'``, ``'Spark plugs and caps'``)."""
    head, sep, tail = collection.partition('  ')
    if not sep:
        head, sep, tail = collection.partition(' ')
    return (head, tail.strip()) if sep else ('', collection)


def assembly_kind(collection: str) -> str:
    """``'engine'`` for the E-prefixed collections, else ``'chassis'``."""
    return 'engine' if collection.startswith('E') else 'chassis'


def srgb_to_linear(hex_rgb: str) -> list[float]:
    """The source project's own sRGB -> linear conversion (power curve, no toe)."""
    return [round(((int(hex_rgb[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4, 6) for i in (0, 2, 4)]


def finish_material(name: str) -> dict:
    """glTF material for a finish name (double-sided, PBR metallic-roughness)."""
    hex_rgb, metal, rough = FINISHES.get(name, FALLBACK_FINISH)
    return {
        'name': name,
        'pbrMetallicRoughness': {
            'baseColorFactor': srgb_to_linear(hex_rgb) + [1.0],
            'metallicFactor': metal,
            'roughnessFactor': rough,
        },
        'doubleSided': True,
    }


def fiche_group(fiche: str) -> str:
    """Diagram group of a fiche callout, e.g. ``'F-14 / 5'`` -> ``'F-14'``."""
    return fiche.split('/')[0].strip()


def mm_box_to_m(box_mm: list[float]) -> list[float]:
    """Blender-frame mm bbox [minx,miny,minz,maxx,maxy,maxz] -> glTF-frame metres."""
    x0, y0, z0, x1, y1, z1 = box_mm
    return [round(v * MM_TO_M, 7) for v in (x0, z0, -y1, x1, z1, -y0)]
