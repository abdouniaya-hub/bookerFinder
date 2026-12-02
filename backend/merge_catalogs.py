"""
BookerFinder AI — fusion de plusieurs catalogues en un seul
==========================================================

Exemple : livres célèbres (Open Library) + livres Kaggle (exportés par le notebook)

    python merge_catalogs.py                          # famous + kaggle -> data/all
    python merge_catalogs.py famous kaggle demo       # ajouter aussi les 34 livres de démonstration
    python app.py --catalog all

Ce que fait la fusion :
  * doublons : un même livre (titre + nom de l'auteur) présent dans plusieurs sources n'apparaît
    qu'une fois. Le premier catalogue cité est prioritaire (couverture, titre, genre), les autres
    complètent ce qui manque : note des lecteurs, « les lecteurs ont aussi aimé », résumé, année ;
  * genres : les catégories Kaggle (en anglais) sont traduites vers les genres de l'application ;
  * identifiants : renommés si deux sources utilisent le même, liens « ont aussi aimé » mis à jour ;
  * couvertures : copiées dans data/<sortie>/covers/.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import unicodedata
from collections import Counter
from pathlib import Path

DATA = Path(__file__).parent / "data"

# Catégories Kaggle (Book Covers Dataset, Goodreads…) -> genres de l'application (mots-clés, par ordre de priorité)
GENRE_RULES = [
    (("science fiction fantasy horror",), "Fantasy"),
    (("historical fiction",), "Roman historique"),
    (("nonfiction", "non fiction"), "Essai"),
    (("crime", "thriller", "mystery", "detective"), "Thriller"),
    (("horror", "gothic"), "Horreur gothique"),
    (("dystop",), "Dystopie"),
    (("science fiction", "sci fi", "scifi"), "Science-fiction"),
    (("fantasy",), "Fantasy"),
    (("romance", "love"), "Roman contemporain"),
    (("personal development", "self help", "mind body spirit", "self improvement"), "Développement personnel"),
    (("psycholog",), "Psychologie"),
    (("business", "finance", "economics", "law"), "Business & Finance"),
    (("biograph", "memoir", "autobiograph"), "Biographie"),
    (("history", "archaeology"), "Essai historique"),
    (("philosoph",), "Philosophie"),
    (("religion", "spirituality"), "Religion & spiritualité"),
    (("poetry", "drama"), "Poésie"),
    (("teen", "young adult"), "Jeunesse"),
    (("children",), "Jeunesse"),
    (("graphic novel", "manga", "comic", "anime"), "BD & Manga"),
    (("classic",), "Roman classique"),
    (("adventure",), "Aventure"),
    (("travel", "holiday"), "Voyage"),
    (("science", "natural history", "geography", "medical", "health"), "Sciences & Santé"),
    (("computing", "technology", "engineering"), "Technologie"),
    (("society", "social science"), "Société"),
    (("food", "drink", "cook"), "Cuisine"),
    (("art", "photography", "entertainment", "humour", "humor"), "Arts & Loisirs"),
    (("sport",), "Sport"),
    (("fiction", "novel"), "Roman contemporain"),
]
APP_GENRES = {"Développement personnel", "Psychologie", "Business & Finance", "Philosophie", "Essai historique",
              "Fantasy", "Science-fiction", "Dystopie", "Policier", "Thriller", "Roman classique", "Romance classique",
              "Roman contemporain", "Aventure", "Horreur gothique", "Conte philosophique", "Conte initiatique",
              "Poésie", "Biographie", "Philosophie politique"}
# Thèmes en anglais (catalogues Kaggle) -> français
THEME_FR = {"romance": "amour", "love": "amour", "crime": "crime", "thriller": "suspense", "mystery": "mystère",
            "fantasy": "fantasy", "magic": "magie", "horror": "horreur", "history": "histoire", "historical": "histoire",
            "business": "entreprise", "finance": "argent", "personal": "développement personnel",
            "development": "développement personnel", "biography": "biographie", "science": "science",
            "fiction": "fiction", "children": "enfance", "teen": "adolescence", "young": "adolescence",
            "religion": "religion", "spirit": "spiritualité", "poetry": "poésie", "travel": "voyage",
            "health": "santé", "food": "cuisine", "sport": "sport", "society": "société", "war": "guerre",
            "friendship": "amitié", "family": "famille", "psychology": "psychologie", "philosophy": "philosophie",
            # étiquettes Goodreads (Best Books Ever)
            "young adult": "adolescence", "dystopia": "dystopie", "classics": "classique", "historical fiction": "histoire",
            "historical": "histoire", "science fiction": "science-fiction", "self help": "développement personnel",
            "nonfiction": "essai", "contemporary": "contemporain", "paranormal": "paranormal", "vampires": "vampires",
            "childrens": "enfance", "humor": "humour", "memoir": "mémoires", "christian": "religion", "school": "école",
            "coming of age": "adolescence", "feminism": "féminisme", "politics": "politique", "music": "musique",
            "sports": "sport", "spirituality": "spiritualité", "productivity": "productivité",
            "personal development": "développement personnel", "economics": "économie", "mental health": "santé mentale",
            "literary fiction": "littérature", "chick lit": "romance légère", "middle grade": "jeunesse",
            "picture books": "jeunesse", "graphic novels": "bd", "comics": "bd", "plays": "théâtre", "drama": "théâtre",
            "short stories": "nouvelles", "mythology": "mythologie", "retellings": "réécritures",
            "time travel": "voyage dans le temps", "aliens": "extraterrestres", "space": "espace", "dragons": "dragons",
            "fairy tales": "contes", "animals": "animaux", "mystery thriller": "suspense", "romantic suspense": "suspense",
            "urban fantasy": "fantasy urbaine", "high fantasy": "fantasy", "epic fantasy": "fantasy", "war": "guerre",
            "world war ii": "guerre", "leadership": "leadership", "relationships": "relations", "art": "art"}


def norm(text: str) -> str:
    s = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def work_key(b: dict) -> str:
    """Clé de doublon : titre sans sous-titre ni article + nom de famille de l'auteur."""
    title = re.split(r"[:(\[]| - ", str(b["title"]))[0]
    words = [w for w in norm(title).split() if w not in {"the", "a", "an", "le", "la", "les", "l", "un", "une"}]
    author = re.sub(r"\(.*?\)", "", str(b.get("author", "")).split(",")[0])
    last = (norm(author).split() or [""])[-1]
    return " ".join(words) + " | " + last


def map_genre(genre: str) -> str:
    if genre in APP_GENRES:
        return genre
    g = norm(genre)
    for keys, target in GENRE_RULES:
        if any(k in g for k in keys):
            return target
    return genre.strip().capitalize() or "Divers"


def map_themes(themes: list, genre: str) -> list:
    out = []
    for t in themes or []:
        t = str(t).strip().lower()
        t = THEME_FR.get(norm(t), t)
        if t and t not in out and len(t) > 2:
            out.append(t)
    if not out:
        out = [genre.lower()]
    return out[:6]


def weak_description(d: str) -> bool:
    return not d or len(d) < 80 or d.startswith("Livre de la catégorie") or d.startswith("« ")


def merge(names: list[str], out_name: str) -> None:
    out = DATA / out_name
    covers_out = out / "covers"
    if covers_out.exists():
        shutil.rmtree(covers_out)
    covers_out.mkdir(parents=True)

    merged: dict[str, dict] = {}          # clé de doublon -> livre fusionné
    used_ids: set[str] = set()
    id_map: dict[tuple[str, str], str] = {}  # (source, ancien id) -> nouvel id
    pending_also: list[tuple[dict, str, list]] = []
    stats = Counter()

    for name in names:
        src = DATA if name == "demo" else DATA / name
        path = src / "books.json"
        if not path.exists():
            print(f"  ⚠ catalogue « {name} » introuvable ({path}) — ignoré")
            if name == "kaggle":
                print("    → exécutez d'abord notebooks/BookerFinder_Training.ipynb (Run All)")
            if name == "famous":
                print("    → exécutez d'abord : python build_famous_catalog.py")
            continue
        books = json.loads(path.read_text(encoding="utf-8"))["books"]
        added = completed = 0
        for b in books:
            if name == "demo" and "cover_file" not in b:
                b = dict(b, cover_file=f"{b['id']}.png")
            cover = src / "covers" / b.get("cover_file", f"{b['id']}.png")
            if not cover.exists():
                stats["sans couverture"] += 1
                continue
            key = work_key(b)
            if key in merged:                       # doublon : on complète l'existant
                cur = merged[key]
                id_map[(name, b["id"])] = cur["id"]
                for f in ("rating", "ratings_count", "rating_source", "year", "price"):
                    if not cur.get(f) and b.get(f):
                        cur[f] = b[f]
                if weak_description(cur.get("description", "")) and not weak_description(b.get("description", "")):
                    cur["description"] = b["description"]
                if b.get("also_liked"):
                    pending_also.append((cur, name, b["also_liked"]))
                completed += 1
                continue
            nb = {k: v for k, v in b.items() if k not in ("also_liked", "editionOf", "cover")}
            new_id = b["id"]
            if new_id in used_ids:
                new_id = f"{name}-{b['id']}"
            used_ids.add(new_id)
            id_map[(name, b["id"])] = new_id
            ext = cover.suffix.lower()
            nb.update(id=new_id, cover_file=f"{new_id}{ext}", genre=map_genre(b.get("genre", "")),
                      origin=name)
            nb["themes"] = map_themes(b.get("themes"), nb["genre"])
            if name == "kaggle" and b.get("rating") and "rating_source" not in b:
                nb["rating_source"] = "goodbooks-10k"
            shutil.copy2(cover, covers_out / nb["cover_file"])
            if b.get("also_liked"):
                pending_also.append((nb, name, b["also_liked"]))
            merged[key] = nb
            added += 1
        print(f"  • {name:<8} {len(books):>5} livres lus → {added} ajoutés, {completed} doublons fusionnés")

    if not merged:
        sys.exit("Aucun catalogue à fusionner.")
    # « Les lecteurs ont aussi aimé » : identifiants remappés vers le catalogue fusionné
    for book, src_name, also in pending_also:
        cur = {x["id"] for x in book.get("also_liked", [])}
        for x in also:
            nid = id_map.get((src_name, x["id"]))
            if nid and nid != book["id"] and nid not in cur:
                book.setdefault("also_liked", []).append({"id": nid, "score": x["score"]})
                cur.add(nid)
        if book.get("also_liked"):
            book["also_liked"] = sorted(book["also_liked"], key=lambda x: -x["score"])[:6]

    books = list(merged.values())
    by_genre: dict[str, Counter] = {}
    for b in books:
        by_genre.setdefault(b["genre"], Counter()).update(b["themes"])
    theme_groups = {g: [t for t, _ in c.most_common(6)] for g, c in sorted(by_genre.items()) if sum(c.values()) >= 3}
    (out / "books.json").write_text(json.dumps({"source": "+".join(names), "books": books, "theme_groups": theme_groups},
                                               ensure_ascii=False, indent=1), encoding="utf-8")
    genres = Counter(b["genre"] for b in books)
    print(f"\n[BookerFinder] catalogue fusionné : {len(books)} livres · {len(genres)} genres · "
          f"{sum('rating' in b for b in books)} avec note · {sum('also_liked' in b for b in books)} avec « ont aussi aimé »")
    print("  Genres :", ", ".join(f"{g} ({n})" for g, n in genres.most_common(12)) + (" …" if len(genres) > 12 else ""))
    print(f"➡ Lancer l'application :   python app.py --catalog {out_name}")


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(errors="replace")
    except Exception:
        pass
    ap = argparse.ArgumentParser(description="Fusionne plusieurs catalogues BookerFinder")
    ap.add_argument("catalogs", nargs="*", default=["famous", "kaggle"],
                    help="catalogues à fusionner, par ordre de priorité (famous, kaggle, demo ou un dossier de data/)")
    ap.add_argument("--out", default="all", help="dossier de sortie dans backend/data/ (défaut : all)")
    a = ap.parse_args()
    print(f"[BookerFinder] fusion de : {', '.join(a.catalogs)} → data/{a.out}")
    merge(a.catalogs, a.out)
