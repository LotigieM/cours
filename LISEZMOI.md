# Site personnel et application « Cours »

- `index.html` : la vitrine (résumé, projets, cours, jeux, ce que j'aime). `cv.html` : le CV, imprimable.
- `cours.html` : l'application de révision, décrite plus bas.

## Remplir la vitrine

Chaque information manquante est une balise `<span class="trou">…</span>` dans `index.html` ou `cv.html` :
remplacer la balise entière par le texte. Puis lancer `python3 outils/construire.py` et publier (git push).

Le style est dans `site.css`, la police (Latin Modern, celle de LaTeX) dans `polices/`. Le site est public : tout ce qui y est écrit est lisible par tous.

# Application « Cours »

Web app installable (iPhone, Android, ordinateur), qui fonctionne **hors ligne** une fois ouverte.

## Installer sur iPhone

1. Ouvrir l'adresse du site dans **Safari**.
2. Bouton **Partager** (carré avec flèche) → **Sur l'écran d'accueil** → Ajouter.
3. L'icône « Cours » s'ouvre en plein écran, même sans réseau.

Les matières de la **bibliothèque** (`banques/`) s'installent toutes seules au premier lancement,
et se mettent à jour quand de nouvelles versions sont publiées (« Vérifier les mises à jour » dans la carte Bibliothèque).
La progression est conservée (clé matière::fichier::id).

En local sans serveur, on peut aussi double-cliquer sur `cours.html` (pas de bibliothèque automatique ni de hors-ligne : importer les `.json` à la main).

## Ajouter une matière à la bibliothèque

1. Créer `banques/<dossier>/` et y mettre les fichiers QCM `.json` (format `qcm-v1`, voir `FORMAT.md`), plus la fiche PDF et les images éventuelles.
2. Ajouter une entrée dans `outils/matieres.json` (`nom`, `dossier`, `description`, `fiche` facultative).
3. Lancer `python3 outils/construire.py` (régénère `banques/catalogue.json` et la version du cache hors ligne `sw.js`),
   puis `node outils/valider.js banques/*/*.json` (JSON, LaTeX KaTeX).
4. Publier (git push). Sur le téléphone, l'app récupère la nouvelle matière au lancement suivant.

Systèmes électroniques et Ingénierie hyperfréquences sont générés par `python3 outils/construire_se.py` et `python3 outils/construire_hf.py` (sources `outils/se/q*.py`, `outils/hf/q*.py`, schémas circuitikz compilés en SVG avec `latex` + `dvisvgm`).

## Pages

- **Mes cours** (accueil) : une carte par cours, avec ce qui est à revoir et la part maîtrisée.
- **Un cours** (`#cours/<nom>`) : fiche, révision du jour, choix des QCM et des chapitres, session, correction.
- **CIP** (`cip/index.html`) : cours à part, avec ses fiches, QCM, démonstrations, cartes, annales et partiel blanc.
- **PQS** (`pqs/index.html`) : cours à part, avec ses fiches, QCM, calculs à données variables, simulations, ordres de grandeur, formules, méthodes, cartes, annales et examen blanc.
  Ces deux fichiers sont générés ailleurs ; après en avoir remplacé un, relancer `python3 outils/construire.py`.
  Leurs liens de retour doivent viser `../cours.html` et `../cours.html#reglages`.
- **Langage C** (`c/index.html`) : une leçon courte, puis des défis à programmer. Voir plus bas.
- **Undercover** (`undercover/index.html`) : jeu de soirée à un seul téléphone, sans lien avec les cours.
  Les paires de mots sont dans `undercover/mots.js` ; après une modification, relancer `python3 outils/construire.py`.
- **Statistiques** (`#stats`) et **Réglages** (`#reglages`) : synchronisation, apparence, cours installés, signalements, sauvegarde, import.

Les clés de stockage gardent leur ancien préfixe `qcm.` pour ne pas perdre la progression existante.

## Langage C et son atelier

La leçon est dans `c/index.html`, les défis dans `c/cours.json` : énoncé, critère de réussite, et vérifications (`verif`) à faire
sur le programme de l'élève. La page reprend le style de la vitrine (`site.css`), avec quelques ajouts dans `c/style.css`.

`c/atelier.py` relie la page à Zed. Lancé dans un dossier de l'ordinateur (`python3 atelier.py`), il y prépare un fichier par
défi, puis compile, lance et vérifie un défi à chaque enregistrement. Il sert la même page sur `http://localhost:8642/c/`, avec
la correction en direct et les boutons « Ouvrir dans Zed ». Rien n'est envoyé sur Internet. En revenant à « Mes cours » depuis
cette page, la progression et l'emplacement du dossier sont transmis au site ouvert dans le même navigateur.

- Ajouter un défi : une entrée dans `defis` de `c/cours.json`. Les vérifications disponibles sont les fonctions `verif_…` de
  `c/atelier.py` ; pour en créer une nouvelle, augmenter `VERSION` dans ce fichier et `atelier` dans `c/cours.json`.
- `page`, dans `c/cours.json`, liste les fichiers que l'atelier copie pour marcher sans réseau. `outils/construire.py` vérifie
  qu'ils existent.
- Essayer une modification avant de la publier : `ATELIER_SITE=<dossier du site> python3 atelier.py`.

## Utilisation

1. **Importer** (Réglages) un ou plusieurs fichiers `.json` (glisser-déposer ou clic), puis **choisir le cours**
   (existante ou « ➕ Nouveau cours… »). Réimporter un fichier du même nom le met à jour, sans perdre la progression.
2. **Mes cours** : ouvrez un cours, cochez les QCM et les chapitres à inclure.
   - **Révision du jour** : les questions dues aujourd'hui (répétition espacée) et quelques nouvelles.
   - Ou une session libre : nombre de questions, mélange, **confiance**, **mode examen** (chrono + points négatifs).
3. **Session** : pas de correction avant la fin. Navigation par numéros, « à revoir », confiance Sûr / Hésitant / Deviné,
   **⚐ Signaler un problème** sur une question douteuse. La session est sauvegardée en continu.
4. **Correction** : bordure verte = à cocher, rouge = à ne pas cocher ; fond vert/rouge = ce que vous avez coché.
   Réponses « justes par chance », erreurs « en étant sûr », lien vers la page de la fiche, « Refaire les questions ratées ».
5. **Statistiques** : réussite par QCM, par chapitre et par notion, questions les plus ratées, historique.
6. **Sauvegarde** : « Exporter ma progression » crée un fichier ; l'importer dans un autre navigateur restaure tout.
7. **Questions signalées** : « Copier la liste » puis la coller à Claude pour faire corriger les fichiers.

Thème clair / sombre / automatique : dans les Réglages. Toucher un schéma l'agrandit.

Clavier pendant la session : `1`–`9` pour cocher, `←` / `→` pour naviguer.

## Fichiers

- `cours.html`, `app.js`, `style.css` — l'application de révision.
- `lib/katex/` — rendu des formules LaTeX (KaTeX 0.19.1, licence MIT), inclus pour fonctionner hors ligne.
- `FORMAT.md` — **spécification du format des fichiers QCM**.
- `exemples/` — fichiers d'exemple (`exemple_nouveautes.json` montre schémas, réponses numériques, notions, pages de fiche).
- `banques/` — bibliothèque intégrée : `catalogue.json`, `se/` (Systèmes électroniques, 250 q, 93 schémas, `Fiches_SE.pdf`), `hf/` (Ingénierie hyperfréquences, 10 QCM, 230 q, 63 schémas, `Fiches_HF.pdf` 29 pages), `modelisation/` (251 q).
- `manifest.webmanifest`, `sw.js`, `icones/` — installation et hors-ligne.
- `outils/` — scripts de génération et de validation.

Les données (matières, progression, historique, signalements) sont dans le stockage local du navigateur.
Gardez vos `.json` comme source de vérité et exportez une sauvegarde de temps en temps.

## Synchronisation entre appareils

Réglages › « Synchronisation entre appareils » : sur le premier appareil, « Créer mon code de synchronisation » ;
sur les autres, entrer ce code (16 caractères). La progression, l'historique, les signalements, les réglages,
les QCM importés à la main et le QCM en cours se synchronisent alors tout seuls (au lancement, au retour au
premier plan, toutes les 20 s et après chaque réponse). Tout reste utilisable hors ligne.

CIP, PQS et Langage C utilisent le même code, avec chacun leur document : `qcm-sync/<code>-CIP`, `qcm-sync/<code>-PQS` et `qcm-sync/<code>-C`.

Stockage : un document Firebase Firestore `qcm-sync/<code>` (projet défini par `SYNC_PROJET` dans app.js).
Règles de sécurité Firestore à utiliser :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /qcm-sync/{code} {
      allow get, create, update: if code.size() >= 16;
      allow list, delete: if false;
    }
  }
}
```
