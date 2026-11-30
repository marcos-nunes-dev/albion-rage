"""Minimaps: a top-down image of each zone, drawn under the report's maps.

Reads the installed game (no download): each zone's cluster file places level templates (rotated,
moved); each template has a 930x930-style terrain texture at 1 px = 1 m in resources.assets. Pieces
without a texture (exits, roads) are drawn from their collision tiles instead. Output, committed:
names/minimaps/<cluster>.png (north up, row 0 = the zone's max y) and names/minimaps.json
({cluster: [originX, originY, width, height]} in world meters).

  pip install pycryptodome UnityPy numpy pillow
  python scripts/minimaps.py [cluster ids...]      # default: every open-world zone (WRL)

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
from PIL import Image

GAME = os.environ.get('ALBION_DATA', os.path.expandvars(r'%LOCALAPPDATA%\AlbionOnline\game\Albion-Online_Data'))
GD = os.path.join(GAME, 'StreamingAssets', 'GameData')
ROOT = os.path.join(os.path.dirname(__file__), '..', 'names')
OUT = os.path.join(ROOT, 'minimaps')

# The site's dark theme: ground, cliffs and edges, rocks, buildings, outside the zone.
GROUND = np.array([34, 38, 46])
EDGE = np.array([150, 170, 200])
ROCK = np.array([110, 125, 150])
BUILDING = np.array([200, 170, 110])
VOID = np.array([14, 16, 20])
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


def stamp_collision(grid, origin, tiles, items, bx, bz, bdeg):
    """Draws the collision of a template's tiles (moved by bx, bz and turned by bdeg) into grid."""
    h, w = grid.shape

    def tile(name, wx, wz, deg):
        t = tiles.tiles.get(name)
        if not t or 'collision' not in t:
            return
        tw, th = int(float(t['width'])), int(float(t['height']))
        cm = tiles.mask(int(t['collision']))
        if cm is None or len(cm) < tw * th:
            return
        ox, oz = vec(t.get('offset', '0 0'))
        js, is_ = np.nonzero(cm[: tw * th].reshape(th, tw))
        if not len(js):
            return
        lx, lz = ox + is_ + 0.5, oz + js + 0.5
        r = math.radians(deg)
        c, s = math.cos(r), math.sin(r)
        X = np.floor(wx + lx * c + lz * s - origin[0]).astype(int)
        Z = np.floor(wz - lx * s + lz * c - origin[1]).astype(int)
        ok = (X >= 0) & (X < w) & (Z >= 0) & (Z < h)
        np.bitwise_or.at(grid, (Z[ok], X[ok]), cm[: tw * th].reshape(th, tw)[js, is_][ok])

    for kind, a in items:
        px, _, pz = (vec(a['pos']) + [0, 0])[:3] if 'pos' in a else (0, 0, 0)
        rx, rz = rotate(px, pz, bdeg)
        wx, wz, deg = bx + rx, bz + rz, bdeg + yaw(a)
        if kind == 'compoundtile':
            for sub in tiles.comp.get(a['name'], []):
                sx, _, sz = (vec(sub['pos']) + [0, 0])[:3] if 'pos' in sub else (0, 0, 0)
                qx, qz = rotate(sx, sz, deg)
                tile(sub['name'], wx + qx, wz + qz, deg + yaw(sub))
        else:
            tile(a['name'], wx, wz, deg)


def template_items(x, active):
    """Tiles of a template, keeping only the layers the zone turns on (inside layer groups)."""
    x = re.sub(r'<criticalscenemembers>.*?</criticalscenemembers>', '', x, flags=re.S)
    if '<layergroup' in x:
        x = re.sub(r'<layer id="([^"]*)"[^>]*>.*?</layer>', lambda m: m.group(0) if m.group(1) in active else '', x, flags=re.S)
    return [(m.group(1), attrs(m.group(2))) for m in re.finditer(r'<(tile|compoundtile) ([^>]*?)/?>', x)]


def recolor(rgb):
    """The terrain texture's data colors to the site's palette (blue = edges, red = buildings)."""
    a = rgb.astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    edge = np.clip((b - g * 0.4) / 180, 0, 1)[..., None]
    building = np.clip((r - 40) / 120, 0, 1)[..., None]
    out = GROUND * (1 - edge) + EDGE * edge
    return out * (1 - building) + BUILDING * building


def zone(cluster_file, tex, tiles, templates):
    cl = decrypt(cluster_file)
    head = attrs(re.match(r'<cluster ([^>]*)>', cl).group(1))
    origin, size = vec(head['origin']), vec(head['size'])
    W, H = int(size[0]), int(size[1])
    img = np.zeros((H, W, 3))
    have = np.zeros((H, W), dtype=bool)
    grid = np.zeros((H, W), dtype=np.uint16)
    placed = 0
    for m in re.finditer(r'<templateinstance ([^>]*?)(/>|>(.*?)</templateinstance>)', cl, re.S):
        a = attrs(m.group(1))
        ref = a['ref']
        p = vec(a.get('pos', '0 0 0'))
        bx, bz, deg = p[0], p[2], float(a.get('rot', 0))
        x = templates.get(ref)
        if x is None:
            continue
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
            filled = sub.sum(2) >= 30  # black = a hole left for another piece
            img[rs, cs][filled] = recolor(sub)[filled]
            have[rs, cs] |= filled
            placed += 1
        else:
            active = set(re.findall(r'activelayer id="([^"]*)"', m.group(3) or ''))
            stamp_collision(grid, origin, tiles, template_items(x, active), bx, bz, deg)
    if not placed:
        return None
    # holes: drawn from the collision of the pieces with no texture (north up: flip rows)
    g = grid[::-1]
    fill = np.zeros_like(img) + GROUND
    fill[((g >> ROCK_BIT) & 1) == 1] = ROCK
    fill[((g >> WALL_BIT) & 1) == 1] = EDGE
    img[~have] = fill[~have]
    out = Image.fromarray(img.astype(np.uint8)).quantize(colors=32, method=Image.Quantize.MEDIANCUT)
    return out, [origin[0], origin[1], size[0], size[1]]


def main():
    wanted = set(sys.argv[1:])
    files = sorted(f for f in os.listdir(os.path.join(GD, 'cluster')) if f.endswith('.cluster.bin'))
    files = [f for f in files if f.split('_')[0] in wanted] if wanted else [f for f in files if '_WRL_' in f]
    print(f'{len(files)} zonas', flush=True)
    tex, tiles, templates = textures(), Tiles(), Templates()
    os.makedirs(OUT, exist_ok=True)
    index_file = os.path.join(ROOT, 'minimaps.json')
    index = json.load(open(index_file)) if os.path.exists(index_file) else {}
    for f in files:
        cid = f.split('_')[0]
        try:
            r = zone(os.path.join(GD, 'cluster', f), tex, tiles, templates)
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
