/* BookerFinder AI — Générateur de couvertures SVG (200 x 300)
 * Les couvertures sont générées de façon déterministe à partir de la spec du livre.
 */
var Covers = (function () {
  function rng(seedStr) {
    var h = 2166136261;
    for (var i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  function wrap(title, maxChars) {
    var words = title.split(" "), lines = [], cur = "";
    words.forEach(function (w) {
      if ((cur + " " + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; }
      else cur = (cur + " " + w).trim();
    });
    if (cur) lines.push(cur);
    return lines;
  }

  // Zone réservée aux motifs selon la disposition du titre
  function zone(layout) {
    if (layout === "top") return { y0: 115, y1: 290, cy: 205 };
    if (layout === "bottom") return { y0: 10, y1: 190, cy: 100 };
    return { y0: 10, y1: 290, cy: 150 };
  }

  function silhouette(x, yBase, h, fill) {
    var s = h / 60;
    return '<g transform="translate(' + x + ',' + yBase + ') scale(' + s + ')" fill="' + fill + '">' +
      '<circle cx="0" cy="-52" r="7"/>' +
      '<path d="M-9 -44 Q0 -47 9 -44 L12 -18 L7 -18 L6 0 L1 0 L0 -16 L-1 0 L-6 0 L-7 -18 L-12 -18 Z"/></g>';
  }

  var M = {
    stars: function (c, z, r) {
      var o = ""; for (var i = 0; i < 40; i++) { o += '<circle cx="' + (r() * 200).toFixed(1) + '" cy="' + (r() * 300).toFixed(1) + '" r="' + (0.4 + r() * 1.4).toFixed(2) + '" fill="#fff" opacity="' + (0.4 + r() * 0.6).toFixed(2) + '"/>'; }
      return o;
    },
    snow: function (c, z, r) { return M.stars(c, z, r); },
    "planet-small": function (c, z) { return '<circle cx="100" cy="' + (z.cy + 40) + '" r="34" fill="' + c.accent + '"/><circle cx="88" cy="' + (z.cy + 30) + '" r="6" fill="#00000022"/>'; },
    "silhouette-small": function (c, z) { return silhouette(100, z.cy + 8, 26, "#111a"); },
    silhouette: function (c, z) { return silhouette(100, z.y1 - 8, 95, "#0b0b0bcc"); },
    sun: function (c, z) { return '<circle cx="100" cy="' + (z.cy - 15) + '" r="38" fill="' + c.accent + '" opacity="0.92"/>'; },
    "sun-rays": function (c, z) {
      var o = "", cy = z.cy - 10;
      for (var i = 0; i < 18; i++) { var a = i * Math.PI / 9; o += '<line x1="100" y1="' + cy + '" x2="' + (100 + Math.cos(a) * 90).toFixed(1) + '" y2="' + (cy + Math.sin(a) * 90).toFixed(1) + '" stroke="' + c.accent + '" stroke-width="2" opacity="0.6"/>'; }
      return o + '<circle cx="100" cy="' + cy + '" r="26" fill="' + c.accent + '"/>';
    },
    mountain: function (c, z) { return '<path d="M-10 ' + z.y1 + ' L70 ' + (z.y1 - 110) + ' L105 ' + (z.y1 - 60) + ' L140 ' + (z.y1 - 120) + ' L215 ' + z.y1 + ' Z" fill="#00000055"/>'; },
    boulder: function (c, z) { return '<circle cx="128" cy="' + (z.y1 - 98) + '" r="16" fill="' + c.accent + '"/>'; },
    "geometric-grid": function (c) {
      var o = ""; for (var i = 0; i < 6; i++) for (var j = 0; j < 9; j++) if ((i + j) % 3 === 0) o += '<rect x="' + (i * 34 + 2) + '" y="' + (j * 34 + 2) + '" width="30" height="30" fill="' + c.accent + '" opacity="0.18"/>';
      return o;
    },
    column: function (c, z) {
      var y = z.y0 + 10, h = z.y1 - z.y0 - 30;
      return '<rect x="78" y="' + (y + 10) + '" width="44" height="' + (h - 20) + '" fill="' + c.accent + '" opacity="0.35"/>' +
        '<rect x="70" y="' + y + '" width="60" height="12" fill="' + c.accent + '" opacity="0.55"/>' +
        '<rect x="70" y="' + (y + h - 12) + '" width="60" height="12" fill="' + c.accent + '" opacity="0.55"/>' +
        [86, 96, 106].map(function (x) { return '<line x1="' + x + '" y1="' + (y + 14) + '" x2="' + x + '" y2="' + (y + h - 14) + '" stroke="' + c.accent + '" stroke-width="2" opacity="0.6"/>'; }).join("");
    },
    laurel: function (c) { return '<path d="M40 40 Q100 0 160 40" fill="none" stroke="' + c.accent + '" stroke-width="3"/>'; },
    crown: function (c, z) { var y = z.cy; return '<path d="M55 ' + (y + 30) + ' L55 ' + (y - 20) + ' L78 ' + y + ' L100 ' + (y - 35) + ' L122 ' + y + ' L145 ' + (y - 20) + ' L145 ' + (y + 30) + ' Z" fill="' + c.accent + '"/>'; },
    "dragon-wing": function (c, z) { var y = z.y1 - 120; return '<path d="M60 ' + (y + 30) + ' Q100 ' + (y - 30) + ' 150 ' + (y - 5) + ' Q130 ' + (y + 5) + ' 135 ' + (y + 20) + ' Q115 ' + (y + 15) + ' 112 ' + (y + 32) + ' Q90 ' + (y + 22) + ' 60 ' + (y + 30) + ' Z" fill="#7a1d12"/>'; },
    ring: function (c, z) { return '<circle cx="100" cy="' + z.cy + '" r="42" fill="none" stroke="' + c.accent + '" stroke-width="9"/><circle cx="100" cy="' + z.cy + '" r="52" fill="none" stroke="' + c.accent + '" stroke-width="1" opacity="0.4"/>'; },
    "flames-small": function (c, z) { return '<path d="M70 ' + z.y1 + ' Q80 ' + (z.y1 - 40) + ' 92 ' + (z.y1 - 20) + ' Q100 ' + (z.y1 - 60) + ' 110 ' + (z.y1 - 22) + ' Q122 ' + (z.y1 - 45) + ' 130 ' + z.y1 + ' Z" fill="#c2410c" opacity="0.8"/>'; },
    flames: function (c, z) {
      var o = "";
      [["#ffb02e", 0], ["#ffd87a", 25]].forEach(function (f) {
        var b = z.y1, d = f[1];
        o += '<path d="M10 ' + b + ' Q30 ' + (b - 90 + d) + ' 55 ' + (b - 50 + d) + ' Q70 ' + (b - 140 + d) + ' 100 ' + (b - 70 + d) + ' Q125 ' + (b - 150 + d) + ' 140 ' + (b - 55 + d) + ' Q165 ' + (b - 100 + d) + ' 190 ' + b + ' Z" fill="' + f[0] + '" opacity="0.85"/>';
      });
      return o;
    },
    book: function (c, z) { var y = z.cy - 10; return '<path d="M60 ' + y + ' L100 ' + (y + 10) + ' L140 ' + y + ' L140 ' + (y + 40) + ' L100 ' + (y + 50) + ' L60 ' + (y + 40) + ' Z" fill="#1a0a05"/>'; },
    wind: function (c, z) {
      var o = ""; for (var i = 0; i < 4; i++) { var y = z.y0 + 25 + i * 22; o += '<path d="M' + (10 + i * 8) + ' ' + y + ' Q80 ' + (y - 18) + ' 190 ' + (y + 6) + '" fill="none" stroke="' + c.accent + '" stroke-width="2" opacity="0.7"/>'; }
      return o;
    },
    castle: function (c, z) {
      var b = z.y1;
      return '<path d="M40 ' + b + ' L40 ' + (b - 70) + ' L50 ' + (b - 70) + ' L50 ' + (b - 80) + ' L60 ' + (b - 80) + ' L60 ' + (b - 70) + ' L80 ' + (b - 70) + ' L80 ' + (b - 120) + ' L100 ' + (b - 145) + ' L120 ' + (b - 120) + ' L120 ' + (b - 70) + ' L140 ' + (b - 70) + ' L140 ' + (b - 80) + ' L150 ' + (b - 80) + ' L150 ' + (b - 70) + ' L160 ' + (b - 70) + ' L160 ' + b + ' Z" fill="#0a0a14e6"/>' +
        '<rect x="96" y="' + (b - 105) + '" width="8" height="12" fill="' + c.accent + '"/>';
    },
    "castle-small": function (c, z) { return '<path d="M130 ' + (z.y1 - 70) + ' L130 ' + (z.y1 - 110) + ' L140 ' + (z.y1 - 120) + ' L150 ' + (z.y1 - 110) + ' L150 ' + (z.y1 - 70) + ' Z" fill="#00000099"/>'; },
    moon: function (c, z) { return '<circle cx="148" cy="' + (z.y0 + 40) + '" r="22" fill="' + c.accent + '"/><circle cx="158" cy="' + (z.y0 + 34) + '" r="20" fill="' + c.bg[0] + '" opacity="0.0"/>'; },
    "moon-big": function (c, z) { return '<circle cx="100" cy="' + (z.cy - 10) + '" r="60" fill="' + c.accent + '" opacity="0.9"/>'; },
    bats: function (c, z) {
      var o = ""; [[50, 40], [150, 60], [120, 25]].forEach(function (p) { o += '<path d="M' + p[0] + ' ' + (z.y0 + p[1]) + ' q6 -6 12 0 q6 -6 12 0 q-6 2 -12 6 q-6 -4 -12 -6 Z" fill="#000"/>'; });
      return o;
    },
    fog: function (c, z) { return '<rect x="0" y="' + (z.y1 - 40) + '" width="200" height="50" fill="#ffffff" opacity="0.12"/>'; },
    lightning: function (c, z) { return '<path d="M40 ' + z.y0 + ' L55 ' + (z.y0 + 40) + ' L45 ' + (z.y0 + 42) + ' L62 ' + (z.y0 + 85) + '" fill="none" stroke="' + c.accent + '" stroke-width="2.5"/>'; },
    "art-deco": function (c) {
      var o = ""; for (var i = 0; i < 9; i++) { o += '<line x1="' + (20 + i * 20) + '" y1="0" x2="100" y2="150" stroke="' + c.accent + '" stroke-width="1" opacity="0.45"/><line x1="' + (20 + i * 20) + '" y1="300" x2="100" y2="150" stroke="' + c.accent + '" stroke-width="1" opacity="0.45"/>'; }
      return o + '<rect x="14" y="14" width="172" height="272" fill="none" stroke="' + c.accent + '" stroke-width="2"/>';
    },
    rose: function (c, z) {
      var y = z.cy;
      return '<path d="M100 ' + (y + 20) + ' L100 ' + (y + 80) + '" stroke="#2f5a2a" stroke-width="4"/>' +
        '<path d="M100 ' + (y + 55) + ' q-22 -10 -26 -24 q20 2 26 24" fill="#2f5a2a"/>' +
        '<circle cx="100" cy="' + y + '" r="28" fill="' + c.accent + '"/>' +
        '<path d="M86 ' + (y - 5) + ' q14 -16 28 0 q-14 10 -28 0" fill="#00000033"/>' +
        '<path d="M80 ' + (y + 8) + ' q20 16 40 0" fill="none" stroke="#00000033" stroke-width="3"/>';
    },
    frame: function (c) { return '<rect x="12" y="12" width="176" height="276" rx="4" fill="none" stroke="' + c.accent + '" stroke-width="2"/><rect x="18" y="18" width="164" height="264" rx="3" fill="none" stroke="' + c.accent + '" stroke-width="0.8"/>'; },
    barricade: function (c, z) { return '<path d="M0 ' + z.y1 + ' L30 ' + (z.y1 - 30) + ' L60 ' + (z.y1 - 18) + ' L90 ' + (z.y1 - 40) + ' L130 ' + (z.y1 - 20) + ' L170 ' + (z.y1 - 35) + ' L200 ' + (z.y1 - 15) + ' L200 300 L0 300 Z" fill="#0a0d12"/><path d="M150 ' + (z.y1 - 120) + ' l0 80" stroke="#111" stroke-width="3"/><path d="M150 ' + (z.y1 - 120) + ' l35 10 l-35 12 Z" fill="' + c.accent + '"/>'; },
    waves: function (c, z) {
      var o = ""; for (var i = 0; i < 5; i++) { var y = z.y1 - 70 + i * 16; o += '<path d="M0 ' + y + ' Q25 ' + (y - 10) + ' 50 ' + y + ' T100 ' + y + ' T150 ' + y + ' T200 ' + y + ' L200 300 L0 300 Z" fill="' + c.accent + '" opacity="' + (0.12 + i * 0.05) + '"/>'; }
      return o;
    },
    bubbles: function (c, z, r) { var o = ""; for (var i = 0; i < 12; i++) o += '<circle cx="' + (r() * 200).toFixed(1) + '" cy="' + (z.y0 + r() * (z.y1 - z.y0)).toFixed(1) + '" r="' + (2 + r() * 5).toFixed(1) + '" fill="none" stroke="#fff" opacity="0.6"/>'; return o; },
    submarine: function (c, z) { var y = z.cy - 10; return '<ellipse cx="100" cy="' + y + '" rx="55" ry="15" fill="#0a2a33"/><rect x="92" y="' + (y - 26) + '" width="18" height="16" rx="3" fill="#0a2a33"/><circle cx="80" cy="' + y + '" r="4" fill="#ffe28a"/><circle cx="100" cy="' + y + '" r="4" fill="#ffe28a"/><circle cx="120" cy="' + y + '" r="4" fill="#ffe28a"/>'; },
    dunes: function (c, z) { return '<path d="M0 ' + (z.y1 - 50) + ' Q60 ' + (z.y1 - 95) + ' 120 ' + (z.y1 - 55) + ' T200 ' + (z.y1 - 70) + ' L200 300 L0 300 Z" fill="#00000033"/><path d="M0 ' + (z.y1 - 15) + ' Q80 ' + (z.y1 - 55) + ' 200 ' + (z.y1 - 20) + ' L200 300 L0 300 Z" fill="#00000044"/>'; },
    planet: function (c, z) { return '<circle cx="100" cy="' + (z.cy - 25) + '" r="44" fill="' + c.accent + '" opacity="0.9"/><circle cx="85" cy="' + (z.cy - 40) + '" r="10" fill="#00000018"/>'; },
    orbits: function (c, z) { return '<ellipse cx="100" cy="' + (z.cy - 25) + '" rx="85" ry="22" fill="none" stroke="' + c.accent + '" stroke-width="1.5" opacity="0.7"/><ellipse cx="100" cy="' + (z.cy - 25) + '" rx="70" ry="60" fill="none" stroke="' + c.accent + '" stroke-width="1" opacity="0.35"/>'; },
    eye: function (c, z) { var y = z.cy; return '<path d="M25 ' + y + ' Q100 ' + (y - 70) + ' 175 ' + y + ' Q100 ' + (y + 70) + ' 25 ' + y + ' Z" fill="#f4f1ea"/><circle cx="100" cy="' + y + '" r="28" fill="' + c.accent + '"/><circle cx="100" cy="' + y + '" r="12" fill="#000"/><circle cx="92" cy="' + (y - 8) + '" r="5" fill="#fff"/>'; },
    "geometric-circles": function (c, z) { var o = ""; for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) o += '<circle cx="' + (40 + i * 40) + '" cy="' + (z.y0 + 30 + j * 42) + '" r="15" fill="' + c.accent + '" opacity="' + (0.15 + ((i + j) % 4) * 0.18).toFixed(2) + '"/>'; return o; },
    "geometric-diamond": function (c, z) { var y = z.cy; return '<path d="M100 ' + (y - 70) + ' L160 ' + y + ' L100 ' + (y + 70) + ' L40 ' + y + ' Z" fill="none" stroke="' + c.accent + '" stroke-width="3"/><path d="M100 ' + (y - 40) + ' L130 ' + y + ' L100 ' + (y + 40) + ' L70 ' + y + ' Z" fill="' + c.accent + '"/>'; },
    "dots-growth": function (c, z) { var o = ""; for (var i = 0; i < 8; i++) { var rr = 3 + i * 2.2; o += '<circle cx="' + (22 + i * 22) + '" cy="' + (z.y1 - 20 - i * 14) + '" r="' + rr.toFixed(1) + '" fill="' + c.accent + '"/>'; } return o; },
    "geometric-split": function (c, z) { return '<rect x="25" y="' + (z.y0 + 25) + '" width="65" height="65" fill="' + c.accent + '"/><circle cx="135" cy="' + (z.y0 + 120) + '" r="34" fill="none" stroke="#1d1d1d" stroke-width="4"/><line x1="100" y1="' + (z.y0 + 10) + '" x2="100" y2="' + (z.y1 - 10) + '" stroke="#1d1d1d" stroke-width="1.5"/>'; },
    horizon: function (c, z) { return '<rect x="0" y="' + (z.cy + 10) + '" width="200" height="200" fill="#00000014"/>'; },
    hand: function (c, z) {
      var y = z.cy + 10;
      return '<g fill="' + c.accent + '" opacity="0.88"><rect x="70" y="' + (y - 10) + '" width="62" height="60" rx="18"/>' +
        [[72, -55], [88, -68], [104, -66], [120, -52]].map(function (f) { return '<rect x="' + f[0] + '" y="' + (y + f[1]) + '" width="12" height="' + (-f[1] + 10) + '" rx="6"/>'; }).join("") +
        '<rect x="52" y="' + (y + 5) + '" width="30" height="12" rx="6" transform="rotate(-35 66 ' + (y + 11) + ')"/></g>';
    }
  };

  function titleBlock(book) {
    var c = book.cover, family = c.font === "serif" ? "Georgia, 'Times New Roman', serif" : "'Helvetica Neue', Arial, sans-serif";
    var maxC = book.title.length > 22 ? 13 : 11;
    var lines = wrap(c.font === "sans" ? book.title.toUpperCase() : book.title, maxC);
    var fs = lines.length >= 3 ? 19 : (book.title.length <= 6 ? 40 : 25);
    var longest = Math.max.apply(null, lines.map(function (l) { return l.length; }));
    fs = Math.min(fs, 176 / (longest * (c.font === "sans" ? 0.68 : 0.52)));
    var lh = fs * 1.12, total = lines.length * lh;
    var y0 = c.layout === "top" ? 38 + fs * 0.75 :c.layout === "bottom" ? 300 - 40 - total + lh * 0.8 : 150 - total / 2 + lh * 0.75;
    var o = '<g font-family="' + family + '" text-anchor="middle">';
    o += '<text x="100" y="' + (c.layout === "top" ? 24 : c.layout === "bottom" ? 285 : 30) + '" font-size="8.5" letter-spacing="1.5" fill="' + c.tc + '" opacity="0.85">' + esc(book.author.toUpperCase()) + '</text>';
    lines.forEach(function (l, i) {
      o += '<text x="100" y="' + (y0 + i * lh).toFixed(1) + '" font-size="' + fs + '" font-weight="' + (c.font === "sans" ? 800 : 600) + '" fill="' + c.tc + '">' + esc(l) + '</text>';
    });
    if (book.subtitle) o += '<text x="100" y="' + (y0 + lines.length * lh - lh * 0.35).toFixed(1) + '" font-size="9" font-style="italic" fill="' + c.tc + '" opacity="0.9">' + esc(book.subtitle) + '</text>';
    return o + "</g>";
  }

  function svg(book) {
    var c = book.cover, z = zone(c.layout), r = rng(book.id), gid = "g-" + book.id;
    var body = c.motifs.map(function (m) { return M[m] ? M[m](c, z, r) : ""; }).join("");
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="200" height="300">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="' + c.bg[0] + '"/><stop offset="1" stop-color="' + c.bg[1] + '"/></linearGradient></defs>' +
      '<rect width="200" height="300" fill="url(#' + gid + ')"/>' + body + titleBlock(book) + "</svg>";
  }

  function dataURL(book) { if (book.coverUrl) return book.coverUrl; return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg(book)); }

  return { svg: svg, dataURL: dataURL };
})();

if (typeof module !== "undefined") module.exports = Covers;
