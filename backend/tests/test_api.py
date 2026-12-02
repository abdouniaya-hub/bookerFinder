"""Tests de bout en bout de l'API + évaluation de la recherche visuelle.

    cd backend && python tests/test_api.py      (ou : pytest tests/)

L'évaluation CBIR simule, pour chaque livre du catalogue, une photo prise au téléphone
(fond bois, rotation, variation d'éclairage, bruit) puis mesure la précision top-1 / top-3.
"""
import io
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as server  # noqa: E402

rng = np.random.default_rng(42)


def simulate_photo(cover_path: str) -> bytes:
    cover = cv2.imread(cover_path)
    cover = cv2.resize(cover, (300, 450))
    canvas = np.zeros((560, 420, 3), np.float32)
    grad = np.linspace(0, 1, 560)[:, None, None]
    canvas[:] = (1 - grad) * np.array([88, 123, 155]) + grad * np.array([56, 82, 110])  # bois (BGR)
    angle = rng.uniform(-3, 3)
    m = cv2.getRotationMatrix2D((150, 225), angle, 1.0)
    m[:, 2] += [60, 55]
    warped = cv2.warpAffine(cover, m, (420, 560), borderValue=(0, 0, 0))
    mask = cv2.warpAffine(np.ones((450, 300), np.float32), m, (420, 560))[..., None]
    canvas = canvas * (1 - mask) + warped.astype(np.float32) * mask * rng.uniform(0.85, 1.05)
    canvas += rng.normal(0, 6, canvas.shape)
    ok, buf = cv2.imencode(".jpg", np.clip(canvas, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 85])
    return buf.tobytes()


def main():
    server.DB_PATH = Path(__file__).resolve().parents[1] / "data" / "test_library.db"
    server.DB_PATH.unlink(missing_ok=True)
    server.init(use_cnn="--cnn" in sys.argv)
    c = server.app.test_client()

    assert c.get("/api").status_code == 200
    assert len(c.get("/api/books").json) == len(server.STATE["books"])
    assert c.get("/api/books?q=camus").json[0]["author"] == "Albert Camus"

    # --- A. Visual Search : précision sur photos simulées
    top1 = top3 = 0
    books = server.STATE["books"]
    for b in books:
        data = simulate_photo(str(server.DATA / "covers" / f"{b['id']}.png"))
        r = c.post("/api/search/visual", data={"image": (io.BytesIO(data), "photo.jpg")}, content_type="multipart/form-data").json
        ids = [x["id"] for x in r["results"]]
        top1 += ids[0] == b["id"]
        top3 += b["id"] in ids[:3]
    print(f"[A] Visual Search — top-1 : {top1}/{len(books)} ({top1 / len(books):.0%}) · top-3 : {top3}/{len(books)} ({top3 / len(books):.0%})")
    assert top1 / len(books) >= 0.8

    # --- B. Memory Search
    text = ("Je me rappelle d'une couverture bleue. Il y avait une silhouette au centre de la couverture. "
            "Le titre était probablement écrit en blanc. Je crois que c'était un roman fantastique.")
    r = c.post("/api/search/memory", json={"text": text}).json
    print("[B] Memory Search — critères :", json.dumps({k: v for k, v in r["criteria"].items() if v}, ensure_ascii=False))
    print("    résultats :", [(x["title"], x["score"]) for x in r["results"][:3]])
    assert r["criteria"]["cover_colors"] == ["bleu"] and r["criteria"]["title_colors"] == ["blanc"]
    r2 = c.post("/api/search/memory", json={"text": "Une couverture sombre avec une lune et un château, le titre en jaune."}).json
    print("    2e requête :", [(x["title"], x["score"]) for x in r2["results"][:3]])

    # --- C. Thematic Discovery
    r = c.get("/api/discover?theme=Psychologie").json
    print("[C] Thème Psychologie :", [x["title"] for x in r["results"]])
    r = c.get("/api/discover?ref=frankl").json
    print("    Réf. Frankl — idées communes :", [x["title"] for x in r["shared_ideas"][:4]])

    # --- D. Recommandations
    r = c.get("/api/books/seigneur-anneaux/similar").json
    print("[D] Similaires au Seigneur des Anneaux :", [(x["title"], x["score"]) for x in r[:4]])
    assert r[0]["id"] in {"hobbit", "nom-du-vent", "harry-potter"}

    # --- E. Bibliothèque
    assert c.post("/api/library/favorites", json={"book_id": "dune"}).status_code == 200
    cid = c.post("/api/library/collections", json={"name": "Science-fiction"}).json[0]["id"]
    c.post(f"/api/library/collections/{cid}/books", json={"book_id": "fondation"})
    assert c.get("/api/library/collections").json[0]["books"][0]["id"] == "fondation"
    assert len(c.get("/api/library/history").json) >= len(books)
    print("[E] Bibliothèque : favoris, collections et historique OK")
    server.DB_PATH.unlink(missing_ok=True)
    print("\nTous les tests sont passés ✔")


def test_all():
    main()


if __name__ == "__main__":
    main()
