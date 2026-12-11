#!/usr/bin/env python3
"""
Write a WebP copy next to every JPEG in assets/images (e.g. foo.jpg -> foo.webp,
foo-sm.jpg -> foo-sm.webp). The site serves the WebP to browsers that accept it
and keeps the JPEG as the fallback. Re-run after adding or replacing images.

Run from the repository root:  python3 tools/build_webp.py
Needs Pillow (pip install pillow).
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
QUALITY = 78


def main():
    saved = 0
    for jpg in sorted((ROOT / "assets" / "images").rglob("*.jpg")):
        webp = jpg.with_suffix(".webp")
        if webp.exists() and webp.stat().st_mtime >= jpg.stat().st_mtime:
            continue
        with Image.open(jpg) as im:
            im.convert("RGB").save(webp, "WEBP", quality=QUALITY, method=6)
        saved += jpg.stat().st_size - webp.stat().st_size
        print(f"{webp.relative_to(ROOT)}  {jpg.stat().st_size // 1024} KB -> {webp.stat().st_size // 1024} KB")
    print(f"done, {saved // 1024} KB smaller in total")


if __name__ == "__main__":
    main()
