#!/usr/bin/env python3
"""make_icon.py --site URL [--logo URL_OR_PATH] --name NAME --color #RRGGBB --out app/src/main/res
Any image (png/jpg/webp/gif/ico/svg, any size) -> square launcher icons. Falls back to site logo, then a letter icon."""
import argparse, io, os, re, sys, urllib.request, urllib.parse
from PIL import Image, ImageDraw, ImageFont
UA = {"User-Agent": "Mozilla/5.0 (ASG APK Factory)"}
import socket, ipaddress
Image.MAX_IMAGE_PIXELS = 40_000_000
def _safe(url):
    u = urllib.parse.urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname: raise ValueError("bad scheme")
    for i in socket.getaddrinfo(u.hostname, None):
        ip = ipaddress.ip_address(i[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved: raise ValueError("blocked address")
def get(url, limit=5_000_000):
    _safe(url)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=20) as r:
        d = r.read(limit + 1)
        if len(d) > limit: raise ValueError('too large')
        return d
def to_image(data):
    try:
        if data[:200].lstrip().startswith((b"<?xml", b"<svg")) or b"<svg" in data[:1000]:
            import cairosvg; data = cairosvg.svg2png(bytestring=data, output_width=512)
        im = Image.open(io.BytesIO(data)); im.load()
        if getattr(im, "n_frames", 1) > 1: im.seek(0)
        im = im.convert("RGBA")
        return im if im.width >= 16 and im.height >= 16 else None
    except Exception as e:
        print("bad image:", e, file=sys.stderr); return None
def site_logo(site):
    cands = []
    try:
        html = get(site, 2_000_000).decode("utf-8", "ignore")
        for m in re.finditer(r"<link[^>]+>", html, re.I):
            tag = m.group(0); rel = re.search(r'rel=["\']([^"\']+)', tag, re.I); href = re.search(r'href=["\']([^"\']+)', tag, re.I)
            if not (rel and href): continue
            r = rel.group(1).lower(); sz = re.search(r'sizes=["\'](\d+)', tag, re.I)
            if "apple-touch-icon" in r: cands.append((3, int(sz.group(1)) if sz else 180, href.group(1)))
            elif "icon" in r: cands.append((2, int(sz.group(1)) if sz else 32, href.group(1)))
        og = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', html, re.I)
        if og: cands.append((1, 0, og.group(1)))
    except Exception as e: print("site fetch failed:", e, file=sys.stderr)
    cands.append((0, 0, "/favicon.ico"))
    cands.sort(key=lambda c: (-c[0], -c[1]))
    for _, _, h in cands:
        try:
            im = to_image(get(urllib.parse.urljoin(site, h)))
            if im: return im
        except Exception: continue
    return None
def letter_icon(name, color):
    im = Image.new("RGBA", (512, 512), color); d = ImageDraw.Draw(im)
    ch = (name.strip()[:1] or "A").upper()
    try: f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 300)
    except Exception: f = ImageFont.load_default()
    d.text((256, 256), ch, fill="white", font=f, anchor="mm"); return im
def square(im, color):
    # fit inside 80% of a square canvas; transparent logos get the template color behind them
    side = max(im.size); canvas = Image.new("RGBA", (int(side / 0.8), int(side / 0.8)), (0, 0, 0, 0))
    canvas.paste(im, ((canvas.width - im.width) // 2, (canvas.height - im.height) // 2), im)
    has_alpha = canvas.getchannel("A").getextrema()[0] < 250
    if has_alpha:
        bg = Image.new("RGBA", canvas.size, "white"); bg.alpha_composite(canvas); canvas = bg
    return canvas.resize((512, 512), Image.LANCZOS)
ap = argparse.ArgumentParser()
for a in ("site", "logo", "name", "color", "out"): ap.add_argument("--" + a, default="")
a = ap.parse_args()
im = None
if a.logo:
    try: im = to_image(get(a.logo))
    except Exception as e: print("logo failed:", e, file=sys.stderr)
if im is None and a.site: im = site_logo(a.site)
src = "logo" if im is not None else "letter"
base = square(im, a.color) if im is not None else letter_icon(a.name, a.color or "#1A73E8")
for d, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    p = os.path.join(a.out, "mipmap-" + d); os.makedirs(p, exist_ok=True)
    base.resize((px, px), Image.LANCZOS).convert("RGB" if False else "RGBA").save(os.path.join(p, "ic_launcher.png"))
print("icon source:", src)
