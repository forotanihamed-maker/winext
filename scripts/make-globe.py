"""ساخت دارایی «کره ایران» به‌صورت قطعی و تکرارپذیر (بدون مدل تصویر).

همان روشی که در نمونهٔ اصلی استفاده شده: یک نقشهٔ زمین (equirectangular) با زوم روی ایران،
ماسک دایره‌ای + سایهٔ لبه، و پوشش سبز ایران از GeoJSON واقعی استان‌ها.

ورودی‌ها: scripts/data/earth.jpg ، scripts/data/iran-states.geojson
خروجی: Desktop/iran-globe-hi.png (۱۰۲۴×۱۰۲۴، شفاف)

اجرا: python scripts/make-globe.py
"""

import io
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
TEXTURE = os.path.join(HERE, "data", "earth.jpg")
BORDER = os.path.join(HERE, "data", "iran-states.geojson")
OUT = os.path.join(os.path.expanduser("~"), "Desktop", "iran-globe-hi.png")

SIZE = 1024
SS = 3                 # سوپرسمپل لبه‌ها
PX_PER_DEG = 26.8      # زوم نقشه (پیکسل به ازای هر درجه)
LON_C, LAT_C = 53.2, 31.0   # مرکز قاب
DISC_CX, DISC_CY = 0.497, 0.462  # مرکز دایره (نسبت)
DISC_R = 0.468         # شعاع دایره (نسبت به اندازه)
IRAN_FILL = (186, 203, 106)
IRAN_EDGE = (238, 244, 201)
LEADER = (226, 233, 220)
LEADERS = True


def load_texture() -> np.ndarray:
    return np.asarray(Image.open(TEXTURE).convert("RGB")).astype(np.float32)


def render_map() -> Image.Image:
    tex = load_texture()
    th, tw = tex.shape[:2]
    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    lon = LON_C + (xx - SIZE / 2) / PX_PER_DEG
    lat = LAT_C - (yy - SIZE / 2) / PX_PER_DEG

    u = ((lon + 180.0) % 360.0) / 360.0 * tw
    v = np.clip((90.0 - lat) / 180.0, 0, 1) * (th - 1)
    u0 = np.floor(u).astype(np.int32) % tw
    v0 = np.floor(v).astype(np.int32)
    fu, fv = u - np.floor(u), v - v0
    v1 = np.clip(v0 + 1, 0, th - 1)
    u1 = (u0 + 1) % tw
    top = tex[v0, u0] * (1 - fu[..., None]) + tex[v0, u1] * fu[..., None]
    bottom = tex[v1, u0] * (1 - fu[..., None]) + tex[v1, u1] * fu[..., None]
    rgb = top * (1 - fv[..., None]) + bottom * fv[..., None]

    lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    rgb = rgb * 0.10 + lum[..., None] * 0.90
    rgb = rgb * np.array([0.97, 0.99, 0.93], dtype=np.float32)
    rgb = rgb * 0.80 + 10.0
    rgb = (rgb - 118.0) * 1.12 + 118.0

    cx, cy, radius = DISC_CX * SIZE, DISC_CY * SIZE, DISC_R * SIZE
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / radius
    dome = np.clip(1 - dist ** 2, 0, 1) ** 0.5
    shade = 0.52 + 0.48 * dome
    rgb = rgb * shade[..., None]

    rim = np.clip((dist - 0.90) / 0.10, 0, 1)
    rgb = rgb + rim[..., None] * np.array([18, 46, 40], dtype=np.float32) * (1 - rim[..., None] * 0.55)

    alpha = np.clip((1.0 - dist) * radius / 1.4, 0, 1) * 255
    out = np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA").filter(ImageFilter.GaussianBlur(0.6))


def project(lon: float, lat: float):
    return SIZE / 2 + (lon - LON_C) * PX_PER_DEG, SIZE / 2 - (lat - LAT_C) * PX_PER_DEG


def rings_of(geometry: dict):
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"][0]]
    if geometry["type"] == "MultiPolygon":
        return [polygon[0] for polygon in geometry["coordinates"]]
    return []


def iran_masks() -> tuple[Image.Image, Image.Image]:
    data = json.load(io.open(BORDER, encoding="utf-8"))
    fill = Image.new("L", (SIZE * SS, SIZE * SS), 0)
    draw_fill = ImageDraw.Draw(fill)

    for feature in data["features"]:
        for ring in rings_of(feature["geometry"]):
            points = [tuple(v * SS for v in project(lon, lat)) for lon, lat in ring]
            if len(points) < 4:
                continue
            draw_fill.polygon(points, fill=255)

    fill = fill.resize((SIZE, SIZE), Image.LANCZOS)
    eroded = fill.filter(ImageFilter.MinFilter(5))
    edge = Image.fromarray(
        np.clip(np.asarray(fill).astype(np.int16) - np.asarray(eroded).astype(np.int16), 0, 255).astype(
            np.uint8
        )
    )
    return fill, edge.filter(ImageFilter.GaussianBlur(0.6))


def add_leaders(canvas: Image.Image) -> Image.Image:
    if not LEADERS:
        return canvas
    scale = SIZE / 1000
    leaders = [
        ((315, 215), (51.5, 42.2)),
        ((205, 678), (50.2, 27.6)),
        ((492, 776), (56.6, 26.3)),
        ((830, 742), (59.6, 24.2)),
    ]
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for start, (lon, lat) in leaders:
        a = (start[0] * scale, start[1] * scale)
        b = tuple(v * scale for v in project(lon, lat))
        draw.line([a, b], fill=(*LEADER, 150), width=max(1, round(1.2 * scale)))
        draw.ellipse(
            [b[0] - 3 * scale, b[1] - 3 * scale, b[0] + 3 * scale, b[1] + 3 * scale],
            fill=(*LEADER, 215),
        )
    return Image.alpha_composite(canvas, layer)


def main() -> None:
    planet = render_map().convert("RGBA")
    fill_mask, edge_mask = iran_masks()

    base = np.asarray(planet).astype(np.float32)
    rgb = base[..., :3]
    lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    tinted = rgb * 0.55 + lum[..., None] * 0.08 + np.array(IRAN_FILL, dtype=np.float32) * 0.37

    amount = (np.asarray(fill_mask).astype(np.float32) / 255.0 * 0.78)[..., None]
    base[..., :3] = np.clip(rgb * (1 - amount) + tinted * amount, 0, 255)
    canvas = Image.fromarray(base.astype(np.uint8), "RGBA")

    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    glow.paste((*IRAN_EDGE, 80), mask=edge_mask.filter(ImageFilter.GaussianBlur(6)))
    canvas = Image.alpha_composite(canvas, glow)

    stroke = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    stroke.paste((*IRAN_EDGE, 230), mask=edge_mask.point(lambda value: 255 if value > 110 else 0))
    canvas = Image.alpha_composite(canvas, stroke)

    canvas = add_leaders(canvas)
    canvas.save(OUT)
    print(f"OK  {OUT}  {os.path.getsize(OUT) // 1024} KB")


if __name__ == "__main__":
    main()
