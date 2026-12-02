"""BookerFinder AI — Module CBIR (Content-Based Image Retrieval).

Deux extracteurs de caractéristiques sont disponibles :

* ``HandcraftedExtractor`` (par défaut, aucune dépendance lourde) — descripteur de 132 dimensions :
    - histogramme HSV 8x3x3 à vote doux (72)            -> couleurs
    - grille spatiale 4x4 des couleurs moyennes RGB (48) -> disposition
    - histogramme d'orientation des contours Sobel (8) + densité par quadrant (4) -> formes
* ``CNNExtractor`` (optionnel) — embedding ResNet-50 pré-entraîné ImageNet (2048 dimensions),
  activé automatiquement si ``torch`` et ``torchvision`` sont installés (``--cnn``).

Une étape de pré-traitement détecte la couverture dans une photo (fond estimé à partir des bords)
et recadre automatiquement l'image avant l'extraction.
"""
from __future__ import annotations

import numpy as np
import cv2

W, H = 60, 90  # taille normalisée (ratio 2:3 d'une couverture)


# --------------------------------------------------------------------------- pré-traitement
def load_image(data: bytes | str) -> np.ndarray:
    """Charge une image (chemin ou octets) en RGB uint8."""
    if isinstance(data, str):
        img = cv2.imread(data, cv2.IMREAD_COLOR)
    else:
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Image illisible")
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGB)


def detect_cover(img: np.ndarray):
    """Retourne (x, y, w, h) de la couverture détectée dans une photo, ou None."""
    ih, iw = img.shape[:2]
    s = 160 / max(iw, ih)
    small = cv2.resize(img, (max(8, round(iw * s)), max(8, round(ih * s))), interpolation=cv2.INTER_AREA).astype(np.float32)
    h, w = small.shape[:2]
    border = np.concatenate([small[:3].reshape(-1, 3), small[-3:].reshape(-1, 3),
                             small[:, :3].reshape(-1, 3), small[:, -3:].reshape(-1, 3)])
    bg = border.mean(0)
    spread = np.abs(border - bg).sum(1).mean()
    if spread > 60:  # fond trop hétérogène : on ne recadre pas
        return None
    thr = max(45.0, spread * 2.2)
    fg = np.abs(small - bg).sum(2) > thr
    cols, rows = fg.sum(0), fg.sum(1)

    def span(a, length):
        idx = np.where(a >= length * 0.35)[0]
        return (idx[0], idx[-1]) if len(idx) else (0, -1)

    x0, x1 = span(cols, h)
    y0, y1 = span(rows, w)
    bw, bh = x1 - x0, y1 - y0
    if bw < w * 0.25 or bh < h * 0.25 or bw * bh > w * h * 0.97:
        return None
    m = 0.04
    return ((x0 + bw * m) / s, (y0 + bh * m) / s, bw * (1 - 2 * m) / s, bh * (1 - 2 * m) / s)


def normalize(img: np.ndarray, box=None) -> np.ndarray:
    """Recadrage centré au ratio 2:3 puis redimensionnement à 60x90."""
    if box is not None:
        x, y, w, h = (int(round(v)) for v in box)
        img = img[y:y + h, x:x + w]
    ih, iw = img.shape[:2]
    target = W / H
    if iw / ih > target:
        nw = int(ih * target); x = (iw - nw) // 2; img = img[:, x:x + nw]
    else:
        nh = int(iw / target); y = (ih - nh) // 2; img = img[y:y + nh]
    return cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA)


# --------------------------------------------------------------------------- descripteur "fait main"
COLOR_HEX = {"noir": "#1b1b1b", "blanc": "#f7f7f2", "gris": "#8b8d92", "beige": "#e6d7b4", "rouge": "#d23a2f",
             "marron": "#7a4a26", "orange": "#ef8a2f", "jaune": "#efc94a", "vert": "#3f8f4f", "turquoise": "#20a9ae",
             "bleu": "#2f5fb3", "violet": "#6c43a8", "rose": "#e79bb0"}


def color_names(h: np.ndarray, s: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Nomme chaque pixel (h en degrés, s et v dans [0,1])."""
    out = np.full(h.shape, "rose", dtype=object)
    conds = [
        (v < 0.2, "noir"), ((s < 0.14) & (v > 0.86), "blanc"), (s < 0.14, "gris"),
        ((h >= 22) & (h < 62) & (s < 0.38) & (v > 0.72), "beige"),
        (((h < 14) | (h >= 345)) & (v < 0.45), "marron"), ((h < 14) | (h >= 345), "rouge"),
        ((h < 40) & (v < 0.55), "marron"), (h < 40, "orange"), (h < 68, "jaune"), (h < 165, "vert"),
        (h < 195, "turquoise"), (h < 258, "bleu"), (h < 292, "violet"),
    ]
    done = np.zeros(h.shape, bool)
    for cond, name in conds:
        sel = cond & ~done
        out[sel] = name
        done |= sel
    return out


def _soft_split(x: np.ndarray, n: int, cyclic: bool):
    p = x * n - 0.5
    i0 = np.floor(p).astype(int)
    f = p - i0
    i1 = i0 + 1
    if cyclic:
        i0 %= n; i1 %= n
    else:
        f = np.where(i0 < 0, 0, f)
        i0 = np.clip(i0, 0, n - 1); i1 = np.clip(i1, 0, n - 1)
    return [(i0, 1 - f), (i1, f)]


class HandcraftedExtractor:
    name = "handcrafted-132"

    def extract(self, img: np.ndarray, crop: bool = False) -> dict:
        box = detect_cover(img) if crop else None
        px = normalize(img, box)
        hsv = cv2.cvtColor(px, cv2.COLOR_RGB2HSV_FULL).astype(np.float32)
        h = hsv[..., 0] / 255 * 360
        s = hsv[..., 1] / 255
        v = hsv[..., 2] / 255

        hist = np.zeros(72, np.float32)
        for hi, hw in _soft_split(h.ravel() / 360, 8, True):
            for si, sw in _soft_split(s.ravel(), 3, False):
                for vi, vw in _soft_split(v.ravel(), 3, False):
                    np.add.at(hist, hi * 9 + si * 3 + vi, hw * sw * vw)
        hist /= W * H

        cells = []
        for gy in range(4):
            for gx in range(4):
                c = px[int(gy * H / 4):int((gy + 1) * H / 4), int(gx * W / 4):int((gx + 1) * W / 4)]
                cells.append(c.reshape(-1, 3).mean(0) / 255)
        grid = np.concatenate(cells).astype(np.float32)

        gray = cv2.cvtColor(px, cv2.COLOR_RGB2GRAY).astype(np.float32)
        gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
        mag = np.sqrt(gx ** 2 + gy ** 2)
        mag[[0, -1], :] = 0; mag[:, [0, -1]] = 0
        mag[mag < 60] = 0
        ang = (np.arctan2(gy, gx) + np.pi) % np.pi
        edges = np.zeros(12, np.float32)
        np.add.at(edges, np.minimum(7, (ang / (np.pi / 8)).astype(int)).ravel(), mag.ravel())
        yy, xx = np.mgrid[0:H, 0:W]
        quad = 8 + (yy >= H / 2) * 2 + (xx >= W / 2)
        np.add.at(edges, quad.ravel(), mag.ravel())
        total = mag.sum()
        if total:
            edges /= total

        names = color_names(h, s, v)
        uniq, cnt = np.unique(names, return_counts=True)
        colors = {str(k): float(c) / names.size for k, c in zip(uniq, cnt)}
        return {"hsv": hist, "grid": grid, "edges": edges, "colors": colors,
                "brightness": float(v.mean()), "cropped": box is not None}

    @staticmethod
    def similarity(a: dict, b: dict) -> dict:
        inter = float(np.minimum(a["hsv"], b["hsv"]).sum())
        grid_sim = max(0.0, 1 - float(np.abs(a["grid"] - b["grid"]).mean()) * 2.2)
        na, nb = np.linalg.norm(a["edges"]), np.linalg.norm(b["edges"])
        edge_sim = float(a["edges"] @ b["edges"] / (na * nb)) if na and nb else 0.5
        return {"score": 0.45 * inter + 0.4 * grid_sim + 0.15 * edge_sim,
                "color": inter, "layout": grid_sim, "shape": edge_sim}


# --------------------------------------------------------------------------- descripteur CNN (optionnel)
class CNNExtractor:
    """Embedding ResNet-50 (ImageNet) — nécessite `pip install torch torchvision`."""
    name = "resnet50-2048"

    def __init__(self):
        import torch
        import torchvision
        from torchvision import transforms
        self.torch = torch
        weights = torchvision.models.ResNet50_Weights.IMAGENET1K_V2
        model = torchvision.models.resnet50(weights=weights)
        model.fc = torch.nn.Identity()
        self.model = model.eval()
        self.tf = transforms.Compose([
            transforms.ToPILImage(), transforms.Resize((300, 200)), transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])
        self.hand = HandcraftedExtractor()

    def extract(self, img: np.ndarray, crop: bool = False) -> dict:
        feat = self.hand.extract(img, crop)  # conserve couleurs nommées / luminosité pour l'UI
        box = detect_cover(img) if crop else None
        if box is not None:
            x, y, w, h = (int(round(v)) for v in box)
            img = img[y:y + h, x:x + w]
        with self.torch.no_grad():
            emb = self.model(self.tf(img).unsqueeze(0))[0].numpy()
        feat["cnn"] = emb / (np.linalg.norm(emb) + 1e-9)
        return feat

    def similarity(self, a: dict, b: dict) -> dict:
        base = HandcraftedExtractor.similarity(a, b)
        cnn = float(a["cnn"] @ b["cnn"])
        base["deep"] = cnn
        base["score"] = 0.6 * cnn + 0.4 * base["score"]
        return base


def make_extractor(use_cnn: bool = False):
    if use_cnn:
        try:
            return CNNExtractor()
        except Exception as exc:  # torch absent ou poids indisponibles
            print(f"[CBIR] CNN indisponible ({exc}) — utilisation du descripteur fait main.")
    return HandcraftedExtractor()


class CoverIndex:
    """Index des couvertures du catalogue + recherche par similarité."""

    def __init__(self, extractor, covers: dict[str, str]):
        self.ex = extractor
        self.features = {bid: extractor.extract(load_image(path)) for bid, path in covers.items()}

    def query_features(self, img: np.ndarray) -> dict:
        full = self.ex.extract(img)
        full["alt"] = self.ex.extract(img, crop=True) if detect_cover(img) is not None else None
        full["cropped"] = full["alt"] is not None
        return full

    def similarity(self, q: dict, f: dict) -> dict:
        s1 = self.ex.similarity(q, f)
        if q.get("alt") is not None:
            s2 = self.ex.similarity(q["alt"], f)
            return s2 if s2["score"] > s1["score"] else s1
        return s1

    def search(self, img: np.ndarray, k: int = 12):
        q = self.query_features(img)
        res = [(bid, self.similarity(q, f)) for bid, f in self.features.items()]
        res.sort(key=lambda r: -r[1]["score"])
        return q, res[:k]


def dominant_colors(feat: dict, k: int = 5):
    items = sorted(feat["colors"].items(), key=lambda kv: -kv[1])[:k]
    return [{"name": n, "share": round(s, 4), "hex": COLOR_HEX[n]} for n, s in items]
