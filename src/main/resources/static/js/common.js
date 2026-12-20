/* Shared helpers for the student app, the driver page and the back-office. */
window.MT = (function () {
  'use strict';
  var M = { tokenKey: 'mt-token' };

  M.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  M.$ = function (s) { return document.querySelector(s); };
  M.token = function () { try { return localStorage.getItem(M.tokenKey); } catch (e) { return null; } };
  M.setToken = function (t) { try { if (t) localStorage.setItem(M.tokenKey, t); else localStorage.removeItem(M.tokenKey); } catch (e) { /* storage unavailable */ } };

  /** JSON call to the REST API. Errors carry the server message in e.message and the HTTP status in e.status. */
  M.api = function (method, path, body) {
    var headers = { 'Content-Type': 'application/json' };
    var t = M.token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch('/api' + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
          if (!r.ok) {
            var err = new Error((data && data.message) || 'Erreur ' + r.status);
            err.status = r.status;
            if (r.status === 401 && t && M.onAuthLost) M.onAuthLost();
            throw err;
          }
          return data;
        });
      }, function () {
        var err = new Error('Pas de connexion Internet. Vérifiez votre réseau.');
        err.offline = true;
        throw err;
      });
  };

  var tt;
  M.toast = function (m) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = m;
    t.hidden = false;
    clearTimeout(tt);
    tt = setTimeout(function () { t.hidden = true; }, 3400);
  };

  // ---------- dates ----------
  var DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  M.hhmm = function (d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  M.dayDiff = function (d) {
    var a = new Date(); a.setHours(0, 0, 0, 0);
    var b = new Date(d); b.setHours(0, 0, 0, 0);
    return Math.round((a - b) / 86400000);
  };
  /** Short label used in lists: 07:24, Hier, Lun, 12/12 */
  M.label = function (iso) {
    var d = new Date(iso), n = M.dayDiff(d);
    if (n <= 0) return M.hhmm(d);
    if (n === 1) return 'Hier';
    if (n < 7) return DAYS[d.getDay()];
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
  };
  /** Label with the time: Aujourd'hui 07:45, Hier 18:10, Lun 18:20 */
  M.when = function (iso) {
    var d = new Date(iso), n = M.dayDiff(d);
    if (n <= 0) return "Aujourd'hui " + M.hhmm(d);
    if (n === 1) return 'Hier ' + M.hhmm(d);
    if (n < 7) return DAYS[d.getDay()] + ' ' + M.hhmm(d);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' + M.hhmm(d);
  };

  // ---------- icons and badges ----------
  var IC = {
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    transport: '<rect x="4" y="4" width="16" height="16" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    nav: '<path d="M3 11l18-8-8 18-2-8z"/>',
    bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    msg: '<path d="M4 5h16v11H9l-5 4z"/>'
  };
  M.icon = function (n) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>';
  };
  var KIND = { approche: ['B', 'info'], retard: ['!', 'warn'], commence: ['→', 'info'], maj: ['i', 'info'], urgent: ['!', 'warn'] };
  M.kindIco = function (k) {
    var d = KIND[k] || KIND.maj;
    return '<span class="ico b-' + d[1] + '">' + d[0] + '</span>';
  };
  var BADGE = { Active: 'ok', Actif: 'ok', Maintenance: 'warn', Inactif: 'mute', Disponible: 'info', 'Terminé': 'mute', 'Prévu': 'info', 'En cours': 'warn', 'Envoyé': 'info', "À l'étude": 'warn', 'Résolu': 'ok', 'Effectuée': 'ok', 'En attente': 'warn', 'Désactivé': 'mute' };
  M.badge = function (s) { return '<span class="badge b-' + (BADGE[s] || 'mute') + '">' + M.esc(s) + '</span>'; };

  // ---------- form values survive a re-render ----------
  M.snapshotForm = function () {
    var vals = {}, els = document.querySelectorAll('input[id],textarea[id],select[id]');
    for (var i = 0; i < els.length; i++) vals[els[i].id] = els[i].value;
    var a = document.activeElement;
    return { vals: vals, focus: a && a.id ? a.id : null, sel: a && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null };
  };
  M.restoreForm = function (sn) {
    for (var k in sn.vals) {
      var e = document.getElementById(k);
      if (e && e.value !== sn.vals[k]) e.value = sn.vals[k];
    }
    if (sn.focus) {
      var f = document.getElementById(sn.focus);
      if (f) { try { f.focus(); if (sn.sel) f.setSelectionRange(sn.sel[0], sn.sel[1]); } catch (e) { /* not selectable */ } }
    }
  };

  /** "Choose your own password" screen shown after a first login with a temporary password. */
  M.passwordForm = function (err) {
    return '<form data-form="chpwd" style="display:grid;gap:14px">'
      + '<div><h2>Nouveau mot de passe</h2><p class="sub">C\u2019est votre première connexion. Choisissez un mot de passe personnel (8 caractères minimum).</p></div>'
      + '<label class="field"><span>Mot de passe</span><input class="in" id="np1" type="password" autocomplete="new-password" minlength="8" required></label>'
      + '<label class="field"><span>Confirmation</span><input class="in" id="np2" type="password" autocomplete="new-password" minlength="8" required></label>'
      + (err ? '<p class="err" role="alert">' + M.esc(err) + '</p>' : '')
      + '<button class="btn">Enregistrer</button></form>';
  };
  return M;
})();
