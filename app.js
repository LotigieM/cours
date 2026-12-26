/* Cours — révisions par cours et par chapitre.
 * Pages : accueil (mes cours) > page d'un cours > session > correction ; statistiques ; réglages.
 * CIP, PQS et Langage C sont des pages à part (cip/index.html, pqs/index.html, c/index.html), qui partagent le code de synchronisation.
 * Fonctionne hors ligne : en local (double-clic sur cours.html) ou installé comme application
 * (web app sur iPhone : Safari > Partager > « Sur l'écran d'accueil »). KaTeX est fourni dans lib/.
 * Les matières de la bibliothèque (banques/catalogue.json) s'installent et se mettent à jour seules.
 * Format des fichiers : voir FORMAT.md.
 */
"use strict";

const CLE_MATIERES = "qcm.matieres.v2";
const CLE_ANCIEN = "qcm.banques.v1";
const CLE_COURANTE = "qcm.matiere-courante";
const CLE_SESSION = "qcm.session.v1";
const CLE_HISTO = "qcm.historique.v1";
const CLE_PROGRES = "qcm.progression.v1";
const CLE_SIGNAL = "qcm.signalements.v1";
const CLE_THEME = "qcm.theme";
const CLE_REGLAGES = "qcm.reglages.v1";
const CLE_BIBLIO = "qcm.bibliotheque.v1";
const CACHE_BANQUES = "qcm-banques";
/* Cours qui ont leur propre page (fiches, démonstrations, annales…) au lieu d'une liste de QCM. */
const COURS_PAGES = [{
  nom: "CIP", description: "Convergence, intégration, probabilités : fiches, QCM, démonstrations, cartes, annales et partiel blanc.",
  lien: "cip/index.html", donnees: "cip-revision", progres: "cip-progres",
}, {
  nom: "PQS", description: "Physique quantique et statistique : fiches, QCM, calculs, simulations, ordres de grandeur, cartes, annales et examen blanc.",
  lien: "pqs/index.html", donnees: "pqs-revision", progres: "pqs-progres",
}, {
  nom: "Langage C", description: "Leçon courte pour qui connaît Python, puis huit défis à programmer dans Zed, corrigés à chaque enregistrement.",
  lien: "c/index.html", donnees: "c-revision", progres: "c-progres",
}];
const LETTRES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const JOUR = 86400000;
/* Répétition espacée (boîtes de Leitner) : intervalle en jours avant de revoir une question. */
const INTERVALLES = [0, 1, 2, 4, 8, 16, 32];
const BOITE_MAITRISE = 3;
const CONFIANCES = { sur: "Sûr", hesitant: "Hésitant", devine: "Deviné" };

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};

/* ---------- stockage ---------- */
const lire = (cle, defaut) => {
  try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; }
  catch { return defaut; }
};
const ecrire = (cle, v) => {
  try { localStorage.setItem(cle, JSON.stringify(v)); }
  catch (e) { alert("Impossible d'enregistrer dans le navigateur : " + e.message); }
  if (typeof syncModifie === "function") syncModifie(cle);
};

/* matieres = { [nom]: { nom, fiche?, qcms: [{ id, fichier, titre, importe, fiche?, chapitres: [{id, titre, fiche?, page?, questions}] }] } } */
let matieres = lire(CLE_MATIERES, null);
if (!matieres) {
  // Reprise des données de la toute première version (une banque de chapitres par matière).
  matieres = {};
  for (const [nom, b] of Object.entries(lire(CLE_ANCIEN, {}))) {
    matieres[nom] = { nom, qcms: [{ id: "q" + Date.now(), fichier: "", titre: nom, importe: Date.now(), chapitres: b.chapitres }] };
  }
  ecrire(CLE_MATIERES, matieres);
}
let matiereCourante = lire(CLE_COURANTE, null);
let attente = null; // import en attente du choix de la matière
let session = lire(CLE_SESSION, null);
let historique = lire(CLE_HISTO, []);
/* progression = { [cle question]: { n, ok, chance, boite, due, last } } */
let progression = lire(CLE_PROGRES, {});
/* signalements = { [cle question]: { cle, matiere, qcm, fichier, chapitre, questionId, enonce, commentaire, date } } */
let signalements = lire(CLE_SIGNAL, {});
let reglages = Object.assign({ nouvelles: 10, confiance: true, examDuree: 20, examPenalite: 0.5 }, lire(CLE_REGLAGES, {}));

/* ---------- rendu du texte (échappement + mini-markdown + images + KaTeX) ---------- */
function echapper(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const srcSure = (src) => !/^\s*(javascript|vbscript):/i.test(src);
function formater(texte) {
  // Blocs de code ```…``` (VHDL, C…) : affichés tels quels, police à chasse fixe.
  const blocs = [];
  let s = String(texte ?? "").replace(/```[a-zA-Z0-9]*\n?([\s\S]*?)\n?```/g, (m, c) => { blocs.push(c); return `\u0002${blocs.length - 1}\u0002`; });
  // On protège les maths pour que le markdown ne les touche pas.
  const maths = [];
  s = s.replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$/g, (m) => {
    maths.push(m); return `\u0000${maths.length - 1}\u0000`;
  });
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0001${codes.length - 1}\u0001`; });
  s = echapper(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => (srcSure(src) ? `<img class="schema-img" src="${src}" alt="${alt}" loading="lazy">` : m))
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${echapper(codes[+i])}</code>`)
    .replace(/\u0000(\d+)\u0000/g, (_, i) => echapper(maths[+i]))
    .replace(/(?:<br>)?\u0002(\d+)\u0002(?:<br>)?/g, (_, i) => `<pre class="code"><code>${echapper(blocs[+i])}</code></pre>`);
}
function rendreMaths(conteneur) {
  if (typeof renderMathInElement !== "function") return; // KaTeX absent : texte brut
  renderMathInElement(conteneur, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "\\[", right: "\\]", display: true },
      { left: "\\(", right: "\\)", display: false },
      { left: "$", right: "$", display: false },
    ],
    throwOnError: false,
  });
}
const html = (texte) => { const s = el("span"); s.innerHTML = formater(texte); return s; };

/* SVG en ligne : on retire tout ce qui pourrait exécuter du code. */
function svgSur(source) {
  const doc = new DOMParser().parseFromString(source, "image/svg+xml");
  const svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return el("p", { class: "avert" }, "(schéma SVG invalide)");
  svg.querySelectorAll("script, foreignObject").forEach((n) => n.remove());
  for (const n of [svg, ...svg.querySelectorAll("*")]) {
    for (const a of [...n.attributes]) {
      if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !srcSure(a.value))) n.removeAttribute(a.name);
    }
  }
  return document.importNode(svg, true);
}
/* Bloc schéma (image et/ou SVG) d'une question ou d'une explication. */
function schema(image, svg, legende) {
  if (!image && !svg) return null;
  const fig = el("figure", { class: "schema" });
  if (image && srcSure(image)) fig.append(el("img", { src: image, alt: legende || "schéma", loading: "lazy" }));
  if (svg) fig.append(svgSur(svg));
  if (legende) fig.append(el("figcaption", {}, html(legende)));
  return fig;
}

/* ---------- validation / normalisation d'un fichier importé ---------- */
const optTexte = (v) => (v == null || v === "" ? undefined : String(v));
const optPage = (v) => (v == null || v === "" ? undefined : String(v));

function normaliserBanque(donnees, nomFichier) {
  const erreurs = [];
  if (Array.isArray(donnees)) donnees = { questions: donnees };
  if (typeof donnees !== "object" || donnees === null) throw new Error("le fichier doit contenir un objet JSON.");

  const base = nomFichier.replace(/\.json$/i, "");
  const matiere = String(donnees.matiere ?? "").trim();
  let titreQcm = base;
  let chapitres = donnees.chapitres;
  if (chapitres && donnees.titre) titreQcm = String(donnees.titre).trim() || base;
  if (!chapitres && Array.isArray(donnees.questions)) {
    titreQcm = String(donnees.titre ?? donnees.chapitre ?? "").trim() || base;
    chapitres = [{ id: donnees.id, titre: donnees.chapitre ?? donnees.titre ?? base, questions: donnees.questions }];
  }
  if (!Array.isArray(chapitres) || chapitres.length === 0) throw new Error("champ « chapitres » manquant ou vide.");

  const sortie = [];
  chapitres.forEach((ch, ic) => {
    const ou = `chapitres[${ic}]`;
    if (typeof ch !== "object" || !ch) { erreurs.push(`${ou} : objet attendu.`); return; }
    const titre = String(ch.titre ?? "").trim() || `Chapitre ${ic + 1}`;
    const id = String(ch.id ?? titre).trim();
    if (!Array.isArray(ch.questions) || ch.questions.length === 0) { erreurs.push(`${ou} (« ${titre} ») : « questions » manquant ou vide.`); return; }
    const notionsCh = Array.isArray(ch.notions) ? ch.notions.map(String) : [];
    const questions = [];
    ch.questions.forEach((q, iq) => {
      const ouq = `${ou}.questions[${iq}]`;
      if (typeof q !== "object" || !q) { erreurs.push(`${ouq} : objet attendu.`); return; }
      const enonce = q.enonce ?? q.question;
      if (!enonce || typeof enonce !== "string") { erreurs.push(`${ouq} : « enonce » manquant.`); return; }
      const commun = {
        id: String(q.id ?? `${id}#${iq + 1}`),
        enonce,
        explication: q.explication ? String(q.explication) : "",
        notions: Array.isArray(q.notions) ? q.notions.map(String) : typeof q.notions === "string" ? [q.notions] : notionsCh,
        image: optTexte(q.image), svg: optTexte(q.svg), legende: optTexte(q.legende),
        imageExplication: optTexte(q.image_explication), svgExplication: optTexte(q.svg_explication),
        fiche: optTexte(q.fiche), page: optPage(q.page),
      };

      // Question à réponse numérique
      if (q.type === "numerique" || (!Array.isArray(q.choix) && typeof (q.reponse ?? q.reponses) === "number")) {
        const v = Number(q.reponse ?? q.reponses);
        if (!Number.isFinite(v)) { erreurs.push(`${ouq} : « reponse » numérique attendue.`); return; }
        const tol = q.tolerance == null ? 0 : Number(q.tolerance);
        const tolRel = q.tolerance_rel == null ? 0 : Number(q.tolerance_rel);
        if (!(tol >= 0) || !(tolRel >= 0)) { erreurs.push(`${ouq} : « tolerance » / « tolerance_rel » doivent être des nombres positifs.`); return; }
        questions.push({ ...commun, type: "numerique", valeur: v, tolerance: tol, toleranceRel: tolRel, unite: optTexte(q.unite) });
        return;
      }

      if (!Array.isArray(q.choix) || q.choix.length < 2) { erreurs.push(`${ouq} : « choix » doit contenir au moins 2 propositions (ou mettre "type": "numerique").`); return; }
      let rep = q.reponses ?? q.reponse;
      if (rep == null) { erreurs.push(`${ouq} : « reponses » manquant.`); return; }
      if (!Array.isArray(rep)) rep = [rep];
      const indices = [];
      for (const r of rep) {
        let i = r;
        if (typeof r === "string" && /^[A-Za-z]$/.test(r)) i = LETTRES.indexOf(r.toUpperCase());
        if (!Number.isInteger(i) || i < 0 || i >= q.choix.length) { erreurs.push(`${ouq} : réponse « ${r} » invalide (indices de 0 à ${q.choix.length - 1}, ou lettres A–${LETTRES[q.choix.length - 1]}).`); return; }
        if (!indices.includes(i)) indices.push(i);
      }
      if (indices.length === 0) { erreurs.push(`${ouq} : au moins une bonne réponse est requise.`); return; }
      const type = q.type === "multiple" || q.type === "unique" ? q.type : (indices.length > 1 ? "multiple" : "unique");
      if (type === "unique" && indices.length > 1) { erreurs.push(`${ouq} : type « unique » mais plusieurs bonnes réponses.`); return; }
      questions.push({ ...commun, choix: q.choix.map(String), reponses: indices.sort((a, b) => a - b), type, melanger: q.melanger !== false });
    });
    if (questions.length) sortie.push({ id, titre, fiche: optTexte(ch.fiche), page: optPage(ch.page), questions });
  });
  if (erreurs.length) throw new Error(erreurs.slice(0, 8).join("\n") + (erreurs.length > 8 ? `\n… et ${erreurs.length - 8} autre(s) erreur(s).` : ""));
  return { matiere, titre: titreQcm, fiche: optTexte(donnees.fiche), chapitres: sortie };
}

/* ---------- identité des questions ---------- */
const cleQuestion = (nomMatiere, qcm, q) => `${nomMatiere}::${qcm.fichier || qcm.id}::${q.id}`;
const debutJour = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const libelleChapitre = (qcm, ch) => (qcm.chapitres.length === 1 || ch.titre === qcm.titre ? qcm.titre : `${qcm.titre} · ${ch.titre}`);

/* Toutes les questions d'une matière, avec leur contexte. filtre(qcm, iq, ch, ic) optionnel. */
function questionsDe(nomMatiere, filtre) {
  const m = matieres[nomMatiere];
  if (!m) return [];
  const out = [];
  m.qcms.forEach((qcm, iq) => qcm.chapitres.forEach((ch, ic) => {
    if (filtre && !filtre(qcm, iq, ch, ic)) return;
    for (const q of ch.questions) out.push({ q, qcm, ch, cle: cleQuestion(nomMatiere, qcm, q), chapitre: libelleChapitre(qcm, ch), lien: lienFiche(m, qcm, ch, q) });
  }));
  return out;
}

function lienFiche(m, qcm, ch, q) {
  const chemin = q.fiche ?? ch.fiche ?? qcm.fiche ?? m.fiche;
  const page = q.page ?? ch.page;
  if (!chemin && !page) return null;
  const pageNum = page && /^\d+$/.test(page) ? page : null;
  return { href: chemin ? (pageNum ? `${chemin}#page=${pageNum}` : chemin) : null, page };
}

const estDue = (p, maintenant = Date.now()) => p && p.due <= maintenant;

/* ---------- import : lecture, puis choix de la matière ---------- */
const NOUVELLE = "\u0001nouvelle";
const nomsMatieres = () => Object.keys(matieres).sort((a, b) => a.localeCompare(b, "fr"));

async function lireFichiers(fichiers) {
  $("messages-import").innerHTML = "";
  const lus = [];
  for (const f of fichiers) {
    try {
      const texte = await f.text();
      let donnees;
      try { donnees = JSON.parse(texte); }
      catch (e) { throw new Error("JSON invalide — " + e.message + "\n(Astuce : dans le JSON, les antislashs LaTeX doivent être doublés : \\\\frac.)"); }
      if (donnees && donnees.type === "qcm-sauvegarde") { restaurerSauvegarde(donnees, f.name); continue; }
      lus.push({ fichier: f.name, qcm: normaliserBanque(donnees, f.name) });
    } catch (e) {
      lus.push({ fichier: f.name, erreur: e.message });
    }
  }
  attente = lus.length ? lus : null;
  afficherImport();
}

function afficherImport() {
  const boite = $("import-attente");
  if (!attente) { boite.hidden = true; return; }
  boite.hidden = false;
  const ul = $("import-fichiers"); ul.innerHTML = "";
  for (const l of attente) {
    if (l.erreur) ul.append(el("li", { class: "err" }, `✗ ${l.fichier} : ${l.erreur}`));
    else {
      const nq = l.qcm.chapitres.reduce((s, c) => s + c.questions.length, 0);
      ul.append(el("li", { class: "info" }, `${l.fichier} — « ${l.qcm.titre} » : ${l.qcm.chapitres.length} chapitre(s), ${nq} question(s)`));
    }
  }
  const valides = attente.filter((l) => !l.erreur);
  $("btn-importer").disabled = valides.length === 0;

  // Matière proposée : celle indiquée dans le fichier, sinon la matière ouverte.
  const suggeree = valides.map((l) => l.qcm.matiere).find(Boolean) || "";
  const sel = $("import-matiere"); sel.innerHTML = "";
  for (const nom of nomsMatieres()) sel.append(el("option", { value: nom }, nom));
  sel.append(el("option", { value: NOUVELLE }, "➕ Nouveau cours…"));
  const trouvee = nomsMatieres().find((n) => n.toLowerCase() === suggeree.toLowerCase());
  if (trouvee) sel.value = trouvee;
  else if (suggeree || !nomsMatieres().length) { sel.value = NOUVELLE; $("import-nouvelle").value = suggeree; }
  else sel.value = matieres[matiereCourante] ? matiereCourante : nomsMatieres()[0];
  majChoixMatiere();
}

function matiereCible() {
  const v = $("import-matiere").value;
  return v === NOUVELLE ? $("import-nouvelle").value.trim() : v;
}
function majChoixMatiere() {
  const nouvelle = $("import-matiere").value === NOUVELLE;
  $("import-nouvelle-label").hidden = !nouvelle;
  const cible = matieres[matiereCible()];
  const remplaces = cible ? attente.filter((l) => !l.erreur && cible.qcms.some((q) => q.fichier === l.fichier)).map((l) => l.fichier) : [];
  $("import-remplace").hidden = !remplaces.length;
  $("import-remplace").textContent = `Déjà présent(s) dans ce cours, sera(ont) remplacé(s) : ${remplaces.join(", ")}. Ta progression sur ces questions est conservée.`;
}

function validerImport() {
  const nom = matiereCible();
  if (!nom) { $("import-nouvelle").focus(); $("import-nouvelle").placeholder = "Indique un nom de cours"; return; }
  const m = (matieres[nom] ||= { nom, qcms: [] });
  const msgs = $("messages-import"); msgs.innerHTML = "";
  for (const l of attente) {
    if (l.erreur) { msgs.append(el("li", { class: "err" }, `✗ ${l.fichier} : non importé.`)); continue; }
    const qcm = { id: "q" + Date.now() + Math.random().toString(36).slice(2, 6), fichier: l.fichier, titre: l.qcm.titre, fiche: l.qcm.fiche, importe: Date.now(), chapitres: l.qcm.chapitres };
    const i = m.qcms.findIndex((q) => q.fichier === l.fichier);
    if (i >= 0) m.qcms[i] = qcm; else m.qcms.push(qcm);
    msgs.append(el("li", { class: "ok" }, `✓ ${l.fichier} ${i >= 0 ? "mis à jour" : "ajouté"} dans ${nom}.`));
  }
  attente = null;
  ecrire(CLE_MATIERES, matieres);
  afficherReglages();
  msgs.append(el("li", {}, el("button", { class: "principal", onclick: () => ouvrirMatiere(nom) }, `Ouvrir ${nom}`)));
}

/* ---------- sauvegarde (export / restauration) ---------- */
function telecharger(nomFichier, objet) {
  const blob = new Blob([JSON.stringify(objet, null, 2)], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: nomFichier });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const dateFichier = () => new Date().toISOString().slice(0, 10);

function exporterSauvegarde() {
  telecharger(`cours-sauvegarde-${dateFichier()}.json`, {
    type: "qcm-sauvegarde", version: 1, date: new Date().toISOString(),
    matieres, progression, historique, signalements, reglages,
  });
}

function restaurerSauvegarde(d, nomFichier) {
  const msgs = $("messages-import");
  const nm = Object.keys(d.matieres || {}).length, np = Object.keys(d.progression || {}).length;
  if (!confirm(`Restaurer la sauvegarde « ${nomFichier} » (${nm} cours, ${np} question(s) suivies) ?\nElle est fusionnée avec les données actuelles : rien n'est supprimé, la progression la plus récente est gardée.`)) return;
  for (const [nom, m] of Object.entries(d.matieres || {})) {
    const cible = (matieres[nom] ||= { nom, qcms: [] });
    if (m.fiche && !cible.fiche) cible.fiche = m.fiche;
    for (const q of m.qcms || []) {
      const i = cible.qcms.findIndex((x) => (q.fichier && x.fichier === q.fichier) || x.id === q.id);
      if (i >= 0) cible.qcms[i] = q; else cible.qcms.push(q);
    }
  }
  for (const [cle, p] of Object.entries(d.progression || {})) {
    if (!progression[cle] || (p.last || 0) > (progression[cle].last || 0)) progression[cle] = p;
  }
  const dates = new Set(historique.map((h) => h.date));
  historique = [...historique, ...(d.historique || []).filter((h) => !dates.has(h.date))].sort((a, b) => a.date - b.date);
  for (const [cle, s] of Object.entries(d.signalements || {})) if (!signalements[cle] || s.date > signalements[cle].date) signalements[cle] = s;
  ecrire(CLE_MATIERES, matieres); ecrire(CLE_PROGRES, progression); ecrire(CLE_HISTO, historique); ecrire(CLE_SIGNAL, signalements);
  msgs.append(el("li", { class: "ok" }, `✓ Sauvegarde « ${nomFichier} » restaurée.`));
  afficherReglages();
}


/* ---------- bibliothèque intégrée (banques/catalogue.json) ----------
 * catalogue = { matieres: [{ nom, description?, fiche?, fichiers: [{ fichier, chemin, version, titre, questions }], ressources: [chemins] }] }
 * Chaque fichier est installé comme s'il avait été importé à la main (même clé de progression :
 * matière::fichier::id), puis mis à jour automatiquement quand sa version change. */
let biblio = Object.assign({ versions: {}, ignorees: [] }, lire(CLE_BIBLIO, {}));
let catalogue = null;
let biblioEtat = "";

async function chargerCatalogue() {
  if (location.protocol === "file:") return; // ouvert en double-clic : pas de bibliothèque
  try {
    const r = await fetch("banques/catalogue.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    catalogue = await r.json();
  } catch (e) {
    biblioEtat = navigator.onLine === false ? "Hors ligne : les cours déjà installés restent disponibles." : "";
    afficherBibliotheque();
    return;
  }
  await synchroniserBibliotheque();
}

async function installerFichier(m, f) {
  const r = await fetch(f.chemin, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${f.chemin} : ${r.status}`);
  const b = normaliserBanque(await r.json(), f.fichier);
  const cible = (matieres[m.nom] ||= { nom: m.nom, qcms: [] });
  if (m.fiche && !cible.fiche) cible.fiche = m.fiche;
  const qcm = { id: "b-" + f.fichier, fichier: f.fichier, titre: b.titre, fiche: b.fiche, importe: Date.now(), chapitres: b.chapitres, biblio: true };
  const i = cible.qcms.findIndex((q) => q.fichier === f.fichier);
  if (i >= 0) cible.qcms[i] = qcm; else cible.qcms.push(qcm);
  biblio.versions[`${m.nom}::${f.fichier}`] = f.version;
}

async function mettreEnCache(m) {
  if (!("caches" in window) || !m.ressources?.length) return;
  try {
    const c = await caches.open(CACHE_BANQUES);
    await Promise.all(m.ressources.map(async (u) => { if (!(await c.match(u))) await c.add(u).catch(() => {}); }));
  } catch { /* cache indisponible : les schémas se chargeront en ligne */ }
}

async function synchroniserBibliotheque(ajouter) {
  if (!catalogue) return;
  if (ajouter) biblio.ignorees = biblio.ignorees.filter((n) => n !== ajouter);
  let nAjout = 0, nMaj = 0;
  const erreurs = [];
  for (const m of catalogue.matieres || []) {
    if (biblio.ignorees.includes(m.nom)) continue;
    for (const f of m.fichiers || []) {
      const present = matieres[m.nom]?.qcms.some((q) => q.fichier === f.fichier);
      if (present && biblio.versions[`${m.nom}::${f.fichier}`] === f.version) continue;
      try { await installerFichier(m, f); present ? nMaj++ : nAjout++; }
      catch (e) { erreurs.push(`${f.fichier} : ${e.message}`); }
    }
    mettreEnCache(m);
  }
  ecrire(CLE_MATIERES, matieres); ecrire(CLE_BIBLIO, biblio);
  biblioEtat = erreurs.length ? "Erreur : " + erreurs.join(" ; ")
    : nAjout || nMaj ? `${nAjout ? nAjout + " QCM ajouté(s)" : ""}${nAjout && nMaj ? ", " : ""}${nMaj ? nMaj + " QCM mis à jour" : ""}.`
    : "Tout est à jour.";
  if (!matieres[matiereCourante]) matiereCourante = nomsMatieres()[0] || null;
  const demande = coursDemande;
  coursDemande = null;
  if (matieres[demande] && vueCourante() === "accueil") { ouvrirMatiere(demande); return; }
  rafraichirVue();
}

function afficherBibliotheque() {
  const carte = $("carte-biblio");
  carte.hidden = !catalogue && !biblioEtat;
  $("biblio-info").textContent = biblioEtat;
  const ul = $("biblio-liste"); ul.innerHTML = "";
  for (const m of catalogue?.matieres || []) {
    const nq = (m.fichiers || []).reduce((s, f) => s + (f.questions || 0), 0);
    const installee = !biblio.ignorees.includes(m.nom) && !!matieres[m.nom];
    ul.append(el("li", {},
      el("div", {}, el("strong", {}, m.nom), el("span", { class: "discret" }, ` — ${m.fichiers.length} QCM, ${nq} questions`),
        m.description && !installee ? el("div", { class: "discret" }, m.description) : null),
      installee ? el("span", { class: "ok" }, "✓ installé")
        : el("button", { class: "mini principal", onclick: () => synchroniserBibliotheque(m.nom) }, "Ajouter")));
  }
}

/* ---------- vues ----------
 * Chaque vue a une adresse (#cours/<nom>, #stats, #reglages…) : le retour du navigateur et du téléphone fonctionne. */
const VUES = ["accueil", "cours", "session", "correction", "stats", "reglages"];
const adresseVue = (nom) => (nom === "accueil" ? "" : nom === "cours" ? "#cours/" + encodeURIComponent(matiereCourante) : "#" + nom);
const vueCourante = () => VUES.find((v) => !$("vue-" + v).hidden);

function afficherVue(nom) {
  const adresse = adresseVue(nom), change = vueCourante() !== nom || location.hash !== adresse;
  for (const v of VUES) $("vue-" + v).hidden = v !== nom;
  $("nav-accueil").classList.toggle("active", nom === "accueil" || nom === "cours");
  $("nav-stats").classList.toggle("active", nom === "stats");
  $("nav-reglages").classList.toggle("active", nom === "reglages");
  document.title = (nom === "cours" ? matiereCourante + " | " : "") + "Cours";
  if (nom !== "session") arreterChrono();
  if (location.hash !== adresse) history.pushState(null, "", adresse || location.pathname + location.search);
  if (change) window.scrollTo(0, 0);
}

/* Affiche la vue correspondant à l'adresse. */
let coursDemande = null; // cours de la bibliothèque demandé par l'adresse mais pas encore installé (première visite)
function suivreAdresse() {
  const [vue, nom] = location.hash.slice(1).split("/");
  if (vue === "cours" && nom) {
    const n = decodeURIComponent(nom);
    if (matieres[n]) { matiereCourante = n; afficherCours(); return; }
    coursDemande = n;
  }
  if (vue === "stats") afficherStats();
  else if (vue === "reglages") afficherReglages();
  else if (vue === "session" && session && !session.termine) afficherSession();
  else if (vue === "correction" && session?.termine) afficherCorrection();
  else afficherAccueil();
}

/* Redessine la vue affichée après un changement de données (sauf session et correction). */
function rafraichirVue() {
  const vue = vueCourante();
  if (vue === "accueil") afficherAccueil();
  else if (vue === "cours") { if (matieres[matiereCourante]) afficherCours(); else afficherAccueil(); }
  else if (vue === "stats") afficherStats();
  else if (vue === "reglages") afficherReglages();
}

function ouvrirMatiere(nom) {
  matiereCourante = nom; ecrire(CLE_COURANTE, nom);
  afficherCours();
}

/* Carte d'un cours sur l'accueil. ouvrir : adresse (page à part) ou fonction. */
function carteCours({ nom, description, dues, detail, maitrise, ouvrir }) {
  const contenu = [
    el("span", { class: "cours-tete" }, el("strong", {}, nom),
      dues ? el("span", { class: "pastille" }, `${dues} à revoir`) : null),
    description ? el("span", { class: "discret" }, description) : null,
    el("span", { class: "cours-pied discret" }, detail ? el("span", {}, detail) : null, maitrise == null ? null : barre(maitrise, "Part du cours maîtrisée"))];
  return typeof ouvrir === "string" ? el("a", { class: "cours", href: ouvrir }, contenu) : el("button", { class: "cours", onclick: ouvrir }, contenu);
}

function afficherAccueil() {
  afficherVue("accueil");
  const enCours = session && !session.termine;
  $("reprise").hidden = !enCours;
  if (enCours) $("reprise-info").textContent = `${session.matiere}${session.mode === "examen" ? ", mode examen" : ""}, ${session.reponses.filter((r, i) => aRepondu(session.questions[i], r)).length}/${session.questions.length} répondues${nbConsultees(session) ? `, ${nbConsultees(session)} correction(s) consultée(s)` : ""}`;

  const liste = $("liste-cours"); liste.innerHTML = "";
  const jour = new Date(), auj = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
  for (const c of COURS_PAGES) {
    const suivis = Object.values(lire(c.donnees, null)?.i || {});
    liste.append(carteCours({ nom: c.nom, description: c.description, ouvrir: c.lien, maitrise: lire(c.progres, 0), dues: suivis.filter((x) => x.d <= auj).length }));
  }
  for (const nom of nomsMatieres()) {
    const m = matieres[nom], a = agreger(questionsDe(nom));
    liste.append(carteCours({
      nom, description: catalogue?.matieres?.find((x) => x.nom === nom)?.description, dues: a.dues,
      detail: `${m.qcms.length} QCM, ${a.total} questions`, maitrise: pct(a.maitrisees, a.total) ?? 0, ouvrir: () => ouvrirMatiere(nom),
    }));
  }
}

function afficherReglages() {
  afficherVue("reglages");
  afficherImport();
  afficherSignalements();
  afficherBibliotheque();
  if (attente) $("carte-import").open = true;
}

/* Page d'un cours. */
function afficherCours() {
  afficherVue("cours");
  const fin = session?.termine && session.matiere === matiereCourante;
  $("btn-derniere-correction").hidden = !fin;
  const m = matieres[matiereCourante];
  $("lien-fiche-cours").hidden = !m.fiche;
  if (m.fiche) $("lien-fiche-cours").href = m.fiche;
  afficherMatiere();
}

function afficherMatiere() {
  const m = matieres[matiereCourante];
  $("titre-matiere").textContent = m.nom;
  $("fiche-matiere").value = m.fiche || "";
  const div = $("liste-qcm"); div.innerHTML = "";
  if (!m.qcms.length) div.append(el("p", { class: "discret" }, "Aucun QCM dans ce cours pour l'instant : importe un fichier depuis les Réglages."));
  m.qcms.forEach((q, iq) => {
    const nq = q.chapitres.reduce((s, c) => s + c.questions.length, 0);
    const caseQ = el("input", { type: "checkbox", class: "case-qcm", checked: true });
    const chs = q.chapitres.length > 1 ? el("div", { class: "qcm-chapitres" }, q.chapitres.map((c, ic) =>
      el("label", {}, el("input", { type: "checkbox", class: "case-ch", "data-q": iq, "data-c": ic, checked: true }),
        html(c.titre), el("span", { class: "nb" }, `(${c.questions.length})`)))) : null;
    // une seule section : la case du QCM porte directement le chapitre
    if (!chs) { caseQ.classList.add("case-ch"); caseQ.dataset.q = iq; caseQ.dataset.c = 0; }
    caseQ.addEventListener("change", () => { if (chs) chs.querySelectorAll("input").forEach((c) => (c.checked = caseQ.checked)); majNbDispo(); });
    if (chs) chs.addEventListener("change", () => {
      const cases = [...chs.querySelectorAll("input")], n = cases.filter((c) => c.checked).length;
      caseQ.checked = n > 0; caseQ.indeterminate = n > 0 && n < cases.length; majNbDispo();
    });
    div.append(el("div", { class: "qcm" },
      el("div", { class: "qcm-entete" },
        el("label", {}, caseQ, html(q.titre), el("span", { class: "nb" }, `${nq} question(s)`), q.fichier ? el("span", { class: "fichier" }, q.fichier) : null),
        el("button", { class: "mini", title: "Retirer ce QCM du cours", onclick: () => {
          if (!confirm(`Retirer « ${q.titre} » de ${m.nom} ?`)) return;
          m.qcms.splice(iq, 1); ecrire(CLE_MATIERES, matieres); afficherCours();
        } }, "Retirer")),
      chs));
  });
  rendreMaths(div);
  $("nb-nouvelles").value = reglages.nouvelles;
  $("opt-confiance").checked = reglages.confiance;
  $("opt-immediat").checked = !!reglages.immediat;
  $("exam-duree").value = reglages.examDuree;
  $("exam-penalite").value = String(reglages.examPenalite);
  majNbDispo();
}

/* Questions des QCM / chapitres cochés. */
function selection() {
  if (!matieres[matiereCourante]) return [];
  const coches = new Set([...$("liste-qcm").querySelectorAll("input.case-ch:checked")].map((c) => `${c.dataset.q}/${c.dataset.c}`));
  return questionsDe(matiereCourante, (qcm, iq, ch, ic) => coches.has(`${iq}/${ic}`));
}

function composerJour(sel) {
  const maintenant = Date.now();
  const dues = sel.filter((x) => estDue(progression[x.cle], maintenant)).sort((a, b) => progression[a.cle].due - progression[b.cle].due);
  const nouvelles = sel.filter((x) => !progression[x.cle]);
  const max = Math.max(0, parseInt($("nb-nouvelles").value, 10) || 0);
  return { dues, nouvelles, liste: [...dues, ...melanger(nouvelles).slice(0, max)] };
}

function majNbDispo() {
  const sel = selection();
  const n = sel.length;
  $("nb-dispo").textContent = `sur ${n} disponible(s)`;
  const inp = $("nb-questions");
  inp.max = n;
  if (!nbModifie || +inp.value > n || !+inp.value) inp.value = n || 1;
  if (!examDureeModifiee) $("exam-duree").value = Math.max(1, Math.round(+inp.value * 1.5));
  $("btn-demarrer").disabled = n === 0;

  const j = composerJour(sel);
  const nNouv = Math.min(j.nouvelles.length, Math.max(0, parseInt($("nb-nouvelles").value, 10) || 0));
  $("jour-info").textContent = j.liste.length
    ? `${j.dues.length} question(s) à revoir aujourd'hui + ${nNouv} nouvelle(s) (sur ${j.nouvelles.length} jamais vues).`
    : n ? "Rien à revoir aujourd'hui dans la sélection. 🎉" : "Cochez au moins un QCM.";
  $("btn-jour").disabled = j.liste.length === 0;
}
let nbModifie = false; // l'utilisateur a choisi un nombre : on ne l'écrase plus
let examDureeModifiee = false;
function toutCocher(v) {
  $("liste-qcm").querySelectorAll("input").forEach((c) => { c.checked = v; c.indeterminate = false; });
  majNbDispo();
}

/* ---------- session ---------- */
function melanger(t) {
  const a = t.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function preparerQuestion(x, melangerChoix) {
  const q = x.q;
  const base = {
    id: q.id, cle: x.cle, chapitre: x.chapitre, qcm: x.qcm.titre, fichier: x.qcm.fichier, lien: x.lien,
    enonce: q.enonce, type: q.type, explication: q.explication, notions: q.notions || [],
    image: q.image, svg: q.svg, legende: q.legende, imageExplication: q.imageExplication, svgExplication: q.svgExplication,
    source: q, // pour pouvoir refaire la session
  };
  if (q.type === "numerique") return { ...base, valeur: q.valeur, tolerance: q.tolerance, toleranceRel: q.toleranceRel, unite: q.unite };
  const ordre = q.choix.map((_, i) => i);
  const perm = melangerChoix && q.melanger !== false ? melanger(ordre) : ordre;
  return {
    ...base,
    choix: perm.map((i) => q.choix[i]),
    bonnes: perm.map((orig, aff) => (q.reponses.includes(orig) ? aff : -1)).filter((x) => x >= 0),
  };
}

function lireOptions() {
  reglages.confiance = $("opt-confiance").checked;
  reglages.immediat = $("opt-immediat").checked;
  reglages.nouvelles = Math.max(0, parseInt($("nb-nouvelles").value, 10) || 0);
  reglages.examDuree = Math.max(1, parseInt($("exam-duree").value, 10) || 20);
  reglages.examPenalite = parseFloat($("exam-penalite").value) || 0;
  ecrire(CLE_REGLAGES, reglages);
  return {
    melangerQ: $("opt-melanger-q").checked, melangerC: $("opt-melanger-c").checked,
    confiance: reglages.confiance,
    immediat: $("opt-immediat").checked && !$("opt-examen").checked,
    examen: $("opt-examen").checked, duree: reglages.examDuree, penalite: reglages.examPenalite,
  };
}

/* elements : [{ q, qcm, ch, cle, chapitre, lien }] */
function demarrer(nomMatiere, elements, opts, titre) {
  let liste = opts.melangerQ ? melanger(elements) : elements;
  if (opts.nb) liste = liste.slice(0, opts.nb);
  const mode = opts.examen ? "examen" : opts.jour ? "jour" : "normal";
  session = {
    matiere: nomMatiere, opts, mode, titre: titre || "",
    chapitres: [...new Set(liste.map((x) => x.chapitre))],
    qcms: [...new Set(liste.map((x) => x.qcm.titre))],
    questions: liste.map((x) => preparerQuestion(x, opts.melangerC)),
    reponses: liste.map((x) => (x.q.type === "numerique" ? "" : [])),
    drapeaux: liste.map(() => false),
    confiance: liste.map(() => null),
    courante: 0, debut: Date.now(), termine: false,
    finPrevue: opts.examen ? Date.now() + opts.duree * 60000 : null,
  };
  ecrire(CLE_SESSION, session);
  afficherSession();
}

function demarrerDepuisConfig() {
  const sel = selection();
  if (!sel.length) return;
  const opts = lireOptions();
  opts.nb = Math.max(1, Math.min(sel.length, parseInt($("nb-questions").value, 10) || sel.length));
  demarrer(matiereCourante, sel, opts);
}

function demarrerJour() {
  const j = composerJour(selection());
  if (!j.liste.length) return;
  const opts = { ...lireOptions(), examen: false, jour: true };
  demarrer(matiereCourante, j.liste, opts, "Révision du jour");
}

/* Recrée les éléments d'une ancienne session (pour « refaire »). */
function elementsDepuisSession(indices) {
  const m = matieres[session.matiere] || { qcms: [] };
  return indices.map((i) => {
    const q = session.questions[i];
    const qcm = m.qcms.find((x) => (q.fichier && x.fichier === q.fichier) || x.titre === q.qcm) || { titre: q.qcm, fichier: q.fichier, chapitres: [] };
    return { q: q.source, qcm, ch: null, cle: q.cle, chapitre: q.chapitre, lien: q.lien };
  });
}

function afficherSession() {
  afficherVue("session");
  $("session-titre").textContent = session.matiere + (session.mode === "examen" ? " — examen" : session.mode === "jour" ? " — révision du jour" : "") + (session.opts?.immediat ? " · correction à chaque réponse" : "");
  $("q-confiance").hidden = !(session.opts && session.opts.confiance);
  demarrerChrono();
  afficherQuestion();
}

/* --- chronomètre du mode examen --- */
let minuteur = null;
function demarrerChrono() {
  arreterChrono();
  const c = $("chrono");
  c.hidden = !session.finPrevue;
  if (!session.finPrevue) return;
  const tic = () => {
    const reste = session.finPrevue - Date.now();
    if (reste <= 0) { arreterChrono(); terminer(true, "temps"); return; }
    const s = Math.ceil(reste / 1000);
    c.textContent = `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    c.classList.toggle("urgent", s <= 60);
  };
  tic();
  minuteur = setInterval(tic, 500);
}
function arreterChrono() { if (minuteur) clearInterval(minuteur); minuteur = null; }

/* Question verrouillée : correction consultée (👁) ou réponse validée en mode « correction à chaque réponse ». */
const verrouillee = (s, i) => !!(s.vues?.[i] || s.valides?.[i]);
const aRepondu = (q, r) => (q && q.type === "numerique" ? String(r ?? "").trim() !== "" : Array.isArray(r) && r.length > 0);

function afficherQuestion() {
  const s = session, i = s.courante, q = s.questions[i];
  $("session-compteur").textContent = `Question ${i + 1} / ${s.questions.length}`;
  majProgression();

  const pal = $("palette");
  pal.innerHTML = "";
  s.questions.forEach((qq, k) => {
    const vueK = s.vues?.[k];
    const cl = [aRepondu(qq, s.reponses[k]) ? "repondue" : "", s.valides?.[k] ? (estJuste(qq, s.reponses[k]) ? "v-juste" : "v-faux") : "", s.drapeaux[k] ? "drapeau" : "", vueK ? "vue" : "", k === i ? "courante" : ""].join(" ");
    pal.append(el("button", { class: cl, title: vueK ? "Correction consultée" : s.drapeaux[k] ? "À revoir" : "", onclick: () => allerA(k) }, String(k + 1)));
  });

  $("q-chapitre").textContent = q.chapitre;
  const en = $("q-enonce"); en.innerHTML = formater(q.enonce);
  const sch = $("q-schema"); sch.innerHTML = ""; const f = schema(q.image, q.svg, q.legende); if (f) sch.append(f);
  const zone = $("q-choix"); zone.innerHTML = "";
  const num = q.type === "numerique";
  $("q-num").hidden = !num;
  zone.hidden = num;
  if (num) {
    $("q-consigne").textContent = "Réponse numérique (virgule ou point acceptés, ex. 3,2 ou 1,5e-3).";
    $("q-num-input").value = s.reponses[i] || "";
    $("q-num-input").disabled = verrouillee(s, i);
    $("q-num-unite").textContent = q.unite || "";
  } else {
    $("q-consigne").textContent = q.type === "multiple" ? "Plusieurs réponses possibles." : "Une seule réponse.";
    q.choix.forEach((c, k) => {
      const coche = s.reponses[i].includes(k);
      const input = el("input", { type: q.type === "multiple" ? "checkbox" : "radio", name: "choix", checked: coche, disabled: verrouillee(s, i), onchange: () => basculer(k) });
      zone.append(el("label", { class: coche ? "coche" : "" }, input, el("span", { class: "lettre" }, LETTRES[k]), html(c)));
    });
  }
  majConfiance();
  $("q-drapeau").checked = s.drapeaux[i];
  const sig = signalements[q.cle];
  $("btn-signaler").textContent = sig ? "⚑ Signalée (modifier)" : "⚐ Signaler un problème";
  $("zone-signal").hidden = true;
  // correction consultée pendant la session : question verrouillée, correction affichée dessous
  const vue = !!s.vues?.[i], validee = !!s.valides?.[i], immediat = !!s.opts?.immediat;
  const verrou = vue || validee;
  zone.classList.toggle("verrouille", verrou);
  $("q-confiance").querySelectorAll("button").forEach((b) => (b.disabled = verrou));
  $("btn-voir-correction").hidden = verrou || immediat;
  $("btn-valider").hidden = !immediat || verrou;
  const qc = $("q-correction"); qc.innerHTML = "";
  if (verrou) {
    const juste = estJuste(q, s.reponses[i]), vide = !aRepondu(q, s.reponses[i]);
    qc.append(vue
      ? el("p", { class: "avert-vue" }, "👁 Correction consultée : la question est verrouillée et comptera 0 dans le score.")
      : el("p", { class: "verdict " + (vide ? "vide" : juste ? "juste" : "faux") }, vide ? "— Sans réponse" : juste ? "✓ Juste" : "✗ Faux"),
      carteCorrection(q, i, juste, true));
    rendreMaths(qc);
  }
  rendreMaths(en); rendreMaths(zone); rendreMaths(sch);

  $("btn-prec").disabled = i === 0;
  $("btn-suiv").textContent = i === s.questions.length - 1 ? "Dernière question" : "Suivante →";
  $("btn-suiv").disabled = i === s.questions.length - 1;
  $("avert-fin").hidden = true;
}

function majProgression() {
  const s = session;
  const n = s.reponses.filter((r, k) => aRepondu(s.questions[k], r)).length;
  $("barre-progression").style.width = `${(100 * n) / s.questions.length}%`;
}
function majPastille(i) {
  $("palette").children[i]?.classList.toggle("repondue", aRepondu(session.questions[i], session.reponses[i]));
  majProgression();
}

function basculer(k) {
  const s = session, i = s.courante, q = s.questions[i];
  if (q.type === "numerique" || verrouillee(s, i)) return;
  let r = s.reponses[i];
  if (q.type === "multiple") r = r.includes(k) ? r.filter((x) => x !== k) : [...r, k].sort((a, b) => a - b);
  else r = [k];
  s.reponses[i] = r;
  ecrire(CLE_SESSION, s);
  // mise à jour visuelle sans tout reconstruire (évite de re-rendre KaTeX)
  [...$("q-choix").children].forEach((lab, j) => {
    lab.classList.toggle("coche", r.includes(j));
    lab.querySelector("input").checked = r.includes(j);
  });
  majPastille(i);
}

function majConfiance() {
  const c = session.confiance?.[session.courante] ?? null;
  $("q-confiance").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.c === c));
}

function voirCorrection() {
  const s = session, i = s.courante;
  if (s.vues?.[i]) return;
  if (!confirm("Voir la correction de cette question ?\nElle sera verrouillée, comptera 0 dans le score, et le bilan indiquera que la correction a été consultée.")) return;
  s.vues ||= s.questions.map(() => false);
  s.vues[i] = true;
  ecrire(CLE_SESSION, s);
  afficherQuestion();
  $("q-correction").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/* Mode « correction à chaque réponse » : valider affiche la correction ; la question compte normalement. */
function validerReponse() {
  const s = session, i = s.courante;
  if (!s.opts?.immediat || verrouillee(s, i)) return;
  s.valides ||= s.questions.map(() => false);
  s.valides[i] = true;
  ecrire(CLE_SESSION, s);
  afficherQuestion();
  $("q-correction").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function allerA(k) {
  if (k < 0 || k >= session.questions.length) return;
  session.courante = k; ecrire(CLE_SESSION, session); afficherQuestion();
}

/* --- signalements --- */
function enregistrerSignal(q, texte) {
  const t = texte.trim();
  if (!t) { delete signalements[q.cle]; syncSupprimeSignal(q.cle); }
  else signalements[q.cle] = {
    cle: q.cle, matiere: session.matiere, qcm: q.qcm, fichier: q.fichier || "", chapitre: q.chapitre,
    questionId: q.id, enonce: q.enonce, commentaire: t, date: Date.now(),
  };
  ecrire(CLE_SIGNAL, signalements);
}

function afficherSignalements() {
  const liste = Object.values(signalements).sort((a, b) => b.date - a.date);
  $("carte-signalements").hidden = liste.length === 0;
  $("nb-signalements").textContent = `(${liste.length})`;
  const ul = $("liste-signalements"); ul.innerHTML = "";
  for (const s of liste) {
    ul.append(el("li", {},
      el("div", { class: "sig-entete" },
        el("span", { class: "discret" }, `${s.matiere} · ${s.fichier || s.qcm} · ${s.questionId}`),
        el("button", { class: "mini", onclick: () => { delete signalements[s.cle]; syncSupprimeSignal(s.cle); ecrire(CLE_SIGNAL, signalements); afficherSignalements(); } }, "Supprimer")),
      el("div", { class: "sig-enonce" }, html(s.enonce)),
      el("div", { class: "sig-commentaire" }, "→ " + s.commentaire)));
  }
  rendreMaths(ul);
}

function texteSignalements() {
  const liste = Object.values(signalements).sort((a, b) => a.matiere.localeCompare(b.matiere) || a.fichier.localeCompare(b.fichier));
  return "Questions de QCM signalées comme douteuses :\n\n" + liste.map((s, i) =>
    `${i + 1}. [${s.matiere}] fichier ${s.fichier || "(inconnu)"} — question id « ${s.questionId} » (${s.chapitre})\n   Énoncé : ${s.enonce.replace(/\n/g, " ")}\n   Problème : ${s.commentaire}`).join("\n\n");
}

/* ---------- correction et score ---------- */
function nombre(texte) {
  const t = String(texte ?? "").trim().replace(/\s/g, "").replace(/(\d),(\d)/g, "$1.$2").replace(/×10\^?/g, "e").replace(/^\+/, "");
  if (!t) return NaN;
  return /^[-]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
}
const toleranceDe = (q) => Math.max(q.tolerance || 0, (q.toleranceRel || 0) * Math.abs(q.valeur)) + 1e-12 * Math.max(1, Math.abs(q.valeur));
/* Une question dont la correction a été consultée pendant la session ne compte pas comme juste. */
const compte = (s, i) => !s.vues?.[i] && estJuste(s.questions[i], s.reponses[i]);
const pointsQ = (s, i) => (s.vues?.[i] ? 0 : pointsExamen(s.questions[i], s.reponses[i], s.opts.penalite));
const nbConsultees = (s) => (s.vues || []).filter(Boolean).length;
function estJuste(q, r) {
  if (q.type === "numerique") { const x = nombre(r); return Number.isFinite(x) && Math.abs(x - q.valeur) <= toleranceDe(q); }
  return r.length === q.bonnes.length && r.every((x) => q.bonnes.includes(x));
}
/* Barème du mode examen : 1 point par question, réparti sur les bonnes cases, pénalité par case fausse, minimum −1. */
function pointsExamen(q, r, penalite) {
  if (!aRepondu(q, r)) return 0;
  if (q.type === "numerique") return estJuste(q, r) ? 1 : -penalite;
  const bonnesCochees = r.filter((x) => q.bonnes.includes(x)).length;
  const fausses = r.length - bonnesCochees;
  return Math.max(-1, bonnesCochees / q.bonnes.length - penalite * fausses);
}

function terminer(force, raison) {
  const s = session;
  if (!s || s.termine) return;
  const vides = s.reponses.filter((r, i) => !aRepondu(s.questions[i], r)).length;
  if (vides && !force) {
    const p = $("avert-fin");
    p.hidden = false;
    p.innerHTML = "";
    p.append(`${vides} question(s) sans réponse (comptée(s) fausse(s)). `,
      el("button", { class: "mini", onclick: () => terminer(true) }, "Terminer quand même"));
    return;
  }
  arreterChrono();
  s.termine = true;
  s.fin = Math.min(Date.now(), s.finPrevue || Infinity);
  s.finParTemps = raison === "temps";
  const justes = s.questions.map((q, i) => compte(s, i));
  const score = justes.filter(Boolean).length;
  const h = { date: Date.now(), matiere: s.matiere, qcms: s.qcms || s.chapitres, mode: s.mode || "normal", score, total: s.questions.length };
  if (s.opts?.immediat) h.immediat = true;
  if (nbConsultees(s)) h.consultees = nbConsultees(s);
  if (s.mode === "examen") {
    h.points = s.questions.reduce((t, q, i) => t + pointsQ(s, i), 0);
    s.points = h.points;
  }
  historique.push(h);
  ecrire(CLE_HISTO, historique);
  mettreAJourProgression(s, justes);
  ecrire(CLE_SESSION, s);
  afficherCorrection();
}

/* Répétition espacée : une réponse juste et assurée fait monter la question d'une boîte ;
 * juste mais hésitante/devinée la laisse où elle est ; fausse la renvoie en boîte 0 (à revoir aujourd'hui). */
function mettreAJourProgression(s, justes) {
  const maintenant = Date.now();
  s.questions.forEach((q, i) => {
    if (!q.cle) return;
    const p = (progression[q.cle] ||= { n: 0, ok: 0, chance: 0, boite: 0, due: 0, last: 0 });
    const conf = s.confiance?.[i];
    p.n++; p.last = maintenant;
    if (s.vues?.[i]) p.consultees = (p.consultees || 0) + 1;
    if (justes[i]) {
      p.ok++;
      if (conf === "devine") { p.chance = (p.chance || 0) + 1; p.boite = Math.min(p.boite, 1); }
      else if (conf === "hesitant") p.boite = Math.max(1, p.boite);
      else p.boite = Math.min(p.boite + 1, INTERVALLES.length - 1);
    } else p.boite = 0;
    p.due = debutJour(maintenant) + INTERVALLES[p.boite] * JOUR;
  });
  ecrire(CLE_PROGRES, progression);
}

function afficherCorrection() {
  afficherVue("correction");
  const s = session;
  const justes = s.questions.map((q, i) => compte(s, i));
  const score = justes.filter(Boolean).length;
  const nVues = nbConsultees(s);
  const duree = Math.round(((s.fin || Date.now()) - s.debut) / 60000);
  $("score").textContent = `${score} / ${s.questions.length} — ${Math.round((100 * score) / s.questions.length)} %`;
  const av = $("avert-consultees");
  av.hidden = !nVues;
  av.textContent = `👁 Correction consultée pendant le QCM pour ${nVues} question${nVues > 1 ? "s" : ""} (n° ${s.questions.map((q, i) => (s.vues?.[i] ? i + 1 : null)).filter(Boolean).join(", ")}) : ${nVues > 1 ? "elles comptent" : "elle compte"} 0 dans le score${s.mode === "examen" ? " et la note" : ""}, et ${nVues > 1 ? "reviendront" : "reviendra"} en révision.`;

  const ne = $("note-examen");
  ne.hidden = s.mode !== "examen";
  if (s.mode === "examen") {
    const pts = s.points ?? 0, sur20 = Math.max(0, (20 * pts) / s.questions.length);
    ne.textContent = `Note avec barème : ${pts.toFixed(2).replace(".", ",")} / ${s.questions.length} points, soit ${sur20.toFixed(1).replace(".", ",")} / 20` +
      ` (pénalité ${String(s.opts.penalite).replace(".", ",")} par case fausse)${s.finParTemps ? " — temps écoulé" : ""}.`;
  }

  const rc = $("resume-confiance"); rc.innerHTML = "";
  if (s.opts?.confiance) {
    const chance = s.questions.filter((q, i) => justes[i] && s.confiance[i] === "devine").length;
    const surFaux = s.questions.filter((q, i) => !justes[i] && aRepondu(q, s.reponses[i]) && s.confiance[i] === "sur").length;
    const sansConf = s.questions.filter((q, i) => aRepondu(q, s.reponses[i]) && !s.confiance[i]).length;
    if (chance) rc.append(el("span", { class: "badge chance" }, `🍀 ${chance} juste(s) par chance`));
    if (surFaux) rc.append(el("span", { class: "badge piege" }, `⚠ ${surFaux} erreur(s) en étant sûr`));
    if (sansConf) rc.append(el("span", { class: "badge" }, `${sansConf} sans niveau de confiance`));
  }

  const parCh = $("par-chapitre"); parCh.innerHTML = "";
  if (s.chapitres.length > 1) {
    for (const ch of s.chapitres) {
      const idx = s.questions.map((q, i) => (q.chapitre === ch ? i : -1)).filter((i) => i >= 0);
      const ok = idx.filter((i) => justes[i]).length;
      parCh.append(el("div", { class: "ligne-chapitre" }, html(ch), el("span", {}, `${ok} / ${idx.length}`)));
    }
    rendreMaths(parCh);
  }
  parCh.append(el("p", { class: "discret" }, `Durée : ${duree < 1 ? "moins d'une" : duree} minute${duree > 1 ? "s" : ""}.`));
  $("btn-refaire-erreurs").disabled = s.questions.every((q, i) => justes[i] && s.confiance?.[i] !== "devine" && !s.drapeaux[i]);

  const liste = $("liste-correction"); liste.innerHTML = "";
  s.questions.forEach((q, i) => liste.append(carteCorrection(q, i, estJuste(q, s.reponses[i]))));
  rendreMaths(liste);
  appliquerFiltre();
}

function carteCorrection(q, i, juste, enSession) {
  const s = session, r = s.reponses[i];
  const conf = s.confiance?.[i];
  const vide = !aRepondu(q, r);
  const vue = !!s.vues?.[i];
  const etat = vide ? "vide" : juste ? "juste" : "faux";
  const aRevoir = etat !== "juste" || s.drapeaux[i] || conf === "devine" || vue;
  let etiquette = etat === "juste" ? "✓ Juste" : etat === "faux" ? "✗ Faux" : "— Sans réponse";
  if (juste && conf === "devine") etiquette = "🍀 Juste par chance";
  if (vue && !enSession) etiquette = `👁 Correction consultée · ${vide ? "sans réponse" : juste ? "réponse juste" : "réponse fausse"}`;

  let corps;
  if (q.type === "numerique") {
    const tol = toleranceDe(q);
    const attendu = `${fmt(q.valeur)}${tol > 1e-9 * Math.max(1, Math.abs(q.valeur)) ? ` ± ${fmt(tol)}` : ""}${q.unite ? " " + q.unite : ""}`;
    corps = el("ul", { class: "choix-corr" },
      el("li", { class: "bonne" + (juste ? " cochee" : "") }, el("span", { class: "texte-choix" }, "Réponse attendue : ", el("strong", {}, attendu))),
      vide ? null : el("li", { class: (juste ? "bonne" : "mauvaise") + " cochee" }, el("span", { class: "texte-choix" }, "Votre réponse : ", el("strong", {}, `${r}${q.unite ? " " + q.unite : ""}`)),
        el("span", { class: "marque" }, juste ? "✓ juste" : Number.isFinite(nombre(r)) ? "✗ hors tolérance" : "✗ nombre illisible")));
  } else {
    corps = el("ul", { class: "choix-corr" }, q.choix.map((c, k) => {
      const bonne = q.bonnes.includes(k), cochee = r.includes(k);
      // Bordure : verte si la case devait être cochée, rouge sinon.
      // Fond : teinté seulement si vous l'avez cochée (vert = juste, rouge = faux).
      const cl = (bonne ? "bonne" : "mauvaise") + (cochee ? " cochee" : "");
      const marque = cochee ? (bonne ? "✓ cochée, juste" : "✗ cochée à tort") : (bonne ? "○ oubliée" : "");
      const boite = el("span", { class: "boite" + (q.type === "multiple" ? "" : " rond") }, cochee ? "✔" : "");
      return el("li", { class: cl }, boite, el("span", { class: "lettre" }, LETTRES[k]), el("span", { class: "texte-choix" }, html(c)), el("span", { class: "marque" }, marque));
    }));
  }

  const infos = [];
  if (conf) infos.push(`Confiance : ${CONFIANCES[conf]}${!juste && conf === "sur" && !vide ? " ⚠" : ""}`);
  if (s.mode === "examen" && !enSession) infos.push(`${fmt(pointsQ(s, i))} pt`);

  const lien = q.lien;
  const blocFiche = lien ? el("p", { class: "lien-fiche" },
    lien.href ? el("a", { href: lien.href, target: "_blank", rel: "noopener" }, `📄 Voir la fiche${lien.page ? ` (p. ${lien.page})` : ""}`)
      : `📄 Fiche, p. ${lien.page}`) : null;
  const sig = signalements[q.cle];
  const btnSig = el("button", { class: "mini", onclick: (e) => {
    const t = prompt("Qu'est-ce qui ne va pas dans cette question ? (laisser vide pour retirer le signalement)", sig ? sig.commentaire : "");
    if (t === null) return;
    enregistrerSignal(q, t);
    e.target.textContent = signalements[q.cle] ? "⚑ Signalée" : "⚐ Signaler";
  } }, sig ? "⚑ Signalée" : "⚐ Signaler");

  if (enSession) return el("div", { class: `corr corr-session ${etat}` },
    corps,
    q.explication || q.imageExplication || q.svgExplication
      ? el("div", { class: "explication" }, el("strong", {}, "Explication"), html(q.explication), schema(q.imageExplication, q.svgExplication))
      : null,
    blocFiche);

  return el("article", { class: `carte corr ${vue ? "consultee" : etat}`, "data-erreur": aRevoir ? "1" : "0" },
    el("div", { class: "corr-entete" },
      el("span", {}, `Question ${i + 1} · `, html(q.chapitre), s.drapeaux[i] ? " · ⚑ à revoir" : ""),
      el("span", { class: "etiquette" }, etiquette)),
    el("div", { class: "enonce" }, html(q.enonce)),
    schema(q.image, q.svg, q.legende),
    corps,
    q.explication || q.imageExplication || q.svgExplication
      ? el("div", { class: "explication" }, el("strong", {}, "Explication"), html(q.explication), schema(q.imageExplication, q.svgExplication))
      : null,
    el("div", { class: "pied-corr" },
      el("span", { class: "discret" }, [infos.join(" · "), q.notions?.length ? `Notions : ${q.notions.join(", ")}` : ""].filter(Boolean).join(" · ")),
      el("span", { class: "actions-corr" }, blocFiche, btnSig)));
}
const fmt = (x) => (Math.round(x * 1e6) / 1e6).toLocaleString("fr-FR", { maximumSignificantDigits: 8 });

function appliquerFiltre() {
  const seul = $("filtre-erreurs").checked;
  for (const c of $("liste-correction").children) c.hidden = seul && c.dataset.erreur !== "1";
}

function refaire(seulementErreurs) {
  const s = session;
  const idx = s.questions.map((q, i) => i).filter((i) => !seulementErreurs || !compte(s, i) || s.drapeaux[i] || s.confiance?.[i] === "devine");
  if (!idx.length) return;
  const opts = { ...s.opts, nb: idx.length, examen: false, jour: false };
  demarrer(s.matiere, elementsDepuisSession(idx), opts);
}

/* ---------- statistiques ---------- */
let rateesCourantes = [];

function afficherStats() {
  afficherVue("stats");
  const sel = $("stats-matiere");
  const noms = nomsMatieres();
  sel.innerHTML = "";
  for (const n of noms) sel.append(el("option", { value: n }, n));
  if (!noms.length) {
    $("stats-tuiles").innerHTML = "<p class='discret'>Aucun QCM installé pour l’instant.</p>";
    for (const id of ["stats-chapitres", "stats-notions", "stats-ratees"]) $(id).innerHTML = "";
    $("carte-notions").hidden = true; $("btn-reviser-ratees").hidden = true;
    afficherHistorique(); return;
  }
  sel.value = matieres[matiereCourante] ? matiereCourante : noms[0];
  remplirStats(sel.value);
  afficherHistorique();
}

function agreger(elements) {
  const maintenant = Date.now();
  const a = { total: elements.length, vues: 0, n: 0, ok: 0, maitrisees: 0, dues: 0, chance: 0, consultees: 0 };
  for (const x of elements) {
    const p = progression[x.cle];
    if (!p) continue;
    a.vues++; a.n += p.n; a.ok += p.ok; a.chance += p.chance || 0; a.consultees += p.consultees || 0;
    if (p.boite >= BOITE_MAITRISE) a.maitrisees++;
    if (estDue(p, maintenant)) a.dues++;
  }
  return a;
}
const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
function barre(valeur, titre) {
  if (valeur == null) return el("span", { class: "discret" }, "—");
  return el("span", { class: "jauge", title: titre || "" },
    el("span", { class: "jauge-fond" }, el("span", { class: "jauge-val" + (valeur < 50 ? " faible" : ""), style: `width:${valeur}%` })),
    el("span", { class: "jauge-txt" }, `${valeur} %`));
}
function ligneStats(libelle, a) {
  return el("tr", {},
    el("td", {}, html(libelle)),
    el("td", { class: "num" }, `${a.vues} / ${a.total}`),
    el("td", {}, barre(pct(a.ok, a.n), `${a.ok} bonne(s) réponse(s) sur ${a.n} tentative(s)`)),
    el("td", { class: "num" }, `${a.maitrisees}`),
    el("td", { class: "num" }, a.dues ? String(a.dues) : "—"));
}
const enteteStats = (premier) => el("thead", {}, el("tr", {}, el("th", {}, premier), el("th", { class: "num" }, "Vues"), el("th", {}, "Réussite"), el("th", { class: "num" }, "Maîtrisées"), el("th", { class: "num" }, "À revoir")));

function remplirStats(nom) {
  const tout = questionsDe(nom);
  const g = agreger(tout);
  const tuiles = $("stats-tuiles"); tuiles.innerHTML = "";
  const tuile = (val, lib) => el("div", { class: "tuile" }, el("div", { class: "tuile-val" }, val), el("div", { class: "tuile-lib" }, lib));
  tuiles.append(
    tuile(`${g.vues} / ${g.total}`, "questions déjà vues"),
    tuile(pct(g.ok, g.n) == null ? "—" : `${pct(g.ok, g.n)} %`, "de bonnes réponses"),
    tuile(String(g.maitrisees), "questions maîtrisées"),
    tuile(String(g.dues), "à revoir aujourd'hui"),
    tuile(String(g.chance), "justes « par chance »"),
    tuile(String(g.consultees), "corrections consultées en cours de QCM"));

  // par QCM puis chapitre
  const t = $("stats-chapitres"); t.innerHTML = "";
  t.append(enteteStats("QCM / chapitre"));
  const tb = el("tbody");
  for (const qcm of matieres[nom].qcms) {
    const elts = tout.filter((x) => x.qcm === qcm);
    tb.append(ligneStats(`**${qcm.titre}**`, agreger(elts)));
    if (qcm.chapitres.length > 1) for (const ch of qcm.chapitres) {
      const tr = ligneStats(ch.titre, agreger(elts.filter((x) => x.ch === ch)));
      tr.classList.add("sous-ligne"); tb.append(tr);
    }
  }
  t.append(tb);

  // par notion (champ « notions » des questions, sinon titres des chapitres)
  const parNotion = new Map();
  for (const x of tout) for (const n of x.q.notions || []) { if (!parNotion.has(n)) parNotion.set(n, []); parNotion.get(n).push(x); }
  const tn = $("stats-notions"); tn.innerHTML = "";
  $("carte-notions").hidden = false;
  if (parNotion.size) {
    tn.append(enteteStats("Notion"));
    const tbn = el("tbody");
    const lignes = [...parNotion.entries()].map(([n, elts]) => ({ n, a: agreger(elts) }))
      .sort((a, b) => (pct(a.a.ok, a.a.n) ?? 101) - (pct(b.a.ok, b.a.n) ?? 101) || a.n.localeCompare(b.n, "fr"));
    for (const l of lignes) tbn.append(ligneStats(l.n, l.a));
    tn.append(tbn);
    $("notions-aide").textContent = "Triées de la moins réussie à la plus réussie.";
  } else {
    $("notions-aide").textContent = "Aucune question de ce cours n'a de champ « notions » (ex. \"notions\": [\"Bode\", \"Marge de phase\"]). Ajoute-le dans les fichiers QCM pour un suivi plus fin que par chapitre (voir FORMAT.md).";
  }

  // questions les plus ratées
  rateesCourantes = tout.filter((x) => progression[x.cle] && progression[x.cle].ok < progression[x.cle].n)
    .map((x) => ({ x, p: progression[x.cle], taux: progression[x.cle].ok / progression[x.cle].n }))
    .sort((a, b) => a.taux - b.taux || b.p.n - a.p.n).slice(0, 10);
  const ol = $("stats-ratees"); ol.innerHTML = "";
  if (!rateesCourantes.length) ol.append(el("li", { class: "discret" }, "Aucune question ratée pour l'instant."));
  for (const { x, p } of rateesCourantes) {
    ol.append(el("li", {},
      el("div", { class: "ratee-enonce" }, html(x.q.enonce.length > 220 ? x.q.enonce.slice(0, 220) + "…" : x.q.enonce)),
      el("div", { class: "discret" }, `${x.chapitre} — ${p.ok} / ${p.n} réussie(s)`)));
  }
  $("btn-reviser-ratees").hidden = !rateesCourantes.length;
  rendreMaths($("vue-stats"));
}

function afficherHistorique() {
  $("carte-historique").hidden = historique.length === 0;
  const tb = $("historique"); tb.innerHTML = "";
  const modes = { normal: "Libre", jour: "Du jour", examen: "Examen" };
  for (const h of historique.slice(-30).reverse()) {
    let score = `${h.score}/${h.total} (${Math.round((100 * h.score) / h.total)} %)`;
    if (h.points != null) score += ` · ${Math.max(0, (20 * h.points) / h.total).toFixed(1).replace(".", ",")}/20`;
    if (h.consultees) score += ` · 👁 ${h.consultees} correction${h.consultees > 1 ? "s" : ""} consultée${h.consultees > 1 ? "s" : ""}`;
    tb.append(el("tr", {},
      el("td", {}, new Date(h.date).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })),
      el("td", {}, h.matiere),
      el("td", {}, (h.qcms || h.chapitres || []).join(", ")),
      el("td", {}, (modes[h.mode] || "Libre") + (h.immediat ? " · corr. immédiate" : "")),
      el("td", {}, score)));
  }
}

/* ---------- thème ---------- */
const THEMES = ["auto", "clair", "sombre"];
const LIB_THEMES = { auto: "◐ Auto", clair: "☀ Clair", sombre: "☾ Sombre" };
function appliquerTheme(t) {
  document.documentElement.dataset.theme = t;
  $("btn-theme").textContent = LIB_THEMES[t];
  ecrire(CLE_THEME, t);
}

/* ---------- événements ---------- */
document.addEventListener("DOMContentLoaded", () => {
  appliquerTheme(lire(CLE_THEME, "auto"));
  // Toucher un schéma l'ouvre en grand (utile sur téléphone) ; toucher à nouveau ferme.
  document.addEventListener("click", (e) => {
    const img = e.target.closest?.(".schema img, img.schema-img");
    const ouvert = $("loupe");
    if (ouvert) { ouvert.remove(); return; }
    if (!img) return;
    const grand = el("img", { src: img.currentSrc || img.src, alt: img.alt || "schéma" });
    const loupe = el("div", { id: "loupe", class: "loupe", title: "Toucher pour fermer" }, grand);
    const w = img.naturalWidth || img.width;
    grand.style.width = Math.max(w * 1.5, Math.min(window.innerWidth - 24, w * 3)) + "px";
    document.body.append(loupe);
  });
  $("btn-biblio-maj").addEventListener("click", () => { biblioEtat = "Recherche…"; afficherBibliotheque(); chargerCatalogue(); });
  chargerCatalogue();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const avait = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // nouvelle version de l'application installée : on recharge (la session en cours est sauvegardée)
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait) location.reload(); });
  }
  $("btn-theme").addEventListener("click", () => appliquerTheme(THEMES[(THEMES.indexOf(document.documentElement.dataset.theme) + 1) % THEMES.length]));
  $("nav-accueil").addEventListener("click", () => afficherAccueil());
  $("nav-stats").addEventListener("click", () => afficherStats());
  $("nav-reglages").addEventListener("click", () => afficherReglages());
  $("retour-cours").addEventListener("click", (e) => { e.preventDefault(); afficherAccueil(); });
  $("btn-stats-cours").addEventListener("click", () => afficherStats());
  window.addEventListener("popstate", suivreAdresse);
  // données modifiées dans un autre onglet ou dans la page d'un cours à part (CIP, PQS, Langage C) : l'accueil relit la progression au retour
  window.addEventListener("pageshow", (e) => { if (e.persisted) { rafraichirVue(); synchroniser({ lire: true }); } });
  $("stats-matiere").addEventListener("change", (e) => remplirStats(e.target.value));
  $("btn-reviser-ratees").addEventListener("click", () => {
    if (!rateesCourantes.length) return;
    const opts = { ...lireOptions(), examen: false, jour: false, nb: rateesCourantes.length };
    demarrer($("stats-matiere").value, rateesCourantes.map((r) => r.x), opts, "Questions les plus ratées");
  });

  const zone = $("zone-depot");
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("survol"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("survol"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("survol"); lireFichiers([...e.dataTransfer.files]); });
  zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") $("input-fichiers").click(); });
  // Empêche le navigateur d'ouvrir un fichier lâché à côté de la zone.
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());
  $("input-fichiers").addEventListener("change", (e) => { lireFichiers([...e.target.files]); e.target.value = ""; });

  $("import-matiere").addEventListener("change", () => { majChoixMatiere(); if ($("import-matiere").value === NOUVELLE) $("import-nouvelle").focus(); });
  $("import-nouvelle").addEventListener("input", majChoixMatiere);
  $("import-nouvelle").addEventListener("keydown", (e) => { if (e.key === "Enter") validerImport(); });
  $("btn-importer").addEventListener("click", validerImport);
  $("btn-annuler-import").addEventListener("click", () => { attente = null; afficherImport(); });
  $("nb-questions").addEventListener("input", () => { nbModifie = true; if (!examDureeModifiee) $("exam-duree").value = Math.max(1, Math.round(+$("nb-questions").value * 1.5)); });
  $("exam-duree").addEventListener("input", () => { examDureeModifiee = true; });
  $("nb-nouvelles").addEventListener("input", majNbDispo);
  $("opt-examen").addEventListener("change", (e) => { $("options-examen").hidden = !e.target.checked; if (e.target.checked) $("opt-immediat").checked = false; });
  $("btn-tous").addEventListener("click", () => toutCocher(true));
  $("btn-aucun").addEventListener("click", () => toutCocher(false));
  $("btn-jour").addEventListener("click", demarrerJour);
  $("fiche-matiere").addEventListener("change", (e) => {
    const m = matieres[matiereCourante]; if (!m) return;
    const v = e.target.value.trim(); if (v) m.fiche = v; else delete m.fiche;
    ecrire(CLE_MATIERES, matieres); afficherCours();
  });
  $("btn-renommer-matiere").addEventListener("click", () => {
    const ancien = matiereCourante, nom = (prompt("Nouveau nom du cours :", ancien) || "").trim();
    if (!nom || nom === ancien) return;
    if (matieres[nom]) { matieres[nom].qcms.push(...matieres[ancien].qcms); } // fusion si le nom existe
    else matieres[nom] = { ...matieres[ancien], nom };
    delete matieres[ancien];
    // la progression et les signalements suivent la matière
    for (const obj of [progression, signalements]) for (const cle of Object.keys(obj)) {
      if (cle.startsWith(ancien + "::")) { const n = nom + cle.slice(ancien.length); obj[n] = obj[cle]; if (obj[n].cle) { obj[n].cle = n; obj[n].matiere = nom; } delete obj[cle]; }
    }
    ecrire(CLE_MATIERES, matieres); ecrire(CLE_PROGRES, progression); ecrire(CLE_SIGNAL, signalements); ouvrirMatiere(nom);
  });
  $("btn-supprimer-matiere").addEventListener("click", () => {
    if (!confirm(`Supprimer le cours « ${matiereCourante} » et tous ses QCM de ce navigateur ?`)) return;
    if (catalogue?.matieres?.some((m) => m.nom === matiereCourante) && !biblio.ignorees.includes(matiereCourante)) {
      biblio.ignorees.push(matiereCourante);
      for (const k of Object.keys(biblio.versions)) if (k.startsWith(matiereCourante + "::")) delete biblio.versions[k];
      ecrire(CLE_BIBLIO, biblio);
    }
    delete matieres[matiereCourante]; ecrire(CLE_MATIERES, matieres); matiereCourante = null; afficherAccueil();
  });
  $("btn-demarrer").addEventListener("click", demarrerDepuisConfig);
  $("btn-reprendre").addEventListener("click", afficherSession);
  $("btn-abandonner").addEventListener("click", () => { session = null; ecrire(CLE_SESSION, null); afficherAccueil(); });
  $("btn-effacer-historique").addEventListener("click", () => { if (confirm("Effacer tout l'historique des sessions ? (la progression de révision est conservée)")) { historique = []; syncMeta.histoEfface = Date.now(); ecrire(CLE_HISTO, historique); afficherHistorique(); } });
  $("btn-exporter-sauvegarde").addEventListener("click", exporterSauvegarde);

  // signalements
  $("btn-copier-signalements").addEventListener("click", async () => {
    const t = texteSignalements();
    try { await navigator.clipboard.writeText(t); $("msg-signalements").textContent = "Liste copiée : colle-la dans une conversation avec Claude pour faire corriger les questions."; }
    catch { telecharger(`cours-signalements-${dateFichier()}.txt`, t); $("msg-signalements").textContent = "Copie impossible ici : la liste a été téléchargée."; }
  });
  $("btn-exporter-signalements").addEventListener("click", () => telecharger(`cours-signalements-${dateFichier()}.json`, Object.values(signalements)));
  $("btn-effacer-signalements").addEventListener("click", () => { if (confirm("Effacer tous les signalements ?")) { Object.keys(signalements).forEach(syncSupprimeSignal); signalements = {}; ecrire(CLE_SIGNAL, signalements); afficherSignalements(); } });

  // session
  $("btn-prec").addEventListener("click", () => allerA(session.courante - 1));
  $("btn-suiv").addEventListener("click", () => allerA(session.courante + 1));
  $("btn-terminer").addEventListener("click", () => terminer(false));
  $("q-drapeau").addEventListener("change", (e) => {
    session.drapeaux[session.courante] = e.target.checked; ecrire(CLE_SESSION, session);
    $("palette").children[session.courante].classList.toggle("drapeau", e.target.checked);
  });
  $("q-num-input").addEventListener("input", (e) => {
    session.reponses[session.courante] = e.target.value; ecrire(CLE_SESSION, session); majPastille(session.courante);
  });
  $("q-num-input").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (session.opts?.immediat && !verrouillee(session, session.courante)) validerReponse(); else allerA(session.courante + 1);
  });
  $("q-confiance").addEventListener("click", (e) => {
    const c = e.target.dataset?.c; if (!c) return;
    session.confiance ||= session.questions.map(() => null);
    session.confiance[session.courante] = session.confiance[session.courante] === c ? null : c;
    ecrire(CLE_SESSION, session); majConfiance();
  });
  $("btn-voir-correction").addEventListener("click", voirCorrection);
  $("btn-valider").addEventListener("click", validerReponse);
  $("opt-immediat").addEventListener("change", (e) => { if (e.target.checked) { $("opt-examen").checked = false; $("options-examen").hidden = true; } });
  $("btn-signaler").addEventListener("click", () => {
    const z = $("zone-signal"); z.hidden = !z.hidden;
    if (!z.hidden) { $("signal-texte").value = signalements[session.questions[session.courante].cle]?.commentaire || ""; $("signal-texte").focus(); }
  });
  $("btn-signal-ok").addEventListener("click", () => {
    const q = session.questions[session.courante];
    enregistrerSignal(q, $("signal-texte").value);
    $("zone-signal").hidden = true;
    $("btn-signaler").textContent = signalements[q.cle] ? "⚑ Signalée (modifier)" : "⚐ Signaler un problème";
  });
  $("btn-signal-retirer").addEventListener("click", () => {
    enregistrerSignal(session.questions[session.courante], "");
    $("zone-signal").hidden = true; $("btn-signaler").textContent = "⚐ Signaler un problème";
  });

  // correction
  $("filtre-erreurs").addEventListener("change", appliquerFiltre);
  $("btn-refaire-erreurs").addEventListener("click", () => refaire(true));
  $("btn-refaire-tout").addEventListener("click", () => refaire(false));
  $("btn-accueil").addEventListener("click", () => (matieres[session?.matiere] ? ouvrirMatiere(session.matiere) : afficherAccueil()));
  $("btn-derniere-correction").addEventListener("click", afficherCorrection);
  $("lien-accueil").addEventListener("click", (e) => { e.preventDefault(); afficherAccueil(); });

  document.addEventListener("keydown", (e) => {
    if ($("vue-session").hidden || e.target.matches("input[type=number], input[type=text], select, textarea")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowRight") allerA(session.courante + 1);
    else if (e.key === "ArrowLeft") allerA(session.courante - 1);
    else if (e.key === "Enter" && session.opts?.immediat) {
      e.preventDefault(); // sinon « Entrée » activerait aussi le bouton qui a le focus
      if (!verrouillee(session, session.courante)) validerReponse(); else allerA(session.courante + 1);
    }
    else if (/^[1-9]$/.test(e.key)) {
      const q = session.questions[session.courante], k = +e.key - 1;
      if (q.type !== "numerique" && k < q.choix.length) basculer(k);
    }
  });

  // Une session d'examen dont le temps est écoulé pendant l'absence se termine à la reprise.
  if (session && !session.termine && session.finPrevue && Date.now() >= session.finPrevue) terminer(true, "temps");
  else suivreAdresse();
  initSync();
});

/* ---------- synchronisation entre appareils ----------
 * Tout reste enregistré dans le navigateur (l'application marche hors ligne) ; quand la synchronisation
 * est activée, une copie de la progression, de l'historique, des signalements, des réglages, des QCM
 * importés à la main et de la session en cours est gardée dans un document Firebase Firestore
 * (qcm-sync/<code>). Chaque appareil qui connaît le code lit ce document, le fusionne avec ses données
 * et renvoie le résultat : rien n'est perdu si les deux appareils ont travaillé hors ligne.
 * Fusion : progression → réponse la plus récente par question ; historique → union ;
 * signalements → le plus récent (suppressions mémorisées) ; réglages et session en cours → le plus récent.
 * Règles Firestore attendues : lecture/écriture d'un document qcm-sync/{code} si code.size() >= 16, pas de liste. */
const SYNC_PROJET = "qcm-sync"; // identifiant du projet Firebase (vide : synchronisation pas encore configurée)
const SYNC_CLE_API = ""; // facultatif
const CLE_SYNC = "qcm.sync.v1";
const CLES_SYNCHRONISEES = new Set([CLE_SESSION, CLE_HISTO, CLE_PROGRES, CLE_SIGNAL, CLE_REGLAGES, CLE_MATIERES]);
const SYNC_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var syncMeta; // { code, sale, updateTime, derniere, histoEfface, signalSupprimes, reglagesMaj, sessionMaj }
var syncEtat = { statut: "off", message: "" };
let syncRevision = 0; // compte les modifications, pour repérer celles faites pendant un envoi
let syncMinuteur = null, syncEnCours = null, syncRelancer = false;

syncMeta = Object.assign({ code: "", sale: false, updateTime: "", derniere: 0, histoEfface: 0, signalSupprimes: {}, reglagesMaj: 0, sessionMaj: 0 }, lire(CLE_SYNC, {}));
const ecrireMeta = () => { try { localStorage.setItem(CLE_SYNC, JSON.stringify(syncMeta)); } catch {} };
const syncActive = () => !!(SYNC_PROJET && syncMeta.code);

function syncModifie(cle) {
  if (!syncMeta || !CLES_SYNCHRONISEES.has(cle)) return;
  if (cle === CLE_SESSION) syncMeta.sessionMaj = Date.now();
  if (cle === CLE_REGLAGES) syncMeta.reglagesMaj = Date.now();
  syncMeta.sale = true; syncRevision++; ecrireMeta();
  if (syncActive()) { clearTimeout(syncMinuteur); syncMinuteur = setTimeout(() => synchroniser(), 1500); }
}
function syncSupprimeSignal(cle) { syncMeta.signalSupprimes[cle] = Date.now(); ecrireMeta(); }

/* État local à envoyer. Les matières de la bibliothèque ne sont pas envoyées (chaque appareil les installe lui-même). */
function etatLocal() {
  const importes = {};
  for (const [nom, m] of Object.entries(matieres)) {
    const qs = m.qcms.filter((q) => !q.biblio);
    if (qs.length) importes[nom] = { fiche: m.fiche, qcms: qs };
  }
  return {
    v: 1, progression, historique, signalements, reglages, session, importes,
    histoEfface: syncMeta.histoEfface, signalSupprimes: syncMeta.signalSupprimes,
    reglagesMaj: syncMeta.reglagesMaj, sessionMaj: syncMeta.sessionMaj,
  };
}

function fusionnerEtats(a, b) {
  const r = { v: 1 };
  r.progression = { ...a.progression };
  for (const [k, p] of Object.entries(b.progression || {})) {
    const q = r.progression[k];
    if (!q || (p.last || 0) > (q.last || 0) || ((p.last || 0) === (q.last || 0) && (p.n || 0) > (q.n || 0))) r.progression[k] = p;
  }
  r.histoEfface = Math.max(a.histoEfface || 0, b.histoEfface || 0);
  const vus = new Map();
  for (const h of [...(a.historique || []), ...(b.historique || [])]) if (h.date > r.histoEfface && !vus.has(h.date)) vus.set(h.date, h);
  r.historique = [...vus.values()].sort((x, y) => x.date - y.date);
  r.signalSupprimes = { ...a.signalSupprimes };
  for (const [k, d] of Object.entries(b.signalSupprimes || {})) r.signalSupprimes[k] = Math.max(d, r.signalSupprimes[k] || 0);
  r.signalements = {};
  for (const src of [a.signalements || {}, b.signalements || {}]) {
    for (const [k, s] of Object.entries(src)) {
      if ((r.signalSupprimes[k] || 0) >= s.date) continue;
      if (!r.signalements[k] || s.date > r.signalements[k].date) r.signalements[k] = s;
    }
  }
  // à égalité on garde b (le distant) : la fusion d'un état déjà synchronisé ne change alors rien
  const plusRecent = (cle, maj) => (!(cle in b) ? a : (b[maj] || 0) >= (a[maj] || 0) ? b : a);
  const rg = plusRecent("reglages", "reglagesMaj"); r.reglages = rg.reglages || a.reglages; r.reglagesMaj = rg.reglagesMaj || 0;
  const ss = plusRecent("session", "sessionMaj"); r.session = ss.session ?? null; r.sessionMaj = ss.sessionMaj || 0;
  r.importes = JSON.parse(JSON.stringify(a.importes || {}));
  for (const [nom, m] of Object.entries(b.importes || {})) {
    const c = (r.importes[nom] ||= { fiche: m.fiche, qcms: [] });
    for (const q of m.qcms) if (!c.qcms.some((x) => x.id === q.id)) c.qcms.push(q);
  }
  for (const m of Object.values(r.importes)) m.qcms.sort((x, y) => String(x.id).localeCompare(String(y.id)));
  return r;
}

/* JSON à clés triées, pour comparer deux états quel que soit l'ordre des clés. */
function jsonStable(v) {
  if (Array.isArray(v)) return "[" + v.map(jsonStable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + jsonStable(v[k])).join(",") + "}";
  return JSON.stringify(v ?? null);
}

/* Applique l'état fusionné à l'application ; renvoie true si quelque chose a changé ici. */
function appliquerEtat(r) {
  const avant = jsonStable(etatLocal());
  const ancienneSession = session;
  progression = r.progression; historique = r.historique; signalements = r.signalements;
  reglages = Object.assign(reglages, r.reglages || {}); session = r.session;
  syncMeta.histoEfface = r.histoEfface; syncMeta.signalSupprimes = r.signalSupprimes;
  syncMeta.reglagesMaj = r.reglagesMaj; syncMeta.sessionMaj = r.sessionMaj;
  for (const [nom, m] of Object.entries(r.importes || {})) {
    const c = (matieres[nom] ||= { nom, qcms: [] });
    if (m.fiche && !c.fiche) c.fiche = m.fiche;
    for (const q of m.qcms) if (!c.qcms.some((x) => x.id === q.id)) c.qcms.push(q);
  }
  const change = jsonStable(etatLocal()) !== avant;
  if (!change) return false;
  const brut = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch {} };
  brut(CLE_PROGRES, progression); brut(CLE_HISTO, historique); brut(CLE_SIGNAL, signalements);
  brut(CLE_REGLAGES, reglages); brut(CLE_SESSION, session); brut(CLE_MATIERES, matieres);
  rafraichirApresSync(ancienneSession);
  return true;
}

function rafraichirApresSync(ancienne) {
  const vue = vueCourante();
  if (vue === "session") {
    if (session && !session.termine && ancienne && session.debut === ancienne.debut) { demarrerChrono(); afficherQuestion(); }
    else if (session && session.termine && ancienne && session.debut === ancienne.debut) afficherCorrection();
    else afficherAccueil();
  } else rafraichirVue();
}

/* --- Firestore (API REST, sans bibliothèque) --- */
function urlDoc(params = "") {
  const base = `https://firestore.googleapis.com/v1/projects/${SYNC_PROJET}/databases/(default)/documents/qcm-sync/${syncMeta.code}`;
  const q = [params, SYNC_CLE_API ? "key=" + SYNC_CLE_API : ""].filter(Boolean).join("&");
  return q ? base + "?" + q : base;
}
async function lireDistant() {
  const r = await fetch(urlDoc(), { cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(await messageErreur(r));
  const d = await r.json();
  return { etat: JSON.parse(d.fields?.donnees?.stringValue || "{}"), updateTime: d.updateTime };
}
async function ecrireDistant(etat, updateTime, keepalive) {
  const corps = JSON.stringify({ fields: { donnees: { stringValue: JSON.stringify(etat) }, maj: { integerValue: String(Date.now()) } } });
  if (corps.length > 1000000) throw new Error("données trop volumineuses (plus de 1 Mo)");
  const cond = updateTime ? "currentDocument.updateTime=" + encodeURIComponent(updateTime) : "currentDocument.exists=false";
  const r = await fetch(urlDoc(cond), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: corps, keepalive: keepalive && corps.length < 60000 });
  if (r.status === 404 && updateTime) return null; // document disparu : on relit
  if (r.status === 400 || r.status === 409 || r.status === 412) { const t = await r.text(); if (/FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND|precondition/i.test(t)) return null; throw new Error(t.slice(0, 200)); }
  if (!r.ok) throw new Error(await messageErreur(r));
  return (await r.json()).updateTime;
}
async function messageErreur(r) {
  let t = ""; try { t = (await r.json()).error?.message || ""; } catch {}
  if (r.status === 403) return "accès refusé par Firebase (règles de sécurité ?)" + (t ? " : " + t : "");
  return `erreur ${r.status}${t ? " : " + t : ""}`;
}

/* Une passe : envoi direct si rien n'a changé à distance, sinon lecture + fusion + envoi. */
function synchroniser(opts = {}) {
  if (!syncActive()) return Promise.resolve();
  if (syncEnCours) { syncRelancer = true; return syncEnCours; }
  clearTimeout(syncMinuteur);
  syncEnCours = (async () => {
    if (!navigator.onLine) { majSyncEtat("horsligne"); return; }
    majSyncEtat("encours");
    let reussi = false;
    try {
      for (let essai = 0; essai < 4; essai++) {
        if (syncMeta.sale && syncMeta.updateTime && !opts.lire) {
          const revision = syncRevision, t = await ecrireDistant(etatLocal(), syncMeta.updateTime, opts.keepalive);
          if (t) { syncMeta.updateTime = t; syncMeta.sale = syncRevision !== revision; reussi = true; break; }
        }
        opts.lire = false;
        const d = await lireDistant();
        if (d && d.updateTime === syncMeta.updateTime && !syncMeta.sale) { reussi = true; break; }
        const local = etatLocal();
        const fusion = d ? fusionnerEtats(local, d.etat) : local;
        appliquerEtat(fusion);
        syncMeta.updateTime = d ? d.updateTime : "";
        if (d && jsonStable(fusion) === jsonStable(fusionnerEtats(d.etat, {}))) { syncMeta.sale = false; reussi = true; break; }
        const revision = syncRevision, t = await ecrireDistant(etatLocal(), d ? d.updateTime : "", opts.keepalive);
        if (t) { syncMeta.updateTime = t; syncMeta.sale = syncRevision !== revision; reussi = true; break; }
        // quelqu'un a écrit entre-temps : on recommence
      }
      syncMeta.derniere = Date.now(); ecrireMeta();
      majSyncEtat(reussi ? "ok" : "erreur", !reussi ? "conflit répété, nouvel essai bientôt" : "");
    } catch (e) {
      ecrireMeta();
      majSyncEtat(navigator.onLine ? "erreur" : "horsligne", e.message);
    }
  })().finally(() => {
    syncEnCours = null;
    if (syncRelancer) { syncRelancer = false; synchroniser(); }
  });
  return syncEnCours;
}

/* --- interface --- */
function majSyncEtat(statut, message = "") {
  syncEtat = { statut, message };
  const ind = $("sync-indicateur");
  if (ind) {
    ind.hidden = !syncActive();
    ind.dataset.etat = statut;
    ind.textContent = { ok: "☁︎ ✓", encours: "☁︎ …", horsligne: "☁︎ ✕", erreur: "☁︎ !" }[statut] || "☁︎";
    ind.title = { ok: "Synchronisé", encours: "Synchronisation…", horsligne: "Hors ligne : synchronisation au retour du réseau", erreur: "Erreur de synchronisation : " + message }[statut] || "";
  }
  afficherSync();
}
const formaterCode = (c) => c.match(/.{1,4}/g).join("-");
const normaliserCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/I/g, "1");
function nouveauCode() {
  const t = crypto.getRandomValues(new Uint8Array(16));
  return [...t].map((x) => SYNC_ALPHABET[x % 32]).join("");
}

function afficherSync() {
  const zone = $("sync-zone");
  if (!zone) return;
  zone.innerHTML = "";
  if (!SYNC_PROJET) { zone.append(el("p", { class: "discret" }, "La synchronisation n'est pas encore configurée.")); return; }
  if (!syncMeta.code) {
    const champ = el("input", { type: "text", id: "sync-code-saisi", placeholder: "XXXX-XXXX-XXXX-XXXX", autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
    zone.append(
      el("p", { class: "discret" }, "Ta progression dans tous les cours, CIP, PQS et Langage C compris, et le QCM en cours se synchronisent tout seuls entre tes appareils (ordinateur, iPhone…). Tout continue de marcher hors ligne : la synchronisation se fait au retour du réseau."),
      el("p", {}, el("strong", {}, "Premier appareil : ")),
      el("div", { class: "boutons" }, el("button", { onclick: () => activerSync(nouveauCode(), true) }, "Créer mon code de synchronisation")),
      el("p", {}, el("strong", {}, "Autres appareils : "), "entre le code affiché sur le premier appareil."),
      el("div", { class: "boutons sync-saisie" }, champ,
        el("button", { onclick: () => {
          const c = normaliserCode(champ.value);
          if (c.length !== 16) { alert("Le code doit contenir 16 caractères (par exemple ABCD-EFGH-JKLM-NPQR)."); return; }
          activerSync(c, false);
        } }, "Utiliser ce code")));
    return;
  }
  const libelles = {
    ok: `✓ Synchronisé${syncMeta.derniere ? " (" + new Date(syncMeta.derniere).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + ")" : ""}`,
    encours: "Synchronisation…", horsligne: "Hors ligne : les changements seront envoyés au retour du réseau.",
    erreur: "⚠ Erreur : " + syncEtat.message, off: "",
  };
  const code = formaterCode(syncMeta.code);
  zone.append(
    el("p", { class: "sync-statut " + syncEtat.statut }, libelles[syncEtat.statut] || ""),
    el("p", {}, "Code de cet appareil : ", el("code", { class: "sync-code" }, code)),
    el("p", { class: "discret" }, "Entre ce code sur tes autres appareils (Réglages › Synchronisation). Garde-le pour toi : il donne accès à ta progression."),
    el("div", { class: "boutons" },
      el("button", { class: "mini", onclick: async (e) => { try { await navigator.clipboard.writeText(code); e.target.textContent = "Copié ✓"; } catch { prompt("Code de synchronisation :", code); } } }, "Copier le code"),
      el("button", { class: "mini", onclick: () => synchroniser({ lire: true }) }, "Synchroniser maintenant"),
      el("button", { class: "mini", onclick: () => {
        if (!confirm("Arrêter la synchronisation sur cet appareil ? Tes données restent sur cet appareil et sur les autres.")) return;
        syncMeta.code = ""; syncMeta.updateTime = ""; ecrireMeta(); majSyncEtat("off");
      } }, "Déconnecter cet appareil")));
}

async function activerSync(code, nouveau) {
  syncMeta.code = code; syncMeta.updateTime = ""; syncMeta.sale = true; ecrireMeta();
  majSyncEtat("encours");
  try {
    const d = await lireDistant();
    if (!nouveau && !d && !confirm("Aucune donnée n'existe encore pour ce code. Vérifie qu'il est bien recopié.\nL'utiliser quand même (cet appareil devient le premier) ?")) {
      syncMeta.code = ""; ecrireMeta(); majSyncEtat("off"); return;
    }
  } catch (e) { /* hors ligne : on essaiera plus tard */ }
  await synchroniser({ lire: true });
}

function initSync() {
  const nav = document.querySelector(".nav-principale");
  if (nav && !$("sync-indicateur")) {
    nav.prepend(el("button", { id: "sync-indicateur", class: "onglet sync-indicateur", hidden: true, onclick: () => afficherReglages() }, "☁︎"));
  }
  majSyncEtat(syncActive() ? (navigator.onLine ? "encours" : "horsligne") : "off");
  synchroniser({ lire: true });
  // Reprise quand l'application revient au premier plan, quand le réseau revient, et toutes les 20 s.
  const auPremierPlan = () => { if (document.visibilityState === "visible") synchroniser({ lire: true }); };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (syncMeta.sale) synchroniser({ keepalive: true }); }
    else auPremierPlan();
  });
  window.addEventListener("focus", auPremierPlan);
  window.addEventListener("online", () => synchroniser({ lire: true }));
  window.addEventListener("offline", () => majSyncEtat("horsligne"));
  setInterval(() => { if (document.visibilityState === "visible" && syncActive()) synchroniser({ lire: true }); }, 20000);
}
