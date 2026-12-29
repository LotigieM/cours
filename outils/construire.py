"""Prépare l'application avant publication.

1. Écrit banques/catalogue.json à partir de outils/matieres.json et des fichiers .json de chaque dossier
   (version = empreinte du contenu : l'application met à jour un QCM quand elle change).
2. Réécrit dans sw.js la liste des fichiers de l'application et sa VERSION (empreinte de ces fichiers),
   pour que les iPhone installent la nouvelle version.

Usage : python3 outils/construire.py   (après outils/construire_se.py si les QCM SE ont changé)
Ajouter une matière : créer banques/<dossier>/ avec ses .json (format qcm-v1, voir FORMAT.md),
puis l'ajouter dans outils/matieres.json et relancer ce script.
"""
import re, hashlib, json, pathlib

R = pathlib.Path(__file__).resolve().parent.parent
h = lambda b: hashlib.sha1(b).hexdigest()[:10]

cat = {"format": "qcm-catalogue-v1", "matieres": []}
for m in json.loads((R / "outils/matieres.json").read_text()):
    dossier = R / "banques" / m["dossier"]
    fichiers = []
    for f in sorted(dossier.glob("*.json"), key=lambda p: [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", p.name)]):
        d = json.loads(f.read_text())
        nq = sum(len(c.get("questions", [])) for c in d.get("chapitres", [])) or len(d.get("questions", []))
        fichiers.append({"fichier": f.name, "chemin": f"banques/{m['dossier']}/{f.name}", "titre": d.get("titre", f.stem),
                         "questions": nq, "version": h(f.read_bytes())})
    ressources = sorted(f"banques/{m['dossier']}/{p.relative_to(dossier).as_posix()}" for p in dossier.rglob("*")
                        if p.is_file() and p.suffix.lower() in (".svg", ".png", ".jpg", ".jpeg", ".pdf"))
    e = {"nom": m["nom"], "description": m.get("description", ""), "fichiers": fichiers, "ressources": ressources}
    if m.get("fiche"):
        e["fiche"] = m["fiche"]
    cat["matieres"].append(e)
    print(f"{m['nom']} : {len(fichiers)} QCM, {sum(f['questions'] for f in fichiers)} questions, {len(ressources)} ressources")
(R / "banques/catalogue.json").write_text(json.dumps(cat, ensure_ascii=False, indent=1))

coquille = ["./", "index.html", "cv.html", "site.css", "site.js", "cours.html", "app.js", "style.css", "manifest.webmanifest", "cip/index.html", "pqs/index.html"]
coquille += sorted(p.relative_to(R).as_posix() for p in (R / "undercover").iterdir() if p.suffix != ".txt")
coquille += sorted(p.relative_to(R).as_posix() for p in (R / "b").iterdir())
page_c = json.loads((R / "c/cours.json").read_text())["page"]  # aussi copiés par c/atelier.py sur l'ordinateur de l'élève
absents = [f for f in page_c if not (R / f).is_file()]
if absents:
    raise SystemExit("c/cours.json, « page » : fichiers introuvables : " + ", ".join(absents))
coquille += [f for f in page_c if f.startswith("c/")]
coquille += sorted(p.relative_to(R).as_posix() for p in (R / "polices").iterdir())
coquille += sorted(p.relative_to(R).as_posix() for p in (R / "icones").glob("*.png"))
coquille += sorted(p.relative_to(R).as_posix() for p in (R / "lib").rglob("*") if p.is_file() and p.name != "LICENSE")
emp = hashlib.sha1()
for f in coquille[1:]:
    emp.update((R / f).read_bytes())
sw = (R / "sw.js").read_text()
sw = re.sub(r'const VERSION = "[^"]*";', f'const VERSION = "{emp.hexdigest()[:10]}";', sw)
sw = re.sub(r"const FICHIERS = \[.*?\];", "const FICHIERS = [" + ", ".join(json.dumps(f) for f in coquille) + "];", sw, flags=re.S)
(R / "sw.js").write_text(sw)
print("sw.js : version", emp.hexdigest()[:10], "-", len(coquille), "fichiers")
