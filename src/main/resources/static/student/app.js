/* Student mobile app (installable web app). Talks to /api/student and /api/auth. */
(function () {
  'use strict';
  var M = MT, esc = M.esc, icon = M.icon, badge = M.badge;
  M.tokenKey = 'mt-token-student';
  var D = null;            // last snapshot from the server
  var U = { tab: 'home', sub: '', err: '', offline: false, mustChange: false, loaded: false };
  var timer = null, lastJson = '';

  function seenKey() { return 'mt-seen-' + (D && D.me ? D.me.id : ''); }
  function seen() { try { return parseInt(localStorage.getItem(seenKey()) || '0', 10); } catch (e) { return 0; } }
  function markSeen() {
    if (!D || !D.notifs.length) return;
    try { localStorage.setItem(seenKey(), String(D.notifs[0].id)); } catch (e) { /* storage unavailable */ }
  }
  function unread() { var s = seen(); return D ? D.notifs.filter(function (n) { return n.id > s; }).length : 0; }

  // ---------- map ----------
  function mapSvg(line, live, stopName) {
    var W = 320, H = 230, P = 22, pts = line.geo.slice();
    if (live && live.lat != null) pts = pts.concat([{ lat: live.lat, lng: live.lng }]);
    var minLat = Math.min.apply(null, pts.map(function (p) { return p.lat; })), maxLat = Math.max.apply(null, pts.map(function (p) { return p.lat; }));
    var minLng = Math.min.apply(null, pts.map(function (p) { return p.lng; })), maxLng = Math.max.apply(null, pts.map(function (p) { return p.lng; }));
    var k = Math.cos((minLat + maxLat) / 2 * Math.PI / 180);
    var dx = Math.max((maxLng - minLng) * k, 1e-4), dy = Math.max(maxLat - minLat, 1e-4);
    var PT = 38;   // room above the top-most point for the bus label
    var sc = Math.min((W - 2 * P) / dx, (H - P - PT) / dy);
    var ox = (W - dx * sc) / 2, oy = PT + ((H - P - PT) - dy * sc) / 2;
    function X(lng) { return ox + (lng - minLng) * k * sc; }
    function Y(lat) { return oy + (maxLat - lat) * sc; }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Carte du trajet de la ligne ' + esc(line.id) + '"><rect width="' + W + '" height="' + H + '" fill="var(--map-street)"/>';
    var xs = [8, 92, 176, 250], ys = [8, 74, 142, 190];
    for (var a = 0; a < 4; a++) for (var b = 0; b < 4; b++) {
      var w = (a < 3 ? xs[a + 1] : 312) - xs[a] - 12, h = (b < 3 ? ys[b + 1] : 222) - ys[b] - 12;
      if (w > 10 && h > 10) svg += '<rect x="' + xs[a] + '" y="' + ys[b] + '" width="' + w + '" height="' + h + '" rx="6" fill="var(--map-block)"/>';
    }
    svg += '<polyline points="' + line.geo.map(function (p) { return X(p.lng).toFixed(1) + ',' + Y(p.lat).toFixed(1); }).join(' ') + '" fill="none" stroke="var(--route)" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/>';
    line.geo.forEach(function (p, i) {
      var cx = X(p.lng), cy = Y(p.lat);
      if (i === line.geo.length - 1) {
        svg += '<rect x="' + (cx - 9) + '" y="' + (cy - 9) + '" width="18" height="18" rx="4" fill="var(--brand)"/><text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">C</text>';
      } else {
        var mine = p.name === stopName;
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (mine ? 7 : 4) + '" fill="var(--surface)" stroke="var(--brand)" stroke-width="' + (mine ? 3 : 2) + '"/>';
      }
    });
    if (live && live.lat != null) {
      var bx = X(live.lng), by = Y(live.lat), col = live.lost ? '#808080' : 'var(--brand)';
      svg += '<circle cx="' + bx + '" cy="' + by + '" r="' + (live.lost ? 9 : 11) + '" fill="' + col + '" stroke="#fff" stroke-width="3"/>'
        + '<rect x="' + (bx - 24) + '" y="' + (by - 30) + '" width="48" height="16" rx="5" fill="var(--frame)"/><text x="' + bx + '" y="' + (by - 18.5) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">' + esc(live.bus) + '</text>';
    }
    return svg + '</svg>';
  }

  // ---------- screens ----------
  function frame(body, nav) {
    return '<div class="phone"><div class="status"><span>9:41</span><span>5G · 100%</span></div>'
      + (U.offline ? '<div class="banner">Pas de connexion Internet. Les informations affichées peuvent être anciennes.</div>' : '')
      + body + (nav || '') + '</div>';
  }

  function loginScreen() {
    return frame('<div class="screen login"><div class="loginbox">'
      + '<span class="logo"><img alt="Université Mundiapolis" src="/img/logo.png"></span>'
      + '<div><h2>Bienvenue</h2><p class="sub">Connectez-vous avec vos identifiants scolaires.</p></div>'
      + '<form data-form="login" style="display:grid;gap:14px">'
      + '<label class="field"><span>N° étudiant</span><input class="in" id="s-id" autocomplete="username" placeholder="MU-2024-0817" value="MU-2024-0817" required></label>'
      + '<label class="field"><span>Mot de passe</span><input class="in" id="s-pw" type="password" autocomplete="current-password" required></label>'
      + (U.err ? '<p class="err" role="alert">' + esc(U.err) + '</p>' : '')
      + '<button class="btn">Se connecter</button></form>'
      + '<p class="hint" style="text-align:center">Première connexion ? Utilisez le mot de passe provisoire envoyé par l\u2019administration pour activer votre compte.</p>'
      + '</div></div>');
  }

  function render() {
    var sn = M.snapshotForm(), root = document.getElementById('app'), html;
    if (!M.token()) html = loginScreen();
    else if (U.mustChange) html = frame('<div class="screen login"><div class="loginbox">' + M.passwordForm(U.err) + '</div></div>');
    else if (!D) html = frame('<div class="screen"><p class="empty">Chargement…</p></div>');
    else html = main();
    root.innerHTML = html;
    M.restoreForm(sn);
  }

  function main() {
    var me = D.me, l = D.line, live = D.live, tab = U.tab, body = '', un = unread();
    var lostCls = live.active && live.lost;
    if (tab === 'home') {
      var nt = D.nextTrip;
      body = '<div><h2>Bonjour, ' + esc(me.name.split(' ')[0]) + '</h2><p class="sub">' + esc(l.id + ' · ' + l.name) + ' · Arrêt ' + esc(me.stop) + '</p></div>'
        + (live.active
          ? '<div class="hero"><span class="k">Votre bus est en route</span><b>' + esc(live.bus) + ' · ' + esc(live.period) + '</b><span>Suivez-le en direct sur la carte.</span></div>'
          : '<div class="hero"><span class="k">Prochain trajet</span><b>' + (nt ? esc(nt.time + ' · ' + nt.period) : 'Demain ' + esc(l.morning)) + '</b><span>Aucun bus en circulation pour le moment.</span></div>')
        + '<div class="tiles">'
        + '<button class="tile" data-act="tab" data-t="suivi">' + icon('nav') + 'Suivi en direct</button>'
        + '<button class="tile" data-act="tab" data-t="transport">' + icon('transport') + 'Mon transport</button>'
        + '<button class="tile" data-act="tab" data-t="alertes">' + icon('bell') + 'Alertes' + (un ? '<span class="dot" style="left:auto;right:10px;top:10px">' + un + '</span>' : '') + '</button>'
        + '<button class="tile" data-act="sub" data-s="reclam">' + icon('msg') + 'Signaler un problème</button></div>';
      var last = D.notifs[0];
      if (last) body += '<div class="card notif">' + M.kindIco(last.kind) + '<div><b>' + esc(last.title) + '</b><p>' + esc(last.msg) + '</p></div><time>' + esc(M.label(last.at)) + '</time></div>';
    } else if (tab === 'transport') {
      body = '<div><h2>Mon transport</h2><p class="sub">Votre ligne et vos horaires.</p></div>';
      if (!live.active) {
        var nt2 = D.nextTrip;
        body += '<div class="hero off"><span class="ring">' + icon('transport') + '</span><b>Service indisponible</b><span>Aucun bus ne circule entre 09:30 et 17:30</span></div>'
          + '<div class="card"><span class="lbl">Prochain trajet</span><div style="font-size:22px;font-weight:700;margin:6px 0">' + (nt2 ? esc(nt2.time) : esc(l.morning)) + '</div><span class="hint">' + (nt2 ? 'Départ de l\u2019après-midi · Ligne ' + esc(l.id + ' ' + l.name) : 'Départ du matin · Ligne ' + esc(l.id)) + '</span></div>'
          + '<div class="card"><span class="lbl">Horaires du service</span><div class="kv"><span>Matin</span><b>' + esc(l.morning) + ' – 09:00</b></div><div class="kv"><span>Après-midi</span><b>' + esc(l.afternoon) + ' – 18:00</b></div></div>';
      }
      body += '<div class="hero"><span class="k">Votre transport</span><b>Ligne ' + esc(l.id + ' · ' + l.name) + '</b><span>Arrêt : ' + esc(me.stop) + '</span>' + (D.settings.controle && me.bus ? '<span>Bus autorisé : ' + esc(me.bus) + '</span>' : '') + '</div>'
        + '<div class="card"><span class="lbl">Horaires quotidiens</span><div class="times">'
        + '<div><b>' + esc(l.morning) + '</b><span>Début de la tournée du matin</span></div><div><b>09:00</b><span>Arrivée au campus</span></div>'
        + '<div><b>' + esc(l.afternoon) + '</b><span>Départ de l\u2019après-midi</span></div><div><b>18:00</b><span>Fin du trajet</span></div></div></div>';
      if (D.settings.controle) {
        body += '<form class="card" data-form="board" style="display:grid;gap:10px"><span class="lbl">Valider mon embarquement</span>'
          + '<input class="in" id="b-code" placeholder="Numéro du bus (ex. BUS-01)" aria-label="Numéro du bus" required>'
          + (U.boardMsg ? '<p class="' + (U.boardOk ? 'hint' : 'err') + '" role="status">' + esc(U.boardMsg) + '</p>' : '')
          + '<button class="btn sm">Valider</button></form>';
      }
      body += '<p class="hint">Chaque étudiant ne peut monter que dans le bus de la ligne qui lui est attribuée.</p>';
    } else if (tab === 'suivi') {
      body = '<div><h2>Suivi en direct</h2><p class="sub">' + (live.active ? 'Votre bus arrive : ' + esc(l.id) + ' · ' + esc(live.period) : 'Aucun trajet en cours sur votre ligne') + '</p></div>'
        + '<div class="mapbox' + (live.active || !D.settings.coursOff ? '' : ' off') + '">' + mapSvg(l, live.active ? live : null, me.stop)
        + '<span class="chip ' + (live.active ? (lostCls ? 'lost' : 'live') : 'idle') + '">' + (live.active ? (lostCls ? 'SIGNAL GPS PERDU' : 'EN DIRECT · GPS') : 'SUIVI DÉSACTIVÉ') + '</span></div>';
      if (live.active) {
        var dn = live.driverName ? live.driverName.split(' ')[0] + ' ' + live.driverName.split(' ').pop().charAt(0) + '.' : '';
        var title, text;
        if (live.waiting) { title = 'Trajet démarré'; text = 'En attente de la première position GPS du chauffeur.'; }
        else if (live.lost) { title = 'Signal GPS perdu'; text = 'Dernière position connue affichée. Le téléphone du chauffeur ne transmet plus.'; }
        else if (live.arrived) { title = 'Votre bus est à votre arrêt'; text = 'Chauffeur ' + dn; }
        else { title = live.etaMin <= 10 ? 'Votre bus approche' : 'Votre bus est en route'; text = 'Arrivée à l\u2019arrêt dans ' + live.etaMin + ' min · Chauffeur ' + dn; }
        body += '<div class="card"><b>' + title + '</b><p class="hint" style="margin-top:4px">' + esc(text) + '</p></div>';
      } else {
        var nt3 = D.nextTrip;
        body += '<div class="card"><b>Aucun bus en circulation</b><p class="hint" style="margin-top:4px">' + (nt3 ? 'Prochain trajet à ' + esc(nt3.time) + ' (' + esc(nt3.bus) + ').' : 'Prochain trajet demain à ' + esc(l.morning) + '.') + '</p></div>';
      }
    } else if (tab === 'alertes') {
      body = '<div><h2>Notifications</h2><p class="sub">Informations importantes sur le transport.</p></div>'
        + (D.notifs.length ? D.notifs.map(function (n) {
          return '<div class="card notif">' + M.kindIco(n.kind) + '<div><b>' + esc(n.title) + '</b><p>' + esc(n.msg) + '</p></div><time>' + esc(M.label(n.at)) + '</time></div>';
        }).join('') : '<p class="empty">Aucune notification pour le moment.</p>');
    } else if (tab === 'profil' && U.sub === 'reclam') {
      body = '<div><h2 class="teal">Réclamations</h2></div>'
        + '<form data-form="claim" class="claimform" style="display:grid;gap:12px">'
        + '<label class="field"><span>Catégorie</span><select class="in" id="c-cat"><option>Retard du bus</option><option>Changer d\u2019arrêt</option><option>Conduite du chauffeur</option><option>Objet perdu dans le bus</option><option>Autre</option></select></label>'
        + '<input class="in" id="c-sub" placeholder="Objet" aria-label="Objet" maxlength="120">'
        + '<textarea class="in" id="c-desc" placeholder="Description détaillée" aria-label="Description détaillée" required maxlength="2000"></textarea>'
        + (U.err ? '<p class="err" role="alert">' + esc(U.err) + '</p>' : '')
        + '<div style="text-align:right"><button class="btn teal sm">Envoyer</button></div></form>'
        + '<span class="lbl">Mes réclamations</span>'
        + (D.claims.length ? D.claims.map(function (c) {
          return '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(c.subject) + '</b>' + badge(c.status) + '</div><p class="hint">' + esc(c.id + ' · ' + M.when(c.at)) + '</p>' + (c.reply ? '<p style="margin-top:6px;font-size:13px"><b>Réponse :</b> ' + esc(c.reply) + '</p>' : '') + '</div>';
        }).join('') : '<p class="empty">Aucune réclamation envoyée.</p>')
        + '<button class="link" data-act="sub" data-s="">← Retour au profil</button>';
    } else {
      body = '<div><h2 class="teal">Mon profil</h2></div><div><div class="avatar" aria-hidden="true">' + esc(me.name.split(' ').map(function (w) { return w.charAt(0); }).join('').slice(0, 2)) + '</div>'
        + '<div style="text-align:center;margin-top:10px"><b>' + esc(me.name) + '</b><br><span class="hint">' + esc(me.id) + '</span></div></div>'
        + '<div class="menu"><button data-act="tab" data-t="transport">' + icon('transport') + 'Mon trajet</button>'
        + '<button data-act="tab" data-t="alertes">' + icon('bell') + 'Notifications</button>'
        + '<button data-act="sub" data-s="reclam">' + icon('msg') + 'Réclamations</button></div>'
        + '<div style="margin-top:auto"><button class="btn teal" style="width:100%" data-act="logout">Se déconnecter</button></div>';
    }
    var items = [['home', 'Accueil', 'home'], ['transport', 'Transport', 'transport'], ['suivi', 'Suivi', 'nav'], ['alertes', 'Alertes', 'bell'], ['profil', 'Profil', 'user']];
    var nav = '<nav class="tabs" aria-label="Navigation">' + items.map(function (it) {
      return '<button data-act="tab" data-t="' + it[0] + '"' + (tab === it[0] ? ' aria-current="page"' : '') + '>' + icon(it[2]) + it[1]
        + (it[0] === 'alertes' && un && tab !== 'alertes' ? '<span class="dot">' + un + '</span>' : '') + '</button>';
    }).join('') + '</nav>';
    return frame('<div class="screen">' + body + '</div>', nav);
  }

  // ---------- data ----------
  function refresh() {
    if (!M.token() || U.mustChange) return Promise.resolve();
    return M.api('GET', '/student/snapshot').then(function (s) {
      U.offline = false;
      var j = JSON.stringify(s);
      var changed = j !== lastJson || U.offline;
      lastJson = j;
      D = s;
      if (U.tab === 'alertes') markSeen();
      if (changed || !U.loaded) { U.loaded = true; render(); }
    }).catch(function (e) {
      if (e.offline && !U.offline) { U.offline = true; render(); }
    });
  }
  function schedule() {
    clearInterval(timer);
    timer = setInterval(refresh, 3000);
  }
  function logout() {
    M.setToken(null); D = null; lastJson = ''; U = { tab: 'home', sub: '', err: '', offline: false, mustChange: false, loaded: false };
    clearInterval(timer);
    render();
  }
  M.onAuthLost = logout;

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act;
    if (act === 'tab') { U.tab = el.dataset.t; U.sub = ''; U.err = ''; if (U.tab === 'alertes') markSeen(); }
    else if (act === 'sub') { U.tab = 'profil'; U.sub = el.dataset.s; U.err = ''; }
    else if (act === 'logout') return logout();
    render();
  });
  document.addEventListener('submit', function (e) {
    var form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    var k = form.dataset.form;
    function val(id) { var x = form.querySelector('#' + id); return x ? x.value : ''; }
    if (k === 'login') {
      M.api('POST', '/auth/login', { app: 'student', username: val('s-id'), password: val('s-pw') }).then(function (r) {
        M.setToken(r.token); U.err = ''; U.mustChange = r.mustChange; U.tab = 'home'; U.sub = '';
        if (!r.mustChange) return refresh().then(schedule);
        render();
      }).catch(function (er) { U.err = er.message; render(); });
    } else if (k === 'chpwd') {
      if (val('np1') !== val('np2')) { U.err = 'Les deux mots de passe sont différents.'; return render(); }
      M.api('POST', '/auth/change-password', { password: val('np1') }).then(function () {
        U.mustChange = false; U.err = ''; M.toast('Mot de passe enregistré.'); return refresh().then(schedule);
      }).catch(function (er) { U.err = er.message; render(); });
    } else if (k === 'claim') {
      M.api('POST', '/student/complaints', { category: val('c-cat'), subject: val('c-sub'), description: val('c-desc') }).then(function (c) {
        U.err = ''; M.toast('Réclamation envoyée. Référence ' + c.id + '.');
        form.querySelector('#c-desc').value = ''; form.querySelector('#c-sub').value = '';
        return refresh();
      }).catch(function (er) { U.err = er.message; render(); });
    } else if (k === 'board') {
      M.api('POST', '/student/board', { bus: val('b-code') }).then(function (r) {
        U.boardOk = true; U.boardMsg = 'Embarquement validé dans ' + r.bus + '.'; render();
      }).catch(function (er) { U.boardOk = false; U.boardMsg = er.message; render(); });
    }
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () { /* optional */ });
  render();
  if (M.token()) {
    M.api('GET', '/auth/me').then(function (r) { U.mustChange = r.mustChange; render(); return refresh(); }).then(schedule)
      .catch(function (e) { if (e.offline) { U.offline = true; render(); schedule(); } });
  }
})();
