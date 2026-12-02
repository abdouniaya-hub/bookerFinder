"""Assemble les sources dans ../index.html  —  usage : python build.py"""
from pathlib import Path
s = Path(__file__).parent
html = (s / "index.template.html").read_text(encoding="utf-8")
js = "\n".join((s / f).read_text(encoding="utf-8") for f in ["catalog.js", "covers.js", "engine.js", "app.js"])
html = html.replace("/*CSS*/", (s / "app.css").read_text(encoding="utf-8")).replace("/*JS*/", js)
(s.parent / "index.html").write_text(html, encoding="utf-8")
print("frontend/index.html généré")
