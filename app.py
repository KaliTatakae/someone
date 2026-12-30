from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from flask import Flask, abort, jsonify, render_template, url_for


BASE_DIR = Path(__file__).resolve().parent
IMAGE_ROOT = BASE_DIR / "static" / "images"
MEMORIES_FILE = BASE_DIR / "data" / "memories.json"
LETTER_FILE = BASE_DIR / "data" / "letter.json"
MUSIC_FILE = BASE_DIR / "static" / "music" / "Olivia_Rodrigo_-_Olivia_Rodrigo_-_stupid_song_Official_Music_Video_(mp3.pm).mp3"
FAVOURITE_MUSIC_FILE = BASE_DIR / "static" / "music" / "favourites.mp3"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".ogv", ".mov"}
MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)
DEFAULT_NOTE = "A little moment, a forever memory. ❤️"
MONTH_DESCRIPTIONS = {
    "January": "A fresh little chapter, with you by my side.",
    "February": "A month made softer by a little extra love.",
    "March": "The days got brighter, and so did my world.",
    "April": "Little adventures, lovely surprises, us.",
    "May": "Sunshine, sweet moments, and my favourite person.",
    "June": "A pocketful of warm days to keep forever.",
    "July": "Our own kind of summer magic.",
    "August": "Golden hours and memories that glow.",
    "September": "A new season, same favourite person.",
    "October": "Cosy days and the sweetest company.",
    "November": "A few more reasons to feel grateful for us.",
    "December": "The year feels extra lovely because of you.",
    "Favourite": "The moments I would choose, again and again.",
}
COLLECTIONS = (*MONTHS, "Favourite")
COLLECTION_LABELS = {"Favourite": "Our Favourites"}
DEFAULT_LETTER = {
    "heading": "A little note, just for you",
    "message": "Every little moment in this journal is a tiny piece of my heart. Thank you for making ordinary days feel like our favourite story. I love you, always. ❤️",
    "signoff": "All my love, always",
}

app = Flask(__name__)


@app.context_processor
def inject_music_url():
    """Expose the actual local soundtrack URL to every rendered page."""
    return {
        "music_url": url_for("static", filename=f"music/{MUSIC_FILE.name}") if MUSIC_FILE.is_file() else None,
        "favourite_music_url": url_for("static", filename=f"music/{FAVOURITE_MUSIC_FILE.name}") if FAVOURITE_MUSIC_FILE.is_file() else None,
    }


def load_notes() -> dict[str, Any]:
    """Load note data without letting a missing or malformed file break the site."""
    try:
        data = json.loads(MEMORIES_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def get_month_note(month: str) -> str:
    """Return the note written for a month, ignoring per-image note entries."""
    month_notes = load_notes().get(month, {})
    if not isinstance(month_notes, dict):
        return ""
    return str(month_notes.get("__note__", "")).strip()


def month_name(value: str) -> str | None:
    """Return a canonical month or collection folder name."""
    return next((name for name in COLLECTIONS if name.casefold() == value.casefold()), None)


def load_letter() -> dict[str, str]:
    """Read the editable personal note, falling back gracefully if needed."""
    try:
        data = json.loads(LETTER_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return DEFAULT_LETTER.copy()
    if not isinstance(data, dict):
        return DEFAULT_LETTER.copy()
    return {
        key: str(data.get(key) or DEFAULT_LETTER[key])
        for key in DEFAULT_LETTER
    }


def get_month_images(month: str) -> list[dict[str, str]]:
    """Scan a validated collection folder and return supported media and notes."""
    folder = IMAGE_ROOT / month
    if not folder.is_dir():
        return []

    notes_by_month = load_notes().get(month, {})
    if not isinstance(notes_by_month, dict):
        notes_by_month = {}

    images: list[dict[str, str]] = []
    for path in sorted(folder.iterdir(), key=lambda item: item.name.casefold()):
        extension = path.suffix.casefold()
        if not path.is_symlink() and path.is_file() and extension in IMAGE_EXTENSIONS | VIDEO_EXTENSIONS:
            images.append(
                {
                    "filename": path.name,
                    "url": url_for("static", filename=f"images/{month}/{path.name}"),
                    "note": str(notes_by_month.get(path.name) or DEFAULT_NOTE),
                    "kind": "video" if extension in VIDEO_EXTENSIONS else "image",
                }
            )
    return images


def available_months() -> list[dict[str, str]]:
    """Return populated month collections in calendar order, Favourite last."""
    available: list[dict[str, str]] = []
    for month in COLLECTIONS:
        images = get_month_images(month)
        if images:
            available.append(
                {
                    "name": month,
                    "label": COLLECTION_LABELS.get(month, month),
                    "description": MONTH_DESCRIPTIONS[month],
                    "thumbnail": images[0]["url"],
                    "thumbnail_kind": images[0]["kind"],
                    "count": str(len(images)),
                }
            )
    return available


@app.get("/")
def home():
    return render_template("index.html", music_available=MUSIC_FILE.is_file())


@app.get("/memories")
def memories():
    return render_template(
        "memories.html",
        months=available_months(),
        personal_letter=load_letter(),
        music_available=MUSIC_FILE.is_file(),
    )


@app.get("/month/<month>")
def gallery(month: str):
    canonical_month = month_name(month)
    if canonical_month is None:
        abort(404)
    visible_months = [entry["name"] for entry in available_months()]
    month_index = visible_months.index(canonical_month) if canonical_month in visible_months else -1
    previous_month = visible_months[month_index - 1] if month_index > 0 else None
    has_later_chapter = 0 <= month_index < len(visible_months) - 1
    next_month = visible_months[month_index + 1] if has_later_chapter else None
    next_url = url_for("gallery", month=next_month) if next_month else None
    return render_template(
        "gallery.html",
        month=canonical_month,
        display_month=COLLECTION_LABELS.get(canonical_month, canonical_month),
        personal_letter=load_letter(),
        images=get_month_images(canonical_month),
        month_note=get_month_note(canonical_month),
        previous_month=previous_month,
        next_month=next_month,
        previous_label=COLLECTION_LABELS.get(previous_month, previous_month) if previous_month else None,
        next_label=COLLECTION_LABELS.get(next_month, next_month) if next_month else ("A little love note" if next_url else None),
        next_url=next_url,
        music_available=MUSIC_FILE.is_file(),
    )


@app.get("/love-note")
def love_note():
    visible_months = [entry["name"] for entry in available_months()]
    previous_month = visible_months[-1] if visible_months else None
    return render_template(
        "love_note.html",
        personal_letter=load_letter(),
        previous_month=previous_month,
        previous_label=COLLECTION_LABELS.get(previous_month, previous_month) if previous_month else None,
        music_available=MUSIC_FILE.is_file(),
    )


@app.get("/api/months")
def api_months():
    return jsonify(available_months())


@app.get("/api/images/<month>")
def api_images(month: str):
    canonical_month = month_name(month)
    if canonical_month is None:
        return jsonify({"error": "That month does not exist."}), 404
    return jsonify({"month": canonical_month, "images": get_month_images(canonical_month)})


@app.errorhandler(404)
def not_found(_error):
    return render_template("404.html"), 404


if __name__ == "__main__":
    app.run(debug=True)
