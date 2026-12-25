/* Undercover : jeu local, un seul téléphone que l'on se passe.
 * Étapes : prepa > distribution > discussion > vote > verdict (> devine) > … > fin.
 * Tout l'état est dans `p` (la partie) et `cfg` (joueurs, réglages), sauvegardés à chaque écran. */
"use strict";
const CLE_CFG = "undercover.reglages.v1", CLE_PARTIE = "undercover.partie.v1", CLE_VUS = "undercover.vus.v1";
const MIN = 3, MAX = 20;
const COULEURS = ["#ff7a6b", "#3dd6a3", "#ff93cb", "#5cb8ff", "#b6e04c", "#b9a0ff", "#ff9e4f", "#45d6dc", "#ffd75e", "#e3a6f5", "#8fe08a", "#ffa9a0"];
const ROLES = {
  civil: { nom: "Civil", un: "un civil", couleur: "#5cb8ff", points: 2 },
  undercover: { nom: "Undercover", un: "un undercover", couleur: "#ff7a6b", points: 10 },
  blanc: { nom: "Mr White", un: "Mr White", couleur: "#f1efff", points: 6 },
};
const SOLEIL = "#ffc53d";

const racine = document.getElementById("jeu");
const lire = (c, d) => { try { return JSON.parse(localStorage.getItem(c)) ?? d; } catch { return d; } };
const ecrire = (c, v) => { try { v == null ? localStorage.removeItem(c) : localStorage.setItem(c, JSON.stringify(v)); } catch {} };
const h = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hasard = (n) => { const max = 2 ** 32 - (2 ** 32 % n), t = new Uint32Array(1); do crypto.getRandomValues(t); while (t[0] >= max); return t[0] % n; };
const melanger = (t) => { t = [...t]; for (let i = t.length - 1; i > 0; i--) { const j = hasard(i + 1); [t[i], t[j]] = [t[j], t[i]]; } return t; };

const cfg = Object.assign({
  joueurs: [0, 1, 2, 3].map((look) => ({ nom: "", look, score: 0 })),
  undercover: 1, blanc: 0, themes: THEMES_MOTS.map((t) => t.id), perso: [], regleAuto: true,
}, lire(CLE_CFG, {}));
let p = lire(CLE_PARTIE, null);
const sauver = () => { ecrire(CLE_CFG, cfg); ecrire(CLE_PARTIE, p); };

/* ---------- silhouettes ---------- */
const FORMES = [
  "M22 200V112a78 78 0 0 1 156 0V200Z",
  "M24 200V74a30 30 0 0 1 30-30H146a30 30 0 0 1 30 30V200Z",
  "M20 200V52q0-22 17-9l32 24q31-9 62 0l32-24q17-13 17 9V200Z",
  "M14 200Q30 176 34 130 36 92 58 84H22q-10 0-10-8t10-9H52L62 28q4-14 20-9 18 7 36 0 16-5 20 9l10 39H178q10 0 10 9t-10 8H142q22 8 24 46 4 46 20 70Z",
  "M24 200V96L12 52l34 18L58 22l30 32L112 12l18 42 34-28 2 46 28-8-18 40V200Z",
  "M24 200V122q0-46 44-58a34 34 0 1 1 64 0q44 12 44 58V200Z",
  "M30 200V96H16q-8 0-8-9t8-9H52V14q0-8 8-8h80q8 0 8 8V78h36q8 0 8 9t-8 9H170V200Z",
  "M12 200q-2-34 16-46-18-22 2-42-10-28 20-38 4-32 36-28 16-24 38 0 32-6 38 28 28 10 18 38 20 20 2 42 18 14 16 46Z",
];
function perso(look, { couleur = "var(--encre)", oeil = "#fff", pupille = "var(--encre)", regard = [0, 0], cache = false, classe = "" } = {}) {
  const f = look % FORMES.length, [x, y] = regard;
  return `<svg class="perso ${classe} ${cache ? "cache" : ""}" viewBox="0 0 200 200" aria-hidden="true"><path d="${FORMES[f]}" fill="${couleur}"/>
<g class="ouverts"><ellipse cx="74" cy="122" rx="19" ry="22" fill="${oeil}"/><ellipse cx="126" cy="122" rx="19" ry="22" fill="${oeil}"/>
<g class="yeux" transform="translate(${x} ${y})"><circle cx="74" cy="124" r="9.5" fill="${pupille}"/><circle cx="126" cy="124" r="9.5" fill="${pupille}"/></g></g>
<path class="fermes" d="M56 120q18 16 36 0M108 120q18 16 36 0" fill="none" stroke="${oeil}" stroke-width="8" stroke-linecap="round"/></svg>`;
}
const teinte = (j) => COULEURS[j.look % COULEURS.length];
const pastille = (j) => `<span class="pastille" style="--c:${teinte(j)}">${perso(j.look)}</span>`;
/* La foule : tout le monde regarde droit devant, sauf un. */
function foule(joueurs) {
  const louche = joueurs.length > 2 ? Math.floor(joueurs.length / 2) : -1;
  return `<div class="foule">${joueurs.slice(0, 9).map((j, i) => perso(j.look, { regard: i === louche ? [8, -3] : [0, 0] })).join("")}</div>`;
}
/* Réduit la taille d'un titre selon son mot le plus long et sa longueur totale. */
const taille = (s) => { const m = Math.max(...s.split(/[\s-]+/).map((x) => x.length)); return Math.min(1, 7.6 / Math.max(m, 1), 3.6 / Math.sqrt(s.length)).toFixed(2); };
const geant = (s, balise = "h1") => `<${balise} class="geant" style="--t:${taille(s)}">${h(s)}</${balise}>`;

/* ---------- affichage ---------- */
function ecran(html, fond, fixe = false) {
  document.documentElement.style.setProperty("--fond", fond);
  document.querySelector("meta[name=theme-color]").content = fond;
  racine.innerHTML = `<main class="ecran ${fixe ? "fixe" : ""}">${html}</main>`;
  scrollTo(0, 0);
}
const sur = (sel, ev, fn) => racine.querySelectorAll(sel).forEach((e) => e.addEventListener(ev, (x) => fn(e, x)));
function aller(etape) { if (p) p.etape = etape; sauver(); afficher(); }
function afficher() {
  if (!p) return prepa();
  ({ distribution, discussion, vote, verdict, devine, fin })[p.etape]();
}
function quitter() { if (confirm("Arrêter cette partie ? Les scores sont gardés.")) { p = null; aller(); } }

/* ---------- préparation ---------- */
const maxIntrus = () => Math.floor((cfg.joueurs.length - 1) / 2);
function ajusterRoles() {
  const n = cfg.joueurs.length;
  if (cfg.regleAuto) { cfg.blanc = n >= 5 ? 1 : 0; cfg.undercover = Math.max(1, Math.min(maxIntrus() - cfg.blanc, Math.round(n / 5))); }
  while (cfg.undercover + cfg.blanc > maxIntrus()) cfg.blanc > 0 && cfg.undercover <= 1 ? cfg.blanc-- : cfg.undercover--;
  if (cfg.undercover + cfg.blanc < 1) cfg.undercover = 1;
}
const nomDe = (j, i) => j.nom.trim() || `Joueur ${i + 1}`;

function prepa() {
  ajusterRoles();
  const n = cfg.joueurs.length, intrus = cfg.undercover + cfg.blanc;
  const compteur = (cle, nom, aide) => `<div class="compteur"><div><strong>${nom}</strong><p class="petit">${aide}</p></div>
    <button class="rond" data-role="${cle}" data-d="-1" aria-label="Moins : ${nom}" ${cfg[cle] < 1 || intrus <= 1 ? "disabled" : ""}>−</button><output>${cfg[cle]}</output>
    <button class="rond" data-role="${cle}" data-d="1" aria-label="Plus : ${nom}" ${intrus >= maxIntrus() ? "disabled" : ""}>+</button></div>`;
  const scores = cfg.joueurs.some((j) => j.score);
  ecran(`<header class="haut"><a class="sortie" href="../index.html#jeux">‹ Retour</a>
    ${geant("Undercover")}<p class="phrase">Vous avez presque tous le même mot. Démasquez les autres.</p>${foule(cfg.joueurs)}</header>
  <div class="bas defile">
    <section class="bloc"><h2>${n} joueurs</h2>
      <ul class="joueurs">${cfg.joueurs.map((j, i) => `<li>${pastille(j)}<input type="text" data-nom="${i}" value="${h(j.nom)}" placeholder="Joueur ${i + 1}" maxlength="14" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="next" aria-label="Nom du joueur ${i + 1}">
        <button class="rond nu" data-retirer="${i}" aria-label="Retirer ${h(nomDe(j, i))}" ${n <= MIN ? "disabled" : ""}>×</button></li>`).join("")}</ul>
      <p class="petit" style="margin:.7rem 0">Dans l'ordre où vous êtes assis : le téléphone suivra la liste.</p>
      <button class="btn second" id="ajouter" ${n >= MAX ? "disabled" : ""}>Ajouter un joueur</button>
      ${scores ? '<div style="text-align:center"><button class="lien" id="raz">Remettre les scores à zéro</button></div>' : ""}</section>
    <section class="bloc"><h2>Les intrus</h2>
      ${compteur("undercover", "Undercover", "A un mot proche, sans le savoir")}${compteur("blanc", "Mr White", "N'a aucun mot et doit bluffer")}
      <p class="petit">${n - intrus} civils face à ${intrus} intrus.</p></section>
    <section class="bloc"><h2>Les mots</h2>
      <div class="themes">${THEMES_MOTS.map((t) => `<button data-theme="${t.id}" aria-pressed="${cfg.themes.includes(t.id)}">${t.nom}</button>`).join("")}
      ${cfg.perso.length ? `<button data-theme="perso" aria-pressed="${cfg.themes.includes("perso")}">Mes mots</button>` : ""}</div></section>
    <details class="bloc" id="mes-mots"><summary>Ajouter mes mots</summary>
      <form class="paire" id="ajout-mots"><input type="text" name="a" placeholder="Un mot" maxlength="30" autocomplete="off" aria-label="Premier mot"><input type="text" name="b" placeholder="Un mot proche" maxlength="30" autocomplete="off" aria-label="Second mot"><button class="rond" aria-label="Ajouter la paire">+</button></form>
      ${cfg.perso.map((m, i) => `<div class="paire"><span>${h(m[0])}</span><span>${h(m[1])}</span><button class="rond nu" data-oter="${i}" aria-label="Retirer ${h(m[0])} et ${h(m[1])}">×</button></div>`).join("")}</details>
    <details class="bloc"><summary>Règles du jeu</summary>
      <p>Chacun regarde son mot en secret. Les civils ont tous le même, les undercover un mot proche, Mr White n'en a pas.</p>
      <p>À tour de rôle, dites un seul mot ou une courte expression qui évoque le vôtre. Assez précis pour rassurer les civils, assez vague pour ne pas aider Mr White.</p>
      <p>Discutez, puis votez pour éliminer quelqu'un. Son rôle est révélé. Mr White éliminé peut encore gagner en devinant le mot des civils.</p>
      <p>Les civils gagnent quand tous les intrus sont sortis. Les intrus gagnent s'il ne reste qu'un civil.</p>
      <p>Points : 2 par civil, 6 pour Mr White, 10 par undercover.</p></details>
    <div class="collant"><button class="btn" id="lancer">Distribuer les mots</button></div>
  </div>`, SOLEIL);

  /* Redessine sans perdre la position ni les volets ouverts. */
  const redessiner = (focus) => { const y = scrollY, ouvert = document.getElementById("mes-mots").open; sauver(); prepa(); document.getElementById("mes-mots").open = ouvert; scrollTo(0, y); if (focus) racine.querySelector(focus)?.focus({ preventScroll: focus[0] !== "[" }); };
  sur("[data-nom]", "input", (e) => { cfg.joueurs[e.dataset.nom].nom = e.value; sauver(); });
  sur("[data-nom]", "keydown", (e, x) => { if (x.key === "Enter") { const s = racine.querySelector(`[data-nom="${+e.dataset.nom + 1}"]`); s ? s.focus() : e.blur(); } });
  sur("[data-retirer]", "click", (e) => { cfg.joueurs.splice(e.dataset.retirer, 1); redessiner(); });
  sur("#ajouter", "click", () => {
    let look = 0; while (cfg.joueurs.some((j) => j.look === look)) look++;
    cfg.joueurs.push({ nom: "", look, score: 0 }); redessiner(`[data-nom="${cfg.joueurs.length - 1}"]`);
  });
  sur("#raz", "click", () => { cfg.joueurs.forEach((j) => { j.score = 0; }); redessiner(); });
  sur("[data-role]", "click", (e) => { cfg.regleAuto = false; cfg[e.dataset.role] += +e.dataset.d; redessiner(); });
  sur("[data-theme]", "click", (e) => {
    const t = e.dataset.theme; cfg.themes = cfg.themes.includes(t) ? cfg.themes.filter((x) => x !== t) : [...cfg.themes, t];
    e.setAttribute("aria-pressed", cfg.themes.includes(t)); sauver(); majLancer();
  });
  sur("#ajout-mots", "submit", (e, x) => {
    x.preventDefault(); const a = e.a.value.trim(), b = e.b.value.trim();
    if (!a || !b || normaliser(a) === normaliser(b)) return (a ? e.b : e.a).focus();
    cfg.perso.push([a, b]); if (!cfg.themes.includes("perso")) cfg.themes.push("perso"); redessiner("#ajout-mots input");
  });
  sur("[data-oter]", "click", (e) => { cfg.perso.splice(e.dataset.oter, 1); redessiner(); });
  sur("#lancer", "click", lancer);
  const majLancer = () => { const b = document.getElementById("lancer"), ok = reserve().length > 0; b.disabled = !ok; b.textContent = ok ? "Distribuer les mots" : "Choisis au moins un thème"; };
  majLancer();
}

function reserve() {
  const t = THEMES_MOTS.filter((x) => cfg.themes.includes(x.id)).flatMap((x) => x.mots);
  return cfg.themes.includes("perso") ? [...t, ...cfg.perso] : t;
}
/* Tire une paire jamais vue ; quand tout est passé, on recommence. */
function tirerPaire() {
  const cle = (m) => m.join("/"), tout = reserve();
  let vus = lire(CLE_VUS, []), libres = tout.filter((m) => !vus.includes(cle(m)));
  if (!libres.length) { const ici = new Set(tout.map(cle)); vus = vus.filter((v) => !ici.has(v)); libres = tout; }
  const m = libres[hasard(libres.length)];
  ecrire(CLE_VUS, [...vus, cle(m)]);
  return melanger(m);
}
function lancer() {
  ajusterRoles();
  const [civil, undercover] = tirerPaire(), n = cfg.joueurs.length;
  const roles = melanger(Array.from({ length: n }, (_, i) => (i < cfg.undercover ? "undercover" : i < cfg.undercover + cfg.blanc ? "blanc" : "civil")));
  const joueurs = cfg.joueurs.map((j, i) => ({ nom: nomDe(j, i), look: j.look, role: roles[i], vivant: true }));
  const possibles = joueurs.map((_, i) => i).filter((i) => roles[i] !== "blanc"); // Mr White ne parle jamais en premier
  p = { mots: { civil, undercover }, joueurs, premier: possibles[hasard(possibles.length)], tour: 1, tete: 0, choix: null };
  aller("distribution");
}

/* ---------- mot secret ---------- */
function ecranSecret(j, intro, suite, apres) {
  const mot = p.mots[j.role];
  ecran(`<div class="haut"><div><p class="phrase">${intro}</p>${geant(j.nom)}</div>
    <div class="scene">${perso(j.look)}</div>
    <div class="carte-mot" aria-live="polite"></div></div>
  <div class="bas"><button class="btn maintien" id="voir">Maintiens pour voir ton mot</button>
    <button class="btn second" id="suite" disabled>${h(suite)}</button></div>`, teinte(j), true);
  const zone = racine.querySelector(".haut"), carte = racine.querySelector(".carte-mot"), b = document.getElementById("voir"), s = document.getElementById("suite");
  let minuteur;
  const montrer = () => {
    clearTimeout(minuteur);
    carte.innerHTML = mot ? `<p>Ton mot</p>${geant(mot, "p")}` : `<p>Tu es</p>${geant("Mr White", "p")}<p>Tu n'as pas de mot. Écoute, bluffe, devine.</p>`;
    zone.classList.add("vu"); racine.querySelector(".scene .perso").classList.add("cache"); b.textContent = "Relâche pour cacher";
  };
  const cacher = () => {
    if (!zone.classList.contains("vu")) return;
    zone.classList.remove("vu"); racine.querySelector(".scene .perso")?.classList.remove("cache");
    b.textContent = "Revoir mon mot"; s.disabled = false;
    minuteur = setTimeout(() => { carte.innerHTML = ""; }, 200);
  };
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} montrer(); });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) b.addEventListener(ev, cacher);
  b.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  b.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); montrer(); } });
  b.addEventListener("keyup", cacher);
  // lecteur d'écran : un clic sans pointeur bascule
  let pointeur = false; b.addEventListener("pointerdown", () => { pointeur = true; });
  b.addEventListener("click", (e) => { if (e.detail === 0 && !pointeur) zone.classList.contains("vu") ? cacher() : montrer(); });
  s.addEventListener("click", apres);
  cacherSecret = cacher;
}
let cacherSecret = null;
document.addEventListener("visibilitychange", () => { if (document.hidden) cacherSecret?.(); else veille(); });

function distribution() {
  const j = p.joueurs[p.tete], suivant = p.joueurs[p.tete + 1];
  ecranSecret(j, p.tete ? "Passe le téléphone à" : "Le téléphone est à", suivant ? `Au tour de ${suivant.nom}` : "Commencer la partie", () => {
    if (suivant) { p.tete++; aller("distribution"); } else aller("discussion");
  });
}

/* ---------- tour de table ---------- */
const vivants = () => p.joueurs.filter((j) => j.vivant);
function ordre() {
  const n = p.joueurs.length;
  return Array.from({ length: n }, (_, k) => p.joueurs[(p.premier + k) % n]).filter((j) => j.vivant);
}
function resteIntrus() {
  const v = vivants(), u = v.filter((j) => j.role === "undercover").length, b = v.filter((j) => j.role === "blanc").length;
  return [u && `${u} undercover`, b && (b > 1 ? `${b} Mr White` : "Mr White")].filter(Boolean).join(" et ");
}
function discussion() {
  const o = ordre();
  ecran(`<header class="haut"><button class="sortie" id="quitter">‹ Arrêter</button><div><p class="phrase">Tour ${p.tour}, on commence par</p>${geant(o[0].nom)}</div>${foule(o)}</header>
  <div class="bas defile"><p class="phrase">Chacun donne un indice sur son mot, dans cet ordre.</p>
    <p class="petit">Encore en jeu : ${resteIntrus()}.</p>
    <ol class="ordre">${o.map((j) => `<li><button data-revoir="${p.joueurs.indexOf(j)}">${pastille(j)}<span>${h(j.nom)}</span><small>Revoir son mot</small></button></li>`).join("")}</ol>
    <div class="collant" style="margin-top:auto"><button class="btn" id="voter">Passer au vote</button></div></div>`, teinte(o[0]));
  sur("#quitter", "click", quitter);
  sur("#voter", "click", () => { p.choix = null; aller("vote"); });
  sur("[data-revoir]", "click", (e) => ecranSecret(p.joueurs[e.dataset.revoir], "Donne le téléphone à", "Retour à la partie", () => aller("discussion")));
}

function vote() {
  const v = vivants();
  ecran(`<header class="haut"><button class="sortie" id="retour">‹ Retour aux indices</button><div style="padding-bottom:1.5rem">${geant("On vote")}<p class="phrase">À trois, tout le monde pointe quelqu'un du doigt. Qui sort ?</p></div></header>
  <div class="bas defile"><ul class="votes">${v.map((j) => { const i = p.joueurs.indexOf(j); return `<li><button data-i="${i}" aria-pressed="${p.choix === i}" style="--c:${teinte(j)}">${pastille(j)}<span>${h(j.nom)}</span></button></li>`; }).join("")}</ul>
    <div class="collant" style="margin-top:auto;display:grid;gap:.6rem"><button class="btn" id="sortir"></button><button class="btn second" id="egalite">Égalité, personne ne sort</button></div></div>`, SOLEIL);
  const maj = () => { const b = document.getElementById("sortir"); b.disabled = p.choix == null; b.textContent = p.choix == null ? "Choisis un joueur" : `Éliminer ${p.joueurs[p.choix].nom}`; };
  maj();
  sur("[data-i]", "click", (e) => { p.choix = +e.dataset.i; racine.querySelectorAll("[data-i]").forEach((b) => b.setAttribute("aria-pressed", b === e)); maj(); sauver(); });
  sur("#retour", "click", () => aller("discussion"));
  sur("#egalite", "click", tourSuivant);
  sur("#sortir", "click", () => { p.joueurs[p.choix].vivant = false; p.rate = null; aller(p.joueurs[p.choix].role === "blanc" ? "devine" : "verdict"); });
}
function tourSuivant() {
  const n = p.joueurs.length;
  p.tour++; do p.premier = (p.premier + 1) % n; while (!p.joueurs[p.premier].vivant);
  aller("discussion");
}

/* ---------- élimination ---------- */
function gagnants() {
  const v = vivants(), intrus = v.filter((j) => j.role !== "civil");
  if (!intrus.length) return ["civil"];
  if (v.length - intrus.length <= 1) return [...new Set(intrus.map((j) => j.role))];
  return null;
}
function verdict() {
  const j = p.joueurs[p.choix], r = ROLES[j.role], g = gagnants();
  const texte = p.rate != null ? (p.rate ? `« ${h(p.rate)} », ce n'est pas le mot des civils.` : "Mr White n'a rien proposé.")
    : j.role === "civil" ? "Vous venez de sortir un des vôtres." : "Bien vu.";
  ecran(`<div class="haut"><div><p class="phrase">${h(j.nom)} était</p>${geant(r.nom)}</div><div class="scene">${perso(j.look, { regard: j.role === "civil" ? [0, 7] : [8, -3] })}</div></div>
  <div class="bas"><p class="phrase">${texte}</p><p class="petit">${g ? "La partie est finie." : `Encore en jeu : ${resteIntrus()}.`}</p>
    <button class="btn" id="ok">${g ? "Voir le résultat" : "Tour suivant"}</button></div>`, r.couleur, true);
  sur("#ok", "click", () => (g ? terminer(g) : tourSuivant()));
}

const normaliser = (s) => s.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^\s*(le |la |les |l['’]|un |une |des |du )/, "").replace(/[^a-z0-9]/g, "");
function distance(a, b) {
  let d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const e = [i]; for (let k = 1; k <= b.length; k++) e[k] = Math.min(d[k] + 1, e[k - 1] + 1, d[k - 1] + (a[i - 1] !== b[k - 1])); d = e; }
  return d[b.length];
}
/* Accents, article et petite faute de frappe acceptés, mais jamais le mot des undercover. */
function bonneReponse(s) {
  const r = normaliser(s), c = normaliser(p.mots.civil), u = normaliser(p.mots.undercover);
  return !!r && (r === c || (r !== u && c.length >= 5 && distance(r, c) <= 1 && distance(r, u) > distance(r, c)));
}
function devine() {
  const j = p.joueurs[p.choix];
  ecran(`<div class="haut"><div><p class="phrase">${h(j.nom)} était</p>${geant("Mr White")}</div><div class="scene">${perso(j.look, { regard: [8, -3] })}</div></div>
  <form class="bas" id="essai"><p class="phrase">Dernière chance : quel est le mot des civils ?</p>
    <input type="text" class="saisie" name="mot" autocomplete="off" autocapitalize="sentences" enterkeyhint="done" placeholder="Ta réponse" aria-label="Le mot des civils" maxlength="40">
    <button class="btn">Valider ma réponse</button></form>`, ROLES.blanc.couleur, true);
  sur("#essai", "submit", (e, x) => {
    x.preventDefault(); const s = e.mot.value.trim();
    if (!s && !confirm("Valider sans réponse ?")) return;
    if (bonneReponse(s)) return terminer(["blanc"], j);
    p.rate = s; aller("verdict");
  });
}

/* ---------- fin ---------- */
function terminer(roles, seul) {
  p.gagnants = roles;
  p.joueurs.forEach((j, i) => { j.gain = (seul ? j === seul : roles.includes(j.role)) ? ROLES[j.role].points : 0; cfg.joueurs[i].score += j.gain; });
  p.devine = !!seul;
  aller("fin");
}
function fin() {
  const g = p.gagnants, equipe = p.joueurs.filter((j) => j.gain);
  const nb = p.joueurs.filter((j) => j.role === "undercover").length;
  const titre = g.length > 1 ? "Les intrus" : g[0] === "civil" ? "Les civils" : g[0] === "blanc" ? "Mr White" : nb > 1 ? "Les undercover" : "Undercover";
  const seul = g.length === 1 && (g[0] === "blanc" ? equipe.length === 1 : g[0] === "undercover" && nb === 1);
  const classement = p.joueurs.map((j, i) => ({ ...j, total: cfg.joueurs[i].score })).sort((a, b) => b.total - a.total);
  ecran(`<header class="haut"><div style="padding-top:.6rem">${geant(titre)}<p class="phrase">${p.devine ? "a deviné le mot et gagne." : seul ? "gagne la partie." : "gagnent la partie."}</p></div>${foule(equipe)}</header>
  <div class="bas defile"><dl class="duel" style="margin:0"><div><dt>Mot des civils</dt><dd>${h(p.mots.civil)}</dd></div>${nb ? `<div><dt>Mot undercover</dt><dd>${h(p.mots.undercover)}</dd></div>` : ""}</dl>
    <h2 class="phrase" style="margin-top:.6rem">Scores</h2>
    <ol class="scores">${classement.map((j) => `<li>${pastille(j)}<span>${h(j.nom)}<small>${ROLES[j.role].nom}${j.gain ? `, +${j.gain}` : ""}</small></span><b>${j.total}</b></li>`).join("")}</ol>
    <div class="collant" style="margin-top:auto;display:grid;gap:.6rem"><button class="btn" id="encore">Rejouer avec un nouveau mot</button><button class="btn second" id="changer">Changer les réglages</button></div></div>`,
  g.length > 1 ? ROLES.undercover.couleur : ROLES[g[0]].couleur);
  sur("#encore", "click", lancer);
  sur("#changer", "click", () => { p = null; aller(); });
}

/* L'écran reste allumé pendant la partie, si le téléphone le permet. */
async function veille() { try { if (!document.hidden) await navigator.wakeLock?.request("screen"); } catch {} }
document.addEventListener("click", veille, { once: true });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("../sw.js").catch(() => {});
afficher();
