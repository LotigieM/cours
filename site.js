/* Vitrine : aiguillage vers l'application de révision, thème, hors-ligne. */
"use strict";
(() => {
  const accueil = !/cv\.html$/.test(location.pathname);
  // L'application de révision était à cette adresse : ses anciens liens (#stats, #cours/…) mènent à cours.html.
  if (accueil && /^#(cours\/|stats|reglages|session|correction)/.test(location.hash)) { location.replace("cours.html" + location.hash); return; }
  // L'icône « Cours » déjà installée sur un téléphone ouvre cette page : au lancement, on va droit aux cours.
  const installee = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  try {
    if (accueil && installee && !document.referrer && !location.hash && !sessionStorage.getItem("vitrine.vue")) {
      sessionStorage.setItem("vitrine.vue", "1");
      location.replace("cours.html");
      return;
    }
  } catch { /* stockage indisponible */ }
  // même réglage clair / sombre que l'application
  try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem("qcm.theme")) || "auto"; } catch { /* auto */ }
  document.addEventListener("DOMContentLoaded", () => document.getElementById("imprimer")?.addEventListener("click", () => print()));
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const avait = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => {});
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait) location.reload(); });
  }
})();
