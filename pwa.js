// Service-Worker anmelden. Eine neue Version wird geladen, sobald das Kind im Menue ist --
// nie mitten in einer Partie (app.js prueft window.kbUpdateWaiting in backToMenu()).
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing || !hadController) return;
    const ov = document.getElementById("overlay");
    if (document.body.classList.contains("playing") || (ov && !ov.classList.contains("hidden"))) { window.kbUpdateWaiting = true; return; }
    refreshing = true; location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then(reg => {
      if (reg && reg.update) setInterval(() => reg.update(), 60 * 60 * 1000);   // stuendlich nachsehen
    }).catch(() => {});
  });
}
