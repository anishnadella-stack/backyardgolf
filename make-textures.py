#!/usr/bin/env python3
"""Leaf / needle / frond textures (RGBA PNG, alpha-tested) for make-models.py. Needs Pillow."""
import math, random, io
from PIL import Image, ImageDraw, ImageFilter

S = 256


def canvas():
    return Image.new("RGBA", (S, S), (0, 0, 0, 0))


def col(base, j=18):
    return tuple(max(0, min(255, c + random.randint(-j, j))) for c in base) + (255,)


def needles(seed=1):
    """Pine needle tuft: a twig with long needles fanning out, seen from the side."""
    random.seed(seed); im = canvas(); d = ImageDraw.Draw(im)
    for tw in range(5):
        x0, y0 = S * (0.2 + tw * 0.15), S * 0.95
        ang = -math.pi / 2 + (tw - 2) * 0.28
        L = S * (0.55 + random.random() * 0.25)
        x1, y1 = x0 + math.cos(ang) * L, y0 + math.sin(ang) * L
        d.line([x0, y0, x1, y1], fill=(92, 70, 48, 255), width=3)
        for k in range(110):
            t = random.random(); px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            a = ang + random.choice([-1, 1]) * (0.5 + random.random() * 0.7)
            nl = S * (0.1 + random.random() * 0.12)
            d.line([px, py, px + math.cos(a) * nl, py + math.sin(a) * nl], fill=col((205, 232, 170), 24), width=3)
    return im


def leaves(seed=2, big=False, gloss=False):
    """A cluster of broad leaves (oak / magnolia / azalea)."""
    random.seed(seed); im = canvas(); d = ImageDraw.Draw(im)
    n = 34 if big else 70
    for k in range(n):
        r = math.sqrt(random.random()) * S * 0.38; a = random.random() * 6.283
        cx, cy = S / 2 + math.cos(a) * r, S / 2 + math.sin(a) * r
        L = S * (0.16 if big else 0.085) * (0.8 + random.random() * 0.4); W = L * (0.42 if big else 0.55)
        th = random.random() * 6.283
        pts = []
        for i in range(14):
            u = i / 13 * 2 * math.pi
            x, y = math.cos(u) * L, math.sin(u) * W * (1 - 0.3 * math.cos(u))
            pts.append((cx + x * math.cos(th) - y * math.sin(th), cy + x * math.sin(th) + y * math.cos(th)))
        shade = (0.82 + 0.18 * (1 - r / (S * 0.4)))
        base = (170, 205, 150) if gloss else (210, 235, 180)
        c = col(tuple(int(v * shade) for v in base), 22)
        d.polygon(pts, fill=c)
        if gloss:   # glossy highlight + midrib
            d.line([pts[0], pts[7]], fill=(225, 240, 210, 255), width=1)
    return im.filter(ImageFilter.SMOOTH)


def frond(seed=3):
    """Palm frond: rachis down the middle (v), leaflets angled out both sides (u)."""
    random.seed(seed); im = canvas(); d = ImageDraw.Draw(im)
    d.line([S / 2, 0, S / 2, S], fill=(150, 140, 90, 255), width=4)
    for k in range(40):
        y = 4 + k * (S - 8) / 40
        w = math.sin(math.pi * min(1, (y / S) * 1.1)) * S * 0.5
        for sg in (-1, 1):
            x1 = S / 2 + sg * w; y1 = y + w * 0.55
            d.line([S / 2, y, x1, y1], fill=col((200, 230, 165), 20), width=4)
    return im


def png(im):
    b = io.BytesIO(); im.save(b, "PNG", optimize=True); return b.getvalue()


if __name__ == "__main__":
    for n, im in (("needles", needles()), ("leaves", leaves()), ("magleaf", leaves(5, big=True, gloss=True)), ("frond", frond())):
        im.save(f"/tmp/tex/{n}.png"); print(n, len(png(im)))
