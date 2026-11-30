"""Minimaps: a top-down image of each zone, drawn under the report's maps.

Reads the installed game (no download): each zone's cluster file places level templates (rotated,
moved); each template has a 930x930-style terrain texture at 1 px = 1 m in resources.assets. Pieces
without a texture (exits, roads) are drawn from their collision tiles instead. Output, committed:
names/minimaps/<cluster>.png (north up, row 0 = the zone's max y) and names/minimaps.json
({cluster: [originX, originY, width, height]} in world meters).

  pip install pycryptodome UnityPy numpy pillow
  python scripts/minimaps.py [cluster ids...]      # default: every zone with a terrain texture

The game's data files are DES-encrypted, gzip-compressed XML (the same scheme ao-bin-dumps decodes).
"""

import base64
import json
import math
import os
import re
import sys
import zlib

import numpy as np
import UnityPy
from Crypto.Cipher import DES
from scipy.ndimage import distance_transform_edt
from PIL import Image

GAME = os.environ.get('ALBION_DATA', os.path.expandvars(r'%LOCALAPPDATA%\AlbionOnline\game\Albion-Online_Data'))
GD = os.path.join(GAME, 'StreamingAssets', 'GameData')
ROOT = os.path.join(os.path.dirname(__file__), '..', 'names')
OUT = os.path.join(ROOT, 'minimaps')

# Collision bits: 8 blocks walking (cliffs, walls), 9 obstacles (rocks).
WALL_BIT, ROCK_BIT = 8, 9


def decrypt(path):
    d = open(path, 'rb').read()
    p = DES.new(bytes([48, 239, 114, 71, 66, 242, 4, 50]), DES.MODE_CBC, bytes([14, 166, 220, 116, 186, 123, 1, 236])).decrypt(d[: len(d) // 8 * 8])
    return zlib.decompressobj(-15).decompress(p[10:]).decode('utf8')


def attrs(s):
    return dict(re.findall(r'(\w+)="([^"]*)"', s))


def vec(s):
    return [float(v) for v in s.split()]


def yaw(a):
    if 'roty' in a:
        return float(a['roty'])
    r = a.get('rot', '0').split()
    return float(r[1]) if len(r) == 3 else float(r[0])


def rotate(x, z, deg):
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    return x * c + z * s, -x * s + z * c


class Tiles:
    """Collision of every tile (tiles.bin): footprint, offset and a 2-byte flag per square meter."""

    def __init__(self):
        s = decrypt(os.path.join(GD, 'cluster', 'tiles.bin'))
        self.col = {int(m.group(1)): m.group(2) for m in re.finditer(r'<c id="(\d+)" value="([^"]*)"', s)}
        self.tiles = {}
        for m in re.finditer(r'<tile ([^>]*?)/?>', s):
            a = attrs(m.group(1))
            if 'width' in a:
                self.tiles[a['name']] = a
        self.comp = {
            m.group(1): [attrs(x) for x in re.findall(r'<tile ([^>]*?)/?>', m.group(2))]
            for m in re.finditer(r'<compoundtile name="([^"]*)">(.*?)</compoundtile>', s, re.S)
        }
        self.cache = {}

    def mask(self, cid):
        if cid not in self.cache:
            self.cache[cid] = np.frombuffer(base64.b64decode(self.col[cid]), dtype='<u2') if cid in self.col else None
        return self.cache[cid]


class Templates:
    def __init__(self):
        self.cache = {}

    def get(self, ref):
        if ref not in self.cache:
            self.cache[ref] = None
            for folder in ('RED', 'DEAD', 'GREEN', 'NONE'):
                p = os.path.join(GD, 'templates', folder, ref + '.template.bin')
                if os.path.exists(p):
                    self.cache[ref] = decrypt(p)
                    break
        return self.cache[ref]


def textures():
    """Texture2D objects of resources.assets by name (the level templates' terrain images)."""
    env = UnityPy.load(os.path.join(GAME, 'resources.assets'))
    out = {}
    for o in env.objects:
        if o.type.name != 'Texture2D':
            continue
        try:
            out.setdefault(o.peek_name(), o)
        except Exception:
            pass
    return out


def walk_tiles(tiles, items, bx, bz, bdeg, fn):
    """Calls fn(name, x, z, yaw) for each tile of a template (compound tiles expanded), moved by bx, bz and turned by bdeg."""
    for kind, a in items:
        px, _, pz = (vec(a['pos']) + [0, 0])[:3] if 'pos' in a else (0, 0, 0)
        rx, rz = rotate(px, pz, bdeg)
        wx, wz, deg = bx + rx, bz + rz, bdeg + yaw(a)
        if kind == 'compoundtile':
            for sub in tiles.comp.get(a['name'], []):
                sx, _, sz = (vec(sub['pos']) + [0, 0])[:3] if 'pos' in sub else (0, 0, 0)
                qx, qz = rotate(sx, sz, deg)
                fn(sub['name'], wx + qx, wz + qz, deg + yaw(sub))
        else:
            fn(a['name'], wx, wz, deg)


def footprint(tiles, name, wx, wz, deg, origin, shape, mask=None):
    """Zone cells (rows, cols; z up) a tile covers: its whole footprint, or only where mask (per m²) is set."""
    t = tiles.tiles.get(name)
    if not t:
        return None
    tw, th = int(float(t['width'])), int(float(t['height']))
    ox, oz = vec(t.get('offset', '0 0'))
    if mask is None:
        js, is_ = np.mgrid[0:th, 0:tw].reshape(2, -1)
    else:
        js, is_ = np.nonzero(mask.reshape(th, tw))
    lx, lz = ox + is_ + 0.5, oz + js + 0.5
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    X = np.floor(wx + lx * c + lz * s - origin[0]).astype(int)
    Z = np.floor(wz - lx * s + lz * c - origin[1]).astype(int)
    ok = (X >= 0) & (X < shape[1]) & (Z >= 0) & (Z < shape[0])
    return Z[ok], X[ok], js[ok], is_[ok]


def stamp_collision(grid, origin, tiles, items, bx, bz, bdeg):
    """Draws the collision of a template's tiles (moved by bx, bz and turned by bdeg) into grid."""

    def tile(name, wx, wz, deg):
        t = tiles.tiles.get(name)
        if not t or 'collision' not in t:
            return
        tw, th = int(float(t['width'])), int(float(t['height']))
        cm = tiles.mask(int(t['collision']))
        if cm is None or len(cm) < tw * th:
            return
        cm = cm[: tw * th]
        cells = footprint(tiles, name, wx, wz, deg, origin, grid.shape, cm)
        if cells is not None:
            Z, X, js, is_ = cells
            np.bitwise_or.at(grid, (Z, X), cm.reshape(th, tw)[js, is_])

    walk_tiles(tiles, items, bx, bz, bdeg, tile)


# Tiles named for what they are, drawn over the terrain: kind -> name pattern
# (roads: the biomes' road and street overlays; Avalon's ROADS_* tiles are its whole ground)
FEATURES = {'road': re.compile(r'_ROAD_(ROAD|STREET)')}


def stamp_features(layers, origin, tiles, items, bx, bz, bdeg):
    """Marks the footprint of road tiles (see FEATURES) in layers."""

    def tile(name, wx, wz, deg):
        for kind, pattern in FEATURES.items():
            if pattern.search(name):
                cells = footprint(tiles, name, wx, wz, deg, origin, layers[kind].shape)
                if cells is not None:
                    layers[kind][cells[0], cells[1]] = True

    walk_tiles(tiles, items, bx, bz, bdeg, tile)


def template_items(x, active):
    """Tiles of a template, keeping only the layers the zone turns on (inside layer groups)."""
    x = re.sub(r'<criticalscenemembers>.*?</criticalscenemembers>', '', x, flags=re.S)
    if '<layergroup' in x:
        x = re.sub(r'<layer id="([^"]*)"[^>]*>.*?</layer>', lambda m: m.group(0) if m.group(1) in active else '', x, flags=re.S)
    return [(m.group(1), attrs(m.group(2))) for m in re.finditer(r'<(tile|compoundtile) ([^>]*?)/?>', x)]


# The terrain textures are data, one code per channel and square meter:
#   green: height, in steps of 4 around 129 (the zone's base level); 153 = the mountains around the zone;
#   blue: 8 = flat ground, any other value an edge (cliff, slope, rock; 205 the steepest);
#   red: what is there: 41/49 water (rivers, lakes, puddles: the lowest ground), 106/115 buildings and
#   walls, 16 fortification ground.
FLAT, WALL_EDGE, OUTSIDE = 8, 205, 153
WATER, BUILDINGS, FORT_GROUND = (41, 49), (106, 115), 16


def rgb(h):
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=float)


# The game's minimap style: walkable ground light (the biome's color, lighter when higher), rocks and
# cliffs dark, water blue, roads salmon, buildings grey; the mountains around the zone darkest.
# Biome (the cluster file's third field) -> ground low, ground high, rocks and cliffs
BIOMES = {
    'MN': ('#bdb9d6', '#e4e2f2', '#4b4766'),  # mountain: snow
    'FR': ('#9db488', '#c4d6aa', '#3c4a34'),  # forest
    'SW': ('#8e9f88', '#b3c2a8', '#343e30'),  # swamp
    'ST': ('#cdb98e', '#e8d8b0', '#65553b'),  # steppe
    'HL': ('#b2b78c', '#d3d6ae', '#4a4d34'),  # highland
}
DEFAULT_BIOME = ('#b6b8c2', '#dadce2', '#464852')
OUTSIDE_C, WATER_C, ROAD_C = rgb('#2a2e38'), rgb('#3a78b4'), rgb('#e3aa8c')
BUILDING_C, FORT_C = rgb('#8d8c93'), rgb('#aaa497')


def colorize(R, G, B, road, biome):
    low, high, rock = (rgb(c) for c in BIOMES.get(biome, DEFAULT_BIOME))
    level = np.clip((G.astype(float) - 121) / 28, 0, 1)[..., None]  # walkable heights 121..149
    out = low * (1 - level) + high * level
    edge = (B != FLAT) & (B != 0)
    out[edge] = rock
    out[B == WALL_EDGE] = rock * 0.85
    out[road & ~edge] = ROAD_C
    out[np.isin(R, WATER)] = WATER_C
    out[R == FORT_GROUND] = FORT_C
    out[np.isin(R, BUILDINGS)] = BUILDING_C
    out[G >= OUTSIDE] = OUTSIDE_C
    return out


def zone(cluster_file, tex, tiles, templates, biome=None):
    cl = decrypt(cluster_file)
    head = attrs(re.match(r'<cluster ([^>]*)>', cl).group(1))
    origin, size = vec(head['origin']), vec(head['size'])
    W, H = int(size[0]), int(size[1])
    data = np.zeros((H, W, 3), dtype=np.uint8)
    have = np.zeros((H, W), dtype=bool)
    grid = np.zeros((H, W), dtype=np.uint16)
    layers = {k: np.zeros((H, W), dtype=bool) for k in FEATURES}
    placed = 0
    for m in re.finditer(r'<templateinstance ([^>]*?)(/>|>(.*?)</templateinstance>)', cl, re.S):
        a = attrs(m.group(1))
        ref = a['ref']
        p = vec(a.get('pos', '0 0 0'))
        bx, bz, deg = p[0], p[2], float(a.get('rot', 0))
        x = templates.get(ref)
        if x is None:
            continue
        items = template_items(x, set(re.findall(r'activelayer id="([^"]*)"', m.group(3) or '')))
        stamp_features(layers, origin, tiles, items, bx, bz, deg)
        o = tex.get(ref)
        if o is not None:
            t = attrs(re.match(r'<template ([^>]*)>', x).group(1))
            lo, hi = vec(t['editorBoundsMin']), vec(t['editorBoundsMax'])
            im = np.array(o.read().image.convert('RGB'))
            # the texture covers the template's editor bounds, north up; the zone turns it by rot
            im = np.rot90(im, int(round(deg / 90)) % 4)
            cx, cz = rotate((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, deg)
            h, w = im.shape[:2]
            c0 = int(round(bx + cx - origin[0] - w / 2))
            r0 = int(round(H - (bz + cz - origin[1]) - h / 2))
            rs, cs = slice(max(r0, 0), min(r0 + h, H)), slice(max(c0, 0), min(c0 + w, W))
            sub = im[rs.start - r0 : rs.stop - r0, cs.start - c0 : cs.stop - c0]
            filled = sub.astype(int).sum(2) >= 30  # black = a hole left for another piece
            data[rs, cs][filled] = sub[filled]
            have[rs, cs] |= filled
            placed += 1
        else:
            stamp_collision(grid, origin, tiles, items, bx, bz, deg)
    if not placed:
        return None
    # holes: drawn from the collision of the pieces with no texture, as the same codes (north up: flip rows)
    g = grid[::-1]
    wall, rock = ((g >> WALL_BIT) & 1) == 1, ((g >> ROCK_BIT) & 1) == 1
    hole = np.zeros_like(data)
    hole[..., 0] = 0
    # height: the nearest textured square's (outside the zone stays outside, the inside stays ground)
    near = distance_transform_edt(~have, return_distances=False, return_indices=True)
    hole[..., 1] = data[..., 1][near[0], near[1]]
    hole[..., 2] = np.where(wall, WALL_EDGE, np.where(rock, 32, FLAT))  # rocks drawn as an edge
    data[~have] = hole[~have]
    img = colorize(data[..., 0], data[..., 1], data[..., 2], layers['road'][::-1], biome)
    # past the minimap's bounds (what the game's own map shows): the mountains around the zone
    if 'minimapBoundsMin' in head:
        lo, hi = vec(head['minimapBoundsMin']), vec(head['minimapBoundsMax'])
        x = origin[0] + np.arange(W) + 0.5
        z = origin[1] + (H - np.arange(H)) - 0.5
        inside = ((x >= lo[0]) & (x <= hi[0]))[None, :] & ((z >= lo[1]) & (z <= hi[1]))[:, None]
        img[~inside] = OUTSIDE_C
    out = Image.fromarray(img.astype(np.uint8)).quantize(colors=32, method=Image.Quantize.MEDIANCUT)
    return out, [origin[0], origin[1], size[0], size[1]]


def main():
    wanted = set(sys.argv[1:])
    files = sorted(f for f in os.listdir(os.path.join(GD, 'cluster')) if f.endswith('.cluster.bin'))
    files = [f for f in files if f.split('_')[0] in wanted] if wanted else files
    print(f'{len(files)} zonas', flush=True)
    tex, tiles, templates = textures(), Tiles(), Templates()
    os.makedirs(OUT, exist_ok=True)
    index_file = os.path.join(ROOT, 'minimaps.json')
    index = json.load(open(index_file)) if os.path.exists(index_file) else {}
    for f in files:
        cid = f.split('_')[0]
        try:
            parts = f.split('_')
            r = zone(os.path.join(GD, 'cluster', f), tex, tiles, templates, parts[2] if len(parts) > 2 else None)
        except Exception as e:  # one broken zone does not stop the rest
            print('ERRO', cid, e, flush=True)
            continue
        if r is None:
            print('sem textura', cid, flush=True)
            continue
        im, bounds = r
        im.save(os.path.join(OUT, cid + '.png'), optimize=True)
        index[cid] = bounds
        print('ok', cid, flush=True)
    json.dump(dict(sorted(index.items())), open(index_file, 'w'), indent=0)


if __name__ == '__main__':
    main()
