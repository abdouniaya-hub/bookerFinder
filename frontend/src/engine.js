/* BookerFinder AI — Moteur IA (côté client)
 *  1. CBIR : extraction de caractéristiques visuelles (histogramme HSV, grille spatiale de couleurs,
 *     histogramme d'orientation des contours) + mesure de similarité.
 *  2. NLP : TF-IDF + similarité cosinus (descriptions, thèmes) et analyse des souvenirs (Memory Search).
 *  3. Recommandation multi-critères : visuelle + thématique + sémantique.
 */
var Engine = (function () {
  var W = 60, H = 90; // taille normalisée (ratio couverture 2:3)

  /* ---------- Couleur ---------- */
  function rgb2hsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, mx ? d / mx : 0, mx];
  }
  function colorName(h, s, v) {
    if (v < 0.2) return "noir";
    if (s < 0.14) return v > 0.86 ? "blanc" : "gris";
    if (h >= 22 && h < 62 && s < 0.38 && v > 0.72) return "beige";
    if (h < 14 || h >= 345) return v < 0.45 ? "marron" : "rouge";
    if (h < 40) return v < 0.55 ? "marron" : "orange";
    if (h < 68) return "jaune";
    if (h < 165) return "vert";
    if (h < 195) return "turquoise";
    if (h < 258) return "bleu";
    if (h < 292) return "violet";
    return "rose";
  }
  function hexName(hex) {
    var n = parseInt(hex.replace("#", "").slice(0, 6), 16);
    var hsv = rgb2hsv((n >> 16) & 255, (n >> 8) & 255, n & 255);
    return colorName(hsv[0], hsv[1], hsv[2]);
  }
  var COLOR_HEX = { noir: "#1b1b1b", blanc: "#f7f7f2", gris: "#8b8d92", beige: "#e6d7b4", rouge: "#d23a2f", marron: "#7a4a26", orange: "#ef8a2f", jaune: "#efc94a", vert: "#3f8f4f", turquoise: "#20a9ae", bleu: "#2f5fb3", violet: "#6c43a8", rose: "#e79bb0" };

  /* ---------- Extraction de caractéristiques (CBIR) ---------- */
  var cvs = null;
  function canvas() {
    if (!cvs) { cvs = document.createElement("canvas"); cvs.width = W; cvs.height = H; }
    return cvs;
  }
  // Recadrage centré au ratio 2:3 puis redimensionnement 60x90
  // Pré-traitement : détection automatique de la couverture dans une photo (le fond est
  // estimé à partir des bords de l'image, puis on garde la boîte englobante du premier plan).
  function detectCover(img) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = 160 / Math.max(iw, ih);
    var w = Math.max(8, Math.round(iw * s)), h = Math.max(8, Math.round(ih * s));
    var t = document.createElement("canvas"); t.width = w; t.height = h;
    var x = t.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h).data, br = 0, bg = 0, bb = 0, nb = 0, i, X, Y;
    for (Y = 0; Y < h; Y++) for (X = 0; X < w; X++) if (X < 3 || Y < 3 || X >= w - 3 || Y >= h - 3) { i = (Y * w + X) * 4; br += d[i]; bg += d[i + 1]; bb += d[i + 2]; nb++; }
    br /= nb; bg /= nb; bb /= nb;
    var bv = 0; // variance du fond : si le bord est très hétérogène, pas de recadrage
    for (Y = 0; Y < h; Y++) for (X = 0; X < w; X++) if (X < 3 || Y < 3 || X >= w - 3 || Y >= h - 3) { i = (Y * w + X) * 4; bv += Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb); }
    bv /= nb; if (bv > 60) return null;
    var thr = Math.max(45, bv * 2.2), cols = new Array(w).fill(0), rows = new Array(h).fill(0);
    for (Y = 0; Y < h; Y++) for (X = 0; X < w; X++) { i = (Y * w + X) * 4; if (Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb) > thr) { cols[X]++; rows[Y]++; } }
    function span(a, n, len) { var m = len * 0.35, lo = 0, hi = n - 1; while (lo < n && a[lo] < m) lo++; while (hi > 0 && a[hi] < m) hi--; return [lo, hi]; }
    var cx = span(cols, w, h), cy = span(rows, h, w);
    var bw = cx[1] - cx[0], bh = cy[1] - cy[0];
    if (bw < w * 0.25 || bh < h * 0.25 || (bw * bh) > w * h * 0.97) return null;
    var m = 0.04; // marge intérieure pour retirer l'ombre/les bords
    return { sx: (cx[0] + bw * m) / s, sy: (cy[0] + bh * m) / s, sw: bw * (1 - 2 * m) / s, sh: bh * (1 - 2 * m) / s };
  }

  function drawNormalized(img, crop) {
    var c = canvas(), ctx = c.getContext("2d", { willReadFrequently: true });
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, target = W / H, sx = 0, sy = 0, sw = iw, sh = ih;
    var box = crop ? detectCover(img) : null;
    if (box) { sx = box.sx; sy = box.sy; sw = box.sw; sh = box.sh; iw = sw; ih = sh; }
    if (iw / ih > target) { sw = ih * target; sx += (iw - sw) / 2; } else { sh = iw / target; sy += (ih - sh) / 2; }
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    return ctx.getImageData(0, 0, W, H).data;
  }

  // Vote "doux" : chaque pixel est réparti entre les classes voisines (interpolation linéaire)
  // pour rendre l'histogramme robuste aux variations d'éclairage d'une photo.
  function split(x, n, cyclic) {
    var p = x * n - 0.5, i0 = Math.floor(p), f = p - i0, i1 = i0 + 1;
    if (cyclic) { i0 = (i0 + n) % n; i1 = i1 % n; } else { if (i0 < 0) { i0 = 0; f = 0; } if (i1 > n - 1) { i1 = n - 1; } }
    return [i0, 1 - f, i1, f];
  }
  function softVote(hist, hsv) {
    var hh = split(hsv[0] / 360, 8, true), ss = split(hsv[1], 3, false), vv = split(hsv[2], 3, false);
    for (var a = 0; a < 4; a += 2) for (var b = 0; b < 4; b += 2) for (var c = 0; c < 4; c += 2) {
      var w = hh[a + 1] * ss[b + 1] * vv[c + 1]; if (w) hist[hh[a] * 9 + ss[b] * 3 + vv[c]] += w;
    }
  }

  // Requête utilisateur : on calcule deux descripteurs (image entière + couverture détectée)
  // et on garde, pour chaque livre, la meilleure similarité.
  function extractQuery(img) {
    var full = extract(img), box = detectCover(img);
    full.alt = box ? extract(img, true) : null;
    full.cropped = !!box;
    return full;
  }

  function extract(img, crop) {
    var px = drawNormalized(img, crop), n = W * H;
    var hsvHist = new Float32Array(72), grid = new Float32Array(48), gridCount = new Float32Array(16);
    var gray = new Float32Array(n), names = {}, vSum = 0;
    for (var i = 0; i < n; i++) {
      var r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      var hsv = rgb2hsv(r, g, b);
      softVote(hsvHist, hsv);
      var x = i % W, y = (i / W) | 0, cell = Math.floor(y / (H / 4)) * 4 + Math.floor(x / (W / 4));
      grid[cell * 3] += r / 255; grid[cell * 3 + 1] += g / 255; grid[cell * 3 + 2] += b / 255; gridCount[cell]++;
      gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      var cn = colorName(hsv[0], hsv[1], hsv[2]); names[cn] = (names[cn] || 0) + 1;
      vSum += hsv[2];
    }
    for (i = 0; i < 72; i++) hsvHist[i] /= n;
    for (i = 0; i < 16; i++) { grid[i * 3] /= gridCount[i]; grid[i * 3 + 1] /= gridCount[i]; grid[i * 3 + 2] /= gridCount[i]; }
    // Contours (Sobel) : 8 orientations + densité par quadrant
    var edges = new Float32Array(12), total = 0;
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      var k = y * W + x;
      var gx = -gray[k - W - 1] - 2 * gray[k - 1] - gray[k + W - 1] + gray[k - W + 1] + 2 * gray[k + 1] + gray[k + W + 1];
      var gy = -gray[k - W - 1] - 2 * gray[k - W] - gray[k - W + 1] + gray[k + W - 1] + 2 * gray[k + W] + gray[k + W + 1];
      var mag = Math.sqrt(gx * gx + gy * gy);
      if (mag < 60) continue;
      var ang = (Math.atan2(gy, gx) + Math.PI) % Math.PI;
      edges[Math.min(7, Math.floor(ang / (Math.PI / 8)))] += mag;
      edges[8 + (y < H / 2 ? 0 : 2) + (x < W / 2 ? 0 : 1)] += mag;
      total += mag;
    }
    if (total) for (i = 0; i < 12; i++) edges[i] /= total;
    for (var key in names) names[key] /= n;
    return { hsv: hsvHist, grid: grid, edges: edges, colors: names, brightness: vSum / n };
  }

  function visualSimilarity(a, b) {
    if (a.alt) { var s1 = visualSimilarity1(a, b), s2 = visualSimilarity1(a.alt, b); return s2.score > s1.score ? s2 : s1; }
    return visualSimilarity1(a, b);
  }
  function visualSimilarity1(a, b) {
    var inter = 0, i;
    for (i = 0; i < 72; i++) inter += Math.min(a.hsv[i], b.hsv[i]);
    var gd = 0; for (i = 0; i < 48; i++) gd += Math.abs(a.grid[i] - b.grid[i]);
    var gridSim = Math.max(0, 1 - (gd / 48) * 2.2);
    var dot = 0, na = 0, nb = 0; for (i = 0; i < 12; i++) { dot += a.edges[i] * b.edges[i]; na += a.edges[i] * a.edges[i]; nb += b.edges[i] * b.edges[i]; }
    var edgeSim = na && nb ? dot / Math.sqrt(na * nb) : 0.5;
    return { score: 0.45 * inter + 0.4 * gridSim + 0.15 * edgeSim, color: inter, layout: gridSim, shape: edgeSim };
  }

  function dominantColors(f, k) {
    return Object.keys(f.colors).map(function (c) { return { name: c, share: f.colors[c], hex: COLOR_HEX[c] }; })
      .sort(function (x, y) { return y.share - x.share; }).slice(0, k || 4);
  }

  /* ---------- NLP : TF-IDF ---------- */
  var STOP = ("a au aux avec ce ces dans de des du elle en et eux il ils je la le les leur lui ma mais me meme mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous c d j l m n s t y ete etre avoir est sont etait etaient fait faire plus tres tout tous toute toutes cette cet comme sans sous entre vers chez apres avant puis alors donc ainsi aussi bien peu encore jamais toujours deja ou dont lorsqu quand si il elle on rien je me rappelle souviens crois pense peut etre probablement il y avait avait livre roman histoire couverture titre ecrit ecrite c etait centre milieu haut bas gauche droite dessus dessous fond image souvenir souviens rappelle rappel crois croire genre style quelque chose chose y avait").split(" ");
  var STOPSET = {}; STOP.forEach(function (w) { STOPSET[w] = 1; });
  function norm(s) { return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, " "); }
  function stem(w) { // racinisation légère du français
    if (w.length > 5) w = w.replace(/(ements|ement|ations|ation|ismes|isme|euses|euse|eux|ites|ite|iques|ique|ees|es|s|e)$/, "");
    return w;
  }
  function tokens(s) {
    return norm(s).split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !STOPSET[w]; }).map(stem);
  }
  function TfIdf(docs) {
    var df = {}, N = docs.length, self = this;
    this.vecs = docs.map(function (d) {
      var tf = {}; tokens(d).forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
      Object.keys(tf).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
      return tf;
    });
    this.idf = {}; Object.keys(df).forEach(function (t) { self.idf[t] = Math.log((N + 1) / (df[t] + 1)) + 1; });
    this.vecs = this.vecs.map(function (tf) { return self.weight(tf); });
  }
  TfIdf.prototype.weight = function (tf) {
    var v = {}, nrm = 0, self = this;
    Object.keys(tf).forEach(function (t) { var w = (1 + Math.log(tf[t])) * (self.idf[t] || 0); if (w) { v[t] = w; nrm += w * w; } });
    nrm = Math.sqrt(nrm) || 1; Object.keys(v).forEach(function (t) { v[t] /= nrm; });
    return v;
  };
  TfIdf.prototype.query = function (text) { var tf = {}; tokens(text).forEach(function (t) { tf[t] = (tf[t] || 0) + 1; }); return this.weight(tf); };
  function cosine(a, b) { var s = 0; for (var t in a) if (b[t]) s += a[t] * b[t]; return s; }

  /* ---------- Memory Search : analyse des souvenirs ---------- */
  var COLOR_WORDS = {
    bleu: ["bleu", "bleue", "bleus", "bleues", "azur", "marine", "blue", "navy"], rouge: ["rouge", "rouges", "bordeaux", "ecarlate", "red"],
    vert: ["vert", "verte", "verts", "vertes", "emeraude", "green"], jaune: ["jaune", "jaunes", "dore", "doree", "dores", "or", "yellow", "gold"],
    orange: ["orange", "oranges", "orangee", "orange"], noir: ["noir", "noire", "noirs", "noires", "black"], blanc: ["blanc", "blanche", "blancs", "blanches", "white"],
    violet: ["violet", "violette", "violets", "mauve", "pourpre", "purple"], rose: ["rose", "roses", "pink"], gris: ["gris", "grise", "grey", "gray", "argente"],
    marron: ["marron", "brun", "brune", "brown"], beige: ["beige", "creme", "ivoire", "sable"], turquoise: ["turquoise", "cyan", "teal"]
  };
  var MOTIF_WORDS = [
    { label: "silhouette", keys: ["silhouette", "silhouette-small"], words: ["silhouette", "personnage", "homme", "femme", "garcon", "fille", "enfant", "figure", "personne", "quelqu"] },
    { label: "lune", keys: ["moon", "moon-big"], words: ["lune", "moon"] },
    { label: "soleil", keys: ["sun", "sun-rays"], words: ["soleil", "sun", "rayons"] },
    { label: "étoiles", keys: ["stars", "snow"], words: ["etoile", "etoiles", "etoile", "etoilee", "stars", "constellation"] },
    { label: "montagne", keys: ["mountain"], words: ["montagne", "montagnes", "sommet", "rocher", "colline"] },
    { label: "mer / vagues", keys: ["waves", "bubbles", "submarine"], words: ["mer", "ocean", "vague", "vagues", "eau", "sous-marin", "marin"] },
    { label: "château", keys: ["castle", "castle-small"], words: ["chateau", "tour", "forteresse", "donjon"] },
    { label: "œil", keys: ["eye"], words: ["oeil", "yeux", "regard", "eye"] },
    { label: "rose / fleur", keys: ["rose"], words: ["fleur", "fleurs", "petale"] },
    { label: "feu / flammes", keys: ["flames", "flames-small"], words: ["feu", "flamme", "flammes", "brule", "incendie"] },
    { label: "planète", keys: ["planet", "planet-small", "orbits"], words: ["planete", "planetes", "astre", "globe", "asteroide", "orbite"] },
    { label: "anneau / cercle", keys: ["ring", "geometric-circles", "geometric-split"], words: ["anneau", "bague", "cercle", "cercles", "rond"] },
    { label: "désert / dunes", keys: ["dunes"], words: ["desert", "dune", "dunes"] },
    { label: "main", keys: ["hand"], words: ["main", "mains"] },
    { label: "couronne", keys: ["crown"], words: ["couronne", "roi"] },
    { label: "colonne", keys: ["column"], words: ["colonne", "antique", "marbre"] },
    { label: "dragon", keys: ["dragon-wing"], words: ["dragon", "aile", "ailes"] },
    { label: "formes géométriques", keys: ["geometric-grid", "geometric-circles", "geometric-diamond", "geometric-split", "art-deco", "dots-growth"], words: ["geometrique", "geometriques", "formes", "carre", "carres", "losange", "triangle", "lignes", "points"] },
    { label: "livre", keys: ["book"], words: ["livre ouvert"] },
    { label: "chauves-souris", keys: ["bats"], words: ["chauve", "chauves"] },
    { label: "éclair", keys: ["lightning"], words: ["eclair", "orage", "foudre"] }
  ];
  var GENRE_WORDS = [
    { label: "Fantasy", match: ["Fantasy"], themes: ["magie"], words: ["fantastique", "fantasy", "magie", "magique", "sorcier", "sorciers", "elfe", "heroic"] },
    { label: "Science-fiction", match: ["Science-fiction"], themes: ["espace"], words: ["science-fiction", "sf", "futur", "futuriste", "espace", "galaxie", "spatial"] },
    { label: "Policier", match: ["Policier"], themes: ["enquête"], words: ["policier", "enquete", "detective", "crime", "meurtre", "polar", "thriller"] },
    { label: "Philosophie", match: ["Philosophie", "Roman philosophique", "Philosophie politique", "Conte philosophique"], themes: ["philosophie"], words: ["philosophie", "philosophique", "philosophe", "existence", "absurde"] },
    { label: "Psychologie", match: ["Psychologie"], themes: ["psychologie"], words: ["psychologie", "psychologique", "psy", "cerveau", "esprit", "inconscient"] },
    { label: "Développement personnel", match: ["Développement personnel"], themes: ["développement personnel"], words: ["developpement", "motivation", "habitudes", "bien-etre", "coaching"] },
    { label: "Romance", match: ["Romance classique"], themes: ["amour"], words: ["romance", "romantique", "amour", "amoureux", "love"] },
    { label: "Horreur / gothique", match: ["Horreur gothique"], themes: ["gothique"], words: ["horreur", "gothique", "vampire", "monstre", "effrayant", "peur"] },
    { label: "Dystopie", match: ["Dystopie"], themes: ["totalitarisme"], words: ["dystopie", "dystopique", "totalitaire", "surveillance", "anticipation"] },
    { label: "Aventure", match: ["Aventure"], themes: ["aventure"], words: ["aventure", "aventures", "exploration", "pirate", "tresor"] },
    { label: "Poésie", match: ["Poésie"], themes: ["poésie"], words: ["poesie", "poemes", "poeme", "poete", "vers"] },
    { label: "Classique", match: ["Roman classique", "Romance classique"], themes: [], words: ["classique", "xixe", "19e"] },
    { label: "Conte", match: ["Conte philosophique", "Conte initiatique"], themes: [], words: ["conte", "fable"] }
  ];

  // mots-clés anglais : reconnaître le genre dans les catalogues Kaggle (genres en anglais)
  var GENRE_EN = { "Fantasy": ["fantasy"], "Science-fiction": ["science fiction", "sci-fi", "science-fiction"], "Policier": ["crime", "mystery", "thriller", "detective"],
    "Philosophie": ["philosophy"], "Psychologie": ["psychology"], "Développement personnel": ["self help", "self-help", "personal development"], "Romance": ["romance"],
    "Horreur / gothique": ["horror"], "Dystopie": ["dystopia", "dystopian"], "Aventure": ["adventure"], "Poésie": ["poetry"], "Conte": ["fairy tale", "children"] };
  GENRE_WORDS.forEach(function (g) { g.en = GENRE_EN[g.label] || []; });

  function parseMemory(text) {
    var crit = { coverColors: [], titleColors: [], motifs: [], genres: [], layout: null, mood: null, rest: "" };
    var clauses = norm(text).split(/[.;!?\n]+|,| mais /);
    var used = {};
    clauses.forEach(function (cl) {
      var words = cl.split(/[^a-z0-9-]+/).filter(Boolean);
      var isTitle = /\b(titre|ecrit|ecrite|lettres|lettre|texte|police|nom de l auteur|auteur)\b/.test(cl);
      words.forEach(function (w, i) {
        for (var c in COLOR_WORDS) {
          if (COLOR_WORDS[c].indexOf(w) < 0) continue;
          var prev = words[i - 1] || "";
          if (c === "rose" && /^(une|la|des|un|les|d)$/.test(prev)) continue; // "une rose" = motif fleur
          if (c === "jaune" && w === "or" && !/\b(en|d|dore)\b/.test(prev)) continue;
          var arr = isTitle ? crit.titleColors : crit.coverColors;
          if (arr.indexOf(c) < 0) arr.push(c);
          used[w] = 1;
        }
      });
      if (/\b(une|la|des|les) roses?\b/.test(cl) && !crit.motifs.some(function (m) { return m.label === "rose / fleur"; })) { crit.motifs.push(MOTIF_WORDS[8]); used.rose = used.roses = 1; }
      MOTIF_WORDS.forEach(function (m) {
        if (m.words.some(function (w) { return w.indexOf(" ") > 0 ? cl.indexOf(w) >= 0 : words.indexOf(w) >= 0; })) {
          if (crit.motifs.indexOf(m) < 0) crit.motifs.push(m);
          m.words.forEach(function (w) { used[w] = 1; });
        }
      });
      GENRE_WORDS.forEach(function (g) {
        if (g.words.some(function (w) { return words.indexOf(w) >= 0 || (w.indexOf("-") > 0 && cl.indexOf(w) >= 0); })) {
          if (crit.genres.indexOf(g) < 0) crit.genres.push(g);
          g.words.forEach(function (w) { used[w] = 1; });
        }
      });
      if (isTitle && /\ben haut\b|\bau dessus\b|\bsommet\b/.test(cl)) crit.layout = "top";
      if (isTitle && /\ben bas\b|\bau pied\b|\bdessous\b/.test(cl)) crit.layout = "bottom";
      if (isTitle && /\bau (centre|milieu)\b/.test(cl)) crit.layout = "center";
      if (/\b(sombre|fonce|foncee|obscur|nuit|nocturne|dark)\b/.test(cl)) crit.mood = "sombre";
      if (/\b(clair|claire|lumineux|lumineuse|pastel|pale)\b/.test(cl)) crit.mood = "clair";
    });
    var usedStems = {}; Object.keys(used).forEach(function (w) { usedStems[stem(w)] = 1; });
    crit.rest = tokens(text).filter(function (t) { return !usedStems[t]; }).join(" ");
    return crit;
  }

  var COLOR_LABEL = { noir: "noire", blanc: "blanche", gris: "grise", beige: "beige", rouge: "rouge", marron: "marron", orange: "orange", jaune: "jaune / dorée", vert: "verte", turquoise: "turquoise", bleu: "bleue", violet: "violette", rose: "rose" };

  return {
    extract: extract, extractQuery: extractQuery, visualSimilarity: visualSimilarity, dominantColors: dominantColors, hexName: hexName,
    TfIdf: TfIdf, cosine: cosine, tokens: tokens, norm: norm, parseMemory: parseMemory,
    COLOR_HEX: COLOR_HEX, COLOR_LABEL: COLOR_LABEL
  };
})();
