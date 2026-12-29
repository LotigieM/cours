/* Compteur partagé entre deux personnes.
 * Rien de privé n'est dans ce fichier (le dépôt est public) : le lien complet est …/b/#prenom.prenom.CODE.
 * Qui a ce lien peut lire et modifier le compteur ; sans lui, la page n'affiche rien.
 *
 * Données : document Firestore qcm-sync/<CODE>-B (même projet et mêmes règles que la synchronisation des cours),
 * champ « b » = { p0b_xxx: date, p1s_xxx: date… }, une entrée par verre (personne 0 ou 1, puis b, s, c, ou d pour une demi-bière). On n'écrit que les entrées modifiées :
 * deux ajouts simultanés ne s'écrasent pas, et un envoi répété après une coupure ne compte pas double. */
"use strict";
(() => {
const page = document.getElementById("page"), annonce = document.getElementById("annonce");
const el = (tag, attrs = {}, ...enfants) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k.startsWith("on") ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v);
  e.append(...enfants);
  return e;
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {});
addEventListener("hashchange", () => location.reload());

const lienLu = (texte) => {
  let t = texte; try { t = decodeURIComponent(texte); } catch { /* lien abîmé */ }
  const m = t.match(/([^#./\s]{1,20})\.([^#./\s]{1,20})\.([A-Z0-9]{16,40})\s*$/);
  return m && { noms: [m[1], m[2]], code: m[3] };
};
const acces = lienLu(location.hash);
if (!acces) {
  const champ = el("input", { type: "text", "aria-label": "Lien complet", placeholder: "Lien complet", autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const aide = el("p", {}, "Colle le lien complet pour ouvrir cette page.");
  page.classList.add("accueil");
  page.append(aide, el("form", { onsubmit: (e) => {
    e.preventDefault();
    const a = lienLu(champ.value);
    if (a) location.hash = [...a.noms, a.code].map(encodeURIComponent).join(".");
    else aide.textContent = "Ce lien est incomplet. Copie-le en entier, jusqu’au dernier caractère.";
  } }, champ, el("button", { class: "ouvrir" }, "Ouvrir")));
  return;
}
const { noms, code } = acces;

const VERRES = {
  b: { un: "Une bière", nom: "bière", titre: "Bières", bas: 92, haut: 24,
    contour: "M14 12H62L58 96H18Z", plus: '<path class="trait" d="M61 30h10q8 0 8 8v26q0 8-8 8H59"/>', mousse: true },
  s: { un: "Un shot", nom: "shot", titre: "Shots", bas: 88, haut: 38,
    contour: "M20 30H64L57 96H27Z", plus: '<path class="trait" d="M27 88H57"/>' },
  c: { un: "Un cocktail", nom: "cocktail", titre: "Cocktails", bas: 62, haut: 22,
    contour: "M6 16H78L42 62Z", plus: '<path class="trait" d="M42 62V96M24 96H60M50 34L66 2"/><circle class="olive" cx="52" cy="29" r="6.5"/>' },
};
// ce qu'on peut ajouter : la demi-bière (d) compte pour 0,5 dans les bières
const AJOUTS = { ...VERRES, d: { un: "Une demi-bière", nom: "demi-bière" } };
const bande = (sorte) => (sorte === "d" ? "b" : sorte);
const somme = (liste) => liste.reduce((n, x) => n + (x.sorte === "d" ? .5 : 1), 0);
const enTexte = (n) => (n % 1 ? `${Math.floor(n) || ""}½` : String(n));
function ecrireNombre(e, n) {
  e.replaceChildren(...(n % 1 ? [Math.floor(n) ? String(Math.floor(n)) : "", el("small", {}, "½")] : [String(n)]));
}

/* ---------- données ---------- */
const CLE = "compteur." + code;
let serveur = {}, attente = {}; // attente : { id: date à ajouter, ou null à retirer }
function relire() {
  try { const d = JSON.parse(localStorage.getItem(CLE)); if (d) { serveur = d.serveur || {}; attente = d.attente || {}; } } catch { /* rien de gardé */ }
}
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify({ serveur, attente })); } catch { /* stockage refusé */ } };
const verres = () => Object.entries({ ...serveur, ...attente }).filter(([, t]) => t)
  .map(([id, t]) => ({ id, t, qui: +id[1], sorte: id[2] })).sort((a, b) => b.t - a.t);

function ajouter(qui, sorte) {
  const t = Date.now(), alea = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(36).padStart(2, "0")).join("");
  const id = `p${qui}${sorte}_${t.toString(36)}${alea}`;
  attente[id] = t;
  garder(); afficher(); synchroniser();
  dire(`${AJOUTS[sorte].un} de plus pour ${noms[qui]}`, id);
}
function retirer(id) {
  attente[id] = null; // même si l'ajout semble encore en attente : il est peut-être déjà arrivé
  garder(); afficher(); synchroniser(); dire("C’est retiré");
}

/* ---------- synchronisation ---------- */
const DOC = `https://firestore.googleapis.com/v1/projects/qcm-sync/databases/(default)/documents/qcm-sync/${code}-B`;
let etat = "", enCours = false, relancer = false;
async function synchroniser() {
  if (enCours) { relancer = true; return; }
  enCours = true;
  try {
    const envoi = Object.entries(attente).slice(0, 40);
    let r;
    if (envoi.length) {
      const fields = Object.fromEntries(envoi.filter(([, t]) => t).map(([id, t]) => [id, { integerValue: String(t) }]));
      r = await fetch(`${DOC}?${envoi.map(([id]) => "updateMask.fieldPaths=b." + id).join("&")}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ fields: { b: { mapValue: { fields } } } }),
      });
    } else r = await fetch(DOC, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!r.ok && !(r.status === 404 && !envoi.length)) throw new Error("réponse " + r.status);
    const recu = r.ok ? (await r.json()).fields?.b?.mapValue?.fields || {} : {};
    const avant = JSON.stringify(verres());
    serveur = {};
    for (const [id, v] of Object.entries(recu)) if (/^p[01][bscd]_\w+$/.test(id) && +v.integerValue > 0) serveur[id] = +v.integerValue;
    for (const [id, t] of envoi) if (attente[id] === t) delete attente[id];
    garder();
    etat = "Synchronisé";
    if (Object.keys(attente).length) relancer = true;
    if (JSON.stringify(verres()) !== avant) afficher();
  } catch {
    const n = Object.keys(attente).length;
    etat = (navigator.onLine ? "Synchro impossible" : "Hors ligne") + (n ? `, ${n} en attente` : "");
    relancer = false;
  }
  afficherEtat();
  enCours = false;
  if (relancer) { relancer = false; synchroniser(); }
}

/* ---------- affichage ---------- */
// une soirée va de 8 h à 8 h le lendemain : un verre à 1 h du matin compte pour la veille
const soiree = (t) => { const d = new Date(t); d.setHours(d.getHours() - 8); return d.toDateString(); };
const ligneEtat = el("p", { class: "etat" });
const afficherEtat = () => { if (ligneEtat.textContent !== etat) ligneEtat.textContent = etat; };
let toutes = false, jourAffiche = "";

const totaux = noms.map(() => el("strong"));
const cases = [];
function verre(sorte, qui) {
  const v = VERRES[sorte], d = `d-${sorte}${qui}`, svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 84 100"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<clipPath id="${d}"><path d="${v.contour}"/></clipPath><path class="fond" d="${v.contour}"/>
    <g clip-path="url(#${d})"><g class="liquide"><path d="M-84 0q10.5-5 21 0t21 0t21 0t21 0t21 0t21 0t21 0t21 0V110H-84Z"/>${v.mousse ? '<rect class="mousse" x="0" y="-9" width="84" height="12"/>' : ""}</g></g>
    <path class="trait" d="${v.contour}"/>${v.plus}`;
  return svg;
}
const bandes = Object.entries(VERRES).map(([sorte, v]) => el("section", { class: "bande " + sorte, "aria-label": v.titre }, el("h2", {}, v.titre),
  ...noms.map((nom, qui) => {
    const n = el("span", { class: "nombre" }), soir = el("span", { class: "soir" }), svg = verre(sorte, qui);
    const verser = (quoi) => {
      ajouter(qui, quoi);
      svg.classList.remove("verse"); void svg.getBoundingClientRect(); svg.classList.add("verse");
    };
    const bouton = el("button", { class: "case", onclick: () => verser(sorte) }, svg, el("span", { class: "chiffres" }, n, soir), el("span", { class: "signe", "aria-hidden": "true" }, "+"));
    cases.push({ sorte, qui, v, n, soir, bouton, liquide: svg.querySelector(".liquide") });
    const place = el("div", { class: "place" }, bouton);
    if (sorte === "b") place.append(el("button", { class: "demi", "aria-label": `Ajouter une demi-bière pour ${nom}`, onclick: () => verser("d") }, el("span", {}, "½")));
    return place;
  })));
const histoire = el("section", { class: "histoire" });
page.append(el("div", { class: "affiche" },
  el("header", {}, ...noms.map((nom, i) => el("div", {}, el("h1", {}, nom), totaux[i]))), ...bandes), ligneEtat, histoire);

function afficher() {
  const tout = verres();
  jourAffiche = soiree(Date.now());
  totaux.forEach((e, qui) => { ecrireNombre(e, somme(tout.filter((x) => x.qui === qui))); });
  for (const c of cases) {
    const siens = tout.filter((x) => x.qui === c.qui && bande(x.sorte) === c.sorte), total = somme(siens), ce = somme(siens.filter((x) => soiree(x.t) === jourAffiche));
    ecrireNombre(c.n, total);
    c.n.classList.toggle("long", enTexte(total).length > 2);
    c.n.classList.toggle("tres-long", enTexte(total).length > 3);
    c.soir.textContent = ce ? `${enTexte(ce)} ce soir` : "";
    c.bouton.setAttribute("aria-label", `Ajouter ${c.v.un.toLowerCase()} pour ${noms[c.qui]}. Total : ${enTexte(total)}, ce soir : ${enTexte(ce)}`);
    // le verre monte à chaque ajout de la soirée, sans jamais déborder
    c.liquide.style.transform = `translateY(${ce ? c.v.bas - (c.v.bas - c.v.haut) * (1 - .55 ** ce) : 112}px)`;
  }
  const quand = (t) => new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  histoire.replaceChildren();
  if (tout.length) histoire.append(el("h2", {}, "Derniers verres"), el("ul", {}, ...tout.slice(0, toutes ? undefined : 6).map((x) =>
    el("li", {}, el("span", { class: "point " + bande(x.sorte) }), el("div", {}, el("strong", {}, `${noms[x.qui]}, ${AJOUTS[x.sorte].nom}`), el("span", {}, quand(x.t))),
      el("button", { class: "lien", "aria-label": `Retirer : ${AJOUTS[x.sorte].nom} de ${noms[x.qui]}, ${quand(x.t)}`, onclick: () => retirer(x.id) }, "Retirer")))));
  if (tout.length > 6) histoire.append(el("button", { class: "lien", onclick: () => { toutes = !toutes; afficher(); } }, toutes ? "Voir moins" : "Tout voir"));
  afficherEtat();
}
let minuteur;
function dire(texte, id) {
  clearTimeout(minuteur);
  const boite = el("div", {}, el("span", {}, texte));
  if (id) boite.append(el("button", { class: "lien", onclick: () => retirer(id) }, "Annuler"));
  else boite.style.padding = ".9rem 1.1rem";
  annonce.replaceChildren(boite);
  minuteur = setTimeout(() => annonce.replaceChildren(), 5000);
}

relire(); afficher(); synchroniser();
const reprendre = () => { if (document.hidden) return; if (soiree(Date.now()) !== jourAffiche) afficher(); synchroniser(); };
setInterval(reprendre, 5000);
document.addEventListener("visibilitychange", reprendre);
addEventListener("online", reprendre);
addEventListener("pageshow", (e) => { if (e.persisted) reprendre(); });
addEventListener("storage", (e) => { if (e.key === CLE) { relire(); afficher(); } });
})();
