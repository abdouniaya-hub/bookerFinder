"""BookerFinder AI — API REST (Flask).

Lancement :
    pip install -r requirements.txt
    python app.py            # descripteur visuel "fait main" (132 dim.)
    python app.py --cnn      # + embedding ResNet-50 (si torch/torchvision installés)
    python app.py --catalog kaggle   # catalogue Kaggle exporté par notebooks/BookerFinder_Training.ipynb

Puis ouvrir http://127.0.0.1:5000  (interface web)  — documentation des routes : GET /api
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import time
from pathlib import Path

import numpy as np
from flask import Flask, g, jsonify, request, send_from_directory

from cbir import CoverIndex, dominant_colors, load_image, make_extractor
from nlp import FAMILY, TextEngine

ROOT = Path(__file__).parent
DATA = ROOT / "data"
FRONT = ROOT.parent / "frontend"
DB_PATH = DATA / "library.db"

app = Flask(__name__)
STATE: dict = {}


# --------------------------------------------------------------------------- initialisation
def cover_file(b: dict) -> str:
    return b.get("cover_file") or f"{b['id']}.png"


def init(use_cnn: bool = False, catalog: str = "demo"):
    cat_dir = DATA if catalog == "demo" else (DATA / catalog if (DATA / catalog).exists() else Path(catalog))
    if not (cat_dir / "books.json").exists():
        raise SystemExit(f"Catalogue introuvable : {cat_dir / 'books.json'} — exécutez d'abord notebooks/BookerFinder_Training.ipynb")
    raw = json.loads((cat_dir / "books.json").read_text(encoding="utf-8"))
    books = raw["books"]
    t0 = time.time()
    extractor = make_extractor(use_cnn)
    index = CoverIndex(extractor, {b["id"]: str(cat_dir / "covers" / cover_file(b)) for b in books})
    STATE.update(books=books, by_id={b["id"]: b for b in books}, theme_groups=raw["theme_groups"],
                 index=index, text=TextEngine(books), extractor=extractor.name,
                 catalog=catalog, covers_dir=cat_dir / "covers", genre_model=None)
    print(f"[BookerFinder] catalogue « {catalog} » : {len(books)} couvertures indexées ({extractor.name}) en {time.time() - t0:.1f}s")
    model_path = ROOT / "models" / "genre_classifier.joblib"
    if model_path.exists():
        try:
            import joblib
            gm = joblib.load(model_path)
            if gm["features"] == "cnn" and not hasattr(extractor, "model"):
                print("[BookerFinder] modèle de genre CNN trouvé : lancez avec --cnn pour l'activer")
            else:
                STATE["genre_model"] = gm
                print(f"[BookerFinder] modèle « genre prédit » chargé : {gm['name']} ({gm['accuracy']:.0%} d'exactitude)")
        except Exception as exc:
            print(f"[BookerFinder] modèle de genre illisible ({exc})")
    with sqlite3.connect(DB_PATH) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS favorites (user TEXT, book_id TEXT, created REAL, PRIMARY KEY(user, book_id));
        CREATE TABLE IF NOT EXISTS collections (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, name TEXT, created REAL);
        CREATE TABLE IF NOT EXISTS collection_items (collection_id INTEGER, book_id TEXT, PRIMARY KEY(collection_id, book_id));
        CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, type TEXT, query TEXT, results TEXT, created REAL);
        """)


def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_):
    conn = g.pop("db", None)
    if conn:
        conn.close()


def user() -> str:
    return request.headers.get("X-User", "demo")


def log(kind: str, query: str, ids: list[str]):
    db().execute("INSERT INTO history(user, type, query, results, created) VALUES (?,?,?,?,?)",
                 (user(), kind, query, json.dumps(ids), time.time()))
    db().commit()


def public(b: dict) -> dict:
    return {k: b[k] for k in ("id", "title", "author", "year", "genre", "themes", "description", "rating", "ratings_count") if k in b} | {
        "subtitle": b.get("subtitle"), "edition_of": b.get("editionOf"), "cover_url": f"/covers/{cover_file(b)}"}


def work(b: dict) -> str:
    return b.get("editionOf") or b["id"]


# --------------------------------------------------------------------------- routes générales
@app.get("/")
def home():
    """Sert l'interface ; avec un catalogue Kaggle, celui-ci est injecté dans la page."""
    html = (FRONT / "index.html").read_text(encoding="utf-8")
    cfg = {"api": True, "genreModel": STATE.get("genre_model") is not None}
    inject = "<script>window.BF_API=" + json.dumps(cfg) + ";"
    if STATE["catalog"] != "demo":
        cat = [dict(b, coverUrl=f"/covers/{cover_file(b)}") for b in STATE["books"]]
        inject += "window.BF_CATALOG=" + json.dumps(cat, ensure_ascii=False).replace("</", "<\\/") + ";"
        inject += "window.BF_THEMES=" + json.dumps(STATE["theme_groups"], ensure_ascii=False).replace("</", "<\\/") + ";"
    inject += "</script>"
    return html.replace("<script>", inject + "<script>", 1), 200, {"Content-Type": "text/html; charset=utf-8"}


@app.get("/covers/<path:name>")
def covers(name):
    return send_from_directory(STATE["covers_dir"], name)


@app.get("/api")
def api_doc():
    return jsonify({
        "name": "BookerFinder AI API", "extractor": STATE["extractor"], "books": len(STATE["books"]),
        "catalog": STATE["catalog"], "genre_model": (STATE["genre_model"] or {}).get("name"),
        "routes": {
            "GET /api/books?q=": "catalogue / recherche textuelle classique",
            "GET /api/books/<id>": "fiche d'un livre",
            "POST /api/search/visual": "A. Visual Book Search — multipart 'image'",
            "POST /api/search/memory": "B. Memory Search — JSON {text}",
            "GET /api/discover?theme=|ref=": "C. Thematic Book Discovery",
            "GET /api/books/<id>/similar?wv=&wt=&ws=": "D. Recommandations multi-critères",
            "GET /api/books/<id>/also-liked": "D. Les lecteurs ont aussi aimé (filtrage collaboratif goodbooks-10k)",
            "GET|POST|DELETE /api/library/favorites[/<id>]": "E. Bibliothèque — favoris",
            "GET|POST /api/library/collections, POST /api/library/collections/<cid>/books": "E. Collections",
            "GET /api/library/history": "E. Historique des recherches",
            "POST /api/predict/genre": "Genre prédit à partir de la couverture (modèle entraîné dans le notebook)",
        }})


@app.get("/api/books")
def list_books():
    q = request.args.get("q", "").strip()
    books = STATE["books"]
    if q:
        from nlp import norm
        nq = norm(q)
        books = [b for b in books if nq in norm(" ".join([b["title"], b.get("subtitle") or "", b["author"], b["genre"], str(b["year"]), *b["themes"]]))]
        log("text", q, [b["id"] for b in books[:3]])
    return jsonify([public(b) for b in books])


@app.get("/api/books/<bid>")
def get_book(bid):
    b = STATE["by_id"].get(bid)
    if not b:
        return jsonify(error="Livre introuvable"), 404
    f = STATE["index"].features[bid]
    return jsonify(public(b) | {"dominant_colors": dominant_colors(f),
                                "editions": [public(x) for x in STATE["books"] if work(x) == work(b) and x["id"] != bid]})


# --------------------------------------------------------------------------- A. recherche par image
@app.post("/api/search/visual")
def visual_search():
    file = request.files.get("image")
    if not file:
        return jsonify(error="Champ 'image' manquant (multipart/form-data)"), 400
    try:
        img = load_image(file.read())
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    k = int(request.args.get("k", 12))
    q, res = STATE["index"].search(img, k)
    top_id, top = res[0]
    rival = next((s for bid, s in res if work(STATE["by_id"][bid]) != work(STATE["by_id"][top_id])), None)
    same = top["score"] >= 0.7 and (rival is None or top["score"] - rival["score"] >= 0.04)
    out = []
    for i, (bid, s) in enumerate(res):
        b = STATE["by_id"][bid]
        if i == 0 and same: cat = "Même livre"
        elif same and work(b) == work(STATE["by_id"][top_id]): cat = "Autre édition"
        elif s["score"] >= 0.6: cat = "Couverture similaire"
        else: cat = "Style graphique proche"
        out.append(public(b) | {"category": cat, "similarity": {k2: round(float(v), 4) for k2, v in s.items()}})
    log("visual", file.filename or "image", [r["id"] for r in out[:3]])
    return jsonify({"query": {"dominant_colors": dominant_colors(q), "brightness": round(q["brightness"], 3),
                              "cover_detected": q["cropped"], "extractor": STATE["extractor"]}, "results": out})


# --------------------------------------------------------------------------- genre prédit (modèle entraîné)
@app.post("/api/predict/genre")
def predict_genre():
    gm = STATE.get("genre_model")
    if gm is None:
        return jsonify(error="Aucun modèle de genre : exécutez notebooks/BookerFinder_Training.ipynb"), 404
    file = request.files.get("image")
    if not file:
        return jsonify(error="Champ 'image' manquant (multipart/form-data)"), 400
    try:
        img = load_image(file.read())
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    ex = STATE["index"].ex
    f = ex.extract(img, crop=True)
    x = f["cnn"] if gm["features"] == "cnn" else np.concatenate([f["hsv"], f["grid"], f["edges"]])
    proba = gm["model"].predict_proba(x.reshape(1, -1))[0]
    top = np.argsort(-proba)[:3]
    return jsonify({"model": gm["name"], "accuracy": gm["accuracy"],
                    "predictions": [{"genre": str(gm["model"].classes_[i]), "probability": round(float(proba[i]), 4)} for i in top]})


# --------------------------------------------------------------------------- B. recherche par souvenirs
@app.post("/api/search/memory")
def memory_search():
    text = (request.get_json(silent=True) or {}).get("text", "").strip()
    if not text:
        return jsonify(error="Décrivez au moins un souvenir (champ 'text')"), 400
    crit, res = STATE["text"].memory_search(text, STATE["index"].features)
    log("memory", text, [r["id"] for r in res[:3]])
    return jsonify({"criteria": crit, "results": [public(STATE["by_id"][r["id"]]) | r for r in res]})


# --------------------------------------------------------------------------- C. découverte thématique
@app.get("/api/discover")
def discover():
    te, books = STATE["text"], STATE["books"]
    theme = request.args.get("theme")
    if theme:
        words = STATE["theme_groups"].get(theme)
        if words is None:
            return jsonify(error="Thème inconnu", themes=list(STATE["theme_groups"])), 404
        cos = te.query(" ".join(words) + " " + theme)
        scored = sorted(((len(set(b["themes"]) & set(words)) * 0.6 + cos[i], b) for i, b in enumerate(books) if not b.get("editionOf")),
                        key=lambda x: -x[0])
        log("theme", theme, [b["id"] for s, b in scored[:3]])
        return jsonify({"theme": theme, "results": [public(b) | {"score": round(float(s), 4)} for s, b in scored if s > 0.15]})
    ref = STATE["by_id"].get(request.args.get("ref", ""))
    if not ref:
        return jsonify(themes=list(STATE["theme_groups"]))
    others = [b for b in books if work(b) != work(ref)]
    fam = FAMILY.get(ref["genre"], ref["genre"])
    sem = {b["id"]: te.semantic(ref["id"], b["id"]) for b in others}
    same_subject = sorted([b for b in others if set(b["themes"]) & set(ref["themes"])],
                          key=lambda b: -len(set(b["themes"]) & set(ref["themes"])) / len(set(b["themes"]) | set(ref["themes"])))[:8]
    same_genre = sorted([b for b in others if FAMILY.get(b["genre"], b["genre"]) == fam], key=lambda b: -sem[b["id"]])
    ideas = sorted(others, key=lambda b: -sem[b["id"]])[:8]
    max_sem = max(sem.values()) or 1
    compl = sorted([b for b in others if FAMILY.get(b["genre"], b["genre"]) != fam],
                   key=lambda b: -(0.5 * sem[b["id"]] / max_sem + 0.5 * te.thematic(ref, b)))[:8]
    return jsonify({"reference": public(ref), "same_subject": [public(b) for b in same_subject],
                    "same_genre": [public(b) for b in same_genre], "shared_ideas": [public(b) for b in ideas],
                    "complementary": [public(b) for b in compl]})


# --------------------------------------------------------------------------- D. recommandations
@app.get("/api/books/<bid>/similar")
def similar(bid):
    a = STATE["by_id"].get(bid)
    if not a:
        return jsonify(error="Livre introuvable"), 404
    wv, wt, ws = (float(request.args.get(k, d)) for k, d in (("wv", 0.35), ("wt", 0.35), ("ws", 0.30)))
    idx, te = STATE["index"], STATE["text"]
    others = [b for b in STATE["books"] if work(b) != work(a)]
    vis = np.array([idx.ex.similarity(idx.features[a["id"]], idx.features[b["id"]])["score"] for b in others])
    vis = (vis - vis.min()) / ((vis.max() - vis.min()) or 1)
    sem = np.array([te.semantic(a["id"], b["id"]) for b in others])
    sem = sem / (sem.max() or 1)
    the = np.array([te.thematic(a, b) for b in others])
    total = (wv * vis + wt * the + ws * sem) / ((wv + wt + ws) or 1)
    order = np.argsort(-total)[: int(request.args.get("k", 8))]
    return jsonify([public(others[i]) | {"score": round(float(total[i]), 4), "visual": round(float(vis[i]), 4),
                                         "thematic": round(float(the[i]), 4), "semantic": round(float(sem[i]), 4)} for i in order])


@app.get("/api/books/<bid>/also-liked")
def also_liked(bid):
    """Filtrage collaboratif (goodbooks-10k, SVD entraînée dans le notebook) : « les lecteurs ont aussi aimé »."""
    b = STATE["by_id"].get(bid)
    if not b:
        return jsonify(error="Livre introuvable"), 404
    return jsonify([public(STATE["by_id"][x["id"]]) | {"score": x["score"]} for x in b.get("also_liked", []) if x["id"] in STATE["by_id"]])


# --------------------------------------------------------------------------- E. bibliothèque personnelle
@app.route("/api/library/favorites", methods=["GET", "POST"])
def favorites():
    if request.method == "POST":
        bid = (request.get_json(silent=True) or {}).get("book_id")
        if bid not in STATE["by_id"]:
            return jsonify(error="Livre introuvable"), 404
        db().execute("INSERT OR IGNORE INTO favorites VALUES (?,?,?)", (user(), bid, time.time())); db().commit()
    rows = db().execute("SELECT book_id FROM favorites WHERE user=? ORDER BY created DESC", (user(),)).fetchall()
    return jsonify([public(STATE["by_id"][r["book_id"]]) for r in rows])


@app.delete("/api/library/favorites/<bid>")
def unfavorite(bid):
    db().execute("DELETE FROM favorites WHERE user=? AND book_id=?", (user(), bid)); db().commit()
    return jsonify(ok=True)


@app.route("/api/library/collections", methods=["GET", "POST"])
def collections():
    if request.method == "POST":
        name = (request.get_json(silent=True) or {}).get("name", "").strip()
        if not name:
            return jsonify(error="Nom de collection requis"), 400
        db().execute("INSERT INTO collections(user, name, created) VALUES (?,?,?)", (user(), name, time.time())); db().commit()
    cols = db().execute("SELECT id, name FROM collections WHERE user=? ORDER BY created", (user(),)).fetchall()
    out = []
    for c in cols:
        ids = [r["book_id"] for r in db().execute("SELECT book_id FROM collection_items WHERE collection_id=?", (c["id"],))]
        out.append({"id": c["id"], "name": c["name"], "books": [public(STATE["by_id"][i]) for i in ids]})
    return jsonify(out)


@app.post("/api/library/collections/<int:cid>/books")
def add_to_collection(cid):
    bid = (request.get_json(silent=True) or {}).get("book_id")
    if bid not in STATE["by_id"]:
        return jsonify(error="Livre introuvable"), 404
    if not db().execute("SELECT 1 FROM collections WHERE id=? AND user=?", (cid, user())).fetchone():
        return jsonify(error="Collection introuvable"), 404
    db().execute("INSERT OR IGNORE INTO collection_items VALUES (?,?)", (cid, bid)); db().commit()
    return jsonify(ok=True)


@app.get("/api/library/history")
def history():
    rows = db().execute("SELECT type, query, results, created FROM history WHERE user=? ORDER BY created DESC LIMIT 50", (user(),)).fetchall()
    return jsonify([{"type": r["type"], "query": r["query"], "results": json.loads(r["results"]), "created": r["created"]} for r in rows])


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="BookerFinder AI — serveur")
    ap.add_argument("--cnn", action="store_true", help="utiliser l'embedding ResNet-50 (torch requis)")
    ap.add_argument("--catalog", default="demo", help="demo (34 livres) | kaggle (exporté par le notebook) | chemin d'un dossier")
    ap.add_argument("--port", type=int, default=5000)
    args = ap.parse_args()
    init(args.cnn, args.catalog)
    app.run(host="127.0.0.1", port=args.port, debug=False)
