#!/usr/bin/env python3
"""Construit la bibliothèque d'exercices de départ.

Source : free-exercise-db (domaine public, https://github.com/yuhonas/free-exercise-db).
On garde la sélection de scripts/exercises_fr.json (noms et consignes en français),
on télécharge les 2 images de chaque exercice dans public/media/exercises/<id>/
et on écrit src/data/exercises.seed.json.
Dépendance : Pillow (pip install pillow).
"""
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main"

MUSCLES = {
    "abdominals": "abdos", "abductors": "abducteurs", "adductors": "adducteurs",
    "biceps": "biceps", "calves": "mollets", "chest": "pectoraux", "forearms": "avant-bras",
    "glutes": "fessiers", "hamstrings": "ischio-jambiers", "lats": "dorsaux",
    "lower back": "lombaires", "middle back": "milieu du dos", "neck": "cou",
    "quadriceps": "quadriceps", "shoulders": "épaules", "traps": "trapèzes", "triceps": "triceps",
}
EQUIPMENT = {
    "body only": "poids du corps", "barbell": "barre", "dumbbell": "haltères", "cable": "poulie",
    "machine": "machine", "kettlebells": "kettlebell", "bands": "élastiques", "e-z curl bar": "barre EZ",
    "exercise ball": "swiss ball", "foam roll": "rouleau", "medicine ball": "médecine-ball", "other": "autre",
}
LEVEL = {"beginner": "débutant", "intermediate": "intermédiaire", "expert": "avancé"}
CATEGORY = {"strength": "musculation", "stretching": "étirement", "plyometrics": "pliométrie",
            "cardio": "cardio", "powerlifting": "musculation", "strongman": "musculation",
            "olympic weightlifting": "musculation"}
EPOCH = "1970-01-01T00:00:00.000Z"


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.read()


def shrink(path: pathlib.Path, width: int = 480) -> None:
    """Réduit l'image (largeur max 480 px) pour garder l'app légère hors-ligne."""
    from PIL import Image

    im = Image.open(path).convert("RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "JPEG", quality=72, optimize=True, progressive=True)


def main() -> None:
    source = {e["id"]: e for e in json.loads(fetch(f"{RAW}/dist/exercises.json"))}
    picks = json.loads((ROOT / "scripts/exercises_fr.json").read_text())
    out = []
    ids = [p["id"] for p in picks]
    duplicates = {i for i in ids if ids.count(i) > 1}
    if duplicates:
        raise SystemExit(f"Identifiants en double : {duplicates}")
    for p in picks:
        # `images_from` : machine sans photo dans la base libre, on montre un mouvement équivalent.
        image_id = p.get("images_from", p["id"])
        src = source[image_id]
        media_dir = ROOT / "public/media/exercises" / image_id
        media_dir.mkdir(parents=True, exist_ok=True)
        images = []
        for i, img in enumerate(src["images"][:2]):
            dest = media_dir / f"{i}.jpg"
            if not dest.exists():
                dest.write_bytes(fetch(f"{RAW}/exercises/{img}"))
                shrink(dest)
            images.append(f"/media/exercises/{image_id}/{i}.jpg")
        steps = list(p["steps"])
        if image_id != p["id"]:
            steps.append("Illustration : photos d'un mouvement équivalent (pas de la machine exacte).")
        equipment = p.get("equipment") or (
            "machine à disques" if p["id"].startswith("Leverage_")
            else "smith machine" if p["id"].startswith("Smith")
            else EQUIPMENT.get(src.get("equipment") or "", src.get("equipment"))
        )
        category = p.get("category") or CATEGORY.get(src["category"], src["category"])
        out.append({
            "id": p["id"],
            "name": p["name"],
            "category": category,
            "muscles": [MUSCLES.get(m, m) for m in src["primaryMuscles"]],
            "secondary_muscles": [MUSCLES.get(m, m) for m in src["secondaryMuscles"]],
            "equipment": equipment,
            "level": LEVEL.get(src["level"], src["level"]),
            "cue": p["cue"],
            "instructions": steps,
            "images": images,
            "video_url": f"/media/exercises/{p['id']}.mp4",
            "youtube_url": None,
            "mode": p["mode"],
            "default_rest_s": p["rest"],
            "default_tempo": p["tempo"],
            "created_by": None,
            "updated_at": EPOCH,
            "deleted": False,
        })
    dest = ROOT / "src/data/exercises.seed.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(out)} exercices -> {dest.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
