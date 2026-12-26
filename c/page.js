/* Cours « Langage C » : leçon, défis et correction.
 * La même page sert à deux endroits :
 * - en ligne, elle affiche les énoncés et garde la progression (synchronisée avec le code de l'app Cours) ;
 * - servie par atelier.py sur l'ordinateur de l'élève, elle affiche en plus la correction à chaque enregistrement.
 * Vues : #/ (leçon, avec ses ancres), #/defi/<id>, #/zed, #/relier/<données> (retour de l'atelier vers le site). */
"use strict";
(async () => {
const SITE = "https://lotigiem.github.io/cours/c/";
const ATELIER = "http://localhost:8642/c/";
const LOCAL = /^(localhost|127\.)/.test(location.hostname);
const $ = (id) => document.getElementById(id);
const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage refusé : la page marche sans */ } };
const el = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "html") e.innerHTML = v; // seulement pour les textes de cours.json
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...enfants.flat().filter((x) => x != null && x !== false));
  return e;
};

const cours = JSON.parse((await (await fetch("cours.json")).text()).replaceAll("'", "’"));
const defi = (id) => cours.defis.find((d) => d.id === id);

/* ---------- progression ---------- */
// i : attendu par l'accueil de l'app Cours (rien à revoir ici) ; f : { id: { ok, m } }, m étant la date du changement
let S = { v: 1, i: {}, f: {}, ...lire("c-revision", {}) };
const reussi = (id) => !!S.f[id]?.ok;
function garder() {
  ecrire("c-revision", S);
  ecrire("c-progres", Math.round(100 * cours.defis.filter((d) => reussi(d.id)).length / cours.defis.length));
}
function noter(id, ok) {
  if (reussi(id) === ok) return;
  S.f[id] = { ok: ok ? 1 : 0, m: Date.now() };
  garder();
  synchroniser();
}
/** Ajoute à la progression d'ici celle d'ailleurs : pour chaque défi, le changement le plus récent gagne. */
function fusionner(f) {
  for (const { id } of cours.defis) if (f?.[id]?.m > (S.f[id]?.m || 0)) S.f[id] = { ok: f[id].ok ? 1 : 0, m: f[id].m };
  garder();
}

/* ---------- synchronisation ----------
 * Même principe que CIP et PQS : avec le code des Réglages de l'app Cours, la progression est aussi gardée dans le document
 * Firestore qcm-sync/<code>-C. On le lit, on fusionne, et on le réécrit seulement si personne ne l'a modifié entre-temps. */
let syncEnCours = false;
async function synchroniser() {
  const code = lire("qcm.sync.v1", {}).code;
  if (LOCAL || !code || syncEnCours) return;
  syncEnCours = true;
  const doc = `https://firestore.googleapis.com/v1/projects/qcm-sync/databases/(default)/documents/qcm-sync/${code}-C`;
  try {
    for (let essai = 0; essai < 4; essai++) {
      const r = await fetch(doc, { cache: "no-store" });
      if (!r.ok && r.status !== 404) break;
      const d = r.ok ? await r.json() : null;
      const f = JSON.parse(d?.fields?.donnees?.stringValue || "{}").f || {};
      fusionner(f);
      if (cours.defis.every(({ id }) => f[id]?.m === S.f[id]?.m)) break;
      const condition = d ? "updateTime=" + encodeURIComponent(d.updateTime) : "exists=false";
      const envoi = await fetch(`${doc}?currentDocument.${condition}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { donnees: { stringValue: JSON.stringify(S) }, maj: { integerValue: String(Date.now()) } } }),
      });
      if (envoi.ok) break;
    }
  } catch { /* hors ligne : ce sera au prochain passage */ }
  syncEnCours = false;
  rafraichir();
}

/* ---------- lien avec Zed ---------- */
let etat = null;    // dernier état reçu de l'atelier
let relie = false;  // l'atelier répond en ce moment
const dossier = () => etat?.dossier || (LOCAL ? "" : lire("c-dossier", ""));
const lienZed = (chemin, l = 0, c = 0) => "zed://file" + encodeURI(chemin) + (l ? `:${l}` + (c ? `:${c}` : "") : "");
const fichier = (d) => `${dossier()}/defis/${d.fichier}`;

/* L'atelier renvoie vers le site en ligne avec le chemin du dossier et les défis réussis. Tout est après le # de l'adresse :
 * rien n'est envoyé au serveur, le navigateur garde ces données pour lui. */
function relier(donnees) {
  try {
    const { d, f } = JSON.parse(decodeURIComponent(donnees));
    if (/^\/[^\0-\x1f]*$/.test(d)) ecrire("c-dossier", d);
    fusionner(f);
  } catch { /* adresse abîmée */ }
  location.replace("../cours.html");
}

/* ---------- correction ---------- */
const VERDICTS = { ok: "Réussi", faux: "Pas encore", compile: "Ne compile pas", plante: "S’arrête avant la fin", encours: "Test en cours…" };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function message(d, m) {
  return el("div", { class: "message" },
    m.ligne > 0 && el("p", { class: "lieu" }, el("a", { href: lienZed(fichier(d), m.ligne, m.colonne), title: "Ouvrir cette ligne dans Zed" }, `Ligne ${m.ligne}`), el("code", {}, m.source)),
    m.aide && el("p", {}, m.aide),
    m.texte && el("p", { class: "anglais code", lang: "en" }, m.texte));
}

function correction(d) {
  const r = etat.defis[d.id];
  if (r.etat === "absent") return [el("p", {}, "Le fichier de ce défi a disparu. Relance l’atelier : il le recréera.")];
  if (r.etat === "vide") return [el("p", {}, "Écris ton programme dans ce fichier, puis enregistre avec ", el("kbd", {}, "⌘S"), ". La correction apparaîtra ici.")];
  const graves = r.messages.filter((m) => m.genre !== "avertissement"), avis = r.messages.filter((m) => m.genre === "avertissement");
  const [premier, ...autres] = [...graves, ...avis];
  return [
    el("div", { class: "verdict" },
      el("strong", { class: { ok: "reussi", encours: "gris" }[r.etat] || "rate" }, VERDICTS[r.etat]),
      r.etat !== "encours" && el("span", { class: "gris" }, `Testé à ${new Date(r.quand).toLocaleTimeString("fr-FR")}`)),
    r.verifs.length > 0 && el("ul", { class: "points" }, r.verifs.map((v) => el("li", { class: v.ok ? "" : "non" },
      el("p", {}, v.texte, "."),
      v.attendu && el("p", {}, "Attendu : ", v.attendu, "."),
      v.obtenu && el("p", {}, "Obtenu : ", v.obtenu, "."),
      v.aide && el("p", {}, v.aide)))),
    premier && message(d, premier),
    autres.length > 0 && el("details", {}, el("summary", {}, pluriel(autres.length, "autre") + (autres.length > 1 ? " messages" : " message") + " du compilateur"), autres.map((m) => message(d, m))),
    (r.image || d.image) && r.etat !== "compile" && el("div", { class: "images" },
      r.image && el("figure", {}, el("figcaption", {}, "Ton image"), el("img", { src: `/api/image/${d.id}.png?${r.image}`, alt: "L’image écrite par ton programme" })),
      d.image && el("figure", {}, el("figcaption", {}, "À obtenir"), el("img", { src: d.image, alt: "L’image à obtenir" }))),
    r.sortie.trim() && [el("h3", {}, "Ton programme affiche"), el("pre", { tabindex: 0 }, r.sortie.trimEnd())],
  ];
}

/* ---------- vues ---------- */
let affiche = "";  // ce qui est déjà à l'écran dans la correction, pour ne pas la redessiner sans raison
let minuterie = 0;

function zone(d) {
  const choix = el("label", {}, el("input", { type: "checkbox", checked: reussi(d.id), onchange: (e) => { noter(d.id, e.target.checked); rafraichir(); } }), "Réussi");
  if (!LOCAL) return [
    el("div", { class: "actions" },
      dossier() ? [el("a", { class: "bouton zed", href: lienZed(fichier(d)) }, "Ouvrir dans Zed"), el("a", { class: "zed", href: `${ATELIER}#/defi/${d.id}` }, "Voir la correction")]
        : el("a", { class: "bouton zed", href: "#/zed" }, "Relier Zed"), choix),
    !dossier() && el("p", { class: "gris zed" }, "Une fois Zed relié, ce bouton ouvre le fichier du défi, et la correction s’affiche ici à chaque enregistrement."),
    d.image && el("figure", {}, el("img", { src: d.image, width: 640, height: 360, alt: "Une sphère colorée de turquoise, de bleu et de rose, devant un ciel clair" }), el("figcaption", {}, "Image à obtenir."))];
  const suivant = cours.defis[cours.defis.indexOf(d) + 1];
  return [
    etat && el("div", { class: "actions" }, el("a", { class: "bouton", href: lienZed(fichier(d)) }, "Ouvrir dans Zed"), el("code", {}, `defis/${d.fichier}`)),
    !relie && el("p", { class: "rate" }, "L’atelier est arrêté. Relance la tâche « Atelier : démarrer » dans Zed : cette page se reconnectera seule."),
    etat?.alerte && el("p", { class: "gris" }, etat.alerte),
    etat && el("section", { class: "correction" }, correction(d)),
    etat?.defis[d.id].etat === "ok" && suivant && el("p", { class: "actions" }, el("a", { class: "bouton", href: `#/defi/${suivant.id}` }, `Défi suivant : ${suivant.titre}`))];
}

function vueDefi(d) {
  const i = cours.defis.indexOf(d), voisin = (x, t) => x ? el("a", { href: `#/defi/${x.id}` }, t(x)) : el("span");
  const relire = d.lecon.flatMap((id, k) => [k ? ", " : "", el("a", { href: "#" + id }, document.querySelector(`#${id} h2`).textContent)]);
  $("defi").replaceChildren(
    el("header", {}, el("h1", {}, `Défi ${d.numero}. ${d.titre}`)),
    el("div", { class: "resume" }, el("p", { html: d.texte }), el("p", { html: `<strong>Réussi quand</strong> ${d.reussi}` }), el("p", {}, "À relire : ", relire, ".")),
    el("div", { id: "zone", "aria-live": "polite" }),
    el("nav", { class: "suite", "aria-label": "Autres défis" }, voisin(cours.defis[i - 1], (x) => `‹ ${x.titre}`), voisin(cours.defis[i + 1], (x) => `${x.titre} ›`)));
  affiche = "";
}

function sommaire() {
  $("liste").replaceChildren(...cours.defis.map((d) => {
    const enCours = !["vide", "absent", undefined].includes(etat?.defis[d.id].etat);
    return el("li", {}, el("a", { href: `#/defi/${d.id}`, "data-numero": d.numero }, el("span", {}, d.titre),
      reussi(d.id) ? el("span", { class: "statut reussi" }, "réussi") : el("span", { class: "statut gris" }, enCours ? "en cours" : "à faire")));
  }));
}

function vueZed() {
  const d = dossier();
  $("lien-etat").replaceChildren(...(!d ? [] : LOCAL
    ? [el("strong", {}, "Relié."), ` L’atelier surveille le dossier `, el("code", {}, d), ". ", el("a", { href: lienZed(d) }, "Ouvrir ce dossier dans Zed"), "."]
    : [el("strong", {}, "Relié."), ` Les boutons « Ouvrir dans Zed » mènent au dossier `, el("code", {}, d), ". ", el("a", { href: ATELIER }, "Ouvrir la page de l’atelier"), ", s’il est démarré, ou ",
      el("a", { href: "#/zed", onclick: () => { localStorage.removeItem("c-dossier"); vueZed(); } }, "oublier ce dossier"), "."]));
}

/** Met à jour ce qui dépend de l'atelier ou de la progression, sans changer de vue. */
function rafraichir() {
  const [, vue, id] = location.hash.split("/"), d = vue === "defi" && defi(id);
  sommaire();
  vueZed();
  if (LOCAL && etat) $("retour").href = SITE + "#/relier/" + encodeURIComponent(JSON.stringify({ d: etat.dossier, f: S.f }));
  if (!d) return;
  const r = etat?.defis[d.id];
  const neuf = JSON.stringify([d.id, relie, r, etat?.alerte, dossier(), reussi(d.id)]);
  if (neuf === affiche || !$("zone")) return;
  affiche = neuf;
  $("zone").replaceChildren(...zone(d).flat().filter(Boolean));
  document.title = (VERDICTS[r?.etat] && r.etat !== "encours" ? `${VERDICTS[r.etat]} · ` : "") + `Défi ${d.numero}, ${d.titre}`;
}

let vueCourante = "";
function suivre() {
  const [, vue, id] = location.hash.split("/"), d = vue === "defi" && defi(id);
  if (vue === "relier" && !LOCAL) return relier(id);
  const nom = d ? "defi" : vue === "zed" ? "zed" : "lecon";
  for (const v of ["lecon", "defi", "zed"]) $(v).hidden = v !== nom;
  const ancre = nom === "lecon" && !vue && location.hash.length > 1 && $(location.hash.slice(1));
  const rubrique = { defi: "#defis", zed: "#/zed" }[nom] || (["#defis", "#memo"].includes(location.hash) ? location.hash : "#/");
  for (const a of document.querySelectorAll("body > nav a")) a.toggleAttribute("aria-current", a.getAttribute("href") === rubrique);
  document.title = nom === "zed" ? "Relier Zed à la page" : "Langage C";
  $("annonce").hidden = true;
  if (d) vueDefi(d);
  rafraichir();
  if (ancre) ancre.scrollIntoView(); else if (vueCourante !== location.hash) scrollTo(0, 0);
  vueCourante = location.hash;
}

/* ---------- atelier : un message à chaque changement ---------- */
function recevoir(neuf) {
  for (const r of Object.values(neuf.defis)) for (const x of [...r.verifs || [], ...r.messages || []])
    for (const k of ["texte", "obtenu", "aide"]) if (x[k] && !(k === "texte" && x.genre)) x[k] = x[k].replaceAll("'", "’"); // sauf l'anglais du compilateur
  neuf.alerte = neuf.alerte?.replaceAll("'", "’");
  const avant = etat, id = neuf.dernier, r = neuf.defis[id];
  etat = neuf;
  relie = true;
  for (const d of cours.defis) if (etat.defis[d.id].etat === "ok") noter(d.id, true);
  clearTimeout(minuterie);
  // le test dure souvent moins d'une demi-seconde : on n'affiche « Test en cours » que s'il se prolonge
  if (r?.etat === "encours") { minuterie = setTimeout(rafraichir, 500); return; }
  if (avant && r && r.quand !== avant.defis[id]?.quand) { // un défi vient d'être enregistré et testé
    if (location.hash.startsWith("#/defi/")) {
      if (location.hash !== `#/defi/${id}`) { history.replaceState(null, "", `#/defi/${id}`); suivre(); }
    } else if (r.etat !== "vide") {
      const d = defi(id);
      $("annonce").replaceChildren(`Défi ${d.numero}, ${d.titre} : ${VERDICTS[r.etat].toLowerCase()}. `, el("a", { href: `#/defi/${id}` }, "Voir la correction"));
      $("annonce").hidden = false;
    }
  }
  rafraichir();
}
function ecouter() {
  const flux = new EventSource("/api/flux");
  flux.onmessage = (m) => recevoir(JSON.parse(m.data));
  flux.onerror = () => {
    relie = false;
    rafraichir();
    if (flux.readyState === 2) setTimeout(ecouter, 3000); // sinon le navigateur réessaie de lui-même
  };
}

/* ---------- démarrage ---------- */
const MOTS = /(\/\*.*?\*\/)|("(?:\\.|[^"\\])*")|(#include\b|\b(?:int|double|void|const|return|if|else|for|while|break|continue|struct|typedef|sizeof)\b)/g;
for (const c of document.querySelectorAll("pre.c code")) c.innerHTML = c.innerHTML.replace(MOTS, (t, commentaire, texte, mot) => commentaire ? `<i>${t}</i>` : mot ? `<b>${t}</b>` : t);

garder();
addEventListener("hashchange", suivre);
suivre();
if (LOCAL) ecouter();
else {
  synchroniser();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) synchroniser(); });
  addEventListener("online", synchroniser);
  if ("serviceWorker" in navigator) {
    const avait = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("../sw.js").catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait) location.reload(); });
  }
}
})();
