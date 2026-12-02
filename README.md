# BookerFinder AI — Intelligent Book Discovery & Visual Search Platform

BookerFinder AI est une plateforme intelligente de recherche et de découverte de livres. Elle combine la **recherche d'images par le contenu (CBIR)**, le **traitement du langage naturel (NLP)** et un **système de recommandation hybride**. L'utilisateur peut retrouver un livre sans connaître son titre : une photo de la couverture, quelques souvenirs ou un simple centre d'intérêt suffisent.

![Accueil](docs/captures/01_accueil.png)

---

## 1. Démarrage rapide

### Option A : interface seule (aucune installation)
Ouvrir `frontend/index.html` dans un navigateur (Chrome, Edge, Firefox).
Toute l'IA (CBIR, NLP, recommandations) tourne alors **dans le navigateur**, en JavaScript.

### Option B : application complète (API Python + interface)
```bash
cd backend
pip install -r requirements.txt
python app.py              # descripteur visuel "fait main" (132 dimensions)
python app.py --cnn        # optionnel : + embedding ResNet-50 (pip install torch torchvision)
```
Ouvrir ensuite **http://127.0.0.1:5000**. La liste des routes de l'API est sur `/api`.

### Tests et évaluation
```bash
cd backend
python tests/test_api.py
```
Résultat obtenu sur 34 photos simulées (fond bois, rotation de ±3°, variations d'éclairage, bruit, compression JPEG) :

| Métrique | Résultat |
|---|---|
| Précision top-1 (Visual Search) | **34 / 34 (100 %)** |
| Précision top-3 (Visual Search) | **34 / 34 (100 %)** |

### Interface (v2)
- **Raccourcis clavier** : `/` ou `Ctrl+K` → recherche ; `1` à `5` → changer de vue ; `Entrée` sur un livre → ouvrir sa fiche ; `Échap` → fermer.
- **Favori en un clic** (cœur au survol de chaque couverture), squelettes de chargement, surlignage des suggestions.
- Accès rapide aux 4 fonctionnalités depuis l'accueil, navigation mobile avec libellés, accessibilité (focus visible, `aria`, `prefers-reduced-motion`).
- Pour modifier l'interface : éditer `frontend/src/*` puis `python frontend/src/build.py` (régénère `frontend/index.html`).

---

## 2. Fonctionnalités

| | Fonctionnalité | Ce qu'elle fait | Technique |
|---|---|---|---|
| A | **Visual Book Search** | Retrouver un livre à partir d'une photo ou d'une capture de sa couverture. | CBIR : détection de la couverture, descripteur couleur, disposition et formes, puis classement par similarité |
| B | **Memory Search** | Retrouver un livre à partir d'une description libre (« couverture bleue, une silhouette au centre, titre en blanc… »). | Analyse linguistique de la description en critères, puis score pondéré et TF-IDF |
| C | **Thematic Discovery** | Explorer par thème ou à partir d'un livre de référence : même sujet, même genre, idées communes, lectures complémentaires. | Métadonnées, Jaccard sur les thèmes, similarité sémantique TF-IDF |
| D | **Similar Book Recommendations** | Recommandations qui combinent trois dimensions, avec des poids réglables par l'utilisateur. | Score hybride visuel + thématique + sémantique |
| E | **Personal Library** | Favoris, collections personnelles, historique des recherches, livres consultés. | `localStorage` côté navigateur et SQLite côté API |

Fonctions complémentaires : recherche classique (titre / auteur / édition) avec suggestions instantanées, regroupement des **différentes éditions** d'un même ouvrage, simulation de « photo prise au téléphone » pour la démonstration, interface responsive (ordinateur et mobile).

---

## 1 bis. Catalogue de livres célèbres (Open Library, vraies couvertures)

Le catalogue de démonstration ne contient que 34 livres aux couvertures dessinées. Pour travailler avec **des livres célèbres et leurs vraies couvertures** (*Surrounded by Idiots*, *Atomic Habits*, *Harry Potter*, *Sapiens*…) :

```bash
cd backend
python build_famous_catalog.py --email votre@email.com   # ~170 livres, 10 à 15 minutes, connexion Internet requise
python app.py --catalog famous
```

- La liste des livres est dans `backend/data/famous_titles.txt` (format `Titre | Auteur | Genre`). **Ajoutez vos propres livres** à la fin, puis relancez le script : seuls les nouveaux livres sont téléchargés.
- Essai rapide : `python build_famous_catalog.py --limit 10`.
- Les livres non trouvés sont listés dans `backend/data/famous/introuvables.txt` (essayez alors le titre anglais d'origine).
- Source : API officielle [Open Library](https://openlibrary.org/developers/api) (données CC0). Le script respecte leurs règles : une requête à la fois avec pause, User-Agent identifié, cache local. Les couvertures restent la propriété des éditeurs : usage personnel / pédagogique.
- Ce catalogue nécessite le serveur Python (`python app.py --catalog famous`) : ouvrir `frontend/index.html` directement affiche toujours le catalogue de démonstration.

### Fusionner livres célèbres + Kaggle (catalogue le plus riche)

```bash
cd backend
python build_famous_catalog.py          # 1) livres célèbres (Open Library)  -> data/famous
#    + notebook BookerFinder_Training.ipynb « Run All »   2) livres Kaggle -> data/kaggle
python merge_catalogs.py famous kaggle  # 3) fusion -> data/all   (ajoutez « demo » pour garder les 34 livres de démo)
python app.py --catalog all
```
`merge_catalogs.py` supprime les doublons (titre + auteur ; la première source citée est prioritaire et les autres complètent la note, le résumé, « les lecteurs ont aussi aimé »), traduit les catégories Kaggle en genres français et recopie les couvertures.
Pour avoir plus de livres Kaggle, augmentez `EXPORT_N` (et `MAX_PER_CLASS`) dans la première cellule du notebook, par exemple `EXPORT_N = 1500`.

---

## 2 bis. Données et entraînement des modèles (Kaggle)

### Données utilisées
| Jeu de données | Contenu | Rôle dans le projet |
|---|---|---|
| **Catalogue de démonstration** (inclus) | 34 livres, métadonnées rédigées, couvertures **générées** | Démo hors ligne, tests |
| **[Book Covers Dataset](https://www.kaggle.com/datasets/lukaanicin/book-covers-dataset)** (Kaggle, principal) | ~33 000 couvertures, **33 catégories** (~1 000 / catégorie), `main_dataset.csv` | Recherche visuelle, genre prédit, CNN |
| **Goodreads Best Books Ever** (Kaggle, optionnel) | 52 478 livres : **descriptions**, genres, URL des couvertures | NLP (TF-IDF), Memory Search, découverte thématique |
| **[goodbooks-10k](https://www.kaggle.com/datasets/zygmunt/goodbooks-10k)** (Kaggle, optionnel) | 6 millions de notes de lecteurs | Filtrage collaboratif (recommandations) |

### Notebook `notebooks/BookerFinder_Training.ipynb`
```bash
pip install -r notebooks/requirements-notebook.txt
# (optionnel, pour le CNN et CLIP) pip install torch torchvision transformers
```
Dans VS Code : ouvrir le notebook → *Select Kernel* → Python → **Run All**. Le notebook :
1. télécharge les données Kaggle (kagglehub) ou utilise `data/kaggle/` ; sans données Kaggle, il utilise le catalogue de démonstration ;
2. nettoie les données et les explore (graphiques) ;
3. calcule le **descripteur CBIR** et l'évalue sur des photos simulées (top-1, top-5, MRR) ;
4. entraîne un **classifieur de genre à partir de la couverture** (régression logistique, forêt aléatoire) ;
5. *(PyTorch)* extrait des **embeddings ResNet-50** (transfer learning) et peut faire un **fine-tuning** ;
6. entraîne le **modèle texte TF-IDF** (+ classifieur de genre à partir du texte) ;
7. *(transformers)* **CLIP** : recherche de couverture par une phrase, classification zéro-shot ;
8. *(goodbooks-10k)* **filtrage collaboratif SVD** (hit rate@10) ;
9. **exporte** le catalogue (`backend/data/kaggle/`) et les modèles (`backend/models/`).

### Fusion des deux jeux Kaggle
Book Covers Dataset et goodbooks-10k sont **reliés par l'ISBN** (ISBN-10 converti en ISBN-13, zéros perdus restaurés), puis par **titre normalisé + nom de l'auteur**. Les livres reliés reçoivent la **note moyenne**, le **nombre de notes**, l'**année**, et la section **« Les lecteurs ont aussi aimé »** (voisins dans l'espace SVD). Ils sont gardés en priorité lors de l'échantillonnage.

### Diagnostic overfitting / underfitting
| Modèle | Protection | Diagnostic affiché |
|---|---|---|
| Genre depuis la couverture (rég. logistique, forêt aléatoire) | hyperparamètres choisis par **GridSearchCV** (validation croisée à 5 plis), jeu de test jamais utilisé pour régler | score **train vs test**, verdict automatique, **courbe de validation** (profondeur des arbres), **courbe d'apprentissage**, matrice de confusion |
| ResNet-50 (fine-tuning) | couches basses gelées, data augmentation, weight decay, **early stopping** | courbes perte / exactitude train vs validation par époque |
| TF-IDF + SVM | `min_df`, `C` choisi par validation croisée | train vs test |
| SVD (filtrage collaboratif) | *k* choisi sur des lecteurs de **validation**, score final sur des lecteurs de **test** | hit rate@10 en fonction de *k* + erreur d'entraînement, **comparaison à la popularité** |
| Descripteur CBIR, CLIP zéro-shot | aucun apprentissage → pas d'overfitting | robustesse aux photos simulées |

Ensuite : `cd backend && python app.py --catalog kaggle`. L'application utilise alors les livres Kaggle, et la recherche visuelle affiche le **genre prédit** par le modèle entraîné (`POST /api/predict/genre`).

---

## 3. Architecture

```
BookerFinder-AI/
├── frontend/
│   ├── index.html            ← application complète (un seul fichier, autonome)
│   └── src/                  ← sources : catalog.js, covers.js, engine.js, app.js, app.css
│       └── build.py          ← assemble les sources dans index.html
├── notebooks/
│   └── BookerFinder_Training.ipynb  ← entraînement + évaluation + export des modèles
├── data/kaggle/              ← données Kaggle brutes (téléchargées par le notebook)
├── backend/
│   ├── app.py                ← API REST Flask (A→E) + sert l'interface
│   ├── models/               ← modèles entraînés (créés par le notebook)
│   ├── data/kaggle/          ← catalogue Kaggle exporté (créé par le notebook)
│   ├── cbir.py               ← extraction de caractéristiques visuelles + index des couvertures
│   ├── nlp.py                ← TF-IDF, analyse des souvenirs, recommandation
│   ├── data/books.json       ← catalogue (34 livres, métadonnées, thèmes, descriptions)
│   ├── data/covers/*.png     ← couvertures indexées
│   └── tests/test_api.py     ← tests de bout en bout + évaluation CBIR
└── docs/captures/            ← captures d'écran
```

```
         ┌──────────── Interface web (HTML/CSS/JS) ────────────┐
         │ Accueil · Visual Search · Memory · Discovery · Bibliothèque │
         └───────────────┬─────────────────────────────────────┘
                         │ (local en JS, ou via l'API REST)
   ┌─────────────────────┼──────────────────────────┐
   │ CBIR (cbir.py)      │ NLP (nlp.py)             │ Recommandation
   │ détection couverture│ analyse des souvenirs    │ visuel + thématique
   │ HSV · grille · Sobel│ TF-IDF + cosinus         │ + sémantique (pondéré)
   └─────────────────────┴──────────────────────────┘
                         │
          Catalogue (books.json + couvertures) · SQLite (bibliothèque)
```

---

## 4. Détails des algorithmes

### A. Recherche visuelle (CBIR)
1. **Pré-traitement** : la couleur du fond est estimée sur les bords de la photo. Les pixels de premier plan donnent une boîte englobante, ce qui permet de recadrer automatiquement sur la couverture. L'image est ensuite normalisée au format 60×90 (ratio 2:3).
2. **Descripteur de 132 dimensions**
   - **Couleurs** : histogramme HSV de 8×3×3 = 72 classes, avec un *vote doux* (interpolation entre classes voisines) pour mieux résister aux variations d'éclairage.
   - **Disposition** : couleur moyenne RGB sur une grille de 4×4 = 48 valeurs.
   - **Formes** : histogramme des orientations de contours (filtre de Sobel, 8 classes) et densité de contours par quadrant (4 valeurs).
3. **Similarité** : `0,45 × intersection d'histogrammes + 0,40 × similarité de disposition + 0,15 × cosinus des contours`. Le score retenu est le meilleur entre l'image entière et la couverture recadrée.
4. **Catégorisation des résultats** : *même livre* (score ≥ 0,70 avec une avance nette), *autre édition* (même œuvre), *couverture similaire* (≥ 0,60), *style graphique proche*.
5. **Option deep learning** (`--cnn`) : embedding ResNet-50 pré-entraîné sur ImageNet (2048 dimensions, cosinus), combiné au descripteur fait main (60 / 40).

### B. Memory Search
La description libre est découpée en propositions, puis analysée :
- **couleurs** (13 couleurs nommées, avec synonymes) : on distingue la couleur de la *couverture* de celle du *titre* (« le titre était écrit en blanc ») ;
- **éléments visuels** (silhouette, lune, soleil, château, œil, vagues…), **disposition** (« titre en haut »), **ambiance** (sombre / claire) ;
- **genre / thème** (« roman fantastique » → Fantasy) ;
- **mots-clés restants** : recherche TF-IDF sur le titre, l'auteur, les thèmes et la description.

Les couleurs sont comparées aux **pixels réels** de chaque couverture : chaque pixel est classé dans une des couleurs nommées. Le score final est une moyenne pondérée des critères satisfaits. Chaque résultat indique quels indices correspondent et lesquels ne correspondent pas.

### C. Découverte thématique
- *Même sujet* : indice de Jaccard sur les thèmes partagés.
- *Même genre* : même famille de genres, triée par proximité sémantique.
- *Idées communes* : similarité cosinus TF-IDF des descriptions.
- *Lectures complémentaires* : un autre genre, mais des thèmes et un contenu proches.

### D. Recommandation hybride
`score = (wv·V + wt·T + ws·S) / (wv + wt + ws)`, où **V** est la similarité visuelle (normalisée min-max), **T** la similarité thématique (`0,7·Jaccard + 0,3·même famille de genre`) et **S** la similarité sémantique (cosinus TF-IDF normalisé). Les poids sont réglables en direct dans l'interface.

---

## 5. API REST (extrait)

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/books?q=` | Catalogue et recherche textuelle |
| POST | `/api/search/visual` | Recherche par image (`multipart`, champ `image`) |
| POST | `/api/search/memory` | Recherche par souvenirs (`{"text": "..."}`) |
| GET | `/api/discover?theme=…` / `?ref=…` | Découverte thématique |
| GET | `/api/books/<id>/similar?wv=&wt=&ws=` | Recommandations |
| GET | `/api/books/<id>/also-liked` | « Les lecteurs ont aussi aimé » (SVD goodbooks-10k) |
| GET/POST/DELETE | `/api/library/favorites` | Favoris |
| GET/POST | `/api/library/collections` | Collections |
| GET | `/api/library/history` | Historique |
| POST | `/api/predict/genre` | Genre prédit à partir d'une couverture (modèle entraîné) |

Exemple :
```bash
curl -F image=@ma_photo.jpg http://127.0.0.1:5000/api/search/visual
curl -H "Content-Type: application/json" -d '{"text":"couverture bleue avec une silhouette, titre en blanc"}' http://127.0.0.1:5000/api/search/memory
```

---

## 6. Limites et perspectives
- Le catalogue de démonstration contient 34 livres, avec des couvertures **générées** (pas de couvertures éditeur, pour des raisons de droits d'auteur). Pour indexer de vraies couvertures, il suffit de placer les images dans `backend/data/covers/` et de compléter `books.json` (par exemple à partir de l'API Open Library ou Google Books).
- Pistes d'amélioration : OCR du titre (Tesseract / EasyOCR) pour la recherche par texte de couverture ; embeddings multimodaux (CLIP) pour comparer directement une description et une image ; index vectoriel (FAISS) pour des catalogues de plusieurs milliers de livres ; comptes utilisateurs et recommandations collaboratives.

---

## 7. Technologies
HTML5 / CSS3 / JavaScript (Canvas API) · Python 3.9+ · Flask · OpenCV · NumPy · pandas · scikit-learn · SQLite · Jupyter · (optionnel) PyTorch / torchvision · transformers (CLIP).
