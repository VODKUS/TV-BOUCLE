(function () {
  // ====== LA SEULE LIGNE A MODIFIER : lien ou identifiant de la video ======
  var VIDEO = "https://www.youtube.com/watch?v=KOvvfNGHY9w&t=17s";
  // =========================================================================

  if (window.top !== window || window.__tvBoucle) { return; }
  if (!/(^|\.)youtube\.com$/.test(location.hostname) && !window.__tvBoucleTest) { return; }
  window.__tvBoucle = true;

  var m = /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/.exec(VIDEO) ||
          /^([A-Za-z0-9_-]{11})$/.exec(VIDEO);
  if (!m) { alert("tv-boucle : lien YouTube manquant ou incorrect dans boucle.js"); return; }
  var ID = m[1];

  var dejaLue = false;      // la video a deja demarre au moins une fois
  var libre = false;        // l'utilisateur a quitte la video avec la telecommande
  var derniereTouche = 0;
  var finDepuis = 0;
  var dernierEnvoi = 0;

  window.addEventListener("keydown", function () { derniereTouche = Date.now(); }, true);

  function surLaVideo() {
    return location.hash.indexOf("/watch") !== -1 && location.hash.indexOf("v=" + ID) !== -1;
  }
  function ouvrir() {
    dernierEnvoi = Date.now();
    finDepuis = 0;
    location.hash = "#/watch?v=" + ID;
  }

  setInterval(function () {
    if (libre) { return; }
    var t = Date.now();

    if (!surLaVideo()) {
      // Sortie volontaire : on laisse YouTube tranquille jusqu'au prochain allumage
      if (dejaLue && t - derniereTouche < 10000) { libre = true; return; }
      // Sinon (accueil, video suivante automatique) : retour a la video
      if (t - dernierEnvoi > 5000) { ouvrir(); }
      return;
    }

    var v = document.querySelector("video");
    if (!v) { return; }
    if (!v.paused && v.currentTime > 0) { dejaLue = true; }

    // Fin de la video (3 s de marge pour ne pas confondre avec la fin d'une pub)
    if (dejaLue && v.ended) {
      if (!finDepuis) { finDepuis = t; }
      if (t - finDepuis > 3000) {
        finDepuis = 0;
        v.currentTime = 0;
        var p = v.play();
        if (p && p["catch"]) { p["catch"](function () {}); }
        // Si le lecteur n'est pas reparti, on rouvre la video
        setTimeout(function () {
          var w = document.querySelector("video");
          if (!libre && surLaVideo() && (!w || w.ended || w.paused) && Date.now() - derniereTouche > 10000) {
            location.hash = "#/";
            setTimeout(ouvrir, 1500);
          }
        }, 5000);
      }
    } else {
      finDepuis = 0;
    }
  }, 500);
})();
