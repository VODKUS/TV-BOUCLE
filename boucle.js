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

  window.addEventListener("keydown", function (e) { if (!e.__auto) { derniereTouche = Date.now(); } }, true);

  // --- Ecran "Qui regarde ?" ---
  // YouTube note dans le stockage local quand cet ecran a ete montre la derniere fois.
  // On met une date dans le futur pour qu'il ne s'affiche plus.
  var CLE = "yt.leanback.default::recurring_actions";
  var ECRANS = ["startup-screen-account-selector-with-guest",
                "whos_watching_fullscreen_zero_accounts",
                "startup-screen-signed-out-welcome-back"];
  function masquerChoixCompte() {
    var change = false;
    try {
      var o = JSON.parse(localStorage.getItem(CLE));
      if (!o || !o.data || !o.data.data) { return false; }
      var t = Date.now();
      for (var i = 0; i < ECRANS.length; i++) {
        var e = o.data.data[ECRANS[i]];
        if (!e) { continue; }
        if (!(e.lastFired > t + 60000)) { change = true; }
        e.lastFired = t + 7 * 24 * 3600 * 1000;
      }
      localStorage.setItem(CLE, JSON.stringify(o));
    } catch (err) {}
    return change;
  }
  var aRecharger = masquerChoixCompte();
  setInterval(masquerChoixCompte, 30000);

  function choixCompteVisible() {
    return !!document.body && /en tant qu.invit|as (a )?guest/i.test(document.body.innerText || "");
  }
  // Secours : simule la touche OK sur le compte deja selectionne
  function touche(type) {
    var k = document.createEvent("Event");
    k.initEvent(type, true, true);
    k.keyCode = 13; k.which = 13; k.key = "Enter"; k.code = "Enter"; k.__auto = true;
    (document.activeElement || document.body).dispatchEvent(k);
  }
  var debut = Date.now(), dernierOK = 0, dernierSecours = Date.now();

  function commande() {
    // Ouvre la video par la commande interne de YouTube TV
    try {
      for (var c in window._yttv) {
        var x = window._yttv[c];
        if (x && x.instance && typeof x.instance.resolveCommand === "function") {
          x.instance.resolveCommand({ watchEndpoint: { videoId: ID } });
          return true;
        }
      }
    } catch (err) {}
    return false;
  }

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

    if (!dejaLue && choixCompteVisible()) {
      dernierSecours = t;
      if (t - debut < 3000 || t - derniereTouche < 10000) { return; }
      // Une seule fois : on recharge, l'ecran ne doit plus revenir
      if (aRecharger) {
        aRecharger = false;
        masquerChoixCompte();
        try {
          if (!sessionStorage.getItem("tvBoucleRecharge")) {
            sessionStorage.setItem("tvBoucleRecharge", "1");
            location.reload();
            return;
          }
        } catch (err) {}
      }
      if (t - dernierOK > 4000) { dernierOK = t; touche("keydown"); touche("keyup"); }
      return;
    }

    if (!surLaVideo()) {
      // Sortie volontaire : on laisse YouTube tranquille jusqu'au prochain allumage
      if (dejaLue && t - derniereTouche < 10000) { libre = true; return; }
      // Sinon (accueil, video suivante automatique) : retour a la video
      if (t - dernierEnvoi > 5000) { ouvrir(); }
      return;
    }

    var v = document.querySelector("video");
    if (v && !v.paused && v.currentTime > 0) { dejaLue = true; }
    // L'adresse est bonne mais rien ne demarre : on insiste
    if (!dejaLue && t - dernierSecours > 12000 && t - derniereTouche > 5000) {
      dernierSecours = t;
      if (!commande()) { location.hash = "#/"; setTimeout(ouvrir, 1500); }
      return;
    }
    if (!v) { return; }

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
