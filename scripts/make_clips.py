#!/usr/bin/env python3
"""Génère un clip vidéo de ~14 s par exercice (MP4, 640x480, muet, en boucle).

Le clip alterne les deux positions de l'exercice (fondu enchaîné, au rythme du tempo)
avec le nom de l'exercice en haut et le point clé en bas.
Ce sont des animations illustrées, pas des vidéos filmées.

Dépendances : Pillow et ffmpeg.
Usage : python3 scripts/make_clips.py [--force] [id ...]
"""
import json
import pathlib
import subprocess
import sys
import textwrap

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H, FPS = 640, 480, 15
BG = (28, 18, 16)
CREAM = (245, 230, 211)
CARAMEL = (232, 180, 106)
FONT_DIR = pathlib.Path("/usr/share/fonts/opentype/inter")
TARGET_SECONDS = 14


def font(weight: str, size: int) -> ImageFont.FreeTypeFont:
    for path in (FONT_DIR / f"Inter-{weight}.otf", pathlib.Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")):
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default(size)


TITLE = font("Bold", 30)
CUE = font("SemiBold", 21)
SMALL = font("Medium", 16)


def card(img_path: pathlib.Path, box_w: int, box_h: int) -> Image.Image:
    """Image de l'exercice sur une carte blanche arrondie."""
    im = Image.open(img_path).convert("RGB")
    scale = min(box_w / im.width, box_h / im.height)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    c = Image.new("RGB", (box_w, box_h), (255, 255, 255))
    c.paste(im, ((box_w - im.width) // 2, (box_h - im.height) // 2))
    mask = Image.new("L", (box_w, box_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, box_w - 1, box_h - 1), 18, fill=255)
    out = Image.new("RGB", (box_w, box_h), BG)
    out.paste(c, (0, 0), mask)
    return out


def frame_base(ex: dict, similar: bool = False) -> Image.Image:
    base = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(base)
    title = ex["name"]
    while d.textlength(title, font=TITLE) > W - 40 and len(title) > 4:
        title = title[:-2] + "…"
    d.text((20, 16), title, font=TITLE, fill=CREAM)
    lines = textwrap.wrap(ex.get("cue") or "", 48)[:2]
    y = H - 22 - 26 * len(lines)
    for line in lines:
        d.text((20, y), line, font=CUE, fill=CARAMEL)
        y += 26
    meta = []
    if ex.get("default_tempo"):
        meta.append(f"Tempo {ex['default_tempo']}")
    meta.append("Chocofit")
    tag = "  ·  ".join(meta)
    meta_y = H - 20 - 16 - 26 * len(lines) - 8
    d.text((W - 20 - d.textlength(tag, font=SMALL), meta_y), tag, font=SMALL, fill=(170, 150, 135))
    if similar:
        d.text((20, meta_y), "Illustration : mouvement équivalent", font=SMALL, fill=(170, 150, 135))
    return base


def timings(ex: dict) -> tuple[float, float]:
    """(maintien sur chaque position, durée du fondu) en secondes."""
    tempo = ex.get("default_tempo")
    if tempo:
        try:
            e, p, c = (float(x) for x in tempo.split("-"))
            return max(0.8, (e + c) / 2 + p / 2), 0.6
        except ValueError:
            pass
    if ex.get("mode") == "time":
        return 2.5, 1.0
    return 1.0, 0.45


def make_clip(ex: dict, force: bool, similar: bool = False) -> pathlib.Path | None:
    out = ROOT / "public" / ex["video_url"].lstrip("/")
    if out.exists() and not force:
        return None
    imgs = [ROOT / "public" / p.lstrip("/") for p in ex["images"]]
    if not imgs:
        return None
    top, bottom = 64, 82
    box_w, box_h = W - 40, H - top - bottom - 10
    base = frame_base(ex, similar)
    cards = [card(p, box_w, box_h) for p in imgs]
    if len(cards) == 1:
        cards.append(cards[0])
    hold, fade = timings(ex)
    cycle = 2 * (hold + fade)
    cycles = max(2, round(TARGET_SECONDS / cycle))

    def compose(c: Image.Image) -> bytes:
        f = base.copy()
        f.paste(c, (20, top))
        return f.tobytes()

    a, b = compose(cards[0]), compose(cards[1])
    fa = Image.frombytes("RGB", (W, H), a)
    fb = Image.frombytes("RGB", (W, H), b)
    seq: list[bytes] = []
    nh, nf = round(hold * FPS), round(fade * FPS)
    for _ in range(cycles):
        seq += [a] * nh
        seq += [Image.blend(fa, fb, (i + 1) / (nf + 1)).tobytes() for i in range(nf)]
        seq += [b] * nh
        seq += [Image.blend(fb, fa, (i + 1) / (nf + 1)).tobytes() for i in range(nf)]

    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "slow", "-crf", "31", "-tune", "stillimage", "-g", "600",
        "-pix_fmt", "yuv420p", "-profile:v", "main", "-movflags", "+faststart", "-an", str(out),
    ]
    subprocess.run(cmd, input=b"".join(seq), check=True)
    return out


def main() -> None:
    args = sys.argv[1:]
    force = "--force" in args
    only = {a for a in args if not a.startswith("--")}
    exercises = json.loads((ROOT / "src/data/exercises.seed.json").read_text())
    picks = json.loads((ROOT / "scripts/exercises_fr.json").read_text())
    similar = {p["id"] for p in picks if p.get("images_from", p["id"]) != p["id"]}
    made = 0
    for ex in exercises:
        if only and ex["id"] not in only:
            continue
        if make_clip(ex, force, ex["id"] in similar):
            made += 1
            print("clip", ex["id"])
    print(f"{made} clip(s) générés")


if __name__ == "__main__":
    main()
