"""Dessine les croquis au stylo du site (dessins/*.svg) : traits tremblés et hachures.

Usage : python3 outils/croquis.py   (puis python3 outils/construire.py)
Le tirage est fixe : relancer le script redonne exactement les mêmes dessins.
"""
import math, pathlib, random

SORTIE = pathlib.Path(__file__).resolve().parent.parent / "dessins"
BLEU, ROUGE = "#22338c", "#d5304a"


class Croquis:
    def __init__(self, l, h, graine):
        self.l, self.h, self.r, self.traits = l, h, random.Random(graine), []

    def trait(self, pts, c=BLEU, e=1.7, tremble=1.0, tirets=None):
        """Relie les points par une courbe lisse, un peu décalée comme à main levée."""
        p = [(x + self.r.gauss(0, .55) * tremble, y + self.r.gauss(0, .55) * tremble) for x, y in pts]
        d = f"M{p[0][0]:.1f} {p[0][1]:.1f}"
        if len(p) == 2:
            (a, b), (x, y) = p
            n = math.hypot(x - a, y - b)
            k = self.r.gauss(0, .006) * n * tremble
            d += f"Q{(a + x) / 2 - (y - b) / (n or 1) * k:.1f} {(b + y) / 2 + (x - a) / (n or 1) * k:.1f} {x:.1f} {y:.1f}"
        else:
            for i in range(1, len(p) - 1):
                fin = p[-1] if i == len(p) - 2 else ((p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2)
                d += f"Q{p[i][0]:.1f} {p[i][1]:.1f} {fin[0]:.1f} {fin[1]:.1f}"
        t = f' stroke-dasharray="{tirets}"' if tirets else ""
        self.traits.append(f'<path d="{d}" stroke="{c}" stroke-width="{e:.1f}"{t}/>')

    def ellipse(self, cx, cy, rx, ry, c=BLEU, e=1.7, tours=1.08, de=None):
        a0 = self.r.uniform(-2.4, -1.4) if de is None else de
        n = max(12, int((rx + ry) / 5))
        f = self.r.uniform(-.015, .015)
        self.trait([(cx + rx * (1 + f * i / n) * math.cos(a0 + i / n * tours * math.tau),
                     cy + ry * (1 + f * i / n) * math.sin(a0 + i / n * tours * math.tau)) for i in range(n + 1)], c, e, .6)

    def poly(self, pts, c=BLEU, e=1.7, ferme=True):
        for a, b in zip(pts, pts[1:] + (pts[:1] if ferme else [])):
            self.trait([a, b], c, e)

    def hachures(self, dedans, boite, angle, pas, c=BLEU, e=1.0):
        """Lignes parallèles gardées là où dedans(x, y) est vrai."""
        x0, y0, x1, y1 = boite
        cx, cy, R = (x0 + x1) / 2, (y0 + y1) / 2, math.hypot(x1 - x0, y1 - y0) / 2
        ux, uy = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        s = -R
        while s < R:
            debut = dernier = None
            t = -R
            while t <= R + 3:
                x, y = cx + ux * t - uy * s, cy + uy * t + ux * s
                if t <= R and dedans(x, y):
                    debut = debut or (x, y)
                    dernier = (x, y)
                elif debut:
                    if math.dist(debut, dernier) > 5:
                        g = self.r.uniform(-3, 3)
                        self.trait([debut, (dernier[0] + ux * g, dernier[1] + uy * g)], c, e * self.r.uniform(.75, 1.2), .8)
                    debut = None
                t += 3
            s += pas * self.r.uniform(.8, 1.2)

    def boule(self, cx, cy, r, lampe):
        lx, ly, lz = lampe[0] - cx, lampe[1] - cy, 230
        n = math.sqrt(lx * lx + ly * ly + lz * lz)

        def ombre(x, y):
            dx, dy = (x - cx) / r, (y - cy) / r
            q = dx * dx + dy * dy
            if q > .985:
                return 9
            z = math.sqrt(1 - q)
            return (dx * lx + dy * ly + z * lz) / n + (.22 * q ** 3 if dy > .3 else 0)
        for seuil, angle, pas in ((.62, 38, 7), (.34, 62, 7), (.1, 12, 6.5), (-.12, 100, 6)):
            self.hachures(lambda x, y: ombre(x, y) < seuil, (cx - r, cy - r, cx + r, cy + r), angle, pas)
        self.ellipse(cx, cy, r, r, e=2.1)
        self.ellipse(cx, cy, r, r, e=1)

    def ecrire(self, nom):
        SORTIE.mkdir(exist_ok=True)
        (SORTIE / nom).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.l} {self.h}" fill="none" '
                                  'stroke-linecap="round" stroke-linejoin="round">\n' + "\n".join(self.traits) + "\n</svg>\n")


def lancer_de_rayons():
    c = Croquis(900, 540, 4)
    lampe = (505, 62)
    A = (600, 375)
    # sol et ombres portées
    c.trait([(395, 398), (440, 397), (478, 398)], e=1.3)
    c.trait([(722, 397), (810, 396), (890, 398)], e=1.3)
    dans = lambda cx, cy, a, b: lambda x, y: ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 < 1
    boule = lambda x, y, cx, cy, r: math.hypot(x - cx, y - cy) < r + 3
    o1, o2 = dans(680, 494, 135, 26), dans(822, 496, 66, 13)
    c.hachures(lambda x, y: o1(x, y) and not boule(x, y, *A, 122) and not boule(x, y, 790, 440, 56), (540, 465, 820, 525), 8, 6)
    c.hachures(lambda x, y: o1(x, y) and not boule(x, y, *A, 122) and not boule(x, y, 790, 440, 56), (540, 465, 820, 525), -24, 8)
    c.hachures(lambda x, y: o2(x, y) and not boule(x, y, 790, 440, 56), (750, 480, 892, 512), 8, 5.5)
    c.boule(*A, 122, lampe)
    c.boule(790, 440, 56, lampe)
    # écran quadrillé en perspective
    P = lambda u, v: (238 + 112 * u, (215 + 45 * u) + (270 - 82 * u) * v)
    for i in range(7):
        c.trait([P(i / 6, 0), P(i / 6, 1)], e=2 if i in (0, 6) else 1)
        c.trait([P(0, i / 6), P(1, i / 6)], e=2 if i in (0, 6) else 1)
    px = [P(3 / 6, 2 / 6), P(4 / 6, 2 / 6), P(4 / 6, 3 / 6), P(3 / 6, 3 / 6)]
    c.hachures(lambda x, y: px[0][0] < x < px[1][0] and px[0][1] + 3 < y < px[2][1], (px[0][0], px[0][1], px[1][0], px[2][1]), 40, 4, ROUGE, 1.5)
    c.poly(px, ROUGE, 1.8)
    # œil de profil
    c.trait([(46, 318), (75, 324), (104, 342), (118, 352)], e=2.2)
    c.trait([(118, 352), (92, 366), (66, 376), (44, 378)], e=2.2)
    c.trait([(98, 340), (88, 346), (86, 356), (94, 364)], e=2)
    c.hachures(lambda x, y: ((x - 95) / 7) ** 2 + ((y - 352) / 11) ** 2 < 1, (86, 340, 104, 364), 70, 3, e=1.6)
    for x, y, a, b in ((58, 318, 52, 302), (74, 322, 73, 304), (90, 331, 94, 314), (104, 341, 112, 327)):
        c.trait([(x, y), (a, b)], e=1.6)
    c.trait([(40, 292), (66, 284), (96, 292), (116, 308)], e=2.4)
    # rayon : œil, pixel, sphère, lampe
    ip = ((px[0][0] + px[2][0]) / 2, (px[0][1] + px[2][1]) / 2)
    touche = (527, 300)
    c.trait([(124, 350), ip], ROUGE, 2)
    c.trait([ip, touche], ROUGE, 2)
    c.trait([touche, (509, 112)], ROUGE, 2, tirets="9 8")
    c.poly([(507, 293), (525, 300), (510, 312)], ROUGE, 2, False)
    c.poly([(501, 128), (508, 112), (518, 126)], ROUGE, 2, False)
    c.ellipse(*touche, 5, 5, ROUGE, 2)
    # ampoule
    c.trait([(494, 40), (476, 58), (482, 84), (498, 96), (514, 95), (529, 82), (532, 56), (515, 40)], e=2.1)
    c.trait([(494, 40), (495, 20), (514, 20), (515, 40)], e=1.9)
    for y in (26, 32, 38):
        c.trait([(494, y), (516, y - 2)], e=1.2)
    c.trait([(497, 42), (498, 64), (503, 58), (507, 66), (511, 58), (513, 42)], e=1.2)
    for a in (-10, 24, 58, 122, 156, 190):
        u, v = math.cos(math.radians(a)), math.sin(math.radians(a))
        c.trait([(505 + 44 * u, 66 + 44 * v), (505 + (62 + a % 9) * u, 66 + (62 + a % 9) * v)], e=1.7)
    c.ecrire("rayons.svg")


def undercover():
    c = Croquis(520, 210, 11)
    for i, (x, y) in enumerate(((66, 84), (190, 78), (316, 82), (444, 80))):
        intrus = i == 2
        c.ellipse(x, y, 32, 36, e=2)
        c.trait([(x - 52, 204), (x - 46, 156), (x - 18, 134), (x, 131), (x + 19, 134), (x + 47, 158), (x + 52, 204)], e=2)
        c.trait([(x - 9, 118), (x - 10, 132)], e=1.6); c.trait([(x + 9, 118), (x + 10, 132)], e=1.6)
        if intrus:
            c.trait([(x - 54, 62), (x - 20, 55), (x + 22, 55), (x + 55, 61)], e=2.4)
            c.trait([(x - 30, 56), (x - 27, 26), (x - 12, 16), (x, 24), (x + 14, 15), (x + 27, 26), (x + 31, 56)], e=2.1)
            c.hachures(lambda a, b: abs(a - x) < 28 + (b - 42) * .2 and 42 < b < 56, (x - 32, 40, x + 32, 56), 60, 4, e=1.3)
            for s in (-1, 1):
                c.ellipse(x + 13 * s, 80, 10, 8, e=1.8)
                c.hachures(lambda a, b: ((a - x - 13 * s) / 10) ** 2 + ((b - 80) / 8) ** 2 < 1, (x + 13 * s - 10, 72, x + 13 * s + 10, 88), 50, 3, e=1.4)
            c.trait([(x - 3, 79), (x + 3, 79)], e=1.8)
            c.trait([(x - 9, 102), (x + 2, 104), (x + 12, 98)], e=1.8)
        else:
            for s in (-1, 1):
                c.ellipse(x + 11 * s, 80, 2, 3, e=2.4)
            c.trait([(x - 2, 84), (x - 6, 92), (x, 94)], e=1.3)
            c.trait([(x - 11, 102), (x, 107 - 3 * i), (x + 11, 102)], e=1.8)
        if i == 0:
            for k in range(-30, 31, 6):
                c.trait([(x + k, 62 - (30 - abs(k)) * .3), (x + k * 1.15 + 5, 40 + abs(k) * .5)], e=1.7)
        if i == 1:
            c.trait([(x - 33, 92), (x - 40, 58), (x - 18, 38), (x + 8, 36), (x + 36, 52), (x + 38, 94)], e=2)
            c.trait([(x - 28, 66), (x - 4, 58), (x + 12, 46), (x + 30, 68)], e=1.7)
        if i == 3:
            for k in range(9):
                a = math.pi + k * math.pi / 8
                c.ellipse(x + 34 * math.cos(a), 74 + 36 * math.sin(a), 8, 8, e=1.6)
        col = ROUGE if intrus else BLEU
        c.poly([(x - 17, 156), (x + 17, 154), (x + 18, 198), (x - 16, 200)], col, 1.9)
        if intrus:
            c.trait([(x - 5, 170), (x - 1, 164), (x + 6, 167), (x + 4, 175), (x, 181)], col, 2)
            c.ellipse(x, 189, 1.2, 1.2, col, 2)
        else:
            for yy in (170, 180):
                c.trait([(x - 9, yy), (x + 10, yy - 1)], col, 1.6)
    c.ecrire("undercover.svg")


def circuit():
    """Montage inverseur à AOP et son signal."""
    c = Croquis(330, 230, 7)
    c.poly([(120, 70), (120, 170), (212, 120)], e=2.1)
    c.trait([(130, 96), (142, 96)], e=1.9)
    c.trait([(130, 145), (142, 145)], e=1.9); c.trait([(136, 139), (136, 151)], e=1.9)
    c.trait([(6, 96), (30, 96)], e=1.7)
    c.poly([(30, 87), (72, 87), (72, 105), (30, 105)], e=1.8)
    c.trait([(72, 96), (120, 96)], e=1.7)
    c.poly([(94, 96), (94, 32), (138, 32)], e=1.7, ferme=False)
    c.poly([(138, 23), (180, 23), (180, 41), (138, 41)], e=1.8)
    c.poly([(180, 32), (232, 32), (232, 120)], e=1.7, ferme=False)
    c.trait([(212, 120), (262, 120)], e=1.7)
    c.poly([(120, 145), (96, 145), (96, 182)], e=1.7, ferme=False)
    for k, l in enumerate((15, 10, 5)):
        c.trait([(96 - l, 182 + 7 * k), (96 + l, 182 + 7 * k)], e=1.8)
    c.ellipse(94, 96, 2, 2, e=2.6); c.ellipse(232, 120, 2, 2, e=2.6)
    c.trait([(268 + t, 120 - 20 * math.sin(t / 9)) for t in range(0, 58, 4)], ROUGE, 2, .5)
    c.trait([(6 + t, 66 + 8 * math.sin(t / 9)) for t in range(0, 58, 4)], ROUGE, 2, .5)
    c.ecrire("circuit.svg")


lancer_de_rayons()
undercover()
circuit()
