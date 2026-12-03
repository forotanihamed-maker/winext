"""تولید دو تصویر آرت برای اپ winext با AvalAI (سازگار با OpenAI).

اجرا:
    set AVALAI_API_KEY=...        (PowerShell: $env:AVALAI_API_KEY="...")
    python scripts/gen-assets.py

خروجی روی دسکتاپ با نام امن ذخیره می‌شود و فایل موجود را بازنویسی نمی‌کند.
"""

import base64
import mimetypes
import os
import sys

import requests

API_KEY = os.environ.get("AVALAI_API_KEY", "").strip()
URL = "https://api.avalai.ir/v1/chat/completions"
MODEL = "gemini-3.1-flash-image"
OUT_DIR = r"C:\Users\Pcban\Desktop"

NO_TEXT = (
    "No text, no letters, no numbers, no labels, no legend, no UI elements, "
    "no buttons, no frames, no logo, no watermark."
)

IRAN_GLOBE = (
    "Square 1:1 hero asset for a dark mobile app card. "
    "Photorealistic 3D globe of planet Earth, slightly cropped, centered on Iran at night, "
    "seen from space at about 25 degrees above the equator. "
    "Iran's landmass is filled with a translucent glowing lime-green overlay (#DAFA69) and divided by "
    "fine luminous neon-green province boundaries that glow softly; the whole country reads as a bright "
    "green silhouette against dark continents. "
    "Dense warm amber and orange city lights scattered across Iran and the neighboring countries, "
    "brighter around Tehran and the Persian Gulf coast, with thin glowing connection lines between them. "
    "Caspian Sea to the north, Persian Gulf and Strait of Hormuz to the south, Gulf of Oman to the southeast: "
    "deep midnight-blue water with subtle cyan specular highlights and faint coastlines. "
    "Dark starry space background, faint blue atmospheric rim light on the globe's edge, "
    "volumetric haze, a hint of galaxy dust, deep shadows, cinematic contrast, razor-sharp detail, 8k render. "
    + NO_TEXT
)

CALM_HERO = (
    "Square 1:1 mystical meditation hero image for a dark purple mobile app. "
    "A silhouetted man seated cross-legged in lotus position, seen from behind, floating just above "
    "perfectly still water that mirrors him, facing distant layered misty blue mountains at dawn. "
    "Around him a soft glowing lotus-shaped aura of lilac and pale pink light, blending into "
    "pink-purple nebula clouds and faint stars in the sky. "
    "Volumetric god rays, dreamy pastel palette of indigo, violet and warm amber on the horizon, "
    "subtle film grain, cinematic depth of field. "
    "Composition: the figure and his reflection centered in the lower half, aura in the upper half, "
    "keeping the edges dark and vignetted so UI text can sit over it. "
    "Painterly-realistic, calm, spiritual, high detail, 8k. "
    + NO_TEXT
)

CALM_FOCUS_CARD = (
    "Square 1:1 painterly-realistic landscape for a dark premium card. "
    "A serene lake at golden sunset: a large purple blossom tree on the right overhanging the water, "
    "a small wooden deck with three stacked zen stones at the bottom right, thick layers of purple and "
    "pink wild flowers, warm sun low above distant mountain ridges, soft reflections on the water, "
    "pink and orange glows in the haze. "
    "Left third darker and calmer so text stays readable. Cinematic, high detail, 8k. "
    + NO_TEXT
)

JOBS = [
    {"name": "iran-globe", "prompt": IRAN_GLOBE, "reference": None},
    {"name": "calm-hero", "prompt": CALM_HERO, "reference": None},
    # {"name": "calm-focus", "prompt": CALM_FOCUS_CARD, "reference": None},
]

MIME_EXT = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}


def unique_path(directory: str, stem: str, ext: str) -> str:
    path = os.path.join(directory, f"{stem}.{ext}")
    index = 2
    while os.path.exists(path):
        path = os.path.join(directory, f"{stem}-{index}.{ext}")
        index += 1
    return path


def to_data_url(path: str) -> str:
    mime = mimetypes.guess_type(path)[0] or "image/png"
    with open(path, "rb") as handle:
        return f"data:{mime};base64,{base64.b64encode(handle.read()).decode()}"


def build_content(prompt: str, reference: str | None):
    if not reference:
        return prompt
    return [
        {"type": "text", "text": prompt},
        {"type": "image_url", "image_url": {"url": to_data_url(reference)}},
    ]


def find_image_url(message: dict) -> str | None:
    images = message.get("images") or []
    if images:
        url = (images[0].get("image_url") or {}).get("url")
        if url:
            return url
    content = message.get("content")
    if isinstance(content, list):
        for item in content:
            url = (item.get("image_url") or {}).get("url")
            if isinstance(url, str) and url.startswith("data:image/"):
                return url
    return None


def generate(job: dict) -> None:
    payload = {
        "model": MODEL,
        "stream": False,
        "messages": [
            {
                "role": "user",
                "content": build_content(job["prompt"], job["reference"]),
            }
        ],
    }

    print(f"→ {job['name']}: در حال ارسال درخواست...")
    response = requests.post(
        URL,
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=300,
    )

    if response.status_code != 200:
        print(f"❌ {job['name']}: خطای API ({response.status_code})")
        print(response.text[:800])
        return

    message = response.json()["choices"][0]["message"]
    image_url = find_image_url(message)

    if not image_url or not image_url.startswith("data:image/"):
        print(f"❌ {job['name']}: تصویری در پاسخ نبود.")
        print(str(message)[:600])
        return

    header, base64_data = image_url.split(",", 1)
    mime = header.split(";")[0].replace("data:", "")
    extension = MIME_EXT.get(mime, "png")

    path = unique_path(OUT_DIR, f"{job['name']}-1", extension)
    with open(path, "wb") as file:
        file.write(base64.b64decode(base64_data))

    size_kb = round(os.path.getsize(path) / 1024)
    print(f"✅ ساخته شد: {path} ({size_kb} KB)")


def main() -> None:
    if not API_KEY:
        print("❌ ابتدا AVALAI_API_KEY را در محیط تنظیم کن.")
        sys.exit(1)
    if not os.path.isdir(OUT_DIR):
        print(f"❌ مسیر وجود ندارد: {OUT_DIR}")
        sys.exit(1)
    for job in JOBS:
        if job["reference"] and not os.path.exists(job["reference"]):
            print(f"❌ فایل مرجع پیدا نشد: {job['reference']}")
            sys.exit(1)
    for job in JOBS:
        generate(job)


if __name__ == "__main__":
    main()
