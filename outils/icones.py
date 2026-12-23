"""Génère les icônes de l'application (PNG) : un livre ouvert. Usage : python3 outils/icones.py icones"""
import sys
from PIL import Image, ImageDraw
out = sys.argv[1]
def icone(taille, masquable=False):
    s = 4 * taille
    im = Image.new("RGB", (s, s), "#2f4f8f")
    d = ImageDraw.Draw(im)
    e = .74 if masquable else 1
    P = lambda x, y: (s * (.5 + (x - .5) * e), s * (.5 + (y - .5) * e))
    for g in (1, -1):  # page gauche, page droite
        X = lambda x: .5 - g * x
        d.polygon([P(X(.012), .30), P(X(.17), .235), P(X(.37), .255), P(X(.37), .725), P(X(.17), .705), P(X(.012), .775)], fill="#ffffff" if g > 0 else "#dbe5f7")
        for k in range(3):
            y = .37 + .105 * k
            fin = .31 if k < 2 or g > 0 else .22
            d.line([P(X(.07), y + .012), P(X(.17), y - .022), P(X(fin), y - .012)], fill="#2f4f8f" if g > 0 else "#e8853d", width=int(s * .026 * e), joint="curve")
    return im.resize((taille, taille), Image.LANCZOS)
for t in (180, 192, 512):
    icone(t).save(f"{out}/icone-{t}.png")
icone(512, True).save(f"{out}/icone-512-maskable.png")
