#!/usr/bin/env python3
"""
Procedural 3D models for Backyard Golf, written as binary glTF (.glb).

    python3 make-models.py          -> pine.glb liveoak.glb magnolia.glb palm.glb azalea.glb grandstand.glb

Every model is built in a unit frame that matches the game's tree records (see course.js / scene.js):
  trees    base at y=0, top at y=1, crown radius ~1 in x/z; instanced with scale (r, h, r)
  azalea   mound of radius 1, height 1
  stand    width 1 (x), depth 1 (z: -0.5 = front row by the green, +0.5 = back), top seat row at y=1

Each model has named meshes: "trunk" (bark, vertex colours), "foliage" (grey-scale vertex colours, tinted
per instance by the course palette) and optional "bloom" (flowers) or "frame"/"seats" (grandstand).
Only numpy is needed.
"""
import json, math, struct, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
TEX = importlib.import_module("make-textures")

RNG = np.random.default_rng(7)


# ---------------------------------------------------------------- primitives
def icosphere(sub=1):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = [np.array(p, float) / np.linalg.norm(p) for p in v]
    for _ in range(sub):
        mid = {}
        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                p = v[a] + v[b]; v.append(p / np.linalg.norm(p)); mid[k] = len(v) - 1
            return mid[k]
        nf = []
        for a, b, c in f:
            ab, bc, ca = m(a, b), m(b, c), m(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    return np.array(v), np.array(f, dtype=np.int64)


def lump(sub, amt, seed):
    """Icosphere with vertices pushed in/out: reads as a clump of leaves."""
    v, f = icosphere(sub)
    r = np.random.default_rng(seed)
    k = 1 + (r.random(len(v)) - 0.5) * amt
    return v * k[:, None], f


def tube(path, radii, seg=7, cap=True):
    """Tapered tube along a polyline (trunks, limbs). path: (n,3), radii: (n,)"""
    path = np.asarray(path, float); n = len(path)
    verts, faces = [], []
    up = np.array([0, 0, 1.0])
    for i in range(n):
        d = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]; d /= np.linalg.norm(d) + 1e-9
        a = np.cross(d, up if abs(d[2]) < 0.9 else np.array([1.0, 0, 0])); a /= np.linalg.norm(a)
        b = np.cross(d, a)
        for k in range(seg):
            th = 2 * math.pi * k / seg
            verts.append(path[i] + radii[i] * (math.cos(th) * a + math.sin(th) * b))
    for i in range(n - 1):
        for k in range(seg):
            a0, a1 = i * seg + k, i * seg + (k + 1) % seg
            b0, b1 = a0 + seg, a1 + seg
            faces += [(a0, b0, a1), (a1, b0, b1)]
    if cap:
        c = len(verts); verts.append(path[-1])
        for k in range(seg):
            faces.append(((n - 1) * seg + k, c, (n - 1) * seg + (k + 1) % seg))
    return np.array(verts), np.array(faces, dtype=np.int64)


class Part:
    """Accumulates triangles with per-vertex colours (and UVs / custom normals for textured leaf cards)."""
    def __init__(self, tex=None, center=None):
        self.v, self.f, self.c, self.uv = [], [], [], []
        self.n = 0
        self.tex = tex              # texture name (alpha-tested leaf cards)
        self.center = center        # crown centre: normals point out of it (soft, volumetric foliage light)

    def add(self, v, f, col, uv=None):
        v = np.asarray(v, float)
        col = np.broadcast_to(np.asarray(col, float), (len(v), 3)) if np.ndim(col) == 1 else np.asarray(col, float)
        self.v.append(v); self.f.append(np.asarray(f) + self.n); self.c.append(col); self.n += len(v)
        self.uv.append(np.asarray(uv, float) if uv is not None else np.full((len(v), 2), 0.5))

    def arrays(self):
        V = np.concatenate(self.v).astype(np.float32); F = np.concatenate(self.f).astype(np.uint32); C = np.clip(np.concatenate(self.c), 0, 1).astype(np.float32)
        N = np.zeros_like(V)
        tri = V[F]; fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        for k in range(3): np.add.at(N, F[:, k], fn)
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
        if self.center is not None:
            o = V - np.asarray(self.center, np.float32); o[:, 1] *= 0.6; o += np.array([0, 0.35, 0], np.float32) * np.linalg.norm(o, axis=1, keepdims=True)
            N = o / (np.linalg.norm(o, axis=1, keepdims=True) + 1e-12)
        UV = np.concatenate(self.uv).astype(np.float32)
        return V, N.astype(np.float32), C, F, UV


def cards(part, c, size, rng, n=3, tilt=0.5, stretch=(1, 1), col=None, droop=0.0):
    """n crossed, randomly tilted textured quads round point c (a leaf / needle cluster)."""
    base = rng.random() * math.pi
    for k in range(n):
        a = base + k * math.pi / n
        tx, tz = (rng.random() - 0.5) * tilt, (rng.random() - 0.5) * tilt
        w, h = size * stretch[0] / 2, size * stretch[1] / 2
        q = np.array([[-w, h, 0], [w, h, 0], [w, -h, 0], [-w, -h, 0]], float)
        q[:, 1] -= droop * np.abs(q[:, 0]) / max(w, 1e-6) * h
        q = xf(q, rot_x=tx, rot_z=tz, rot_y=a, t=c)
        uv = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float)
        f = np.array([(0, 2, 1), (0, 3, 2)])
        g = col if col is not None else np.full(3, 0.82 + rng.random() * 0.18)
        part.add(q, f, g, uv)


def xf(v, s=(1, 1, 1), rot_y=0.0, rot_x=0.0, rot_z=0.0, t=(0, 0, 0)):
    v = np.asarray(v, float) * np.asarray(s, float)
    cx, sx = math.cos(rot_x), math.sin(rot_x)
    v = v @ np.array([[1, 0, 0], [0, cx, sx], [0, -sx, cx]])
    cz, sz = math.cos(rot_z), math.sin(rot_z)
    v = v @ np.array([[cz, sz, 0], [-sz, cz, 0], [0, 0, 1]])
    cy, sy = math.cos(rot_y), math.sin(rot_y)
    v = v @ np.array([[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]])
    return v + np.asarray(t, float)


def shade(v, center, lo, hi, base=(1, 1, 1), ao=0.45):
    """Grey-scale foliage shading: darker low down and inside the crown (fake AO)."""
    y = (v[:, 1] - lo) / max(1e-6, hi - lo)
    out = np.linalg.norm((v - center)[:, [0, 2]], axis=1)
    k = (1 - ao) + ao * np.clip(0.55 * y + 0.45 * np.clip(out / (np.max(out) + 1e-6), 0, 1), 0, 1)
    k *= 0.92 + RNG.random(len(v)) * 0.12
    return np.clip(np.asarray(base)[None, :] * k[:, None], 0, 1)


def bark(v, col=(0.36, 0.27, 0.19)):
    k = 0.78 + RNG.random(len(v)) * 0.3 + 0.12 * np.sin(v[:, 1] * 37)
    return np.clip(np.asarray(col)[None, :] * k[:, None], 0, 1)


def to_yup(path_xzy):
    """Helper: author paths as (x, z, y) with y up -> glTF (x, y, z)."""
    p = np.asarray(path_xzy, float)
    return p[:, [0, 2, 1]]


# ---------------------------------------------------------------- models
def pine():
    """Tall pine: straight trunk, short broken limbs, needle tufts (textured cards) in the top ~55%."""
    trunk, fol = Part(), Part("needles", center=(0, 0.74, 0))
    H = 1.0
    ys = np.linspace(0, H * 0.97, 9)
    path = np.stack([np.sin(ys * 5) * 0.015, ys, np.cos(ys * 4) * 0.012], 1)
    v, f = tube(path, np.linspace(0.055, 0.012, 9), seg=8); trunk.add(v, f, bark(v, (0.40, 0.29, 0.20)))
    rng = np.random.default_rng(11)
    whorls = 7
    for w in range(whorls):
        y = 0.46 + 0.52 * w / (whorls - 1)
        spread = 0.95 * (1 - (w / whorls) ** 1.4) + 0.12
        nb = 4 if w < whorls - 2 else 3
        for b in range(nb):
            a = 2 * math.pi * (b + rng.random() * 0.6) / nb + w * 0.9
            L = spread * (0.65 + rng.random() * 0.35)
            end = np.array([math.cos(a) * L, y - 0.05 * L, math.sin(a) * L])
            mid = np.array([math.cos(a) * L * 0.5, y + 0.02, math.sin(a) * L * 0.5])
            lv, lf = tube(np.stack([[0, y - 0.01, 0], mid, end]), np.array([0.012, 0.007, 0.003]), seg=4, cap=False)
            trunk.add(lv, lf, bark(lv, (0.33, 0.25, 0.18)))
            # needle clumps along the limb (bigger towards the tip, drooping)
            for t in (0.5, 0.8, 1.0):
                c = np.array([math.cos(a) * L * t, y - 0.04 * L * t, math.sin(a) * L * t])
                s = 0.34 + 0.22 * t * spread
                cards(fol, c, s, rng, n=3, tilt=0.5, stretch=(1, 0.8 / 4.6), col=np.full(3, 0.62 + 0.38 * ((y - 0.4) / 0.6) * (0.8 + 0.2 * rng.random())))
    for k in range(4):   # leader
        cards(fol, np.array([0, 0.93 + 0.02 * k, 0]), 0.26, rng, n=2, tilt=0.3, stretch=(0.8, 1 / 4.6))
    return {"trunk": trunk, "foliage": fol}


def liveoak():
    """Southern live oak: thick short trunk splitting into wide, low, spreading limbs; broad flat-topped crown."""
    trunk, fol, core = Part(), Part("leaves", center=(0, 0.7, 0)), Part()
    rng = np.random.default_rng(23)
    v, f = tube(np.array([[0, 0, 0], [0.01, 0.2, 0], [0.02, 0.38, 0.01]]), np.array([0.11, 0.09, 0.08]), seg=10); trunk.add(v, f, bark(v, (0.33, 0.28, 0.23)))
    limbs = 6
    tips = []
    for k in range(limbs):
        a = 2 * math.pi * k / limbs + rng.random() * 0.5
        L = 0.75 + rng.random() * 0.3
        p0 = np.array([0.02, 0.36, 0.01])
        p1 = p0 + np.array([math.cos(a) * L * 0.35, 0.16, math.sin(a) * L * 0.35])
        p2 = p0 + np.array([math.cos(a) * L * 0.7, 0.2 + rng.random() * 0.08, math.sin(a) * L * 0.7])
        p3 = p0 + np.array([math.cos(a) * L, 0.3 + rng.random() * 0.1, math.sin(a) * L])
        lv, lf = tube(np.stack([p0, p1, p2, p3]), np.array([0.06, 0.045, 0.03, 0.015]), seg=6)
        trunk.add(lv, lf, bark(lv, (0.31, 0.27, 0.22)))
        tips += [p1, p2, p3]
    # leaf clumps: over every limb point plus a filled canopy
    pts = list(tips)
    for _ in range(12):
        a = rng.random() * 6.283; r = math.sqrt(rng.random()) * 0.85
        pts.append(np.array([math.cos(a) * r, 0.78 + rng.random() * 0.14 - r * 0.12, math.sin(a) * r]))
    for p in pts:
        s = 0.2 + rng.random() * 0.1
        cv, cf = lump(0, 0.5, int(rng.integers(1e6)))
        cv = xf(cv, (s * 0.9, s * 0.9 / 2.8, s * 0.9), rot_y=rng.random() * 6, t=p + np.array([0, 0.06, 0]))
        cv[:, 1] = np.clip(cv[:, 1], 0.5, 1.0)
        core.add(cv, cf, shade(cv, np.array([0, 0.75, 0]), 0.5, 1.0, ao=0.5) * 0.62)
        for q in range(3):
            c = p + np.array([(rng.random() - 0.5) * 0.3, 0.06 + rng.random() * 0.08, (rng.random() - 0.5) * 0.3])
            c[1] = min(c[1], 0.95)
            cards(fol, c, 0.46 + rng.random() * 0.16, rng, n=3, tilt=0.6, stretch=(1, 1 / 2.8), col=np.full(3, 0.66 + 0.34 * np.clip((c[1] - 0.5) / 0.45, 0, 1)))
    return {"trunk": trunk, "foliage": fol, "core": core}


def magnolia():
    """Southern magnolia: low-branched, dense dark pyramidal dome with big white flowers."""
    trunk, fol, bloom, core = Part(), Part("magleaf", center=(0, 0.55, 0)), Part(), Part()
    rng = np.random.default_rng(31)
    v, f = tube(np.array([[0, 0, 0], [0, 0.3, 0], [0.01, 0.6, 0]]), np.array([0.06, 0.05, 0.03]), seg=8); trunk.add(v, f, bark(v, (0.42, 0.37, 0.31)))
    layers = 6
    for l in range(layers):
        y = 0.22 + 0.72 * l / (layers - 1)
        R = 0.98 * (1 - ((y - 0.22) / 0.78) ** 1.6) + 0.12
        n = max(4, int(9 * R))
        for k in range(n):
            a = 2 * math.pi * (k + rng.random() * 0.5) / n + l
            r = R * (0.62 + rng.random() * 0.3)
            p = np.array([math.cos(a) * r, y, math.sin(a) * r])
            s = 0.22 + rng.random() * 0.08
            cv, cf = lump(0, 0.35, int(rng.integers(1e6)))
            cv = xf(cv, (s * 0.7, s * 0.7 / 2, s * 0.7), rot_y=rng.random() * 6, t=p)
            core.add(cv, cf, shade(cv, np.array([0, 0.6, 0]), 0.2, 1.0, ao=0.4) * 0.8)
            cards(fol, p + np.array([math.cos(a), 0.1, math.sin(a)]) * s * 0.4, s * 2.3, rng, n=3, tilt=0.6, stretch=(1, 1 / 2), col=np.full(3, 0.7 + 0.3 * (l / (layers - 1))))
            if rng.random() < 0.45:   # flower on the outside of the clump
                d = np.array([math.cos(a), 0.4, math.sin(a)]); d /= np.linalg.norm(d)
                bv, bf = icosphere(0)
                bv = xf(bv, (0.05, 0.05 / 2, 0.05), t=p + d * s * 0.9)
                bloom.add(bv, bf, (0.98, 0.97, 0.92))
    return {"trunk": trunk, "foliage": fol, "core": core, "bloom": bloom}


def palm():
    """Sabal / coconut palm: slender curving ringed trunk, a crown of arching pinnate fronds."""
    trunk, fol = Part(), Part("frond")
    rng = np.random.default_rng(41)
    n = 14
    ys = np.linspace(0, 0.88, n)
    path = np.stack([0.06 * ys ** 2 / 0.77, ys, np.zeros(n)], 1)
    rad = np.linspace(0.045, 0.03, n) * (1 + 0.12 * (np.arange(n) % 2))
    v, f = tube(path, rad, seg=8); trunk.add(v, f, bark(v, (0.52, 0.45, 0.36)))
    top = path[-1]
    # boot / crownshaft
    cv, cf = lump(1, 0.3, 3); cv = xf(cv, (0.07, 0.06, 0.07), t=top + np.array([0, 0.02, 0])); trunk.add(cv, cf, bark(cv, (0.45, 0.40, 0.28)))
    fronds = 13
    for k in range(fronds):
        a = 2 * math.pi * k / fronds + rng.random() * 0.3
        droop = 0.25 + rng.random() * 0.55 + (0.3 if k % 3 == 0 else 0)
        L = 0.78 + rng.random() * 0.2
        seg = 9
        ts = np.linspace(0, 1, seg)
        # rachis: rises then arches down
        rx = np.cos(a) * L * ts; rz = np.sin(a) * L * ts
        ry = top[1] + 0.12 * ts - droop * ts ** 2 * 0.45
        rach = np.stack([top[0] + rx, ry, top[2] + rz], 1)
        side = np.array([-math.sin(a), 0, math.cos(a)])
        verts, faces, uvs = [], [], []
        for i, t in enumerate(ts):
            w = 0.24
            dn = np.array([0, -0.06, 0])
            verts += [rach[i] + side * w + dn, rach[i], rach[i] - side * w + dn]
            uvs += [[0, t], [0.5, t], [1, t]]
        for i in range(seg - 1):
            for j in range(2):
                a0 = i * 3 + j; faces += [(a0, a0 + 3, a0 + 1), (a0 + 1, a0 + 3, a0 + 4)]
        verts = np.array(verts); faces = np.array(faces)
        # double-sided: add the reverse winding
        faces2 = np.concatenate([faces, faces[:, ::-1]])
        col = shade(verts, top, top[1] - 0.4, top[1] + 0.12, ao=0.35)
        fol.add(verts, faces2, col, np.array(uvs))
    return {"trunk": trunk, "foliage": fol}


def azalea():
    """Azalea bush: a low mound of small leafy clumps, smothered in flower clusters (tinted per instance)."""
    fol, bloom, core = Part("leaves", center=(0, 0.25, 0)), Part(), Part()
    rng = np.random.default_rng(53)
    for _ in range(14):
        a = rng.random() * 6.283; r = math.sqrt(rng.random()) * 0.72
        y = 0.25 + 0.55 * math.sqrt(max(0, 1 - (r / 0.9) ** 2)) * (0.6 + rng.random() * 0.4)
        s = 0.28 + rng.random() * 0.12
        cv, cf = lump(1, 0.45, int(rng.integers(1e6)))
        cv = xf(cv, (s, s * 0.75, s), rot_y=rng.random() * 6, t=(math.cos(a) * r, y, math.sin(a) * r))
        cv[:, 1] = np.maximum(cv[:, 1], 0.0)
        core.add(cv, cf, shade(cv, np.array([0, 0.3, 0]), 0, 1, ao=0.5) * 0.7)
        cards(fol, np.array([math.cos(a) * r, y + 0.05, math.sin(a) * r]), 0.55, rng, n=3, tilt=0.8, stretch=(1, 1.2))
    for _ in range(46):
        a = rng.random() * 6.283; e = rng.random() * 1.25
        r = 0.88 * math.cos(e); y = 0.18 + 0.82 * math.sin(e)
        bv, bf = icosphere(0)
        s = 0.07 + rng.random() * 0.04
        bv = xf(bv, (s, s * 0.7, s), t=(math.cos(a) * r, y, math.sin(a) * r))
        bloom.add(bv, bf, np.full(3, 0.85 + rng.random() * 0.15))
    return {"foliage": fol, "core": core, "bloom": bloom}


def box(x0, x1, y0, y1, z0, z1):
    v = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], float)
    f = np.array([(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7), (0, 1, 5), (0, 5, 4), (3, 7, 6), (3, 6, 2), (0, 4, 7), (0, 7, 3), (1, 2, 6), (1, 6, 5)])
    # unshared vertices so faces stay flat-shaded
    vv = v[f.reshape(-1)]; ff = np.arange(len(vv)).reshape(-1, 3)
    return vv, ff


def grandstand():
    """Tournament grandstand: steel scaffold, 6 rows of green bench seating stepping up away from the green,
    a back wall with sponsor boarding, side rails and a small roof canopy over the back rows."""
    frame, seats, wall = Part(), Part(), Part()
    rows = 6
    for k in range(rows):
        z0 = -0.5 + k / rows; z1 = z0 + 1 / rows
        y1 = (k + 1) / rows
        v, f = box(-0.5, 0.5, y1 - 0.035, y1, z0, z1); seats.add(v, f, (0.18, 0.40, 0.24) if k % 2 else (0.22, 0.47, 0.29))       # tread
        v, f = box(-0.5, 0.5, y1 - 1 / rows, y1 - 0.035, z0, z0 + 0.012); seats.add(v, f, (0.12, 0.28, 0.17))               # riser
        # bench along the row
        v, f = box(-0.49, 0.49, y1, y1 + 0.05, z0 + 0.25 / rows, z0 + 0.55 / rows); seats.add(v, f, (0.85, 0.85, 0.83))
    # scaffold: columns and braces under the treads
    for x in np.linspace(-0.5, 0.5, 9):
        for k in range(rows):
            z = -0.5 + (k + 1) / rows - 0.01; y = (k + 1) / rows - 0.035
            v, f = box(x - 0.006, x + 0.006, 0, y, z - 0.006, z + 0.006); frame.add(v, f, (0.55, 0.57, 0.6))
        # diagonal brace (thin box rotated)
        bv, bf = box(-0.004, 0.004, 0, 1.15, -0.004, 0.004)
        bv = xf(bv, rot_x=-0.72, t=(x, 0, -0.45)); frame.add(bv, bf, (0.5, 0.52, 0.55))
    # back wall + sponsor boards, side walls, rails
    v, f = box(-0.5, 0.5, 0, 1.45, 0.5, 0.52); wall.add(v, f, (0.16, 0.30, 0.20))
    for i in range(5):
        x0 = -0.48 + i * 0.196
        v, f = box(x0, x0 + 0.18, 1.08, 1.32, 0.49, 0.5); wall.add(v, f, (0.95, 0.95, 0.93) if i % 2 else (0.10, 0.22, 0.45))
    for sx in (-0.5, 0.5):
        prof = []
        v, f = box(sx - 0.008, sx + 0.008, 0, 1.0, 0.48, 0.5); wall.add(v, f, (0.16, 0.30, 0.20))
        for k in range(rows):
            z0 = -0.5 + k / rows; z1 = z0 + 1 / rows; y1 = (k + 1) / rows
            v, f = box(sx - 0.006, sx + 0.006, 0, y1, z0, z1); wall.add(v, f, (0.15, 0.32, 0.21))
            v, f = box(sx - 0.004, sx + 0.004, y1 + 0.18, y1 + 0.2, z0, z1); frame.add(v, f, (0.8, 0.8, 0.8))
    # roof canopy over the back two rows
    v, f = box(-0.52, 0.52, 1.55, 1.58, 0.05, 0.56); wall.add(v, f, (0.92, 0.92, 0.9))
    for x in (-0.5, 0, 0.5):
        v, f = box(x - 0.006, x + 0.006, 1.0, 1.56, 0.5, 0.512); frame.add(v, f, (0.55, 0.57, 0.6))
    return {"frame": frame, "seats": seats, "wall": wall}


# ---------------------------------------------------------------- GLB writer
def write_glb(path, parts):
    bin_ = bytearray(); views, accs, meshes, nodes = [], [], [], []

    def add_view(data, target):
        while len(bin_) % 4: bin_.append(0)
        off = len(bin_); bin_.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1

    images, textures, materials = [], [], [{"name": "vc", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 1}, "doubleSided": True}]
    for name, part in parts.items():
        if not part.v: continue
        V, N, C, F, UV = part.arrays()
        mat = 0
        if part.tex:
            png = TEX.png(getattr(TEX, {"needles": "needles", "leaves": "leaves", "magleaf": "leaves", "frond": "frond"}[part.tex])(*((5, True, True) if part.tex == "magleaf" else ())))
            while len(bin_) % 4: bin_.append(0)
            off = len(bin_); bin_.extend(png); views.append({"buffer": 0, "byteOffset": off, "byteLength": len(png)})
            images.append({"bufferView": len(views) - 1, "mimeType": "image/png", "name": part.tex})
            textures.append({"source": len(images) - 1, "sampler": 0})
            materials.append({"name": part.tex, "pbrMetallicRoughness": {"baseColorTexture": {"index": len(textures) - 1}, "metallicFactor": 0, "roughnessFactor": 1},
                              "alphaMode": "MASK", "alphaCutoff": 0.5, "doubleSided": True})
            mat = len(materials) - 1
        idx_t = 5123 if len(V) < 65536 else 5125
        I = F.astype(np.uint16 if idx_t == 5123 else np.uint32).reshape(-1)
        a = {}
        attrs = [("POSITION", V, "VEC3"), ("NORMAL", N, "VEC3"), ("COLOR_0", C, "VEC3")] + ([("TEXCOORD_0", UV, "VEC2")] if part.tex else [])
        for key, arr, typ in attrs:
            bv = add_view(arr.tobytes(), 34962)
            acc = {"bufferView": bv, "componentType": 5126, "count": len(arr), "type": typ}
            if key == "POSITION": acc["min"] = arr.min(0).tolist(); acc["max"] = arr.max(0).tolist()
            accs.append(acc); a[key] = len(accs) - 1
        bv = add_view(I.tobytes(), 34963)
        accs.append({"bufferView": bv, "componentType": idx_t, "count": len(I), "type": "SCALAR"})
        meshes.append({"name": name, "primitives": [{"attributes": a, "indices": len(accs) - 1, "material": mat}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1})
    gltf = {"asset": {"version": "2.0", "generator": "Backyard Golf make-models.py"}, "scene": 0,
            "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
            "materials": materials,
            "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(bin_)}]}
    if images:
        gltf["images"] = images; gltf["textures"] = textures
        gltf["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    js = json.dumps(gltf, separators=(",", ":")).encode()
    while len(js) % 4: js += b" "
    while len(bin_) % 4: bin_.append(0)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(bin_), 0x004E4942) + bytes(bin_)
    open(path, "wb").write(out)
    tris = sum(len(np.concatenate(p.f)) for p in parts.values() if p.v)
    print(f"{path}: {len(out) / 1024:.0f} KB, {tris} triangles")


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    for name, fn in (("pine", pine), ("liveoak", liveoak), ("magnolia", magnolia), ("palm", palm), ("azalea", azalea), ("grandstand", grandstand)):
        write_glb(f"{out}/{name}.glb", fn())
