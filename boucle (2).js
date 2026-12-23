// tv-boucle 2.3.0 - les liens et les heures se changent dans reglages.json, pas ici
(function () {
  var SECOURS = {
    videos: [{ nom: "Video 1", lien: "https://www.youtube.com/watch?v=KOvvfNGHY9w", debut: "08:00", audio: true }],
    compte: "VODKUS", menu_secondes: 5
  };
  var SOURCES = [
    "https://raw.githubusercontent.com/VODKUS/TV-BOUCLE/main/reglages.json",
    "https://cdn.jsdelivr.net/gh/VODKUS/TV-BOUCLE/reglages.json"
  ];
  var MEM = "tvBoucleReglages";

  // TizenBrew peut executer ce fichier avant que la page existe : on attend.
  var attente = null;
  function pret() {
    try {
      if (window.__tvBoucle) { clearInterval(attente); return; }
      if (window.top !== window || !document.body) { return; }
      if (!/(^|\.)youtube\.com$/.test(location.hostname) && !window.__tvBoucleTest) { return; }
    } catch (e) { return; }
    window.__tvBoucle = true;
    clearInterval(attente);
    demarrer();
  }
  attente = setInterval(pret, 200);
  try {
    document.addEventListener("DOMContentLoaded", pret);
    window.addEventListener("load", pret);
  } catch (e) {}

  // ---------- Reglages ----------
  function identifiant(lien) {
    var m = /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/.exec(lien || "") ||
            /^([A-Za-z0-9_-]{11})$/.exec(lien || "");
    return m ? m[1] : null;
  }
  function minutes(h) {
    var m = /^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?\s*$/.exec(h || "");
    return m && +m[1] < 24 ? +m[1] * 60 + +(m[2] || 0) : null;
  }
  // Renvoie null si le texte est inutilisable
  function lire(brut) {
    try {
      var o = typeof brut === "string" ? JSON.parse(brut) : brut, l = [];
      for (var i = 0; i < o.videos.length; i++) {
        var id = identifiant(o.videos[i].lien);
        if (id) { l.push({ id: id, nom: o.videos[i].nom || "Video " + (i + 1), debut: minutes(o.videos[i].debut), audio: o.videos[i].audio === true }); }
      }
      if (!l.length) { return null; }
      return { videos: l, compte: o.compte || "", menu: typeof o.menu_secondes === "number" ? o.menu_secondes : 5 };
    } catch (e) { return null; }
  }

  function demarrer() {
    var R = null, origine = "integres";
    try { R = lire(localStorage.getItem(MEM)); if (R) { origine = "memoire"; } } catch (e) {}
    if (!R) { R = lire(SECOURS); }

    var debut = Date.now();
    var manuel = false;       // choix fait a la telecommande
    var choix = 0;            // numero de la video voulue
    var dejaLue = false, libre = false;
    var derniereTouche = 0, finDepuis = 0, dernierEnvoi = 0, dernierSecours = debut, envois = 0;
    var dernierOK = 0, essais = 0, cacheDepuis = 0;
    var menuFin = 0;           // heure de fermeture du menu
    var menuLancement = false; // menu d'allumage : ouvert jusqu'au depart de la video + quelques secondes
    var ecran = null;          // null = selon reglages.json, true = allume, false = eteint
    function ecranAllume() { return ecran === null ? !R.videos[choix].audio : ecran; }
    function dureeMenu() { return (R.menu > 0 ? R.menu : 5) * 1000; }
    function menuOuvert() { return (menuLancement || Date.now() < menuFin) && !libre && !choixCompteVisible(); }

    // La video en cours est la derniere dont l'heure de debut est passee
    function selonHeure() {
      var d = new Date(), t = d.getHours() * 60 + d.getMinutes(), bon = -1, dernier = -1, i, v = R.videos;
      for (i = 0; i < v.length; i++) {
        if (v[i].debut === null) { continue; }
        if (v[i].debut <= t && (bon < 0 || v[i].debut >= v[bon].debut)) { bon = i; }
        if (dernier < 0 || v[i].debut >= v[dernier].debut) { dernier = i; }
      }
      return bon >= 0 ? bon : dernier >= 0 ? dernier : 0;
    }
    choix = selonHeure();
    menuLancement = R.menu > 0;
    // Page rechargee par la reprise automatique : on garde les choix, sans menu
    try {
      var rep = JSON.parse(sessionStorage.getItem("tvBoucleReprise"));
      sessionStorage.removeItem("tvBoucleReprise");
      if (rep) {
        menuLancement = false; ecran = rep.ecran;
        for (var q = 0; rep.manuel && q < R.videos.length; q++) {
          if (R.videos[q].id === rep.id) { choix = q; manuel = true; }
        }
      }
    } catch (e) {}

    function changer(n) {
      if (n === choix) { return; }
      choix = n;
      dejaLue = false; libre = false; finDepuis = 0; envois = 0;
      ouvrir();
    }

    // Charge reglages.json depuis GitHub, sinon garde les derniers connus
    function charger(k) {
      if (k >= SOURCES.length) { return; }
      var fini = false;
      function suite() { if (!fini) { fini = true; charger(k + 1); } }
      try {
        var x = new XMLHttpRequest();
        x.open("GET", SOURCES[k] + "?t=" + Math.floor(Date.now() / 60000), true);
        x.timeout = 8000;
        x.onload = function () {
          var n = x.status === 200 ? lire(x.responseText) : null;
          if (!n) { return suite(); }
          fini = true;
          try { localStorage.setItem(MEM, x.responseText); } catch (e) {}
          var ancien = R.videos[choix].id;
          R = n; origine = "en ligne";
          if (choix >= R.videos.length) { choix = 0; manuel = false; }
          if (!manuel) { choix = selonHeure(); }
          if (R.videos[choix].id !== ancien) {
            dejaLue = false; envois = 0; if (!libre) { ouvrir(); }
          }
        };
        x.onerror = suite; x.ontimeout = suite;
        x.send();
      } catch (e) { suite(); }
    }
    charger(0);
    setInterval(function () { charger(0); }, 10 * 60000);

    // ---------- Telecommande ----------
    window.addEventListener("keydown", function (e) {
      if (e.__auto) { return; }
      var n = R.videos.length, k = e.keyCode, fleche = k >= 37 && k <= 40, ouvert = menuOuvert();
      function prendre() {
        e.preventDefault(); e.stopImmediatePropagation();
        menuLancement = false;
        menuFin = Date.now() + dureeMenu();
        dessinerMenu();
      }
      if (libre || choixCompteVisible()) { derniereTouche = Date.now(); return; }
      if (k === 427 || k === 428) {                         // CH + / CH - : video suivante, ou ouvre le menu
        if (n > 1) { manuel = true; changer((choix + (k === 427 ? 1 : n - 1)) % n); }
        prendre();
        return;
      }
      if (ouvert && (k === 37 || k === 39)) {               // gauche / droite : video
        if (n > 1) { manuel = true; changer((choix + (k === 39 ? 1 : n - 1)) % n); }
        prendre();
        return;
      }
      if (ouvert && (k === 38 || k === 40)) {               // haut / bas : ecran
        ecran = !ecranAllume();
        prendre(); ecranNoir();
        return;
      }
      if (ouvert && k === 13) {                             // OK : valide et ferme
        prendre(); menuFin = 0; dessinerMenu();
        return;
      }
      // Ecran eteint : la premiere touche ouvre seulement le menu, le son continue
      if (!ecranAllume() && dejaLue && surLaVideo() && (fleche || k === 13)) { prendre(); return; }
      derniereTouche = Date.now();
    }, true);

    // TV rallumee sans que la page ait ete rechargee : on repart en automatique
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { cacheDepuis = Date.now(); return; }
      if (cacheDepuis && Date.now() - cacheDepuis > 30000) {
        manuel = false; ecran = null; libre = false; dejaLue = false; envois = 0;
        derniereTouche = 0; debut = dernierSecours = Date.now();
        choix = selonHeure();
        menuFin = 0; menuLancement = R.menu > 0;
        charger(0);
      }
    });

    // ---------- Affichage ----------
    var menu = null, menuTexte = "";
    function deux(n) { return (n < 10 ? "0" : "") + n; }
    function ligne(boite, noms, actif, aide) {
      var l = document.createElement("div"), i;
      l.style.cssText = "margin:8px 0";
      for (i = 0; i < noms.length; i++) {
        var b = document.createElement("span");
        b.textContent = noms[i];
        b.style.cssText = "display:inline-block;margin:0 8px;padding:12px 26px;border-radius:12px;" +
          (i === actif ? "background:#fff;color:#000;font-weight:bold" : "background:#333;color:#ccc");
        l.appendChild(b);
      }
      var a = document.createElement("div");
      a.textContent = aide;
      a.style.cssText = "margin-top:8px;font-size:20px;color:#bbb";
      l.appendChild(a);
      boite.appendChild(l);
    }
    function dessinerMenu() {
      // Le compte a rebours ne commence que lorsque la video joue
      if (menuLancement && (dejaLue || Date.now() - debut > 60000)) {
        menuLancement = false; menuFin = Date.now() + dureeMenu();
      }
      if (!menuOuvert()) {
        if (menu && menu.parentNode) { menu.parentNode.removeChild(menu); }
        return;
      }
      var reste = menuLancement ? 0 : Math.ceil((menuFin - Date.now()) / 1000), d = new Date(), i, noms = [];
      if (!menu) {
        menu = document.createElement("div");
        menu.style.cssText = "position:fixed;left:0;right:0;bottom:6%;z-index:2147483647;text-align:center;font:28px sans-serif;color:#fff;pointer-events:none";
      }
      var cle = [choix, reste, origine, manuel, ecranAllume(), d.getMinutes(), R.videos.length].join("|");
      if (cle !== menuTexte) {
        menuTexte = cle;
        while (menu.firstChild) { menu.removeChild(menu.firstChild); }
        var boite = document.createElement("div");
        boite.style.cssText = "display:inline-block;background:#1c1c1c;border-radius:18px;padding:16px 34px";
        ligne(boite, ["\u00c9cran \u00e9teint", "\u00c9cran allum\u00e9"], ecranAllume() ? 1 : 0, "Haut / bas");
        if (R.videos.length > 1) {
          for (i = 0; i < R.videos.length; i++) { noms.push(R.videos[i].nom); }
          ligne(boite, noms, choix, "Gauche / droite");
        }
        var p = document.createElement("div");
        p.style.cssText = "margin-top:12px;font-size:18px;color:#888";
        p.textContent = deux(d.getHours()) + ":" + deux(d.getMinutes()) + " - " +
          (manuel ? "choix manuel" : "choix automatique") + " - r\u00e9glages " + origine +
          (reste ? " - " + reste + " s" : " - chargement");
        boite.appendChild(p);
        menu.appendChild(boite);
      }
      if (!menu.parentNode) { document.body.appendChild(menu); }
    }
    setInterval(dessinerMenu, 250);

    // Mode audio : ecran noir par-dessus la video, le son continue.
    // Une touche ouvre le menu ; sans autre action, l'ecran reste eteint.
    var noir = null;
    function ecranNoir() {
      var oui = !ecranAllume() && dejaLue && !libre && surLaVideo() && !choixCompteVisible();
      if (!oui) {
        if (noir && noir.parentNode) { noir.parentNode.removeChild(noir); }
        return;
      }
      if (!noir) {
        noir = document.createElement("div");
        noir.style.cssText = "position:fixed;top:0;left:0;right:0;bottom:0;background:#000;z-index:2147483646;pointer-events:none";
      }
      if (!noir.parentNode) { document.body.appendChild(noir); }
    }
    setInterval(ecranNoir, 250);

    // Texte vert seulement si rien n'a demarre au bout d'une minute
    var bandeau = null;
    function diag(etape) {
      if (libre || dejaLue || Date.now() - debut < 60000) {
        if (bandeau && bandeau.parentNode) { bandeau.parentNode.removeChild(bandeau); }
        return;
      }
      if (!bandeau) {
        bandeau = document.createElement("div");
        bandeau.style.cssText = "position:fixed;top:10px;left:10px;z-index:2147483647;background:#000;color:#0f0;font:24px sans-serif;padding:8px;pointer-events:none";
      }
      bandeau.textContent = "tv-boucle 2.3.0 | " + etape + " | essai " + essais + " | envoi " + envois +
        (window._yttv ? "" : " | yttv absent") + " | " + location.hash.substring(0, 40);
      if (!bandeau.parentNode) { document.body.appendChild(bandeau); }
    }

    // ---------- Commandes YouTube ----------
    function commande(cmd) {
      try {
        for (var c in window._yttv) {
          var x = window._yttv[c];
          if (x && x.instance && typeof x.instance.resolveCommand === "function") {
            x.instance.resolveCommand(cmd);
            return true;
          }
        }
      } catch (e) {}
      return false;
    }
    function surLaVideo() {
      return location.hash.indexOf("/watch") !== -1 && location.hash.indexOf("v=" + R.videos[choix].id) !== -1;
    }
    function ouvrir() {
      var id = R.videos[choix].id;
      dernierEnvoi = dernierSecours = Date.now();
      finDepuis = 0;
      // On alterne les deux facons d'ouvrir une video
      if (envois++ % 2 === 0 && !choixCompteVisible() && commande({ watchEndpoint: { videoId: id } })) { return; }
      location.hash = "#/watch?v=" + id;
    }

    // ---------- Ecran "Qui regarde ?" ----------
    var CLE = "yt.leanback.default::recurring_actions";
    var ECRANS = ["startup-screen-account-selector-with-guest",
                  "whos_watching_fullscreen_zero_accounts",
                  "startup-screen-signed-out-welcome-back"];
    function masquerChoixCompte() {
      try {
        var o = JSON.parse(localStorage.getItem(CLE));
        for (var i = 0; i < ECRANS.length; i++) {
          if (o.data.data[ECRANS[i]]) { o.data.data[ECRANS[i]].lastFired = Date.now() + 7 * 24 * 3600 * 1000; }
        }
        localStorage.setItem(CLE, JSON.stringify(o));
      } catch (e) {}
    }
    masquerChoixCompte();
    setInterval(masquerChoixCompte, 30000);

    function visible(e) {
      var b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && b.top < window.innerHeight && b.left < window.innerWidth;
    }
    function trouverCompte() {
      if (!R.compte) { return null; }
      var l = document.body.getElementsByTagName("*"), bon = null;
      for (var i = 0; i < l.length; i++) {
        if ((l[i].textContent || "").replace(/\s+/g, " ").trim() === R.compte && visible(l[i])) { bon = l[i]; }
      }
      return bon;
    }
    function choixCompteVisible() {
      if (/WEB_PAGE_TYPE_ACCOUNT_SELECTOR/.test(document.body.className || "")) { return true; }
      return /en\s+tant\s+qu.\s*invit|as\s+(a\s+)?guest/i.test(document.body.textContent || "") && !!trouverCompte();
    }
    function touche(type) {
      var k = document.createEvent("Event");
      k.initEvent(type, true, true);
      k.keyCode = 13; k.which = 13; k.key = "Enter"; k.code = "Enter"; k.__auto = true;
      (document.activeElement || document.body).dispatchEvent(k);
    }
    function cliquer(e) {
      var b = e.getBoundingClientRect(), t = ["mouseover", "mousemove", "mousedown", "mouseup", "click"];
      for (var i = 0; i < t.length; i++) {
        e.dispatchEvent(new MouseEvent(t[i], { bubbles: true, cancelable: true, view: window, button: 0,
          clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }));
      }
    }
    function passerChoixCompte() {
      var n = essais++ % 4, e;
      // La touche OK simulee est celle qui a marche sur la TV : en premier
      if (n === 0) { touche("keydown"); setTimeout(function () { touche("keyup"); }, 100); }
      else if (n === 1) { commande({ signalAction: { signal: "SOFT_RELOAD_PAGE" } }); }
      else if (n === 2) { e = trouverCompte(); if (e) { cliquer(e); } }
      else { commande({ watchEndpoint: { videoId: R.videos[choix].id } }); }
    }

    // ---------- Boucle ----------
    function relancer(v) {
      v.currentTime = 0;
      var p = v.play();
      if (p && p["catch"]) { p["catch"](function () {}); }
    }
    // ---------- Reprise automatique ----------
    // Pause sans action a la telecommande (message "Toujours la ?", coupure Internet) : on relance.
    var bloqueDepuis = 0, dernierTemps = -1, tentative = 0, pauseVoulue = false;
    function surveiller(v, t) {
      if (document.hidden) { bloqueDepuis = 0; return; }
      if (v && !v.paused && v.currentTime !== dernierTemps) {   // ca avance : tout va bien
        dernierTemps = v.currentTime; bloqueDepuis = 0; tentative = 0; pauseVoulue = false;
        return;
      }
      if (v && v.ended) { return; }
      if (!bloqueDepuis) {
        bloqueDepuis = t;
        pauseVoulue = !!v && v.paused && t - derniereTouche < 5000;
      }
      if (pauseVoulue || t - derniereTouche < 5000) { return; }
      var d = t - bloqueDepuis;
      if (tentative === 0 && d > 4000) {
        tentative = 1;
        if (v && v.paused) { var p = v.play(); if (p && p["catch"]) { p["catch"](function () {}); } }
      } else if (tentative === 1 && d > 8000) {
        tentative = 2;
        if (v && v.paused) { touche("keydown"); setTimeout(function () { touche("keyup"); }, 100); }
      } else if (tentative === 2 && d > 25000) {
        tentative = 3; envois = 0; ouvrir();
      } else if (tentative === 3 && d > 60000 && navigator.onLine !== false) {
        tentative = 0; bloqueDepuis = 0;
        try { sessionStorage.setItem("tvBoucleReprise", JSON.stringify({ id: R.videos[choix].id, manuel: manuel, ecran: ecran })); } catch (e) {}
        location.reload();
      }
    }

    // Vrai seulement si l'element video joue la video elle-meme et pas une pub
    function pasUnePub(v) {
      try {
        var j = document.querySelector(".html5-video-player");
        return j.getVideoData().video_id === R.videos[choix].id && Math.abs(j.getDuration() - v.duration) < 2;
      } catch (e) { return false; }
    }

    setInterval(function () {
      var t = Date.now();
      if (libre) { diag(""); return; }

      if (choixCompteVisible()) {
        dernierSecours = dernierEnvoi = t;
        diag("choix du compte");
        if (t - debut < 2000 || t - derniereTouche < 10000) { return; }
        if (t - dernierOK > 3000) { dernierOK = t; passerChoixCompte(); }
        return;
      }

      // Changement d'heure pendant la lecture
      if (!manuel) { changer(selonHeure()); }

      diag(surLaVideo() ? "attente video" : "ouverture");
      if (!surLaVideo()) {
        if (dejaLue && t - derniereTouche < 10000) { libre = true; return; } // sortie volontaire
        if (t - dernierEnvoi > 5000) { ouvrir(); }
        return;
      }

      var v = document.querySelector("video");
      if (v && !v.paused && v.currentTime > 0) { dejaLue = true; }
      if (!dejaLue && t - dernierSecours > 12000 && t - derniereTouche > 5000) {
        dernierSecours = t;
        if (!commande({ watchEndpoint: { videoId: R.videos[choix].id } })) {
          location.hash = "#/"; dernierEnvoi = t; setTimeout(ouvrir, 1500);
        }
        return;
      }
      if (dejaLue) { surveiller(v, t); }
      if (!v || !dejaLue) { return; }

      // Reprise sans coupure juste avant la fin
      if (!v.paused && v.duration > 10 && v.duration - v.currentTime < 0.8 && pasUnePub(v)) { relancer(v); return; }

      if (v.ended) {
        if (!finDepuis) { finDepuis = t; }
        if (t - finDepuis > 3000) { finDepuis = 0; relancer(v); }
      } else { finDepuis = 0; }
    }, 300);
  }
  pret();
})();
