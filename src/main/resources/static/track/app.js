/* GPS page opened from the private link the admin gives the driver (no login). */
(function () {
  'use strict';
  var M = MT, esc = M.esc;
  var K = new URLSearchParams(location.search).get('k') || '', BASE = '/track/' + encodeURIComponent(K);
  var D = null, U = { bad: !K, sim: false, status: '', last: null, sent: 0 };
  var sendTimer = null, watchId = null, pos = null, wakeLock = null, simIdx = 0, simFrac = 0;

  function frame(inner) { return '<div class="phone"><div class="status"><span>9:41</span><span>Chauffeur</span></div><div class="screen' + (U.bad ? ' login' : '') + '">' + inner + '</div></div>'; }

  function render() {
    var sn = M.snapshotForm(), root = document.getElementById('app'), h;
    if (U.bad) {
      h = frame('<div class="loginbox"><span class="logo"><img alt="Université Mundiapolis" src="/img/logo.png"></span><div><h2>Lien invalide</h2><p class="sub">Ce lien GPS n\u2019est plus valide ou le chauffeur est désactivé. Demandez un nouveau lien à l\u2019administration.</p></div></div>');
    } else if (!D) {
      h = frame('<p class="empty">Chargement…</p>');
    } else {
      var t = D.trip, running = t && t.status === 'En cours';
      h = frame('<div><h2>Bonjour, ' + esc(D.driver.name.split(' ')[0]) + '</h2><p class="sub">' + (D.bus ? esc(D.bus.id + ' · ' + D.bus.plate) : 'Aucun bus affecté') + (D.line ? ' · Ligne ' + esc(D.line.id + ' ' + D.line.name) : '') + '</p></div>'
        + (!D.bus ? '<div class="hero off"><b>Aucun bus affecté</b><span>Contactez l\u2019administration.</span></div>'
          : (!t ? '<div class="hero off"><b>Aucun trajet prévu</b><span>Aucun trajet n\u2019est programmé pour votre bus aujourd\u2019hui.</span></div>'
            : '<div class="hero"><span class="k">' + esc(t.period) + ' · départ ' + esc(t.time) + '</span><b>' + (running ? 'Trajet en cours' : t.status === 'Terminé' ? 'Trajet terminé' : 'Prêt à démarrer') + '</b><span>' + (running ? 'Votre position est envoyée toutes les 10 secondes.' : 'Le suivi démarre quand vous lancez le trajet.') + '</span></div>'))
        + (running ? '<div class="card"><div class="kv"><span>Dernière position envoyée</span><b>' + (U.last ? esc(U.last) : '—') + '</b></div><div class="kv"><span>Positions envoyées</span><b>' + U.sent + '</b></div>'
          + '<div class="kv"><span>Source GPS</span><b>' + (U.sim ? 'Simulation' : 'Téléphone') + '</b></div>' + (U.status ? '<p class="err" role="status">' + esc(U.status) + '</p>' : '') + '</div>' : '')
        + (t && t.status === 'Prévu' ? '<label class="card" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="d-sim"' + (U.sim ? ' checked' : '') + ' data-act="sim"> <span><b>Mode simulation</b><br><small class="hint">Fait avancer le bus sur la ligne sans GPS réel (démonstration sur ordinateur).</small></span></label>' : '')
        + (t && t.status === 'Prévu' ? '<button class="btn" data-act="start">Démarrer le trajet</button>' : '')
        + (running ? '<button class="btn" data-act="end">Terminer le trajet</button>' : '')
        + '<p class="hint">Gardez cette page ouverte et l\u2019écran allumé pendant le trajet.</p>');
    }
    root.innerHTML = h;
    M.restoreForm(sn);
  }

  // ---------- GPS ----------
  function simStep() {
    var g = D.line.geo;
    if (simIdx >= g.length - 1) { pos = { lat: g[g.length - 1].lat, lng: g[g.length - 1].lng }; return; }
    simFrac += 0.12;
    if (simFrac >= 1) { simFrac = 0; simIdx++; }
    var a = g[simIdx], b = g[Math.min(simIdx + 1, g.length - 1)];
    pos = { lat: a.lat + (b.lat - a.lat) * simFrac, lng: a.lng + (b.lng - a.lng) * simFrac };
  }
  function send() {
    if (U.sim) { simStep(); }
    if (!pos) { U.status = 'En attente du signal GPS de votre téléphone…'; render(); return; }
    // never re-send an old fix as if it were new: the server would think the bus is still alive
    if (!U.sim && Date.now() - pos.ts > 20000) { U.status = 'Signal GPS faible : aucune nouvelle position depuis 20 s.'; render(); return; }
    M.api('POST', BASE + '/position', { lat: pos.lat, lng: pos.lng }).then(function () {
      U.last = M.hhmm(new Date()); U.sent++; U.status = ''; render();
    }).catch(function (e) { U.status = e.message; if (e.status === 409) stopGps(); render(); });
  }
  function startGps() {
    stopGps(); pos = null; simIdx = 0; simFrac = 0;
    if (!U.sim) {
      if (!navigator.geolocation) { U.status = 'La géolocalisation n\u2019est pas disponible sur cet appareil.'; return; }
      watchId = navigator.geolocation.watchPosition(function (p) { pos = { lat: p.coords.latitude, lng: p.coords.longitude, ts: p.timestamp }; },
        function (er) { U.status = er.code === 1 ? 'Autorisez la localisation pour envoyer votre position.' : 'Position GPS indisponible.'; render(); },
        { enableHighAccuracy: true, maximumAge: 5000 });
    }
    keepAwake();
    send();
    sendTimer = setInterval(send, U.sim ? 2000 : 10000);
  }
  function keepAwake() {
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }, function () { /* refused */ }); } catch (e) { /* unsupported */ }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && sendTimer) keepAwake(); });
  function stopGps() {
    try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) { /* ignore */ }
    clearInterval(sendTimer); sendTimer = null;
    if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  function load() {
    return M.api('GET', BASE + '/me').then(function (s) {
      D = s;
      var running = s.trip && s.trip.status === 'En cours';
      if (running && !sendTimer) startGps();
      if (!running) stopGps();
      render();
    }).catch(function (e) { if (e.status === 404) { U.bad = true; stopGps(); render(); } else if (e.offline) { U.status = e.message; render(); } });
  }

  document.addEventListener('change', function (e) { if (e.target.id === 'd-sim') U.sim = e.target.checked; });
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var a = el.dataset.act;
    if (a === 'start') M.api('POST', BASE + '/trip/start').then(function () { U.sent = 0; U.last = null; return load(); }).catch(function (er) { M.toast(er.message); });
    if (a === 'end') M.api('POST', BASE + '/trip/end').then(function () { stopGps(); return load(); }).catch(function (er) { M.toast(er.message); });
  });
  render();
  if (K) load();
  setInterval(function () { if (K && !U.bad) load(); }, 8000);
})();
