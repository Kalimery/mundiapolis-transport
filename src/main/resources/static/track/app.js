/* Driver GPS link: one authorization, no dashboard. Positions are sent only while a trip is running. */
(function () {
  'use strict';
  var K = new URLSearchParams(location.search).get('k') || '';
  var box = document.getElementById('msg'), watch = null, pos = null, ready = false, lock = null;
  var device = null;
  try { device = localStorage.getItem('mt-device'); } catch (e) { /* storage blocked */ }
  if (!device) {
    device = Array.from(crypto.getRandomValues(new Uint8Array(24)), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    try { localStorage.setItem('mt-device', device); } catch (e) { /* binding lasts for this page only */ }
  }
  function say(t) { box.textContent = t; }
  function call(method, path, body) {
    return fetch('/api/track/' + encodeURIComponent(K) + path, { method: method, headers: { 'X-Device': device, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw { status: r.status }; return r.json(); });
  }
  function stop() {
    if (watch != null) navigator.geolocation.clearWatch(watch);
    watch = null; pos = null;
    if (lock) { lock.release(); lock = null; }
  }
  function awake() {
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (watch != null) lock = l; else l.release(); }, function () {});
  }
  function start() {
    if (watch != null) return;
    watch = navigator.geolocation.watchPosition(function (p) { pos = p; }, function () { say('Position GPS indisponible. Vérifiez la localisation.'); }, { enableHighAccuracy: true, maximumAge: 5000 });
    awake();
  }
  function tick() {
    call('GET', '/status').then(function (s) {
      if (!s.active) { stop(); say('GPS autorisé. Rien d\u2019autre à faire : gardez cette page ouverte.'); return; }
      start(); say('Position partagée. Gardez cette page ouverte et l\u2019écran allumé.');
      // an old fix is never re-sent as a new one
      if (pos && Date.now() - pos.timestamp < 20000) return call('POST', '/position', { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
    }).catch(fail);
  }
  function fail(e) {
    if (e.status === 404 || e.status === 403) { ready = false; stop(); say('Ce lien n\u2019est plus valide. Demandez un nouveau lien à l\u2019administration.'); }
  }
  if (!K) return say('Lien invalide.');
  if (!navigator.geolocation) return say('La géolocalisation n\u2019est pas disponible sur cet appareil.');
  say('Autorisez la localisation.');
  // triggers the permission prompt; this first fix is not sent
  navigator.geolocation.getCurrentPosition(function () {
    call('POST', '/authorize').then(function () { ready = true; tick(); }).catch(function (e) { fail(e); if (!e.status) say('Pas de connexion. Rechargez la page.'); });
  }, function (e) { say(e.code === 1 ? 'Localisation refusée. Autorisez-la dans les réglages puis rechargez.' : 'GPS indisponible. Rechargez la page.'); }, { enableHighAccuracy: true, timeout: 30000 });
  setInterval(function () { if (ready) tick(); }, 10000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && watch != null) awake(); });
})();
