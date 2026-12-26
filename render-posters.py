#!/usr/bin/env python3
"""Render the loading-screen posters (intro/<scene>-1920.jpg and -1280.jpg) from the live opening scene.

The poster must match the live 3D opening frame for frame, so it is rendered by the game itself: same course,
hole, seed, hour, sun and camera (js/intro.js SCENES), at Ultra quality, with the golfer at address.
Needs Playwright + Chromium (software WebGL is fine, just slow). Run:  python3 tools/render-posters.py [scene ...]   (or render-posters.py in the published repo)
Prints each scene's sun position in the poster (u, v) for the sun-glow layer.
"""
import asyncio, json, os, subprocess, sys, time
from playwright.async_api import async_playwright
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = HERE if os.path.exists(os.path.join(HERE, "index.html")) else os.path.dirname(HERE)   # works from tools/ or the flat repo root
PORT = 8977
scenes = sys.argv[1:] or ["golden"]
srv = subprocess.Popen([sys.executable, "-c", f"import http.server as h, socketserver as s; s.ThreadingTCPServer.allow_reuse_address=True; s.ThreadingTCPServer(('', {PORT}), h.SimpleHTTPRequestHandler).serve_forever()"],
                       cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)

async def render(p, sid):
    b = await p.chromium.launch(args=["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
    pg = await b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script(f"""localStorage.setItem('backnine.prefs', JSON.stringify({{ offline: true, quality: 'ultra', tutDone: 1, tutorialDone: true }}));
        localStorage.setItem('byg.introLast', ''); window.__posterMode = '{sid}';""")
    await pg.goto(f"http://localhost:{PORT}/index.html?local=1", timeout=180000)
    await pg.wait_for_function("window.Golf && Golf.Intro && Golf.Intro.built", timeout=600000)
    await pg.add_style_tag(content="#splash,#overlay,.hud,#attractCap,#coach,#labels,#skipHint,#loadVeil,#rotateGate{display:none!important}")
    sun = await pg.evaluate("""() => { const I = Golf.Intro; I.applyCamera(0, 1); for (let i = 0; i < 3; i++) I.render(0);
        const s = Golf.Scene, cam = s.camera, v = s.sunOffset.clone().normalize().multiplyScalar(2000).add(cam.position).project(cam);
        // NDC of the cropped view -> the full virtual 16:9 frame (u, v in 0..1)
        const W = innerWidth, H = innerHeight; return { u: (v.x + 1) / 2, v: (1 - v.y) / 2, vis: v.z < 1, W, H }; }""")
    await pg.wait_for_timeout(500)
    png = f"/tmp/poster-{sid}.png"
    await pg.screenshot(path=png)
    await b.close()
    im = Image.open(png).convert("RGB")
    for w, q in ((1920, 72), (1280, 72)):
        out = os.path.join(ROOT, "intro", f"{sid}-{w}.jpg")
        (im if w == 1920 else im.resize((w, w * 9 // 16), Image.LANCZOS)).save(out, quality=q, optimize=True, progressive=True, subsampling=2)
        print(sid, w, os.path.getsize(out) // 1024, "KB")
    print(sid, "sun", json.dumps(sun), errs[:3])

async def main():
    async with async_playwright() as p:
        for sid in scenes: await render(p, sid)
try: asyncio.run(main())
finally: srv.kill()
