/* Service worker : l'application fonctionne hors ligne une fois ouverte une première fois.
 * - « coquille » (HTML, JS, CSS, KaTeX, icônes, pages CIP, PQS et Langage C) : mise en cache à l'installation, servie depuis le cache ;
 *   VERSION est réécrite par outils/construire.py à chaque modification, ce qui installe la nouvelle version.
 * - banques (catalogue.json et QCM .json) : réseau d'abord (pour les mises à jour), cache sinon.
 * - schémas, PDF : cache d'abord (ils sont aussi pré-chargés par l'application). */
const VERSION = "dad1dc0945";
const COQUILLE = "qcm-coquille-" + VERSION;
const BANQUES = "qcm-banques";
const FICHIERS = ["./", "index.html", "cv.html", "site.css", "site.js", "cours.html", "app.js", "style.css", "manifest.webmanifest", "cip/index.html", "pqs/index.html", "undercover/bricolage.woff2", "undercover/icone-180.png", "undercover/index.html", "undercover/jeu.js", "undercover/mots.js", "undercover/style.css", "b/icone-180.png", "b/index.html", "b/page.js", "b/style.css", "c/index.html", "c/style.css", "c/page.js", "c/cours.json", "c/sphere.png", "c/lm-mono.woff2", "c/lm-mono-gras.woff2", "c/lm-mono-italique.woff2", "c/lm-symboles.woff2", "polices/lm-bold.woff2", "polices/lm-italic.woff2", "polices/lm-regular.woff2", "polices/polices.css", "icones/icone-180.png", "icones/icone-192.png", "icones/icone-512-maskable.png", "icones/icone-512.png", "lib/katex/contrib/auto-render.min.js", "lib/katex/fonts/KaTeX_AMS-Regular.woff2", "lib/katex/fonts/KaTeX_Caligraphic-Bold.woff2", "lib/katex/fonts/KaTeX_Caligraphic-Regular.woff2", "lib/katex/fonts/KaTeX_Fraktur-Bold.woff2", "lib/katex/fonts/KaTeX_Fraktur-Regular.woff2", "lib/katex/fonts/KaTeX_Main-Bold.woff2", "lib/katex/fonts/KaTeX_Main-BoldItalic.woff2", "lib/katex/fonts/KaTeX_Main-Italic.woff2", "lib/katex/fonts/KaTeX_Main-Regular.woff2", "lib/katex/fonts/KaTeX_Math-BoldItalic.woff2", "lib/katex/fonts/KaTeX_Math-Italic.woff2", "lib/katex/fonts/KaTeX_SansSerif-Bold.woff2", "lib/katex/fonts/KaTeX_SansSerif-Italic.woff2", "lib/katex/fonts/KaTeX_SansSerif-Regular.woff2", "lib/katex/fonts/KaTeX_Script-Regular.woff2", "lib/katex/fonts/KaTeX_Size1-Regular.woff2", "lib/katex/fonts/KaTeX_Size2-Regular.woff2", "lib/katex/fonts/KaTeX_Size3-Regular.woff2", "lib/katex/fonts/KaTeX_Size4-Regular.woff2", "lib/katex/fonts/KaTeX_Typewriter-Regular.woff2", "lib/katex/katex.min.css", "lib/katex/katex.min.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(COQUILLE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k.startsWith("qcm-coquille-") && k !== COQUILLE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const chemin = url.pathname;
  if (/\/banques\/.*\.json$/.test(chemin)) {
    // réseau d'abord
    e.respondWith(fetch(req).then((r) => {
      if (r.ok) { const copie = r.clone(); caches.open(BANQUES).then((c) => c.put(req, copie)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  // cache d'abord (navigation : index.html)
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((enCache) => {
    if (enCache) return enCache;
    if (req.mode === "navigate") return caches.match((chemin.match(/\/((?:b|c|cip|pqs|undercover)\/)$/)?.[1] || "") + "index.html").then((r) => r || fetch(req));
    return fetch(req).then((r) => {
      if (r.ok && chemin.includes("/banques/")) { const copie = r.clone(); caches.open(BANQUES).then((c) => c.put(req, copie)); }
      return r;
    });
  }));
});
