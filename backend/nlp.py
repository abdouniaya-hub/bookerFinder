"""BookerFinder AI — Traitement du langage naturel et recommandation.

* TF-IDF (scikit-learn) + similarité cosinus sur les descriptions et métadonnées.
* Memory Search : transformation d'une description libre en critères de recherche
  (couleurs de couverture / du titre, motifs, disposition, ambiance, genre, mots-clés).
* Recommandation hybride : visuelle + thématique + sémantique.
"""
from __future__ import annotations

import re
import unicodedata

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

STOP = set("""a au aux avec ce ces dans de des du elle en et eux il ils je la le les leur lui ma mais me meme mes moi mon ne nos
notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous c d j l m n s t y ete etre
avoir est sont etait etaient fait faire plus tres tout tous toute toutes cette cet comme sans sous entre vers chez apres avant puis
alors donc ainsi aussi bien peu encore jamais toujours deja dont lorsqu quand si rien rappelle souviens crois pense peut probablement
avait livre roman histoire couverture titre ecrit ecrite centre milieu haut bas gauche droite dessus dessous fond image souvenir
rappel croire genre style quelque chose""".split())


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    return re.sub(r"[̀-ͯ]", "", s).replace("'", " ").replace("’", " ")


def stem(w: str) -> str:
    if len(w) > 5:
        w = re.sub(r"(ements|ement|ations|ation|ismes|isme|euses|euse|eux|ites|ite|iques|ique|ees|es|s|e)$", "", w)
    return w


def tokenize(s: str) -> list[str]:
    return [stem(w) for w in re.split(r"[^a-z0-9]+", norm(s)) if len(w) > 1 and w not in STOP]


COLOR_WORDS = {
    "bleu": ["bleu", "bleue", "bleus", "bleues", "azur", "marine", "blue", "navy"], "rouge": ["rouge", "rouges", "bordeaux", "ecarlate", "red"],
    "vert": ["vert", "verte", "verts", "vertes", "emeraude", "green"], "jaune": ["jaune", "jaunes", "dore", "doree", "dores", "yellow", "gold"],
    "orange": ["orange", "oranges", "orangee"], "noir": ["noir", "noire", "noirs", "noires", "black"], "blanc": ["blanc", "blanche", "blancs", "blanches", "white"],
    "violet": ["violet", "violette", "violets", "mauve", "pourpre", "purple"], "rose": ["rose", "roses", "pink"], "gris": ["gris", "grise", "grey", "gray", "argente"],
    "marron": ["marron", "brun", "brune", "brown"], "beige": ["beige", "creme", "ivoire", "sable"], "turquoise": ["turquoise", "cyan", "teal"],
}
MOTIFS = [
    ("silhouette", ["silhouette", "silhouette-small"], ["silhouette", "personnage", "homme", "femme", "garcon", "fille", "enfant", "figure", "personne"]),
    ("lune", ["moon", "moon-big"], ["lune", "moon"]), ("soleil", ["sun", "sun-rays"], ["soleil", "sun", "rayons"]),
    ("étoiles", ["stars", "snow"], ["etoile", "etoiles", "etoilee", "stars", "constellation"]),
    ("montagne", ["mountain"], ["montagne", "montagnes", "sommet", "rocher", "colline"]),
    ("mer / vagues", ["waves", "bubbles", "submarine"], ["mer", "ocean", "vague", "vagues", "eau", "marin"]),
    ("château", ["castle", "castle-small"], ["chateau", "tour", "forteresse", "donjon"]), ("œil", ["eye"], ["oeil", "yeux", "regard", "eye"]),
    ("rose / fleur", ["rose"], ["fleur", "fleurs", "petale"]), ("feu / flammes", ["flames", "flames-small"], ["feu", "flamme", "flammes", "incendie"]),
    ("planète", ["planet", "planet-small", "orbits"], ["planete", "planetes", "astre", "globe", "asteroide", "orbite"]),
    ("anneau / cercle", ["ring", "geometric-circles", "geometric-split"], ["anneau", "bague", "cercle", "cercles", "rond"]),
    ("désert / dunes", ["dunes"], ["desert", "dune", "dunes"]), ("main", ["hand"], ["main", "mains"]), ("couronne", ["crown"], ["couronne", "roi"]),
    ("colonne", ["column"], ["colonne", "antique", "marbre"]), ("dragon", ["dragon-wing"], ["dragon", "aile", "ailes"]),
    ("formes géométriques", ["geometric-grid", "geometric-circles", "geometric-diamond", "geometric-split", "art-deco", "dots-growth"],
     ["geometrique", "geometriques", "formes", "carre", "carres", "losange", "triangle", "lignes", "points"]),
    ("chauves-souris", ["bats"], ["chauve", "chauves"]), ("éclair", ["lightning"], ["eclair", "orage", "foudre"]),
]
# mots-clés anglais : reconnaître le genre dans les catalogues Kaggle (genres en anglais)
GENRE_EN = {"Fantasy": ["fantasy"], "Science-fiction": ["science fiction", "sci-fi", "science-fiction"],
            "Policier": ["crime", "mystery", "thriller", "detective"], "Philosophie": ["philosophy"], "Psychologie": ["psychology"],
            "Développement personnel": ["self help", "self-help", "personal development"], "Romance": ["romance"],
            "Horreur / gothique": ["horror"], "Dystopie": ["dystopia", "dystopian"], "Aventure": ["adventure"], "Poésie": ["poetry"],
            "Conte": ["fairy tale", "children"]}
GENRES = [
    ("Fantasy", ["Fantasy"], ["magie"], ["fantastique", "fantasy", "magie", "magique", "sorcier", "sorciers", "elfe"]),
    ("Science-fiction", ["Science-fiction"], ["espace"], ["science-fiction", "sf", "futur", "futuriste", "espace", "galaxie"]),
    ("Policier", ["Policier"], ["enquête"], ["policier", "enquete", "detective", "crime", "meurtre", "polar", "thriller"]),
    ("Philosophie", ["Philosophie", "Roman philosophique", "Philosophie politique", "Conte philosophique"], ["philosophie"], ["philosophie", "philosophique", "philosophe", "existence", "absurde"]),
    ("Psychologie", ["Psychologie"], ["psychologie"], ["psychologie", "psychologique", "psy", "cerveau", "esprit", "inconscient"]),
    ("Développement personnel", ["Développement personnel"], ["développement personnel"], ["developpement", "motivation", "habitudes", "coaching"]),
    ("Romance", ["Romance classique"], ["amour"], ["romance", "romantique", "amour", "amoureux", "love"]),
    ("Horreur / gothique", ["Horreur gothique"], ["gothique"], ["horreur", "gothique", "vampire", "monstre", "effrayant", "peur"]),
    ("Dystopie", ["Dystopie"], ["totalitarisme"], ["dystopie", "dystopique", "totalitaire", "surveillance", "anticipation"]),
    ("Aventure", ["Aventure"], ["aventure"], ["aventure", "aventures", "exploration", "pirate", "tresor"]),
    ("Poésie", ["Poésie"], ["poésie"], ["poesie", "poemes", "poeme", "poete", "vers"]),
    ("Conte", ["Conte philosophique", "Conte initiatique"], [], ["conte", "fable"]),
]
FAMILY = {"Conte philosophique": "philo", "Roman philosophique": "philo", "Philosophie": "philo", "Philosophie politique": "philo",
          "Fantasy": "imaginaire", "Science-fiction": "imaginaire", "Dystopie": "anticipation", "Horreur gothique": "gothique",
          "Policier": "policier", "Romance classique": "classique", "Roman classique": "classique", "Poésie": "poesie",
          "Aventure": "aventure", "Conte initiatique": "devperso", "Développement personnel": "devperso", "Psychologie": "psycho",
          "Essai historique": "essai"}


def hex_color_name(hexstr: str) -> str:
    import colorsys
    from cbir import color_names
    n = int(hexstr.lstrip("#")[:6], 16)
    h, s, v = colorsys.rgb_to_hsv(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
    return str(color_names(np.array([h * 360]), np.array([s]), np.array([v]))[0])


def parse_memory(text: str) -> dict:
    crit = {"cover_colors": [], "title_colors": [], "motifs": [], "genres": [], "layout": None, "mood": None, "rest": ""}
    used = set()
    for cl in re.split(r"[.;!?\n,]+| mais ", norm(text)):
        words = [w for w in re.split(r"[^a-z0-9-]+", cl) if w]
        is_title = bool(re.search(r"\b(titre|ecrit|ecrite|lettres|lettre|texte|police|auteur)\b", cl))
        for i, w in enumerate(words):
            for c, lst in COLOR_WORDS.items():
                if w not in lst:
                    continue
                prev = words[i - 1] if i else ""
                if c == "rose" and re.fullmatch(r"une|la|des|un|les|d", prev):
                    continue
                arr = crit["title_colors"] if is_title else crit["cover_colors"]
                if c not in arr:
                    arr.append(c)
                used.add(w)
        if re.search(r"\b(une|la|des|les) roses?\b", cl) and "rose / fleur" not in crit["motifs"]:
            crit["motifs"].append("rose / fleur"); used.update({"rose", "roses"})
        for label, _keys, lst in MOTIFS:
            if any(w in words for w in lst):
                if label not in crit["motifs"]:
                    crit["motifs"].append(label)
                used.update(lst)
        for label, _m, _t, lst in GENRES:
            if any(w in words or ("-" in w and w in cl) for w in lst):
                if label not in crit["genres"]:
                    crit["genres"].append(label)
                used.update(lst)
        if is_title and re.search(r"\ben haut\b|\bau dessus\b", cl): crit["layout"] = "top"
        if is_title and re.search(r"\ben bas\b|\bau pied\b|\bdessous\b", cl): crit["layout"] = "bottom"
        if is_title and re.search(r"\bau (centre|milieu)\b", cl): crit["layout"] = "center"
        if re.search(r"\b(sombre|fonce|foncee|obscur|nuit|nocturne|dark)\b", cl): crit["mood"] = "sombre"
        if re.search(r"\b(clair|claire|lumineux|lumineuse|pastel|pale)\b", cl): crit["mood"] = "clair"
    used_stems = {stem(w) for w in used}
    crit["rest"] = " ".join(t for t in tokenize(text) if t not in used_stems)
    return crit


class TextEngine:
    def __init__(self, books: list[dict]):
        self.books = books
        self.idx = {b["id"]: i for i, b in enumerate(books)}
        full = [" ".join([b["title"]] * 2 + [b["author"], b["genre"], b["genre"]] + b["themes"] * 2 + [b["description"]]) for b in books]
        desc = [b["description"] + " " + " ".join(b["themes"]) for b in books]
        self.v_all = TfidfVectorizer(tokenizer=tokenize, preprocessor=None, lowercase=False, sublinear_tf=True, token_pattern=None)
        self.m_all = self.v_all.fit_transform(full)
        self.v_desc = TfidfVectorizer(tokenizer=tokenize, lowercase=False, sublinear_tf=True, token_pattern=None)
        self.m_desc = self.v_desc.fit_transform(desc)
        self.sem = cosine_similarity(self.m_desc)

    def query(self, text: str) -> np.ndarray:
        return cosine_similarity(self.v_all.transform([text]), self.m_all)[0]

    def semantic(self, a: str, b: str) -> float:
        return float(self.sem[self.idx[a], self.idx[b]])

    @staticmethod
    def thematic(a: dict, b: dict) -> float:
        ta, tb = set(a["themes"]), set(b["themes"])
        return 0.7 * len(ta & tb) / len(ta | tb) + 0.3 * (FAMILY.get(a["genre"], a["genre"]) == FAMILY.get(b["genre"], b["genre"]))

    # ------------------------------------------------------------- Memory Search
    def memory_search(self, text: str, features: dict, k: int = 9):
        c = parse_memory(text)
        cos = self.query(c["rest"]) if c["rest"] else np.zeros(len(self.books))
        max_cos = cos.max() or 1.0
        motif_keys = {label: keys for label, keys, _ in MOTIFS}
        genre_def = {label: (m, t) for label, m, t, _ in GENRES}
        out = []
        for i, b in enumerate(self.books):
            f, parts, cover = features[b["id"]], [], b.get("cover")  # "cover" absent pour les catalogues Kaggle
            for col in c["cover_colors"]:
                share = f["colors"].get(col, 0.0)
                parts.append((1.2, min(1.0, share / 0.28), share > 0.12, f"couverture {col}"))
            tn = hex_color_name(cover["tc"]) if cover else None
            for col in (c["title_colors"] if cover else []):
                ok = tn == col or (col == "jaune" and tn == "orange") or (col == "blanc" and tn == "beige")
                parts.append((1.0, float(ok), ok, f"titre {col}"))
            for m in (c["motifs"] if cover else []):
                ok = any(key in b["cover"]["motifs"] for key in motif_keys[m])
                parts.append((1.3, float(ok), ok, m))
            if c["genres"]:
                gtext = norm(b["genre"] + " " + " ".join(b["themes"]))
                ok = any(b["genre"] in genre_def[g][0] or set(genre_def[g][1]) & set(b["themes"])
                         or any(w in gtext for w in GENRE_EN.get(g, [])) for g in c["genres"])
                parts.append((1.5, float(ok), ok, " / ".join(c["genres"])))
            if c["layout"] and cover:
                ok = cover["layout"] == c["layout"]
                parts.append((0.6, float(ok), ok, f"titre {c['layout']}"))
            if c["mood"]:
                br = f["brightness"]
                mv = np.clip((0.62 - br) / 0.3, 0, 1) if c["mood"] == "sombre" else np.clip((br - 0.45) / 0.3, 0, 1)
                parts.append((0.8, float(mv), mv > 0.5, f"ambiance {c['mood']}"))
            if c["rest"]:
                parts.append((1.2, float(cos[i] / max_cos), cos[i] / max_cos > 0.35, "contenu / mots-clés"))
            wsum = sum(p[0] for p in parts)
            score = sum(p[0] * p[1] for p in parts) / wsum if wsum else 0.0
            out.append({"id": b["id"], "score": round(score, 4),
                        "reasons": [{"label": p[3], "match": bool(p[2])} for p in parts]})
        out.sort(key=lambda r: -r["score"])
        return c, out[:k]
