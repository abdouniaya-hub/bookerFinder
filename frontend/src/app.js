/* BookerFinder AI — Interface */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function pct(x) { return Math.round(Math.max(0, Math.min(1, x)) * 100); }

  var I = {
    home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
    visual: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M8 6l1.5-2h5L16 6"/><circle cx="12" cy="13" r="3.5"/>',
    memory: '<path d="M12 3a6 6 0 0 0-4 10.5V17h8v-3.5A6 6 0 0 0 12 3z"/><path d="M9.5 20h5"/><path d="M12 7v3l2 1"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    library: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    arrowL: '<path d="M15 18 9 12l6-6"/>', arrowR: '<path d="m9 18 6-6-6-6"/>', ext: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'
  };
  function ico(n, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + (w ? ' style="width:' + w + 'px"' : "") + ">" + I[n] + "</svg>"; }

  /* ---------- Données ---------- */
  var BOOKS = CATALOG, BY = {};
  BOOKS.forEach(function (b) { b.url = Covers.dataURL(b); b.work = b.editionOf || b.id; BY[b.id] = b; });
  var FEAT = {}, ready;
  var tfAll = new Engine.TfIdf(BOOKS.map(function (b) { return [b.title, b.title, b.author, b.genre, b.genre, b.themes.join(" "), b.themes.join(" "), b.description].join(" "); }));
  var tfDesc = new Engine.TfIdf(BOOKS.map(function (b) { return b.description + " " + b.themes.join(" "); }));
  var IDX = {}; BOOKS.forEach(function (b, i) { IDX[b.id] = i; });
  var API = (typeof window !== "undefined" && window.BF_API) || null;
  function pickIds(ids, n) {
    var ok = ids.filter(function (id) { return BY[id]; }), seen = {};
    ok.forEach(function (id) { seen[id] = true; });
    BOOKS.forEach(function (b) {
      if (ok.length < n && !b.editionOf && !seen[b.id]) { ok.push(b.id); seen[b.id] = true; }
    });
    return ok.slice(0, n);
  }
  function fam(g) { return FAMILY[g] || g; }
  function bgOf(b) { return b.cover && b.cover.bg ? b.cover.bg[0] : "#23262b"; }
  var FAMILY = { "Conte philosophique": "philo", "Roman philosophique": "philo", "Philosophie": "philo", "Philosophie politique": "philo", "Fantasy": "imaginaire", "Science-fiction": "imaginaire", "Dystopie": "anticipation", "Horreur gothique": "gothique", "Policier": "policier", "Romance classique": "classique", "Roman classique": "classique", "Poésie": "poesie", "Aventure": "aventure", "Conte initiatique": "devperso", "Développement personnel": "devperso", "Psychologie": "psycho", "Essai historique": "essai" };

  function loadImg(src) { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = src; }); }
  // Indexation du catalogue : extraction des descripteurs visuels de chaque couverture
  ready = Promise.all(BOOKS.map(function (b) {
    return loadImg(b.url).then(function (im) { FEAT[b.id] = Engine.extract(im); });
  }));

  /* ---------- Stockage local (bibliothèque) ---------- */
  var KEY = "bookerfinder:v1", mem = null;
  var store = (function () {
    var d; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
    return d || { favorites: [], collections: [{ name: "À lire cet été", ids: [] }], history: [], viewed: [] };
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { mem = store; } }
  function logSearch(type, query, top, thumb) {
    store.history.unshift({ type: type, query: query, top: top || [], thumb: thumb || null, ts: Date.now() });
    store.history = store.history.slice(0, 40); save();
  }
  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("show"); }, 2200); }

  /* ---------- Composants ---------- */
  function book3d(b) { return '<div class="book3d"><img src="' + b.url + '" alt="' + esc(b.title) + '" loading="lazy"></div>'; }
  function formatPrice(p) { var n = Number(p); return isFinite(n) && n > 0 ? n.toFixed(2).replace(".", ",") + " $" : ""; }
  function card(b, extra) {
    extra = extra || {};
    var isFav = store.favorites.indexOf(b.id) >= 0;
    var pr = formatPrice(b.price);
    return '<div class="card" tabindex="0" role="button" aria-label="' + esc(b.title + ", " + b.author) + '" data-open="' + b.id + '"' + (extra.delay ? ' style="animation-delay:' + extra.delay + 'ms"' : "") + ">" +
      (extra.badge ? '<span class="badge ' + (extra.badgeCls || "") + '">' + esc(extra.badge) + "</span>" : "") +
      '<button class="qfav' + (isFav ? " on" : "") + '" data-fav="' + b.id + '" title="' + (isFav ? "Retirer des favoris" : "Ajouter aux favoris") + '" aria-label="Favori">' + ico("heart") + "</button>" + book3d(b) +
      '<div class="meta"><b>' + esc(b.title) + (b.subtitle ? " — " + esc(b.subtitle) : "") + "</b><i>" + esc(b.author) + "</i>" + (pr ? '<span class="price-tag">' + pr + "</span>" : "") + (extra.html || "") + "</div></div>";
  }
  function skeleton(n) { var h = ""; for (var i = 0; i < n; i++) h += '<div><div class="sk cover"></div><div class="sk l"></div><div class="sk l2"></div></div>'; return '<div class="results">' + h + "</div>"; }
  function resHead(n, what) { return '<div class="res-head"><b>' + n + "</b> " + what + "</div>"; }
  function toggleFav(id) {
    var i = store.favorites.indexOf(id); if (i >= 0) store.favorites.splice(i, 1); else store.favorites.unshift(id); save();
    toast(i >= 0 ? "Retiré des favoris" : "Ajouté aux favoris ♥");
    $$('[data-fav="' + id + '"]').forEach(function (el) { el.classList.toggle("on", i < 0); el.title = i < 0 ? "Retirer des favoris" : "Ajouter aux favoris"; });
    updateBell(); if (current === "library") R.library();
    return i < 0;
  }
  function updateBell() { $("#bell").classList.toggle("on", store.favorites.length > 0); }
  function scoreRow(x, label) { return '<div class="score"><div class="bar"><i style="width:' + pct(x) + '%"></i></div><span>' + (label || pct(x) + "%") + "</span></div>"; }

  /* ---------- Navigation ---------- */
  var VIEWS = [["home", "Accueil", "Accueil"], ["visual", "Visual Book Search", "Image"], ["memory", "Memory Search", "Souvenirs"], ["discover", "Thematic Discovery", "Thèmes"], ["library", "Ma bibliothèque", "Biblio"]];
  $("#nav").innerHTML = VIEWS.map(function (v, i) { return '<button data-view="' + v[0] + '" aria-label="' + v[1] + '">' + ico(v[0]) + '<span class="lbl">' + v[2] + '</span><span class="tip">' + v[1] + "<kbd>" + (i + 1) + "</kbd></span></button>"; }).join("");
  var current = "home";
  function go(v) {
    current = v;
    $$("#nav button").forEach(function (b) { b.classList.toggle("active", b.dataset.view === v); });
    $$(".view").forEach(function (s) { s.classList.toggle("active", s.id === "v-" + v); });
    $$("#nav button").forEach(function (b) { if (b.dataset.view === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    R[v]();
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-view]"); if (t) { go(t.dataset.view); return; }
    var f = e.target.closest("[data-fav]"); if (f) { e.stopPropagation(); toggleFav(f.dataset.fav); return; }
    var o = e.target.closest("[data-open]"); if (o && !e.target.closest(".pop")) { openBook(o.dataset.open); }
  });
  document.addEventListener("keydown", function (e) {
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (e.key === "Enter" && document.activeElement.classList.contains("card")) { openBook(document.activeElement.dataset.open); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || $("#scrim").classList.contains("show")) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("#q").focus(); }
      return;
    }
    if (e.key === "/") { e.preventDefault(); $("#q").focus(); }
    else if (/^[1-5]$/.test(e.key)) go(VIEWS[+e.key - 1][0]);
  });

  /* ================= ACCUEIL ================= */
  var SHELF = pickIds(["petit-prince", "seigneur-anneaux", "dune", "1984", "orgueil", "hobbit", "fondation", "dracula", "alchimiste", "frankl", "fahrenheit", "monte-cristo"], 12);
  var featured = 1;
  var R = {};
  R.home = function () {
    var b = BY[SHELF[featured]], initials = b.author.split(/[\s.]+/).filter(Boolean).map(function (w) { return w[0]; }).slice(-2).join("");
    var accent = b.cover && b.cover.tc ? b.cover.tc : "#e0605a";
    $("#v-home").innerHTML =
      '<div class="hero"><div>' +
      '<div class="eyebrow">Découverte littéraire assistée par IA</div>' +
      '<h1 class="display">Continuez <em>l\'histoire</em>…</h1>' +
      '<p class="lead">Ne laissez pas l\'histoire s\'arrêter. Retrouvez un livre à partir d\'une photo de sa couverture, de quelques souvenirs ou de vos centres d\'intérêt — et plongez dans l\'univers de la littérature.</p>' +
      '<div class="btn-row"><button class="btn red" data-view="visual">' + ico("visual") + " Recherche visuelle</button>" +
      '<button class="btn ghost" data-view="memory">' + ico("memory") + " Décrire mes souvenirs</button></div></div>" +
      '<div class="feature" style="--glow:' + accent + '"><div class="author-row"><div class="author-av" style="background:' + bgOf(b) + '">' + esc(initials) + "</div><div><b>" + esc(b.author) + "</b><small>" + esc(b.title) + " · " + b.year + '</small></div><span class="gtag">' + esc(b.genre) + "</span></div>" +
      "<p>" + esc(b.description) + "</p>" +
      '<div class="foot"><button class="btn ghost" data-open="' + b.id + '">Voir la fiche ' + ico("ext") + '</button><div class="arrows"><button id="prev" aria-label="Précédent">' + ico("arrowL") + '</button><button id="next" aria-label="Suivant">' + ico("arrowR") + "</button></div></div>" +
      '<div class="dots" style="margin-top:12px">' + SHELF.map(function (_, i) { return '<i class="' + (i === featured ? "on" : "") + '"></i>'; }).join("") + "</div></div></div>" +
      '<div class="shelf" id="shelf">' + SHELF.map(function (id, i) {
        var x = BY[id];
        return '<div class="item' + (i === featured ? " big" : "") + '" data-i="' + i + '">' + book3d(x) + '<div class="cap">' + (i === featured ? "<b>" + esc(x.title) + "</b>" : esc(x.title)) + "<i>" + esc(x.genre) + "</i></div></div>";
      }).join("") + "</div>" +
      '<div class="quick">' + [["visual", "Par une photo", "Importez ou collez une couverture"], ["memory", "Par vos souvenirs", "Couleurs, motifs, genre…"], ["discover", "Par thème", "Explorer un univers littéraire"], ["library", "Ma bibliothèque", store.favorites.length + " favori(s) · " + store.collections.length + " collection(s)"]].map(function (q) {
        return '<button data-view="' + q[0] + '"><span class="qi">' + ico(q[0]) + "</span><b>" + q[1] + "</b><small>" + esc(q[2]) + "</small></button>";
      }).join("") + "</div>" +
      '<div class="home-foot">' + ico("info") + '<span>Vous avez oublié le titre d\'un livre ? Essayez la nouvelle <a data-view="memory">Memory Search</a> : décrivez simplement vos souvenirs de la couverture.</span>' +
      '<span class="count"><b>' + String(featured + 1).padStart(2, "0") + "</b> / " + BOOKS.length + " livres</span></div>";
    $("#prev").onclick = function () { featured = (featured - 1 + SHELF.length) % SHELF.length; R.home(); scrollShelf(); };
    $("#next").onclick = function () { featured = (featured + 1) % SHELF.length; R.home(); scrollShelf(); };
    $$("#shelf .item").forEach(function (el) {
      el.onclick = function () { var i = +el.dataset.i; if (i === featured) openBook(SHELF[i]); else { featured = i; R.home(); scrollShelf(); } };
    });
    scrollShelf(true);
  };
  function scrollShelf(instant) {
    var sh = $("#shelf"), it = sh && sh.children[featured]; if (!it) return;
    var left = it.offsetLeft - sh.offsetLeft - 180;
    sh.style.scrollBehavior = instant ? "auto" : "smooth"; sh.scrollLeft = Math.max(0, left);
  }

  /* ================= VISUAL SEARCH ================= */
  var vs = { src: null, label: "", feat: null, results: null };
  R.visual = function () {
    var samples = pickIds(["dune", "1984", "petit-prince", "orgueil", "hobbit", "reves", "monte-cristo"], 7);
    var el = $("#v-visual");
    el.innerHTML =
      '<div class="phead"><div><div class="eyebrow">A · Visual Book Search</div><h2 class="display">Recherche par image</h2>' +
      '<p class="muted">Importez une photo ou une capture d\'écran d\'une couverture : le système extrait ses caractéristiques visuelles (couleurs, disposition, contours) et les compare au catalogue.</p></div></div>' +
      '<div class="vs"><div>' +
      '<div class="drop" id="drop">' + (vs.src ? '<img class="q" src="' + vs.src + '" alt="Image requête"><button class="reset" id="reset">Changer d\'image</button>' :
        '<span class="up">' + ico("upload") + "</span><b>Déposez une couverture ici</b><small>Glisser-déposer, cliquer pour parcourir<br>ou coller une capture (Ctrl+V)</small>") + "</div>" +
      '<div class="samples"><span class="muted">Pas de photo sous la main ? Simulez une photo prise au téléphone :</span><div class="row">' +
      samples.map(function (id) { return '<img tabindex="0" src="' + BY[id].url + '" data-sim="' + id + '" alt="' + esc(BY[id].title) + '" title="Simuler une photo de « ' + esc(BY[id].title) + ' »">'; }).join("") + "</div></div>" +
      '<div id="analysis"></div><div id="genrePred" style="margin-top:12px">' + (vs.genre && vs.results ? genreHTML(vs.genre) : "") + '</div></div><div id="vres"></div></div>';
    var drop = $("#drop");
    drop.onclick = function (e) { if (e.target.id === "reset") { vs = { src: null }; R.visual(); return; } $("#file").click(); };
    drop.ondragover = function (e) { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = function () { drop.classList.remove("over"); };
    drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove("over"); var f = e.dataTransfer.files[0]; if (f) readFile(f); };
    $$("[data-sim]").forEach(function (im) { im.onkeydown = function (e) { if (e.key === "Enter") im.click(); }; im.onclick = function () { simulatePhoto(BY[im.dataset.sim]).then(function (u) { runVisual(u, "Photo simulée — " + BY[im.dataset.sim].title); }); }; });
    renderVisualResults();
  };
  $("#file").onchange = function (e) { var f = e.target.files[0]; if (f) readFile(f); e.target.value = ""; };
  document.addEventListener("paste", function (e) {
    if (current !== "visual") return;
    var it = Array.prototype.find.call(e.clipboardData.items || [], function (x) { return x.type.indexOf("image") === 0; });
    if (it) readFile(it.getAsFile());
  });
  function readFile(f) {
    if (!/^image\//.test(f.type)) { toast("Merci d'importer une image (JPG, PNG, WebP…)"); return; }
    var r = new FileReader(); r.onload = function () { if (current !== "visual") go("visual"); runVisual(r.result, f.name); }; r.readAsDataURL(f);
  }
  // Simule une photo prise au téléphone : fond, rotation, éclairage, bruit
  function simulatePhoto(b) {
    return loadImg(b.url).then(function (im) {
      var c = document.createElement("canvas"); c.width = 420; c.height = 560; var x = c.getContext("2d");
      var g = x.createLinearGradient(0, 0, 420, 560); g.addColorStop(0, "#9b7b58"); g.addColorStop(1, "#6e5238"); x.fillStyle = g; x.fillRect(0, 0, 420, 560);
      x.save(); x.translate(214, 284); x.rotate((Math.random() * 6 - 3) * Math.PI / 180);
      x.shadowColor = "#0008"; x.shadowBlur = 24; x.shadowOffsetX = 8; x.shadowOffsetY = 10;
      x.filter = "brightness(" + (0.85 + Math.random() * 0.2).toFixed(2) + ") contrast(1.05) saturate(" + (0.9 + Math.random() * 0.2).toFixed(2) + ")";
      x.drawImage(im, -170, -255, 340, 510); x.restore();
      var gl = x.createRadialGradient(120, 120, 10, 120, 120, 260); gl.addColorStop(0, "#ffffff40"); gl.addColorStop(1, "#ffffff00"); x.fillStyle = gl; x.fillRect(0, 0, 420, 560);
      var d = x.getImageData(0, 0, 420, 560); for (var i = 0; i < d.data.length; i += 4) { var n = (Math.random() - 0.5) * 22; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
      x.putImageData(d, 0, 0);
      return c.toDataURL("image/jpeg", 0.85);
    });
  }
  function runVisual(src, label) {
    vs = { src: src, label: label, feat: null, results: null, loading: true, genre: null }; R.visual();
    $("#drop").insertAdjacentHTML("beforeend", '<div class="scan"></div>');
    Promise.all([ready, loadImg(src)]).then(function (a) {
      var f = Engine.extractQuery(a[1]);
      var res = BOOKS.map(function (b) { var s = Engine.visualSimilarity(f, FEAT[b.id]); return { b: b, s: s }; })
        .sort(function (x, y) { return y.s.score - x.s.score; });
      setTimeout(function () {
        vs.feat = f; vs.results = res.slice(0, 12); vs.loading = false; R.visual(); predictGenre(src); revealOnMobile("#vres");
        logSearch("visual", label || "Image importée", vs.results.slice(0, 3).map(function (r) { return r.b.id; }), null);
      }, 650);
    }).catch(function () { toast("Impossible de lire cette image"); });
  }
  // Nouvelle fonctionnalité : genre prédit par le modèle entraîné dans le notebook (servi par l'API)
  function predictGenre(src) {
    if (!API || !API.genreModel) return;
    fetch(src).then(function (r) { return r.blob(); }).then(function (blob) {
      var fd = new FormData(); fd.append("image", blob, "query.jpg");
      return fetch("/api/predict/genre", { method: "POST", body: fd });
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || vs.src !== src) return;
      vs.genre = j; var box = $("#genrePred"); if (box) box.innerHTML = genreHTML(j);
    }).catch(function () {});
  }
  function genreHTML(j) {
    return '<div class="analysis"><h4>Genre prédit (IA)</h4>' + j.predictions.map(function (p) {
      return '<div class="kv"><span>' + esc(p.genre) + '</span><b>' + pct(p.probability) + "%</b></div>" + '<div class="bar" style="margin:2px 0 6px"><i style="width:' + pct(p.probability) + '%"></i></div>';
    }).join("") + '<div class="muted" style="font-size:10.5px">' + esc(j.model) + " · exactitude " + pct(j.accuracy) + "% sur le jeu de test</div></div>";
  }
  function renderVisualResults() {
    var box = $("#vres"), an = $("#analysis");
    if (vs.loading) { box.innerHTML = '<div class="res-head"><span class="loader" style="border-color:var(--line);border-top-color:var(--accent)"></span> Extraction des descripteurs et comparaison avec <b>' + BOOKS.length + "</b> couvertures…</div>" + skeleton(10); return; }
    if (!vs.results) {
      box.innerHTML = '<div class="empty"><div>' + ico("visual") + "<div><b>Aucune recherche pour l'instant</b></div><div>Les résultats apparaîtront ici, classés par degré de similarité :<br>même livre, autres éditions, couvertures similaires, style graphique proche.</div></div></div>";
      return;
    }
    var f = vs.feat, dom = Engine.dominantColors(f, 5), tot = dom.reduce(function (s, d) { return s + d.share; }, 0);
    an.innerHTML = '<div class="analysis"><h4>Analyse de l\'image</h4>' +
      '<div class="palette">' + dom.map(function (d) { return '<span title="' + d.name + '" style="flex:' + d.share / tot + ";background:" + d.hex + '"></span>'; }).join("") + "</div>" +
      '<div class="chips" style="gap:5px;margin-bottom:8px">' + dom.slice(0, 4).filter(function (d) { return pct(d.share) > 0; }).map(function (d) { return '<span class="chip" style="padding:3px 8px;font-size:10.5px"><i class="sw" style="background:' + d.hex + '"></i>' + d.name + " " + pct(d.share) + "%</span>"; }).join("") + "</div>" +
      '<div class="muted" style="font-size:10.5px">Histogramme HSV (72 classes)</div><div class="mini-hist">' + Array.prototype.map.call(f.hsv, function (v) { return '<i style="height:' + Math.min(100, Math.sqrt(v) * 160) + '%"></i>'; }).join("") + "</div>" +
      '<div class="kv"><span>Luminosité moyenne</span><b>' + pct(f.brightness) + '%</b></div><div class="kv"><span>Descripteur</span><b>132 dimensions</b></div></div>';
    var top = vs.results[0], rival = vs.results.filter(function (r) { return r.b.work !== top.b.work; })[0];
    var same = top.s.score >= 0.7 && (!rival || top.s.score - rival.s.score >= 0.04);
    box.innerHTML = resHead(vs.results.length, "couvertures les plus proches" + (vs.label ? " · <i>" + esc(vs.label) + "</i>" : "")) + '<div class="results">' + vs.results.map(function (r, i) {
      var badge, cls = "";
      if (i === 0 && same) { badge = "Même livre"; cls = "red"; }
      else if (r.b.work === top.b.work && same) { badge = "Autre édition"; cls = "gold"; }
      else if (r.s.score >= 0.6) badge = "Couverture similaire";
      else badge = "Style graphique proche";
      return card(r.b, { badge: badge, badgeCls: cls, delay: i * 40, html: scoreRow(r.s.score, pct(r.s.score) + "% similaire") +
        '<div class="dims"><div class="v"><span>C</span><div class="bar"><i style="width:' + pct(r.s.color) + '%"></i></div></div><div class="t"><span>D</span><div class="bar"><i style="width:' + pct(r.s.layout) + '%"></i></div></div><div class="s"><span>F</span><div class="bar"><i style="width:' + pct(r.s.shape) + '%"></i></div></div></div>' });
    }).join("") + '</div><div class="legend"><span style="--c:var(--accent)">C · couleurs (histogramme HSV)</span><span style="--c:#3f8f4f">D · disposition (grille 4×4)</span><span style="--c:#2f5fb3">F · formes (contours Sobel)</span></div>';
  }

  /* ================= MEMORY SEARCH ================= */
  var ms = { text: "", crit: null, results: null };
  var EXAMPLES = ["Je me rappelle d'une couverture bleue.", "Il y avait une silhouette au centre de la couverture.", "Le titre était probablement écrit en blanc.", "Je crois que c'était un roman fantastique."];
  R.memory = function () {
    $("#v-memory").innerHTML =
      '<div class="phead"><div><div class="eyebrow">B · Memory Search</div><h2 class="display">Retrouver un livre à partir de vos souvenirs</h2>' +
      '<p class="muted">Titre oublié ? Auteur inconnu ? Décrivez librement ce dont vous vous souvenez : couleurs, éléments visuels, texte, genre, histoire…</p></div></div>' +
      '<div class="mem"><div><div class="memo"><textarea id="memText" placeholder="Ex. : Une couverture bleue avec une silhouette au centre, le titre écrit en blanc. Je crois que c\'était un roman fantastique…">' + esc(ms.text) + "</textarea>" +
      '<div class="foot"><span class="muted" id="memCount"></span><button class="btn red" id="memGo">' + ico("spark") + " Retrouver mon livre</button></div></div>" +
      '<div class="examples"><span class="muted">Exemples de souvenirs — cliquez pour les ajouter :</span>' + EXAMPLES.map(function (e) { return "<button>" + esc(e) + "</button>"; }).join("") +
      '<button data-full="1">Une couverture sombre avec une lune et un château, le titre en jaune.</button><button data-full="1">Un livre de psychologie sur le sens de la vie, couverture claire avec un soleil.</button></div></div>' +
      '<div id="mres"></div></div>';
    var ta = $("#memText");
    function cnt() { $("#memCount").textContent = ta.value.trim() ? ta.value.trim().split(/\s+/).length + " mots" : ""; }
    ta.oninput = cnt; cnt();
    $$(".examples button").forEach(function (b) {
      b.onclick = function () { ta.value = b.dataset.full ? b.textContent : (ta.value.trim() ? ta.value.trim() + " " : "") + b.textContent; cnt(); runMemory(ta.value); };
    });
    $("#memGo").onclick = function () { runMemory(ta.value); };
    ta.onkeydown = function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) runMemory(ta.value); };
    renderMemory();
  };
  function runMemory(text) {
    if (!text.trim()) { toast("Décrivez au moins un souvenir du livre"); return; }
    ready.then(function () {
      var c = Engine.parseMemory(text), qv = c.rest ? tfAll.query(c.rest) : null;
      var cos = BOOKS.map(function (b, i) { return qv ? Engine.cosine(qv, tfAll.vecs[i]) : 0; }), maxCos = Math.max.apply(null, cos) || 1;
      var res = BOOKS.map(function (b, i) {
        var f = FEAT[b.id], parts = [];
        c.coverColors.forEach(function (col) { var sh = f.colors[col] || 0; parts.push({ w: 1.2, v: Math.min(1, sh / 0.28), ok: sh > 0.12, label: "couverture " + Engine.COLOR_LABEL[col] }); });
        var cv = b.cover;
        if (cv) c.titleColors.forEach(function (col) { var tn = Engine.hexName(b.cover.tc), ok = tn === col || (col === "jaune" && tn === "orange") || (col === "blanc" && tn === "beige"); parts.push({ w: 1, v: ok ? 1 : 0, ok: ok, label: "titre " + Engine.COLOR_LABEL[col] }); });
        if (cv) c.motifs.forEach(function (m) { var ok = m.keys.some(function (k) { return b.cover.motifs.indexOf(k) >= 0; }); parts.push({ w: 1.3, v: ok ? 1 : 0, ok: ok, label: m.label }); });
        if (c.genres.length) { var gt = Engine.norm(b.genre + " " + b.themes.join(" ")); var g = c.genres.some(function (g) { return g.match.indexOf(b.genre) >= 0 || g.themes.some(function (t) { return b.themes.indexOf(t) >= 0; }) || g.en.some(function (w) { return gt.indexOf(w) >= 0; }); }); parts.push({ w: 1.5, v: g ? 1 : 0, ok: g, label: c.genres.map(function (g) { return g.label.toLowerCase(); }).join(" / ") }); }
        if (c.layout && cv) { var lo = b.cover.layout === c.layout; parts.push({ w: 0.6, v: lo ? 1 : 0, ok: lo, label: "titre " + ({ top: "en haut", bottom: "en bas", center: "au centre" })[c.layout] }); }
        if (c.mood) { var br = f.brightness, mv = c.mood === "sombre" ? Math.max(0, Math.min(1, (0.62 - br) / 0.3)) : Math.max(0, Math.min(1, (br - 0.45) / 0.3)); parts.push({ w: 0.8, v: mv, ok: mv > 0.5, label: "ambiance " + c.mood }); }
        if (qv) parts.push({ w: 1.2, v: cos[i] / maxCos, ok: cos[i] / maxCos > 0.35, label: "contenu / mots-clés" });
        var W = parts.reduce(function (s, p) { return s + p.w; }, 0), score = W ? parts.reduce(function (s, p) { return s + p.w * p.v; }, 0) / W : 0;
        return { b: b, score: score, parts: parts };
      }).sort(function (x, y) { return y.score - x.score; });
      ms = { text: text, crit: c, results: res.slice(0, 9), n: res[0].parts.length };
      if (!ms.n) { ms.results = null; toast("Je n'ai pas repéré d'indice : essayez une couleur, un élément visuel ou un genre"); }
      else logSearch("memory", text, ms.results.slice(0, 3).map(function (r) { return r.b.id; }));
      R.memory(); revealOnMobile("#mres");
    });
  }
  function revealOnMobile(sel) { if (window.innerWidth <= 980) { var el = $(sel); if (el) setTimeout(function () { el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60); } }
  function renderMemory() {
    var box = $("#mres");
    if (!ms.results) {
      box.innerHTML = '<div class="empty"><div>' + ico("memory") + "<div><b>Décrivez vos souvenirs</b></div><div>Le système transforme vos indices en critères de recherche :<br>couleurs dominantes, formes et éléments visuels, disposition,<br>texte de la couverture, genre et thèmes.</div></div></div>";
      return;
    }
    var c = ms.crit;
    function grp(label, items) { return items.length ? '<div class="clue-group"><span>' + label + "</span>" + items.join("") + "</div>" : ""; }
    var colChip = function (col) { return '<span class="chip"><i class="sw" style="background:' + Engine.COLOR_HEX[col] + '"></i>' + col + "</span>"; };
    box.innerHTML = '<div class="clues"><h4>Indices détectés</h4>' +
      grp("Couleurs couverture", c.coverColors.map(colChip)) + grp("Couleur du titre", c.titleColors.map(colChip)) +
      grp("Éléments visuels", c.motifs.map(function (m) { return '<span class="chip">' + esc(m.label) + "</span>"; })) +
      grp("Genre / thème", c.genres.map(function (g) { return '<span class="chip">' + esc(g.label) + "</span>"; })) +
      grp("Disposition", c.layout ? ['<span class="chip">titre ' + ({ top: "en haut", bottom: "en bas", center: "au centre" })[c.layout] + "</span>"] : []) +
      grp("Ambiance", c.mood ? ['<span class="chip">' + c.mood + "</span>"] : []) +
      grp("Mots-clés libres", c.rest ? c.rest.split(" ").slice(0, 8).map(function (w) { return '<span class="chip">' + esc(w) + "</span>"; }) : []) + "</div>" +
      resHead(ms.results.length, "livres classés par pertinence") + '<div class="results">' + ms.results.map(function (r, i) {
        return card(r.b, { delay: i * 40, badge: i === 0 ? "Meilleure correspondance" : null, badgeCls: "red", html: scoreRow(r.score, pct(r.score) + "% pertinent") +
          '<div class="why">' + r.parts.map(function (p) { return '<span class="' + (p.ok ? "" : "no") + '">' + esc(p.label) + "</span>"; }).join("") + "</div>" });
      }).join("") + "</div>";
  }

  /* ================= THEMATIC DISCOVERY ================= */
  var ds = { theme: null, ref: pickIds(["frankl"], 1)[0] };
  function thematic(a, b) {
    var inter = a.themes.filter(function (t) { return b.themes.indexOf(t) >= 0; }).length, uni = a.themes.length + b.themes.length - inter;
    return 0.7 * (inter / uni) + 0.3 * (fam(a.genre) === fam(b.genre) ? 1 : 0);
  }
  function semantic(a, b) { return Engine.cosine(tfDesc.vecs[IDX[a.id]], tfDesc.vecs[IDX[b.id]]); }
  function others(a) { return BOOKS.filter(function (b) { return b.work !== a.work; }); }
  R.discover = function () {
    var ref = BY[ds.ref];
    var groups = Object.keys(THEME_GROUPS);
    var html = '<div class="phead"><div><div class="eyebrow">C · Thematic Book Discovery</div><h2 class="display">Découvrir par thème</h2>' +
      '<p class="muted">Choisissez un thème ou un livre de référence pour explorer des ouvrages du même univers. Analyse fondée sur les métadonnées, les catégories et la sémantique des descriptions (TF-IDF).</p></div></div>' +
      '<div class="themes">' + groups.map(function (g) { return '<button class="chip' + (ds.theme === g ? " on" : "") + '" data-theme="' + esc(g) + '">' + esc(g) + "</button>"; }).join("") + "</div>";
    if (ds.theme) {
      var words = THEME_GROUPS[ds.theme], qv = tfAll.query(words.join(" ") + " " + ds.theme);
      var list = BOOKS.filter(function (b) { return !b.editionOf; }).map(function (b, i) {
        var hit = b.themes.filter(function (t) { return words.indexOf(t) >= 0; }).length;
        return { b: b, s: hit * 0.6 + Engine.cosine(qv, tfAll.vecs[IDX[b.id]]) };
      }).filter(function (r) { return r.s > 0.15; }).sort(function (x, y) { return y.s - x.s; });
      html += '<div class="lane"><h3 class="sec">Livres « ' + esc(ds.theme) + ' »<small>' + list.length + " ouvrages — cliquez sur un livre pour l'ouvrir, ou ⟶ pour en faire la référence</small></h3><div class=\"row\">" +
        list.map(function (r) { return card(r.b, { html: '<button class="chip" style="margin-top:6px;padding:3px 9px;font-size:10px" data-ref="' + r.b.id + '">Référence ⟶</button>' }); }).join("") + "</div></div>";
    }
    var o = others(ref);
    var sameSubject = o.map(function (b) { return { b: b, s: thematic(ref, b) - 0.3 * (fam(ref.genre) === fam(b.genre) ? 1 : 0) }; }).filter(function (r) { return r.s > 0; }).sort(function (x, y) { return y.s - x.s; }).slice(0, 8);
    var sameGenre = o.filter(function (b) { return fam(b.genre) === fam(ref.genre); }).map(function (b) { return { b: b, s: semantic(ref, b) }; }).sort(function (x, y) { return y.s - x.s; });
    var ideas = o.map(function (b) { return { b: b, s: semantic(ref, b) }; }).sort(function (x, y) { return y.s - x.s; }).slice(0, 8);
    var compl = o.filter(function (b) { return fam(b.genre) !== fam(ref.genre); }).map(function (b) { return { b: b, s: 0.5 * semantic(ref, b) / (ideas[0] ? ideas[0].s || 1 : 1) + 0.5 * thematic(ref, b) }; }).sort(function (x, y) { return y.s - x.s; }).slice(0, 8);
    function lane(title, sub, list, fn) {
      return '<div class="lane"><h3 class="sec">' + title + "<small>" + sub + '</small></h3><div class="row">' +
        (list.length ? list.map(function (r) { return card(r.b, { html: fn(r) }); }).join("") : '<span class="muted">Aucun ouvrage dans le catalogue de démonstration.</span>') + "</div></div>";
    }
    var maxIdea = ideas[0] ? ideas[0].s || 1 : 1;
    html += '<div class="ref">' + book3d(ref) + '<div><span class="muted">Livre de référence</span><h3>' + esc(ref.title) + "</h3><p>" + esc(ref.author) + " · " + esc(ref.genre) + "</p>" +
      '<div class="chips">' + ref.themes.map(function (t) { return '<span class="chip">' + esc(t) + "</span>"; }).join("") + '</div></div><div class="spacer"></div><select id="refSel" class="chip" style="padding:8px 12px">' +
      BOOKS.filter(function (b) { return !b.editionOf; }).map(function (b) { return '<option value="' + b.id + '"' + (b.id === ref.id ? " selected" : "") + ">" + esc(b.title) + "</option>"; }).join("") + "</select></div>" +
      lane("Des livres traitant du même sujet", "thèmes partagés", sameSubject, function (r) { var t = r.b.themes.filter(function (x) { return ref.themes.indexOf(x) >= 0; }); return '<div class="why">' + t.slice(0, 3).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div>"; }) +
      lane("Du même genre littéraire", esc(ref.genre).toLowerCase() + " et genres voisins", sameGenre, function (r) { return '<div class="why"><span>' + esc(r.b.genre) + "</span></div>"; }) +
      lane("Des idées et thèmes communs", "proximité sémantique des descriptions (TF-IDF · cosinus)", ideas, function (r) { return scoreRow(r.s / maxIdea); }) +
      lane("Lectures complémentaires", "un autre genre, des questions voisines", compl, function (r) { return '<div class="why"><span>' + esc(r.b.genre) + "</span></div>"; });
    $("#v-discover").innerHTML = html;
    $$("[data-theme]").forEach(function (b) { b.onclick = function () { ds.theme = ds.theme === b.dataset.theme ? null : b.dataset.theme; if (ds.theme) logSearch("theme", ds.theme, []); R.discover(); }; });
    $$("[data-ref]").forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); ds.ref = b.dataset.ref; R.discover(); $(".ref").scrollIntoView({ behavior: "smooth", block: "start" }); }; });
    $("#refSel").onchange = function (e) { ds.ref = e.target.value; R.discover(); };
  };

  /* ================= RECOMMANDATIONS (fiche livre) ================= */
  var weights = { v: 0.35, t: 0.35, s: 0.3 };
  function recommend(a) {
    var o = others(a);
    var vis = o.map(function (b) { return Engine.visualSimilarity(FEAT[a.id], FEAT[b.id]).score; }), vmin = Math.min.apply(null, vis), vmax = Math.max.apply(null, vis);
    var sem = o.map(function (b) { return semantic(a, b); }), smax = Math.max.apply(null, sem) || 1;
    var W = weights.v + weights.t + weights.s || 1;
    return o.map(function (b, i) {
      var v = (vis[i] - vmin) / ((vmax - vmin) || 1), t = thematic(a, b), s = sem[i] / smax;
      return { b: b, v: v, t: t, s: s, score: (weights.v * v + weights.t * t + weights.s * s) / W };
    }).sort(function (x, y) { return y.score - x.score; }).slice(0, 8);
  }
  function openBook(id) {
    var b = BY[id]; if (!b) return;
    store.viewed = [id].concat(store.viewed.filter(function (x) { return x !== id; })).slice(0, 20); save();
    var fav = store.favorites.indexOf(id) >= 0;
    var editions = BOOKS.filter(function (x) { return x.work === b.work && x.id !== b.id; });
    ready.then(function () {
      var dom = Engine.dominantColors(FEAT[id], 5), tot = dom.reduce(function (s, d) { return s + d.share; }, 0);
      $("#modal").innerHTML = '<button class="close" id="mClose" aria-label="Fermer">' + ico("close") + "</button>" +
        '<div class="side">' + book3d(b) + '<div class="palette">' + dom.map(function (d) { return '<span style="flex:' + d.share / tot + ";background:" + d.hex + '"></span>'; }).join("") + '</div><div class="muted" style="font-size:10.5px">Couleurs dominantes extraites</div>' +
        (editions.length ? '<div style="margin-top:18px"><span class="muted">Autres éditions</span><div class="chips" style="margin-top:8px">' + editions.map(function (e) { return '<button class="chip" data-open="' + e.id + '">' + esc(e.subtitle || e.title) + " · " + e.year + "</button>"; }).join("") + "</div></div>" : "") + "</div>" +
        '<div><span class="muted">' + esc(b.genre) + " · " + b.year + "</span><h2>" + esc(b.title) + "</h2><div class=\"by\">" + esc(b.author) + (b.subtitle ? " — " + esc(b.subtitle) : "") + "</div>" +
        '<div class="chips" style="margin-top:12px">' + b.themes.map(function (t) { return '<span class="chip">' + esc(t) + "</span>"; }).join("") + "</div>" +
        (b.rating ? '<div class="by" style="margin-top:8px"><span style="color:var(--gold)">' + "★★★★★".slice(0, Math.round(b.rating)) + '<span style="opacity:.3">' + "★★★★★".slice(Math.round(b.rating)) + "</span></span> <b>" + b.rating.toFixed(2) + "</b> · " + Number(b.ratings_count || 0).toLocaleString("fr-FR") + " notes de lecteurs (" + esc(b.rating_source || "goodbooks-10k") + ")</div>" : "") +
        (formatPrice(b.price) ? '<div class="by price-line" style="margin-top:6px">Prix indicatif : <b>' + formatPrice(b.price) + "</b></div>" : "") +
        '<p class="desc">' + esc(b.description) + "</p>" +
        '<div class="actions"><button class="btn fav' + (fav ? " on" : "") + '" id="mFav">' + ico("heart") + (fav ? " Dans mes favoris" : " Ajouter aux favoris") + '</button><button class="btn ghost" id="mColl">' + ico("plus") + ' Ajouter à une collection</button><button class="btn ghost" id="mVis">' + ico("visual") + " Chercher des couvertures proches</button></div>" +
        (b.also_liked && b.also_liked.filter(function (x) { return BY[x.id]; }).length ? '<h3 class="sec">Les lecteurs ont aussi aimé <small class="muted" style="font-family:var(--body);font-size:11.5px">filtrage collaboratif · 6 M de notes</small></h3><div class="recs">' +
          b.also_liked.filter(function (x) { return BY[x.id]; }).map(function (x, i) { return card(BY[x.id], { delay: i * 30, html: scoreRow(x.score, pct(x.score) + "% affinité") }); }).join("") + "</div>" : "") +
        '<h3 class="sec">D · Recommandations intelligentes</h3>' +
        '<div class="weights"><label><span>Similarité <b>visuelle</b> <b id="wv">' + pct(weights.v) + '%</b></span><input type="range" min="0" max="1" step="0.05" value="' + weights.v + '" data-w="v"></label>' +
        '<label><span>Similarité <b>thématique</b> <b id="wt">' + pct(weights.t) + '%</b></span><input type="range" min="0" max="1" step="0.05" value="' + weights.t + '" data-w="t"></label>' +
        '<label><span>Similarité <b>sémantique</b> <b id="ws">' + pct(weights.s) + '%</b></span><input type="range" min="0" max="1" step="0.05" value="' + weights.s + '" data-w="s"></label></div>' +
        '<div class="recs" id="recs"></div><div class="legend"><span style="--c:var(--accent)">V · apparence des couvertures</span><span style="--c:#3f8f4f">T · sujets et univers</span><span style="--c:#2f5fb3">S · proximité des descriptions</span></div></div>';
      function drawRecs() {
        $("#recs").innerHTML = recommend(b).map(function (r, i) {
          return card(r.b, { delay: i * 30, html: scoreRow(r.score) + '<div class="dims"><div class="v"><span>V</span><div class="bar"><i style="width:' + pct(r.v) + '%"></i></div></div><div class="t"><span>T</span><div class="bar"><i style="width:' + pct(r.t) + '%"></i></div></div><div class="s"><span>S</span><div class="bar"><i style="width:' + pct(r.s) + '%"></i></div></div></div>' });
        }).join("");
      }
      drawRecs();
      $$("[data-w]").forEach(function (r) { r.oninput = function () { weights[r.dataset.w] = +r.value; $("#w" + r.dataset.w).textContent = pct(+r.value) + "%"; drawRecs(); }; });
      $("#mClose").onclick = closeModal;
      $("#mFav").onclick = function () {
        toggleFav(id); openBook(id);
      };
      $("#mColl").onclick = function (e) { collectionPopover(e.currentTarget, id); };
      $("#mVis").onclick = function () { closeModal(); go("visual"); runVisual(b.url, "Couverture de « " + b.title + " »"); };
      $("#scrim").classList.add("show"); $("#modal").scrollTop = 0;
    });
  }
  function closeModal() { $("#scrim").classList.remove("show"); var p = $(".pop"); if (p) p.remove(); }
  $("#scrim").addEventListener("click", function (e) { if (e.target.id === "scrim") closeModal(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });

  function collectionPopover(anchor, id) {
    var old = $(".pop"); if (old) { old.remove(); return; }
    var p = document.createElement("div"); p.className = "pop";
    p.innerHTML = store.collections.map(function (c, i) { var has = c.ids.indexOf(id) >= 0; return '<button data-c="' + i + '">' + (has ? "✓ " : "") + esc(c.name) + ' <span class="muted">(' + c.ids.length + ")</span></button>"; }).join("") +
      '<input placeholder="+ Nouvelle collection (Entrée)">';
    var r = anchor.getBoundingClientRect(), fr = $("#app").getBoundingClientRect();
    p.style.left = (r.left - fr.left) + "px"; p.style.top = (r.bottom - fr.top + 6) + "px";
    $("#app").appendChild(p);
    $$("button", p).forEach(function (b) { b.onclick = function () { var c = store.collections[+b.dataset.c], k = c.ids.indexOf(id); if (k >= 0) c.ids.splice(k, 1); else c.ids.push(id); save(); p.remove(); toast(k >= 0 ? "Retiré de « " + c.name + " »" : "Ajouté à « " + c.name + " »"); }; });
    var inp = $("input", p); inp.focus();
    inp.onkeydown = function (e) { if (e.key === "Enter" && inp.value.trim()) { store.collections.push({ name: inp.value.trim(), ids: [id] }); save(); p.remove(); toast("Collection « " + inp.value.trim() + " » créée"); } };
  }

  /* ================= BIBLIOTHÈQUE ================= */
  var libTab = "fav";
  R.library = function () {
    var tabs = [["fav", "Favoris", store.favorites.length], ["coll", "Collections", store.collections.length], ["hist", "Historique des recherches", store.history.length], ["seen", "Consultés récemment", store.viewed.length]];
    var html = '<div class="phead"><div><div class="eyebrow">E · Personal Library</div><h2 class="display">Ma bibliothèque</h2><p class="muted">Vos favoris, vos collections et l\'historique de vos recherches — enregistrés dans ce navigateur.</p></div></div>' +
      '<div class="tabs">' + tabs.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (libTab === t[0] ? "on" : "") + '">' + t[1] + "<em>" + t[2] + "</em></button>"; }).join("") + '</div><div class="tabpane">';
    function emptyMsg(m) { return '<div class="empty"><div>' + ico("book") + "<div>" + m + "</div></div></div>"; }
    if (libTab === "fav") html += store.favorites.length ? '<div class="results">' + store.favorites.map(function (id) { return BY[id] ? card(BY[id]) : ""; }).join("") + "</div>" : emptyMsg("Aucun favori pour l'instant.<br>Ouvrez un livre et cliquez sur « Ajouter aux favoris ».");
    if (libTab === "coll") {
      html += '<div class="inline-form"><input id="newColl" placeholder="Nom de la nouvelle collection"><button class="btn" id="addColl">' + ico("plus") + " Créer</button></div>" +
        store.collections.map(function (c, i) {
          return '<div class="coll"><header><b>' + esc(c.name) + '</b><span class="muted">' + c.ids.length + " livre(s)</span><button data-del=\"" + i + '">Supprimer</button></header><div class="row">' +
            (c.ids.length ? c.ids.map(function (id) { return BY[id] ? card(BY[id]) : ""; }).join("") : '<span class="muted">Collection vide — ajoutez des livres depuis leur fiche.</span>') + "</div></div>";
        }).join("");
    }
    if (libTab === "hist") {
      var tag = { visual: ["v", "Image"], memory: ["m", "Souvenirs"], theme: ["t", "Thème"], text: ["s", "Texte"] };
      html += store.history.length ? '<div style="text-align:right;margin:-8px 0 8px"><button class="chip" id="clearHist">' + ico("trash", 12) + " Effacer l'historique</button></div><table class=\"hist\">" + store.history.map(function (h) {
        var d = new Date(h.ts), tg = tag[h.type] || ["", h.type];
        return "<tr><td><span class=\"tag " + tg[0] + '">' + tg[1] + "</span></td><td>" + esc(h.query.length > 90 ? h.query.slice(0, 90) + "…" : h.query) + '</td><td style="white-space:nowrap">' + h.top.map(function (id) { return BY[id] ? '<img src="' + BY[id].url + '" data-open="' + id + '" title="' + esc(BY[id].title) + '" style="cursor:pointer">' : ""; }).join("") + '</td><td class="muted" style="white-space:nowrap">' + d.toLocaleDateString("fr-FR") + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + "</td></tr>";
      }).join("") + "</table>" : emptyMsg("Aucune recherche enregistrée.");
    }
    if (libTab === "seen") html += store.viewed.length ? '<div class="results">' + store.viewed.map(function (id) { return BY[id] ? card(BY[id]) : ""; }).join("") + "</div>" : emptyMsg("Vous n'avez encore consulté aucun livre.");
    $("#v-library").innerHTML = html + "</div>";
    $$("[data-tab]").forEach(function (b) { b.onclick = function () { libTab = b.dataset.tab; R.library(); }; });
    var add = $("#addColl"); if (add) {
      var mk = function () { var v = $("#newColl").value.trim(); if (!v) return; store.collections.push({ name: v, ids: [] }); save(); R.library(); toast("Collection créée"); };
      add.onclick = mk; $("#newColl").onkeydown = function (e) { if (e.key === "Enter") mk(); };
    }
    $$("[data-del]").forEach(function (b) { b.onclick = function () { store.collections.splice(+b.dataset.del, 1); save(); R.library(); }; });
    var ch = $("#clearHist"); if (ch) ch.onclick = function () { store.history = []; save(); R.library(); };
  };

  /* ---------- Recherche classique (barre du haut) ---------- */
  var q = $("#q"), sg = $("#suggest"), hl = 0, hits = [];
  q.oninput = function () {
    var v = Engine.norm(q.value.trim()); hl = 0;
    if (!v) { sg.classList.remove("show"); return; }
    hits = BOOKS.filter(function (b) { return Engine.norm([b.title, b.subtitle || "", b.author, b.genre, b.year, b.themes.join(" ")].join(" ")).indexOf(v) >= 0; }).slice(0, 6);
    sg.innerHTML = hits.length ? hits.map(function (b, i) { return '<button data-i="' + i + '" class="' + (i === hl ? "hl" : "") + '"><img src="' + b.url + '" alt=""><span><b>' + mark(b.title + (b.subtitle ? " — " + b.subtitle : ""), q.value.trim()) + "</b><small>" + esc(b.author) + " · " + b.year + "</small></span></button>"; }).join("") :
      '<div class="muted" style="padding:10px">Aucun résultat exact. <a style="color:var(--accent);cursor:pointer" data-view="memory">Essayer Memory Search →</a></div>';
    sg.classList.add("show");
    $$("button", sg).forEach(function (b) { b.onmousedown = function (e) { e.preventDefault(); pick(+b.dataset.i); }; });
  };
  function mark(text, term) {
    var t = Engine.norm(text), k = Engine.norm(term), i = k ? t.indexOf(k) : -1;
    if (i < 0 || t.length !== text.length) return esc(text);
    return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + k.length)) + "</mark>" + esc(text.slice(i + k.length));
  }
  function pick(i) { var b = hits[i]; if (!b) return; logSearch("text", q.value.trim(), [b.id]); q.value = ""; sg.classList.remove("show"); openBook(b.id); }
  q.onkeydown = function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); hl = (hl + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % (hits.length || 1); $$("button", sg).forEach(function (b, i) { b.classList.toggle("hl", i === hl); }); }
    if (e.key === "Enter") pick(hl);
    if (e.key === "Escape") { sg.classList.remove("show"); q.blur(); }
  };
  q.onblur = function () { setTimeout(function () { sg.classList.remove("show"); }, 120); };

  $("#bell").onclick = function () { toast(store.favorites.length ? "Nouveau : " + recommend(BY[store.favorites[0]])[0].b.title + " pourrait vous plaire" : "Ajoutez des favoris pour recevoir des suggestions"); };
  $("#menuBtn").onclick = function () {
    $("#modal").innerHTML = '<button class="close" id="mClose">' + ico("close") + '</button><div class="side"><svg viewBox="0 0 40 40" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" style="width:120px"><path d="M8 30c0-9 4-17 12-21"/><path d="M14 31c0-8 3-14 9-18"/><path d="M20 31c1-7 4-11 9-13"/><circle cx="28" cy="26" r="5"/><path d="M31.5 29.5 35 33"/></svg></div>' +
      '<div><span class="muted">À propos</span><h2>BookerFinder AI</h2><div class="by">Intelligent Book Discovery & Visual Search Platform</div><p class="desc">Plateforme de découverte littéraire combinant <b>recherche d\'images par le contenu (CBIR)</b>, <b>traitement du langage naturel</b> et <b>systèmes de recommandation</b>.</p>' +
      '<table class="hist"><tr><td><span class="tag v">CBIR</span></td><td>Descripteur visuel de 132 dimensions : histogramme HSV 8×3×3 (72), grille spatiale de couleurs 4×4 RGB (48), histogramme d\'orientation des contours Sobel + densité par quadrant (12). Similarité = 0,45·intersection d\'histogrammes + 0,40·disposition + 0,15·cosinus des contours.</td></tr>' +
      '<tr><td><span class="tag m">NLP</span></td><td>Analyse des souvenirs : détection des couleurs (couverture / titre), motifs, disposition, ambiance et genre, puis TF-IDF sur les mots-clés restants. Score = moyenne pondérée des critères satisfaits.</td></tr>' +
      '<tr><td><span class="tag t">Reco</span></td><td>Score hybride pondéré : visuel (descripteurs CBIR), thématique (Jaccard des thèmes + famille de genre), sémantique (cosinus TF-IDF des descriptions).</td></tr>' +
      '<tr><td><span class="tag s">Données</span></td><td>' + BOOKS.length + (window.BF_CATALOG ? " livres réels : " + (function () {
      var c = {}, L = { famous: "Open Library (livres célèbres)", kaggle: "Kaggle", demo: "démonstration" };
      BOOKS.forEach(function (b) { var k = b.origin || (b.source === "Open Library" ? "famous" : "kaggle"); c[k] = (c[k] || 0) + 1; });
      return Object.keys(c).map(function (k) { return c[k] + " " + (L[k] || k); }).join(" · ");
    })() + "." : " livres de démonstration, couvertures générées.") + ' Bibliothèque personnelle stockée localement (localStorage).</td></tr></table></div>';
    $("#mClose").onclick = closeModal; $("#scrim").classList.add("show");
  };

  updateBell();
  go("home");
})();
