// Service-Worker anmelden. Eine neue Version laedt still im Hintergrund und gilt ab dem naechsten Start.
// Die App laedt sich nie selbst neu; wer nicht warten will, tippt im Elternbereich auf "Neue Version laden".
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController) window.kbUpdateWaiting = true; });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then(reg => {
      if (reg && reg.update) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);   // stuendlich nachsehen
    }).catch(() => {});
  });
}
