#!/usr/bin/env python3
"""Atelier C : relie les défis du cours « Langage C » à tes fichiers.

    python3 atelier.py                    lance l'atelier et ouvre la page du cours
    python3 atelier.py tester FICHIER     compile et teste un défi dans le terminal
    python3 atelier.py enonce FICHIER     ouvre l'énoncé du défi dans le navigateur

Au premier lancement, il prépare dans son dossier un fichier vide par défi (defis/) et les tâches de Zed (.zed/).
Ensuite, à chaque enregistrement d'un défi, il le compile, le lance et le vérifie, et la page affiche le résultat.
Tes fichiers ne quittent pas ton ordinateur : la page est servie par ce programme, à une adresse qui n'est
accessible que d'ici. Python 3.9 ou plus récent, sans rien installer d'autre.
"""
import functools, hashlib, html, json, math, os, pathlib, re, shutil, signal, struct, subprocess, sys, tempfile, textwrap
import threading, time, webbrowser, zlib
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, unquote, urlsplit

VERSION = 1  # à augmenter quand cours.json demande une nouvelle sorte de vérification
PORT = int(os.environ.get("ATELIER_PORT", 8642))
ADRESSE = f"http://localhost:{PORT}/c/"
SITE = "https://lotigiem.github.io/cours/"
RACINE = pathlib.Path(__file__).resolve().parent
DEFIS = RACINE / "defis"
CACHE = RACINE / ".atelier"
COPIE = pathlib.Path(os.environ.get("ATELIER_SITE") or CACHE / "site")  # ATELIER_SITE : dossier du site, pour l'essayer avant publication
DUREE_MAX = 10  # secondes

DRAPEAUX = ["-std=c11", "-g", "-Wall", "-Wextra"]
# Contrôles pendant l'exécution, du plus complet au plus simple : l'atelier garde les premiers qui marchent ici (voir gardes).
GARDES = [["-fsanitize=address,undefined", "-fno-sanitize-recover=all", "-fno-omit-frame-pointer"],
          ["-fsanitize=undefined", "-fno-sanitize-recover=all"], []]
ALERTE = ("Les outils de compilation de cet ordinateur ne savent pas surveiller toute la mémoire : certaines erreurs de tableau "
          "passeront inaperçues. Sur Mac, mets-les à jour dans Réglages Système, Général, Mise à jour de logiciels, puis relance l'atelier.")

# Ajouté à chaque programme : ce qu'il affiche avant un plantage n'est pas perdu.
PRELUDE = """#include <stdio.h>
__attribute__((constructor)) static void par_ligne(void) { setvbuf(stdout, NULL, _IOLBF, BUFSIZ); }
"""
# Inclus avant le code pour la vérification « memoire » : compte les blocs réservés et rendus.
COMPTE = """#include <stdio.h>
#include <stdlib.h>
static long compte_vivants, compte_reserves;
static void *compte_malloc(size_t n) { void *p = malloc(n); if (p) { compte_vivants++; compte_reserves++; } return p; }
static void *compte_calloc(size_t n, size_t t) { void *p = calloc(n, t); if (p) { compte_vivants++; compte_reserves++; } return p; }
static void *compte_realloc(void *p, size_t n) { void *q = realloc(p, n); if (q) { compte_vivants += !p; compte_reserves++; } return q; }
static void compte_free(void *p) { compte_vivants -= p != NULL; free(p); }
static void compte_bilan(void) { FILE *f = fopen("compte.txt", "w"); if (f) { fprintf(f, "%ld %ld", compte_vivants, compte_reserves); fclose(f); } }
__attribute__((constructor)) static void compte_debut(void) { atexit(compte_bilan); }
#define malloc compte_malloc
#define calloc compte_calloc
#define realloc compte_realloc
#define free compte_free
"""


class Probleme(Exception):
    """Une erreur à montrer telle quelle, en français."""


class Perime(Exception):
    """Le fichier a été enregistré à nouveau pendant son test : il faut recommencer."""


# ---------- aide sur les messages du compilateur ----------
ENTETES = {
    "stdio.h": "printf fprintf fopen fclose fputc fputs fwrite fread puts putchar scanf FILE stdout stderr NULL",
    "stdlib.h": "malloc calloc realloc free rand srand exit abs atoi atof qsort RAND_MAX",
    "math.h": "sqrt tan sin cos pow fabs floor ceil round fmin fmax hypot atan2 atan exp log acos asin M_PI",
    "time.h": "time clock CLOCKS_PER_SEC",
    "string.h": "memcpy memset strlen strcmp strcpy",
    "stdbool.h": "bool true false",
}
ENTETE_DE = {mot: h for h, mots in ENTETES.items() for mot in mots.split()}
PYTHON = {
    "print": "En C, on affiche avec printf.", "True": "En C, vrai s'écrit 1, ou true avec #include <stdbool.h>.",
    "False": "En C, faux s'écrit 0, ou false avec #include <stdbool.h>.", "None": "En C, un pointeur vide s'écrit NULL.",
    "and": "En C, « et » s'écrit &&.", "or": "En C, « ou » s'écrit ||.", "not": "En C, « non » s'écrit !.",
    "elif": "En C, on écrit else if.", "def": "En C, une fonction commence par le type de son résultat, pas par def.",
    "len": "En C, un tableau ne connaît pas sa taille : garde-la dans une variable.", "range": "En C : for (int i = 0; i < n; i++).",
}


def inconnu(nom, fonction=False):
    if nom in PYTHON:
        return PYTHON[nom]
    if nom in ENTETE_DE:
        return f"Ajoute #include <{ENTETE_DE[nom]}> en haut du fichier."
    if fonction:
        return f"« {nom} » n'est pas encore connue ici : écris cette fonction avant celle qui l'appelle, ou vérifie son nom."
    return f"« {nom} » n'est pas déclaré : donne-lui un type avant de l'utiliser, ou vérifie l'orthographe."


AIDES = [  # (motif, aide ou fonction du résultat) ; messages de clang puis de gcc
    (r"call to undeclared (?:library )?function '(\w+)'|implicit(?:ly)? declar\w+ (?:of |library )?function '(\w+)'", lambda m: inconnu(m[1] or m[2], True)),
    (r"use of undeclared identifier '(\w+)'|'(\w+)' undeclared|unknown type name '(\w+)'", lambda m: inconnu(m[1] or m[2] or m[3])),
    (r"expected ';'|expected '[;,]'", "Il manque un point-virgule, souvent à la fin de l'instruction d'avant."),
    (r"expected '\)'", "Une parenthèse ouverte n'est pas refermée."),
    (r"expected '\}'|extraneous closing brace|at end of input|expected identifier or '\('", "Compte tes accolades : il en manque une, ou il y en a une de trop."),
    (r"format specifies type|expects argument of type|more '%' conversions|data argument not used|too many arguments for format",
     "Le format ne correspond pas à ce que tu affiches : %d pour un int, %g ou %f pour un double, %ld pour un long, %s pour un texte."),
    (r"non-void function|control reaches end", "Cette fonction annonce un résultat : elle doit finir par un return, quel que soit le chemin suivi."),
    (r"indirection requires pointer|invalid type argument of unary", "L'étoile s'applique à une adresse. Si tu voulais une puissance, ** n'existe pas en C : écris x * x."),
    (r"invalid operands to binary", "Cet opérateur ne marche pas entre ces types. Pour une struct, calcule champ par champ."),
    (r"is a pointer; did you mean to use '->'|is a pointer; did you mean", "C'est une adresse : écris p->x au lieu de p.x."),
    (r"is not a pointer; did you mean", "Ce n'est pas une adresse : écris v.x au lieu de v->x."),
    (r"to parameter of incompatible type '[^']*\*'|incompatible type for argument|makes pointer from integer",
     "La fonction attend une adresse : il manque sans doute & devant la variable."),
    (r"incompatible pointer|incompatible integer|incompatible types", "Les deux types ne correspondent pas : compare la déclaration et l'utilisation."),
    (r"too (?:few|many) arguments to function", "Le nombre d'arguments ne correspond pas à la définition de la fonction."),
    (r"unused (?:variable|parameter|function)|set but not used|defined but not used", "Elle ne sert à rien : utilise-la, ou supprime-la."),
    (r"uninitialized", "Cette variable est lue avant d'avoir reçu une valeur."),
    (r"redefinition of|conflicting types", "Ce nom est déjà défini plus haut, avec un autre contenu ou un autre type."),
    (r"expected expression|expected primary", "Il manque une valeur ici, ou un symbole est en trop juste avant."),
    (r"expected parameter declarator|expected declaration specifiers|a type specifier is required", "Il manque un type : chaque variable et chaque argument en a un."),
    (r"subscripted value is not", "Seuls un tableau ou un pointeur acceptent des crochets."),
    (r"assignment as a condition|suggest parentheses around assignment", "Un seul = affecte une valeur. Pour comparer, il en faut deux : ==."),
    (r"comparison of integers of different signs|different signedness", "Tu compares un nombre signé et un non signé. Garde le même type des deux côtés."),
    (r"address of (?:stack memory|local variable)|returns address of local", "Cette variable disparaît à la fin de la fonction : son adresse ne sert plus à rien ensuite."),
]
PLANTAGES = [
    (r"heap-use-after-free", "Tu utilises un bloc déjà rendu avec free."),
    (r"heap-buffer-overflow|insufficient space for an object", "Tu lis ou écris hors du bloc réservé. Vérifie la taille demandée à malloc et le dernier indice."),
    (r"stack-use-after|stack-use-after-scope", "Tu utilises l'adresse d'une variable locale qui n'existe plus."),
    (r"index (-?\d+) out of bounds", lambda m: f"L'indice {m[1]} sort du tableau. Le premier indice est 0, et le dernier est la taille moins un."),
    (r"(?:stack|global)-buffer-overflow", "Tu lis ou écris hors d'un tableau. Le premier indice est 0, et le dernier est la taille moins un."),
    (r"attempting double-free", "Tu appelles free deux fois sur le même bloc."),
    (r"attempting free on address", "Tu appelles free sur une adresse qui ne vient pas de malloc."),
    (r"stack-overflow", "La pile est pleine : une fonction s'appelle sans fin, ou un tableau local est trop grand. Réserve-le avec malloc."),
    (r"signed integer overflow", "Un calcul entier dépasse la capacité de son type, environ 2,1 milliards pour un int. Calcule en double ou en long long."),
    (r"division by zero", "Tu divises un entier par zéro."),
    (r"outside the range of representable values", "Cette valeur ne tient pas dans le type où tu la ranges."),
    (r"null pointer|address 0x0{6,}\b", "Tu utilises un pointeur NULL : malloc ou fopen a échoué, ou ce pointeur n'a jamais reçu d'adresse."),
    (r"SEGV|BUS on", "Tu utilises une adresse invalide, souvent un pointeur NULL ou jamais initialisé."),
]


def trouver_aide(table, texte):
    for motif, aide in table:
        m = re.search(motif, texte)
        if m:
            return aide(m) if callable(aide) else aide
    return ""


# ---------- compiler et lancer ----------
def compiler(source, exe, drapeaux):
    """Renvoie (réussite, messages). Un message : genre, ligne, colonne, texte (anglais), aide (français), source."""
    prelude = exe.parent / "prelude.c"
    prelude.write_text(PRELUDE)
    exe.unlink(missing_ok=True)
    try:
        r = subprocess.run(["cc", *drapeaux, str(source), str(prelude), "-o", str(exe), "-lm"], capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=120, env={**os.environ, "LC_ALL": "C"})
    except FileNotFoundError:
        raise Probleme("Le compilateur n'est pas installé. Dans le Terminal, tape : xcode-select --install")
    except subprocess.TimeoutExpired:
        raise Probleme("La compilation n'a pas fini en deux minutes. Réessaie.")
    lignes = source.read_text("utf-8", "replace").splitlines()
    messages = []
    for m in re.finditer(r"^(.+?):(\d+):(\d+): (?:fatal )?(error|warning): (.*)$", r.stderr, re.M):
        n = int(m[2])
        ici = pathlib.Path(m[1]).name == source.name
        messages.append({"genre": "erreur" if m[4] == "error" else "avertissement", "ligne": n if ici else 0, "colonne": int(m[3]),
                         "texte": re.sub(r" \[-W[^\]]*\]$", "", m[5]), "aide": trouver_aide(AIDES, m[5]),
                         "source": lignes[n - 1].strip() if ici and n <= len(lignes) else ""})
    if r.returncode and not any(m["genre"] == "erreur" for m in messages):
        t = r.stderr
        manque = [x for x in re.findall(r"undefined reference to `(\w+)'|\"_(\w+)\", referenced from", t) for x in x if x]
        if "xcrun" in t or "xcode-select" in t:
            raise Probleme("Les outils de compilation du Mac ne sont pas installés. Dans le Terminal, tape : xcode-select --install")
        if "main" in manque:
            aide = "Il manque la fonction main, par laquelle le programme commence."
        elif manque:
            aide = f"La fonction {manque[0]} est appelée, mais son code n'existe nulle part."
        else:
            aide = ""
        messages.append({"genre": "erreur", "ligne": 0, "colonne": 0, "texte": t.strip()[-600:] or "La compilation a échoué.", "aide": aide, "source": ""})
    return r.returncode == 0, messages


def lancer(exe, dossier, perime=lambda: False, duree_max=DUREE_MAX):
    """Lance le programme dans un dossier vide. Renvoie (code ou None si trop long, sortie, erreurs, durée)."""
    shutil.rmtree(dossier, ignore_errors=True)
    dossier.mkdir(parents=True)
    sortie, erreurs = exe.with_suffix(".sortie"), exe.with_suffix(".erreurs")
    # le Mac ne sait pas chercher les oublis de free : on ne le demande nulle part (voir verif_memoire)
    env = {**os.environ, "ASAN_OPTIONS": "abort_on_error=0:detect_leaks=0", "UBSAN_OPTIONS": "abort_on_error=0",
           "MallocNanoZone": "0"}  # évite un message sans intérêt du Mac dans les erreurs
    debut, code = time.monotonic(), None
    with open(sortie, "wb") as s, open(erreurs, "wb") as e:
        # ulimit : une boucle qui affiche sans fin s'arrête au bout de quelques dizaines de Mo
        p = subprocess.Popen(["/bin/sh", "-c", 'ulimit -f 40000; exec "$0"', str(exe)], cwd=dossier, env=env,
                             stdin=subprocess.DEVNULL, stdout=s, stderr=e, start_new_session=True)
        while code is None and time.monotonic() - debut < duree_max and not perime():
            try:
                code = p.wait(.1)
            except subprocess.TimeoutExpired:
                pass
        if code is None:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except OSError:
                pass  # il vient de s'arrêter seul
            p.wait()
    if perime():
        raise Perime
    lire = lambda f: f.open("rb").read(200_000).decode("utf-8", "replace")
    return code, lire(sortie), lire(erreurs), time.monotonic() - debut


@functools.lru_cache(maxsize=None)
def gardes():
    """Les premiers contrôles de GARDES avec lesquels un programme vide se compile et se termine.

    À partir de macOS 26.4, AddressSanitizer bloque tous les programmes si les outils de compilation sont plus anciens (notes de
    Xcode 26.4, point 171762808). Sans cet essai, chaque défi passerait pour une boucle infinie."""
    with tempfile.TemporaryDirectory() as t:
        source, exe = pathlib.Path(t, "vide.c"), pathlib.Path(t, "vide")
        source.write_text("int main(void) { return 0; }\n")
        for g in GARDES[:-1]:
            if compiler(source, exe, DRAPEAUX + g)[0] and lancer(exe, pathlib.Path(t, "dossier"), duree_max=5)[0] == 0:
                return g
    return GARDES[-1]


def expliquer_arret(code, erreurs, source, lent=""):
    """Le programme ne s'est pas terminé normalement : un message en français, avec la ligne si elle est connue."""
    if code is None:
        lent = lent or "Une boucle ne se termine sans doute jamais."
        return {"ligne": 0, "colonne": 0, "texte": "", "aide": f"Le programme tournait encore après {DUREE_MAX} secondes, je l'ai arrêté. {lent}"}
    if code == -signal.SIGXFSZ:
        return {"ligne": 0, "colonne": 0, "texte": "", "aide": "Le programme écrit sans s'arrêter, je l'ai arrêté. Vérifie la condition de ta boucle."}
    m = re.search(re.escape(source.name) + r":(\d+)(?::(\d+))?", erreurs)
    brut = re.search(r"runtime error: .*|ERROR: \w+Sanitizer: .*", erreurs)
    aide = trouver_aide(PLANTAGES, erreurs)
    if not aide:
        aide = (f"Le programme se termine avec le code {code}, qui signale un échec. Quand tout va bien, main renvoie 0." if code > 0 else
                "Tu utilises une adresse invalide : un indice hors d'un tableau, ou un pointeur jamais initialisé." if -code in (signal.SIGSEGV, signal.SIGBUS) else
                "Le programme s'est arrêté brutalement.")
    return {"ligne": int(m[1]) if m else 0, "colonne": int(m[2] or 0) if m else 0, "texte": re.sub(r" on (?:unknown )?address .*", "", brut[0])[:300] if brut else erreurs.strip()[:300], "aide": aide}


# ---------- images ----------
def lire_ppm(chemin):
    if not chemin.exists():
        raise Probleme("Ton programme n'a pas créé image.ppm. Vérifie le nom donné à fopen, et que fclose est bien appelé.")
    octets = chemin.read_bytes()
    m = re.match(rb"P6\s+(?:#.*\n\s*)*(\d+)\s+(?:#.*\n\s*)*(\d+)\s+(?:#.*\n\s*)*(\d+)\s", octets)
    if not m:
        raise Probleme("Le début de image.ppm n'est pas correct. Il faut P6, la largeur et la hauteur, puis 255, chacun suivi d'un retour à la ligne.")
    w, h, maxi = map(int, m.groups())
    if maxi != 255 or not 0 < w * h <= 40_000_000:
        raise Probleme(f"L'en-tête annonce une image de {w} × {h} avec un maximum de {maxi}. Le maximum doit être 255.")
    return w, h, octets[m.end():]


def png(w, h, rvb):
    bloc = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    lignes = b"".join(b"\0" + rvb[k * 3 * w:(k + 1) * 3 * w] for k in range(h))
    return b"\x89PNG\r\n\x1a\n" + bloc(b"IHDR", struct.pack(">2I5B", w, h, 8, 2, 0, 0, 0)) + bloc(b"IDAT", zlib.compress(lignes, 6)) + bloc(b"IEND", b"")


def fr(x, chiffres=6):
    """Nombre à la française : 2,8 ; 31 416 ; 499 999 500 000."""
    if x == int(x) and abs(x) < 1e15:
        t = f"{int(x):,}".replace(",", "\u00a0") if abs(x) >= 10000 else str(int(x))
    else:
        t = f"{x:.{chiffres}g}".replace(".", ",")
    return t.replace("-", "−")


def suite(nombres):
    return " puis ".join(fr(x) for x in nombres) if nombres else "aucun nombre"


# ---------- vérifications décrites dans cours.json ----------
# Chacune reçoit ses réglages v et l'essai e (source, sortie, image, dossier) et renvoie des lignes
# {ok, texte, attendu?, obtenu?, aide?}.
def ligne(ok, texte, **plus):
    return {"ok": bool(ok), "texte": texte, **{k: x for k, x in plus.items() if x and not ok}}


def code_seul(texte):
    """Le code sans commentaires ni textes entre guillemets."""
    return re.sub(r"/\*.*?\*/|//[^\n]*|\"(?:\\.|[^\"\\\n])*\"|'(?:\\.|[^'\\\n])*'",
                  lambda m: " " if m[0][0] == "/" else m[0][0] * 2, texte, flags=re.S)


def verif_source(v, e):
    n = len(re.findall(v["motif"], e["code"]))
    return [ligne(v.get("min", 0) <= n <= v.get("max", 10**9), v["texte"], aide=v.get("aide"))]


def verif_nombres(v, e):
    attendu, tol = v["attendu"], v.get("tol", 1e-6)
    trouves = [float(x) for x in re.findall(r"(?<![\w.])-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?", e["sortie"])]
    fin = trouves[-len(attendu):]
    ok = len(fin) == len(attendu) and all(abs(a - b) <= tol for a, b in zip(fin, attendu))
    aide = v.get("aide", "")
    if re.search(r"\b(?:nan|inf)\b", e["sortie"], re.I):
        aide = "Ton programme affiche nan ou inf : une division par zéro, ou une variable jamais initialisée."
    return [ligne(ok, v["texte"], attendu=v.get("affiche") or suite(attendu), obtenu=suite(fin), aide=aide)]


def verif_memoire(v, e):
    exe = e["exe"].with_name(e["exe"].name + "-compte")
    entete = exe.with_name("compte.h")
    entete.write_text(COMPTE)
    dossier = e["dossier"].with_name(e["dossier"].name + "-compte")
    reussi, _ = compiler(e["source"], exe, ["-std=c11", "-O1", "-w", "-include", str(entete)])
    if reussi:
        lancer(exe, dossier)
    try:
        vivants, reserves = map(int, (dossier / "compte.txt").read_text().split())
    except (OSError, ValueError):
        raise Probleme("Je n'ai pas réussi à compter les blocs de mémoire de ce programme.")
    return [ligne(vivants == 0, "Toute la mémoire réservée est rendue", obtenu=f"{vivants} bloc{'s' * (vivants > 1)} jamais rendu{'s' * (vivants > 1)}",
                  aide="Chaque malloc a son free, y compris pour le dernier bloc."),
            ligne(1 <= reserves <= v["max"], f"La liste grandit en moins de {v['max']} réservations", obtenu=f"{fr(reserves)} réservations",
                  aide="Quand le tableau est plein, prends de l'avance, et de plus en plus." if reserves else "Le tableau doit être réservé avec malloc ou realloc.")]


def taille_image(e, w, h):
    """Contrôle les dimensions et le nombre d'octets, puis renvoie les pixels."""
    if e["image"] is None:
        raise Probleme(e["souci_image"])
    lw, lh, rvb = e["image"]
    if (lw, lh) != (w, h):
        raise Probleme(f"L'image doit faire {w} × {h} pixels. La tienne annonce {lw} × {lh}.")
    ecart = len(rvb) - 3 * w * h
    if ecart:
        raise Probleme(f"Il y a {fr(abs(ecart))} octet{'s' * (abs(ecart) > 1)} {'de trop' if ecart > 0 else 'en moins'} après l'en-tête. Chaque pixel demande exactement trois fputc.")
    return rvb


def verif_damier(v, e):
    n, c = v["taille"], v["case"]
    rvb = taille_image(e, n, n)
    blanc, noir = b"\xff" * 3 * c, b"\0" * 3 * c
    paire = (blanc + noir) * (n // c)
    a = b"".join((paire[:3 * n] if (j // c) % 2 == 0 else paire[3 * c:3 * c + 3 * n]) for j in range(n))
    b = bytes(255 - x for x in a)
    faux = min(sum(x != y for x, y in zip(rvb, m)) for m in (a, b))
    couleurs = Counter(zip(rvb[::3], rvb[1::3], rvb[2::3]))
    autres = sum(k for coul, k in couleurs.items() if coul not in ((0, 0, 0), (255, 255, 255)))
    aide = ("Certains pixels ne sont ni noirs ni blancs." if autres else
            "Cherche un nombre entier qui ne change que quand tu passes d'une case à la suivante, et ce que devient la couleur à ce moment-là." if faux else "")
    return [ligne(faux == 0, "Toutes les cases sont exactes", obtenu=f"{fr(couleurs[(255, 255, 255)])} pixels blancs, et {fr(math.ceil(faux / 3))} pixels mal placés", aide=aide)]


def verif_disque(v, e):
    n, r = v["taille"], v["rayon"]
    rvb = taille_image(e, n, n)
    g = rvb[1::3]
    gris = Counter(g)
    aire, somme = math.pi * r * r, sum(g) / 255
    bord = sum(k for x, k in gris.items() if 8 < x < 247)
    ici = [k for k in range(n * n) if g[k] > 127]
    cx, cy = (sum(k % n for k in ici) / len(ici) + .5, sum(k // n for k in ici) / len(ici) + .5) if ici else (0, 0)
    return [ligne(rvb[::3] == g == rvb[2::3], "L'image est en noir, gris et blanc", aide="Écris trois fois la même valeur pour chaque pixel."),
            ligne(abs(cx - n / 2) < .75 and abs(cy - n / 2) < .75 and g[n // 2 * (n + 1)] == 255 and g[0] == 0, "Le disque est blanc, au centre d'un fond noir",
                  obtenu=f"centre en ({fr(cx, 4)} ; {fr(cy, 4)})" if ici else "aucun pixel clair"),
            ligne(abs(somme - aire) < 40, "L'aire couverte est la bonne", attendu=fr(round(aire)), obtenu=fr(round(somme)), aide="Compare le rayon et le centre à ceux de l'énoncé."),
            ligne(bord > 300, "Le bord est lissé", obtenu=f"{bord} pixels gris", aide="Un pixel du bord n'est couvert qu'en partie : estime quelle fraction, au lieu de tester son seul centre.")]


def verif_mandelbrot(v, e):
    w, h = v["largeur"], v["hauteur"]
    rvb = taille_image(e, w, h)
    k = 3 * (h // 2 * w + round((-0.25 + 2) / 3 * w))  # un pixel au cœur de l'ensemble : c = −0,25
    coeur = rvb[k:k + 3]
    n = sum(p == tuple(coeur) for p in zip(rvb[::3], rvb[1::3], rvb[2::3]))
    aide = ("Presque tout a la même couleur : vérifie que z repart de 0 à chaque pixel, et que la boucle s'arrête quand |z| dépasse 2." if n > 1.5 * v["dedans"] else
            "Donne aux pixels qui ne s'échappent jamais une couleur que les autres n'ont pas, et vérifie que x et y couvrent bien l'intervalle demandé.")
    return [ligne(abs(n - v["dedans"]) <= v["tol"], "L'ensemble a la bonne taille", attendu=f"environ {fr(v['dedans'])} pixels", obtenu=f"{fr(n)} pixels de la couleur du centre", aide=aide)]


def verif_sphere(v, e):
    w, h, (cx, cy, cz), r = v["largeur"], v["hauteur"], v["centre"], v["rayon"]
    rvb = taille_image(e, w, h)
    H = math.tan(math.radians(v["fov"]) / 2)

    def modele(rapport):
        """Couleur attendue des pixels qui voient la sphère, l'œil étant à l'origine."""
        t = {}
        for j in range(h):
            y = (1 - 2 * (j + .5) / h) * H
            for i in range(w):
                x = (2 * (i + .5) / w - 1) * H * rapport
                n2 = x * x + y * y + 1
                b = (x * cx + y * cy - cz) / n2
                D = b * b - (cx * cx + cy * cy + cz * cz - r * r) / n2
                if D > 0:
                    s = b - math.sqrt(D)
                    t[i, j] = tuple(int(127.5 * (q + 1) + .5) for q in ((x * s - cx) / r, (y * s - cy) / r, (-s - cz) / r))
        return t

    def accord(t, place=lambda i, j: (i, j)):
        bons = 0
        for (i, j), c in t.items():
            i, j = place(i, j)
            k = 3 * (j * w + i)
            bons += abs(rvb[k] - c[0]) <= 2 and abs(rvb[k + 1] - c[1]) <= 2 and abs(rvb[k + 2] - c[2]) <= 2
        return bons / len(t)

    vrai = modele(w / h)
    part = accord(vrai)
    aide = ""
    if part < .99:
        if accord(vrai, lambda i, j: (i, h - 1 - j)) > .97:
            aide = "Ton image est à l'envers : la ligne j = 0 est en haut, alors que y monte."
        elif accord(vrai, lambda i, j: (w - 1 - i, j)) > .97:
            aide = "La gauche et la droite sont inversées."
        elif accord(modele(1)) > .97:
            aide = "Ta sphère est ovale : l'écran est plus large que haut, dans le rapport w/h."
        elif accord({p: tuple(255 - x for x in c) for p, c in vrai.items()}) > .97:
            aide = "Ta normale pointe vers l'intérieur : elle va du centre vers la surface."
        elif part > .5:
            aide = "Tu y es presque. Vérifie le bord, l'arrondi des couleurs, et que la direction du rayon est unitaire."
        else:
            aide = "Compare avec l'image à obtenir : la position, la taille, puis les couleurs."
    return [ligne(part >= .99, "Chaque pixel de la sphère a la bonne couleur", obtenu=f"{fr(math.floor(1000 * part) / 10)} % des pixels de la sphère", aide=aide)]


VERIFS = {"source": verif_source, "nombres": verif_nombres, "memoire": verif_memoire, "damier": verif_damier,
          "disque": verif_disque, "mandelbrot": verif_mandelbrot, "sphere": verif_sphere}


# ---------- tester un défi ----------
def tester(defi, source, travail, perime=lambda: False):
    """Compile, lance et vérifie. Renvoie le résultat affiché par la page et l'image produite (PNG) ou None.

    etat : vide, compile (erreurs du compilateur), plante, faux, ok."""
    r = {"etat": "vide", "quand": int(time.time() * 1000), "messages": [], "verifs": [], "sortie": "", "duree": 0}
    texte = source.read_text("utf-8", "replace")
    code = code_seul(texte)
    if not code.strip():
        return r, None
    travail.mkdir(parents=True, exist_ok=True)
    exe, dossier = travail / defi["id"], travail / (defi["id"] + ".dossier")
    try:
        reussi, r["messages"] = compiler(source, exe, DRAPEAUX + gardes())
        if not reussi:
            r["etat"] = "compile"
            return r, None
        fin, sortie, erreurs, r["duree"] = lancer(exe, dossier, perime)
    except Probleme as p:
        r["etat"] = "compile"
        r["messages"].append({"genre": "erreur", "ligne": 0, "colonne": 0, "texte": "", "aide": str(p), "source": ""})
        return r, None
    r["sortie"] = sortie[:4000] + ("\n[…]" if len(sortie) > 4000 else "")
    e = {"source": source, "code": code, "sortie": sortie, "exe": exe, "dossier": dossier, "image": None, "souci_image": ""}
    try:
        e["image"] = lire_ppm(dossier / "image.ppm")
    except Probleme as p:
        e["souci_image"] = str(p)
    image = None
    if e["image"]:
        w, h, rvb = e["image"]
        image = png(w, h, rvb[:3 * w * h].ljust(3 * w * h, b"\0"))
    if fin != 0:
        r["etat"] = "plante"
        arret = expliquer_arret(fin, erreurs, source, defi.get("lent"))
        lignes = texte.splitlines()
        arret["source"] = lignes[arret["ligne"] - 1].strip() if 0 < arret["ligne"] <= len(lignes) else ""
        r["messages"].append({"genre": "arret", **arret})
        return r, image
    for v in defi["verif"]:
        try:
            r["verifs"] += VERIFS[v["type"]](v, e)
        except KeyError:
            r["verifs"].append(ligne(False, "Ce défi demande une version plus récente de l'atelier", aide=f"Dans le dossier de atelier.py : curl -O {SITE}c/atelier.py"))
        except Probleme as p:
            r["verifs"].append(ligne(False, "L'image est lisible et a la bonne taille" if v["type"] in ("damier", "disque", "mandelbrot", "sphere") else "La vérification a pu se faire", aide=str(p)))
    avert = [m for m in r["messages"] if m["genre"] == "avertissement"]
    r["verifs"].append(ligne(not avert, "Le compilateur ne signale rien", obtenu=f"{len(avert)} avertissement{'s' * (len(avert) > 1)}"))
    r["etat"] = "ok" if all(x["ok"] for x in r["verifs"]) else "faux"
    return r, image


# ---------- préparer le dossier ----------
def texte_brut(h):
    return html.unescape(re.sub(r"<[^>]+>", "", h)).replace("*/", "* /").replace("\u00a0", " ")


def entete(d):
    lignes = [f"Défi {d['numero']} : {d['titre']}", ""]
    for t in (d["texte"], "Réussi quand " + d["reussi"]):
        lignes += textwrap.wrap(texte_brut(t), 92) + [""]
    return "/* " + "\n".join(lignes[:1] + [(" * " + x).rstrip() for x in lignes[1:-1]]) + "\n */\n\n"


TACHES = """[
  {
    "label": "Atelier : démarrer",
    "command": "python3 atelier.py",
    "reveal": "no_focus"
  },
  {
    "label": "Atelier : voir l'énoncé de ce défi",
    "command": "python3 atelier.py enonce \\"$ZED_FILE\\"",
    "reveal": "never",
    "hide": "on_success"
  },
  {
    "label": "Atelier : tester ce défi dans le terminal",
    "command": "python3 atelier.py tester \\"$ZED_FILE\\"",
    "save": "current"
  }
]
"""
REGLAGES = """{
  // Dans ce dossier, l'IA de Zed ne propose pas la suite de ton code C : les défis se font sans souffleur.
  "languages": {
    "C": {
      "show_edit_predictions": false
    }
  }
}
"""


def creer(chemin, contenu):
    """Écrit un fichier seulement s'il n'existe pas encore : l'atelier ne touche jamais à ton code."""
    if chemin.exists():
        return False
    chemin.parent.mkdir(parents=True, exist_ok=True)
    with open(chemin, "x", encoding="utf-8") as f:
        f.write(contenu)
    return True


def mettre_a_jour():
    """Copie la dernière version de la page du cours. Sans réseau, on garde la copie précédente."""
    if "ATELIER_SITE" in os.environ:
        return
    neuf = CACHE / "site.neuf"

    def prendre(noms):
        cibles = [x for n in noms for x in ("-o", str(neuf / n), SITE + n)]
        subprocess.run(["curl", "-fsSL", "--create-dirs", "--connect-timeout", "4", "--max-time", "20", *cibles], capture_output=True)

    try:
        shutil.rmtree(neuf, ignore_errors=True)
        prendre(["c/cours.json"])
        noms = json.loads((neuf / "c/cours.json").read_text("utf-8"))["page"]
        prendre([n for n in noms if re.fullmatch(r"(?:\w[\w.-]*/)*\w[\w.-]*", n)])
        if all((neuf / n).is_file() for n in noms):
            shutil.rmtree(COPIE, ignore_errors=True)
            neuf.rename(COPIE)
    except (OSError, ValueError, KeyError):
        pass
    shutil.rmtree(neuf, ignore_errors=True)


def charger_cours():
    try:
        return json.loads((COPIE / "c/cours.json").read_text("utf-8"))
    except (OSError, ValueError):
        raise Probleme("La page du cours n'est pas encore sur cet ordinateur. Relance l'atelier avec une connexion Internet.")


def preparer(cours):
    creer(CACHE / ".gitignore", "*\n")
    creer(RACINE / ".zed" / "tasks.json", TACHES)
    creer(RACINE / ".zed" / "settings.json", REGLAGES)
    creer(RACINE / "compile_flags.txt", "-xc\n-std=c11\n-Wall\n-Wextra\n")  # mêmes remarques dans Zed que dans l'atelier
    neufs = sum(creer(DEFIS / d["fichier"], entete(d)) for d in cours["defis"])
    if neufs:
        print(f"{neufs} fichier{'s' * (neufs > 1)} de défi préparé{'s' * (neufs > 1)} dans {DEFIS}")


# ---------- surveiller les fichiers ----------
class Atelier:
    def __init__(self, cours):
        self.cours = cours
        self.defis = {d["id"]: d for d in cours["defis"]}
        self.memoire = CACHE / "resultats.json"
        try:
            self.resultats = {k: r for k, r in json.loads(self.memoire.read_text("utf-8")).items() if k in self.defis}
        except (OSError, ValueError):
            self.resultats = {}
        self.vus, self.dernier, self.numero, self.alerte = {}, "", 0, ""
        self.change = threading.Condition()

    def etat(self):
        """Ce que reçoit la page."""
        d = {}
        for k, defi in self.defis.items():
            source = DEFIS / defi["fichier"]
            r = {x: y for x, y in self.resultats.get(k, {"etat": "vide"}).items() if x != "empreinte"}
            d[k] = {**r, "chemin": source.as_posix(), "nom": f"defis/{defi['fichier']}"}
            if not source.exists():
                d[k]["etat"] = "absent"
        return {"atelier": VERSION, "dossier": RACINE.as_posix(), "dernier": self.dernier, "alerte": self.alerte, "defis": d}

    def publier(self, cle, resultat, dernier=True):
        with self.change:
            self.resultats[cle] = resultat
            if dernier:
                self.dernier = cle
            self.numero += 1
            self.change.notify_all()

    @staticmethod
    def change_de(source):
        """Ce qui change quand le fichier est enregistré, ou None s'il n'existe pas."""
        try:
            s = source.stat()
            return s.st_mtime_ns, s.st_size
        except FileNotFoundError:
            return None

    def examiner(self, cle, defi, premier):
        source = DEFIS / defi["fichier"]
        marque = self.change_de(source)
        if self.vus.get(cle) == marque:
            return
        if marque is None:
            del self.vus[cle]
            return self.publier(cle, {"etat": "vide"}, False)
        texte = source.read_bytes()
        self.vus[cle] = marque
        empreinte = hashlib.sha1(texte + json.dumps(defi, sort_keys=True).encode() + str(VERSION).encode()).hexdigest()[:12]
        if premier and self.resultats.get(cle, {}).get("empreinte") == empreinte:
            return  # déjà testé avant l'arrêt de l'atelier
        avant = self.resultats.get(cle, {})
        self.publier(cle, {**avant, "etat": "encours"}, not premier)
        try:
            r, image = tester(defi, source, CACHE / "travail", lambda: self.change_de(source) != marque)
        except Perime:
            return  # le prochain tour teste la nouvelle version
        except Exception as x:  # un test qui échoue ne doit pas arrêter l'atelier
            r, image = {"etat": "faux", "quand": int(time.time() * 1000), "messages": [], "sortie": "", "duree": 0,
                        "verifs": [ligne(False, "La vérification a pu se faire", aide=f"Erreur de l'atelier : {type(x).__name__}, {x}")]}, None
        r["empreinte"] = empreinte
        if image:
            dossier = CACHE / "images"
            dossier.mkdir(parents=True, exist_ok=True)
            (dossier / f"{cle}.png").write_bytes(image)
            r["image"] = hashlib.sha1(image).hexdigest()[:12]
        self.publier(cle, r, not premier)
        self.memoire.write_text(json.dumps(self.resultats, ensure_ascii=False), encoding="utf-8")
        if r["etat"] != "vide":
            print(time.strftime("%H:%M"), resume(defi, r), flush=True)

    def controler_gardes(self):
        try:
            if gardes() == GARDES[0]:
                return
        except Probleme:
            return  # pas de compilateur : le premier test le dira
        print(f"Attention. {ALERTE}\n", flush=True)
        with self.change:
            self.alerte = ALERTE
            self.numero += 1
            self.change.notify_all()

    def surveiller(self):
        self.controler_gardes()
        premier = True
        while True:
            for cle, defi in self.defis.items():
                self.examiner(cle, defi, premier)
            premier = False
            time.sleep(.25)


def resume(defi, r):
    n = next((m["ligne"] for m in r["messages"] if m["genre"] != "avertissement"), 0)
    faux = sum(not v["ok"] for v in r["verifs"])
    return f"{defi['titre']} : " + {
        "ok": "réussi", "vide": "pas encore commencé", "compile": "ne compile pas", "plante": "s'arrête avant la fin",
        "faux": f"{faux} point{'s' * (faux > 1)} à corriger"}[r["etat"]] + (f", ligne {n}" if n else "")


# ---------- serveur ----------
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".json": "application/json; charset=utf-8", ".png": "image/png", ".woff2": "font/woff2"}


def serveur(atelier):
    class Page(BaseHTTPRequestHandler):
        server_version, sys_version = "Atelier", ""

        def log_message(self, *a):
            pass

        def envoyer(self, corps, genre, code=200):
            self.send_response(code)
            self.send_header("Content-Type", genre)
            self.send_header("Content-Length", str(len(corps)))
            self.commun()
            self.wfile.write(corps)

        def commun(self):
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.end_headers()

        def do_GET(self):
            chemin = unquote(urlsplit(self.path).path).replace("\0", "")
            # seules les adresses de cet ordinateur sont acceptées, même si un autre site redirige vers ce port
            if self.headers.get("Host") not in (f"localhost:{PORT}", f"127.0.0.1:{PORT}"):
                return self.envoyer(b"Adresse refusee", "text/plain", 403)
            if chemin in ("/", "/c") or self.headers["Host"].startswith("127."):
                return self.renvoyer(ADRESSE)
            if chemin == "/api/etat":
                return self.envoyer(json.dumps(atelier.etat(), ensure_ascii=False).encode(), TYPES[".json"])
            if chemin == "/api/flux":
                return self.flux()
            m = re.fullmatch(r"/api/image/([\w-]+)\.png", chemin)
            dossier = CACHE / "images" if m else COPIE
            fichier = (dossier / (f"{m[1]}.png" if m else chemin[1:] + "index.html" * chemin.endswith("/"))).resolve()
            if fichier.is_file() and fichier.is_relative_to(dossier.resolve()):
                return self.envoyer(fichier.read_bytes(), TYPES.get(fichier.suffix, "application/octet-stream"))
            if chemin.startswith("/api/"):
                return self.envoyer("Introuvable".encode(), "text/plain; charset=utf-8", 404)
            self.renvoyer(SITE + quote(chemin[1:]))  # le reste du site est en ligne

        def renvoyer(self, adresse):
            self.send_response(302)
            self.send_header("Location", adresse)
            self.send_header("Content-Length", "0")
            self.commun()

        def flux(self):
            """Envoie l'état à la page à chaque changement (server-sent events)."""
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.commun()
            vu = -1
            try:
                while True:
                    with atelier.change:
                        if atelier.numero == vu:
                            atelier.change.wait(15)
                        neuf, vu = atelier.numero != vu, atelier.numero
                        etat = atelier.etat() if neuf else None
                    self.wfile.write(f"data: {json.dumps(etat, ensure_ascii=False)}\n\n".encode() if neuf else b": toujours la\n\n")
                    self.wfile.flush()
            except OSError:
                pass  # la page a été fermée

    class Serveur(ThreadingHTTPServer):
        daemon_threads = True

        def handle_error(self, requete, client):
            if not isinstance(sys.exc_info()[1], ConnectionError):  # une page fermée pendant un envoi n'est pas une erreur
                super().handle_error(requete, client)

    return Serveur(("127.0.0.1", PORT), Page)


def deja_lance():
    r = subprocess.run(["curl", "-fs", "--noproxy", "*", "--max-time", "2", f"http://localhost:{PORT}/api/etat"], capture_output=True)
    return r.returncode == 0 and b'"atelier"' in r.stdout


# ---------- commandes ----------
def quel_defi(cours, nom):
    source = pathlib.Path(nom).resolve()
    for d in cours["defis"]:
        if source == (DEFIS / d["fichier"]).resolve():
            return d, source
    raise Probleme("Ce fichier n'est pas un défi. Ouvre d'abord un fichier du dossier defis dans Zed.")


def montrer(defi, r):
    couleur = (lambda c, t: f"\033[{c}m{t}\033[0m") if sys.stdout.isatty() else (lambda c, t: t)
    print("\n" + couleur("1;32" if r["etat"] == "ok" else "1", resume(defi, r)))
    for m in r["messages"]:
        print(f"  {couleur(33 if m['genre'] == 'avertissement' else 31, m['genre'].replace('arret', 'arrêt'))}"
              + (f", ligne {m['ligne']} : {m['source']}" if m["ligne"] else ""))
        for t in (m["texte"], m["aide"]):
            if t:
                print(textwrap.indent(t, "    "))
    for v in r["verifs"]:
        print(" ", couleur(32, "✓") if v["ok"] else couleur(31, "✗"), v["texte"])
        for k, nom in (("attendu", "attendu : "), ("obtenu", "obtenu : "), ("aide", "")):
            if v.get(k):
                print("     ", nom + v[k])
    if r["sortie"].strip() and r["etat"] != "ok":
        print("  Ce que ton programme affiche :\n" + textwrap.indent(r["sortie"].rstrip(), "    "))


def principal(args):
    if args and args[0] == "tester" and len(args) == 2:
        defi, source = quel_defi(charger_cours(), args[1])
        with tempfile.TemporaryDirectory() as t:
            r, _ = tester(defi, source, pathlib.Path(t))
        montrer(defi, r)
        return 0 if r["etat"] == "ok" else 1
    if args and args[0] == "enonce" and len(args) == 2:
        defi, _ = quel_defi(charger_cours(), args[1])
        webbrowser.open((ADRESSE if deja_lance() else SITE + "c/") + "#/defi/" + defi["id"])
        return 0
    if args and args != ["--sans-navigateur"]:
        print(__doc__)
        return 0 if args[0] in ("-h", "--help", "aide") else 2
    if deja_lance():
        print(f"L'atelier tourne déjà : {ADRESSE}")
        if not args:
            webbrowser.open(ADRESSE)
        return 0
    mettre_a_jour()
    cours = charger_cours()
    preparer(cours)
    if cours.get("atelier", 1) > VERSION:
        print(f"Une version plus récente de l'atelier existe. Pour l'installer : curl -O {SITE}c/atelier.py")
    atelier = Atelier(cours)
    try:
        s = serveur(atelier)
    except OSError:
        raise Probleme(f"Le port {PORT} est déjà pris par un autre programme. Ferme-le, puis relance l'atelier.")
    threading.Thread(target=atelier.surveiller, daemon=True).start()
    print(f"Atelier prêt : {ADRESSE}\nTes défis sont dans {DEFIS}\nEnregistre un défi dans Zed pour le tester. Ctrl + C arrête l'atelier.\n", flush=True)
    if not args:
        webbrowser.open(ADRESSE)
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        print("\nAtelier arrêté.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(principal(sys.argv[1:]))
    except Probleme as p:
        sys.exit(str(p))
