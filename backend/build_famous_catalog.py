"""
BookerFinder AI — construction d'un catalogue de livres célèbres (Open Library)
==============================================================================

Lit la liste `data/famous_titles.txt` (Titre | Auteur | Genre), puis pour chaque livre :
  1. cherche le livre avec l'API officielle Open Library (search.json) ;
  2. récupère le résumé de l'œuvre (works/<id>.json) ;
  3. télécharge la vraie couverture (covers.openlibrary.org, par identifiant de couverture).

Résultat : `data/famous/books.json` + `data/famous/covers/*.jpg`, au même format que le
catalogue de démonstration. Ensuite :

    python app.py --catalog famous

Usage :
    python build_famous_catalog.py                       # toute la liste
    python build_famous_catalog.py --limit 10            # essai rapide sur 10 livres
    python build_famous_catalog.py --email vous@mail.com # (recommandé) contact envoyé à Open Library
    python build_famous_catalog.py --list mes_livres.txt # votre propre liste

Règles d'Open Library respectées : une requête à la fois avec une pause entre deux appels, un
User-Agent qui identifie le projet, couvertures demandées par identifiant de couverture, et mise
en cache. Relancer le script ne retélécharge pas les livres déjà importés : il reprend là où il
s'était arrêté.
Données Open Library : CC0 (domaine public). Les couvertures restent la propriété de leurs
éditeurs : catalogue réservé à un usage personnel / pédagogique.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent
DATA = ROOT / "data"
API = "https://openlibrary.org"
COVERS = "https://covers.openlibrary.org/b/id/{}-L.jpg?default=false"
PAUSE = 1.0           # secondes entre deux appels à l'API
USER_AGENT = "BookerFinderAI/1.0 (student project{})"

# Sujets Open Library (anglais) -> thèmes en français utilisés par l'application
SUBJECT_THEMES = [
    (("self-help", "self-actualization", "self-improvement", "personal development"), "développement personnel"),
    (("success",), "réussite"), (("habit",), "habitudes"), (("motivation",), "motivation"),
    (("productivity", "time management"), "productivité"), (("happiness",), "bonheur"),
    (("personality", "typology", "temperament"), "personnalité"),
    (("interpersonal", "communication", "conversation"), "communication"),
    (("relationship", "marriage", "couples"), "relations"), (("leadership",), "leadership"),
    (("management", "business", "entrepreneur", "startup"), "entreprise"),
    (("finance", "money", "wealth", "investment", "investing", "rich"), "argent"),
    (("psychology", "psychological", "cognition", "behavior"), "psychologie"),
    (("emotion",), "émotions"), (("mental health", "trauma", "anxiety", "depression"), "santé mentale"),
    (("mindfulness", "meditation", "spiritual", "spirituality"), "spiritualité"),
    (("philosophy", "philosophical", "stoic", "ethics", "existential"), "philosophie"),
    (("religion", "god", "faith"), "religion"), (("history", "historical"), "histoire"),
    (("science", "physics", "evolution", "biology"), "science"), (("power", "politic", "government"), "pouvoir"),
    (("totalitarian", "dystopia", "surveillance"), "dystopie"), (("war", "soldier", "battle"), "guerre"),
    (("love", "romance", "love stories"), "amour"), (("friendship", "friends"), "amitié"),
    (("family", "fathers", "mothers", "sisters", "brothers"), "famille"), (("death", "grief"), "mort"),
    (("coming of age", "teenage", "adolescence", "high school"), "adolescence"),
    (("children", "childhood"), "enfance"), (("magic", "wizard", "witch"), "magie"),
    (("dragon",), "dragons"), (("fantasy",), "fantasy"), (("quest",), "quête"),
    (("science fiction", "space", "alien", "robot", "artificial intelligence"), "science-fiction"),
    (("future",), "futur"), (("detective", "investigation", "sherlock", "poirot"), "enquête"),
    (("murder", "crime", "criminal", "mafia"), "crime"), (("mystery",), "mystère"),
    (("suspense", "thriller"), "suspense"), (("horror", "vampire", "monster", "ghost"), "horreur"),
    (("adventure", "voyage", "travel", "sea", "island"), "aventure"),
    (("society", "social", "class"), "société"), (("racism", "race relations", "injustice", "slavery"), "injustice"),
    (("freedom", "liberty"), "liberté"), (("revenge",), "vengeance"), (("identity",), "identité"),
    (("survival",), "survie"), (("biography", "autobiography", "memoir"), "biographie"),
    (("women", "feminism"), "condition féminine"), (("poetry", "poems"), "poésie"),
]
GENRE_DEFAULT_THEMES = {
    "Développement personnel": ["développement personnel", "réussite"], "Psychologie": ["psychologie", "émotions"],
    "Business & Finance": ["argent", "entreprise"], "Biographie": ["biographie", "destin"],
    "Philosophie": ["philosophie", "sagesse"], "Essai historique": ["histoire", "humanité"],
    "Fantasy": ["fantasy", "magie"], "Science-fiction": ["science-fiction", "futur"],
    "Dystopie": ["dystopie", "pouvoir"], "Policier": ["enquête", "crime"], "Thriller": ["suspense", "crime"],
    "Roman classique": ["société", "destin"], "Romance classique": ["amour", "société"],
    "Roman contemporain": ["relations", "société"], "Aventure": ["aventure", "voyage"],
    "Horreur gothique": ["horreur", "mort"], "Conte philosophique": ["philosophie", "enfance"],
    "Conte initiatique": ["quête", "spiritualité"], "Poésie": ["poésie", "sagesse"],
}


# --------------------------------------------------------------------------- utilitaires
def slug(text: str) -> str:
    s = unicodedata.normalize("NFKD", re.sub(r"['’]", "", text)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60] or "livre"


def norm(text: str) -> str:
    return " ".join(slug(text).split("-"))


class Client:
    """Accès HTTP poli : pause, User-Agent, cache disque, nouvelles tentatives."""

    def __init__(self, cache_dir: Path, email: str | None):
        self.cache = cache_dir
        self.cache.mkdir(parents=True, exist_ok=True)
        self.ua = USER_AGENT.format(f"; {email}" if email else "")
        self.last = 0.0

    def _get(self, url: str) -> bytes | None:
        for attempt in range(4):
            wait = PAUSE - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
            try:
                req = urllib.request.Request(url, headers={"User-Agent": self.ua})
                with urllib.request.urlopen(req, timeout=30) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
                if e.code in (403, 429, 500, 502, 503, 504):
                    pause = 30 * (attempt + 1)
                    print(f"      … le serveur demande de ralentir (HTTP {e.code}), pause de {pause} s")
                    time.sleep(pause)
                    continue
                raise
            except (urllib.error.URLError, TimeoutError) as e:
                print(f"      … problème réseau ({e}), nouvel essai")
                time.sleep(5 * (attempt + 1))
        return None

    def json(self, url: str):
        key = self.cache / (hashlib.sha1(url.encode()).hexdigest() + ".json")
        if key.exists():
            return json.loads(key.read_text(encoding="utf-8"))
        raw = self._get(url)
        data = json.loads(raw) if raw else None
        key.write_text(json.dumps(data), encoding="utf-8")
        return data

    def file(self, url: str, dest: Path) -> bool:
        if dest.exists() and dest.stat().st_size > 1000:
            return True
        raw = self._get(url)
        if not raw or len(raw) < 1000:       # absence de couverture / image vide
            return False
        dest.write_bytes(raw)
        return True


# --------------------------------------------------------------------------- étapes
def read_list(path: Path) -> list[tuple[str, str, str]]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) < 2:
            print(f"   ligne ignorée (format « Titre | Auteur | Genre ») : {line}")
            continue
        rows.append((parts[0], parts[1], parts[2] if len(parts) > 2 and parts[2] else "Roman contemporain"))
    return rows


FIELDS = "key,title,author_name,first_publish_year,cover_i,subject,edition_count,ratings_average,ratings_count,isbn"


def search(cl: Client, title: str, author: str) -> dict | None:
    queries = [{"title": title, "author": author}, {"q": f"{title} {author}"}, {"title": title}]
    want = set(norm(title).split())
    for q in queries:
        url = f"{API}/search.json?" + urllib.parse.urlencode({**q, "fields": FIELDS, "limit": 10})
        res = cl.json(url) or {}
        docs = [d for d in res.get("docs", []) if d.get("cover_i")]
        if not docs:
            continue

        def score(d):
            words = set(norm(d.get("title", "")).split())
            overlap = len(want & words) / max(1, len(want))
            same_author = any(norm(author).split()[-1:] == norm(a).split()[-1:] for a in d.get("author_name", []))
            return (overlap >= 0.6, same_author, d.get("edition_count", 0))

        best = max(docs, key=score)
        if score(best)[0]:
            return best
    return None


def clean_description(desc) -> str:
    if isinstance(desc, dict):
        desc = desc.get("value", "")
    if not desc:
        return ""
    desc = re.split(r"\n-{3,}|\n\*{3,}|\(\[source\]|\[source\]|Contains:", desc)[0]
    desc = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", desc)        # liens markdown
    desc = re.sub(r"\[\d+\]:\s*\S+", "", desc)
    desc = re.sub(r"[*_#>]", "", desc)
    desc = re.sub(r"\s+", " ", desc).strip()
    if len(desc) > 700:
        cut = desc[:700]
        desc = cut[: cut.rfind(". ") + 1] if ". " in cut else cut + "…"
    return desc


def themes_from(subjects: list[str], genre: str) -> list[str]:
    text = " | ".join(s.lower() for s in subjects[:80])
    found = Counter()
    for keys, theme in SUBJECT_THEMES:
        n = sum(text.count(k) for k in keys)
        if n:
            found[theme] += n
    themes = [t for t, _ in found.most_common(6)]
    for t in GENRE_DEFAULT_THEMES.get(genre, []):
        if len(themes) >= 6:
            break
        if t not in themes:
            themes.append(t)
    return themes[:6]


def build(args) -> None:
    try:
        sys.stdout.reconfigure(errors="replace")   # consoles Windows sans UTF-8
    except Exception:
        pass
    out = DATA / args.out
    covers = out / "covers"
    covers.mkdir(parents=True, exist_ok=True)
    cl = Client(out / ".cache", args.email)
    rows = read_list(Path(args.list))
    if args.limit:
        rows = rows[: args.limit]
    print(f"[BookerFinder] {len(rows)} livres à importer depuis Open Library → {out}")

    books, seen, missing = [], set(), []
    for i, (title, author, genre) in enumerate(rows, 1):
        print(f"  [{i:>3}/{len(rows)}] {title} — {author}")
        doc = search(cl, title, author)
        if not doc:
            print("      ✘ introuvable ou sans couverture")
            missing.append(f"{title} | {author}")
            continue
        if doc["key"] in seen:
            print("      (déjà importé)")
            continue
        seen.add(doc["key"])
        bid = slug(title)
        while any(b["id"] == bid for b in books):
            bid += "-2"
        cover_file = f"{bid}.jpg"
        if not cl.file(COVERS.format(doc["cover_i"]), covers / cover_file):
            print("      ✘ couverture indisponible")
            missing.append(f"{title} | {author}")
            continue
        work = cl.json(f"{API}{doc['key']}.json") or {}
        subjects = (doc.get("subject") or []) + (work.get("subjects") or [])
        themes = themes_from(subjects, genre)
        year = doc.get("first_publish_year")
        desc = clean_description(work.get("description"))
        if not desc:
            desc = (f"« {title} » est un livre de {author}" + (f", publié pour la première fois en {year}" if year else "") +
                    f". Genre : {genre.lower()}. Thèmes abordés : {', '.join(themes)}.")
        book = {
            "id": bid, "title": title, "author": author, "year": year or "", "genre": genre,
            "themes": themes, "description": desc, "cover_file": cover_file,
            "openlibrary": f"{API}{doc['key']}", "source": "Open Library",
        }
        if doc.get("ratings_count", 0) >= 5 and doc.get("ratings_average"):
            book.update(rating=round(float(doc["ratings_average"]), 2), ratings_count=int(doc["ratings_count"]),
                        rating_source="Open Library")
        books.append(book)
        print(f"      ✔ {year or '?'} · {', '.join(themes[:3])}")

    if not books:
        sys.exit("Aucun livre importé : vérifiez votre connexion Internet.")
    by_genre: dict[str, Counter] = {}
    for b in books:
        by_genre.setdefault(b["genre"], Counter()).update(b["themes"])
    theme_groups = {g: [t for t, _ in c.most_common(6)] for g, c in sorted(by_genre.items())}
    (out / "books.json").write_text(json.dumps({"source": "Open Library", "books": books, "theme_groups": theme_groups},
                                               ensure_ascii=False, indent=1), encoding="utf-8")
    if missing:
        (out / "introuvables.txt").write_text("\n".join(missing), encoding="utf-8")
    print(f"\n[BookerFinder] {len(books)} livres importés, {len(missing)} introuvables"
          + (f" (liste dans {out / 'introuvables.txt'})" if missing else ""))
    print(f"➡ Lancer l'application avec ce catalogue :   python app.py --catalog {args.out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Construit un catalogue de livres célèbres depuis Open Library")
    ap.add_argument("--list", default=str(DATA / "famous_titles.txt"), help="fichier « Titre | Auteur | Genre »")
    ap.add_argument("--out", default="famous", help="nom du dossier de sortie dans backend/data/")
    ap.add_argument("--limit", type=int, default=0, help="n'importer que les N premiers livres (test)")
    ap.add_argument("--email", default=None, help="votre e-mail, transmis à Open Library dans le User-Agent")
    build(ap.parse_args())
