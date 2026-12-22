/* Back-office (admin / super-admin). Talks to /api/admin and /api/auth. */
(function () {
  'use strict';
  var M = MT, esc = M.esc, badge = M.badge;
  M.tokenKey = 'mt-token-admin';
  var D = null, timer = null, lastJson = '';
  var U = { page: 'dashboard', modal: null, err: '', errA: '', mustChange: false, q: { bus: '', stu: '' }, f: { bus: '' }, selClaim: null };
  var PAGES = [['dashboard', 'Tableau de bord'], ['bus', 'Bus'], ['chauffeurs', 'Chauffeurs'], ['lignes', 'Lignes de transport'], ['etudiants', 'Étudiants'], ['comptes', 'Comptes'], ['trajets', 'Trajets'], ['reclamations', 'Réclamations'], ['notifications', 'Notifications'], ['parametres', 'Paramètres']];

  function by(arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i]; return null; }
  function head(t, s) { return '<div><h2>' + esc(t) + '</h2><p class="sub">' + esc(s) + '</p></div>'; }
  function opt(v, t, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(t) + '</option>'; }
  function driverOfBus(b) { return b && b.driver ? by(D.drivers, b.driver) : null; }
  function driverBus(id) { for (var i = 0; i < D.buses.length; i++) if (D.buses[i].driver === id) return D.buses[i]; return null; }
  function needDriver() {
    for (var i = 0; i < D.trips.length; i++) { var t = D.trips[i], b = by(D.buses, t.bus); if (t.status === 'Prévu' && b && !b.driver) return t; }
    return null;
  }
  function lineStudents(id) { return D.students.filter(function (s) { return s.line === id; }).length; }
  function linkOf(d) { return location.origin + '/track/?k=' + d.token; }
  function isSuper() { return D && D.me.role === 'SUPER_ADMIN'; }

  // ---------- pages ----------
  function page() {
    var p = U.page, c = '', i;
    if (p === 'dashboard') {
      var act = D.buses.filter(function (b) { return b.status === 'Active'; }).length;
      var run = D.trips.filter(function (t) { return t.status === 'En cours'; }).length;
      var open = D.claims.filter(function (x) { return x.status !== 'Résolu'; }).length, nd = needDriver();
      var max = Math.max.apply(null, D.week.map(function (w) { return w[1]; }));
      c = head('Tableau de bord', 'Votre situation du transport universitaire aujourd\u2019hui.')
        + '<div class="kpis"><div class="panel kpi"><span class="lbl">Nombre de bus</span><b>' + D.buses.length + '</b><small class="ok">' + act + ' actifs</small></div>'
        + '<div class="panel kpi"><span class="lbl">Étudiants</span><b>' + D.students.length + '</b><small>comptes enregistrés</small></div>'
        + '<div class="panel kpi"><span class="lbl">Trajets en cours</span><b>' + run + '</b><small>' + (run ? 'Suivi actif' : 'Suivi inactif') + '</small></div>'
        + '<div class="panel kpi"><span class="lbl">Réclamations ouvertes</span><b>' + open + '</b><small>à traiter</small></div></div>'
        + (nd ? '<div class="alert"><div><span class="k">Attention</span><p>Le trajet ' + esc(nd.line) + ' de l\u2019' + esc(nd.period.toLowerCase()) + ' n\u2019a pas de chauffeur. Affectez-en un avant ' + esc(nd.time) + '.</p></div><button class="btn sm" data-act="modal" data-m="assign">Voir l\u2019affectation</button></div>' : '')
        + '<div class="twocol"><div class="panel"><h3>Trajets du jour</h3><div class="rows">'
        + D.trips.filter(function (t) { return t.status !== 'Terminé'; }).map(function (t) { return '<div><span><b>' + esc(t.line) + ' · ' + esc(t.period) + '</b><small>' + esc(t.time + ' · ' + t.bus) + '</small></span>' + badge(t.status) + '</div>'; }).join('') + '</div></div>'
        + '<div class="panel"><h3>Dernières réclamations</h3><div class="rows">'
        + D.claims.slice(0, 4).map(function (x) { var s = by(D.students, x.student); return '<div><span><b>' + esc(x.subject) + '</b><small>' + esc((s ? s.name : '') + ' · ' + M.when(x.at)) + '</small></span>' + badge(x.status) + '</div>'; }).join('') + '</div></div></div>'
        + '<div class="panel"><h3>Étudiants transportés cette semaine</h3><div class="bars">'
        + D.week.map(function (w) { return '<div><em>' + w[1] + '</em><i style="height:' + Math.round(w[1] / max * 84) + 'px"></i><span>' + w[0] + '</span></div>'; }).join('') + '</div><p class="hint" style="margin-top:8px">Données de démonstration : le comptage réel des montées n\u2019est pas encore branché.</p></div>';
    } else if (p === 'bus') {
      var q = U.q.bus.toLowerCase(), f = U.f.bus;
      var rows = D.buses.filter(function (b) { return (!f || b.status === f) && (!q || (b.id + ' ' + b.plate).toLowerCase().indexOf(q) >= 0); });
      c = head('Bus', 'Gérez votre flotte, les affectations et la disponibilité des véhicules.')
        + '<div class="tools"><input class="in" id="q-bus" data-filter="bus" placeholder="Rechercher un bus ou une plaque" aria-label="Rechercher un bus ou une plaque" value="' + esc(U.q.bus) + '">'
        + '<select class="in" id="f-bus" data-filter="busf" style="max-width:190px" aria-label="Filtrer par statut"><option value="">Tous les statuts</option>' + ['Active', 'Maintenance', 'Inactif', 'Disponible'].map(function (s) { return '<option' + (f === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>'
        + '<button class="btn sm" data-act="modal" data-m="bus" data-id="">Ajouter un bus</button><span class="hint">' + rows.length + ' bus</span></div>'
        + '<div class="tablewrap"><table><thead><tr><th>Bus</th><th>Plaque</th><th>Capacité</th><th>Chauffeur</th><th>Ligne</th><th>Statut</th><th></th></tr></thead><tbody>'
        + (rows.length ? rows.map(function (b) { var d = driverOfBus(b); return '<tr><td><b>' + esc(b.id) + '</b></td><td>' + esc(b.plate) + '</td><td>' + b.cap + ' places</td><td>' + (d ? esc(d.name) : 'Non affecté') + '</td><td>' + (b.line ? esc(b.line) : '—') + '</td><td>' + badge(b.status) + '</td><td><button class="btn ghost sm" data-act="modal" data-m="bus" data-id="' + esc(b.id) + '">Modifier</button></td></tr>'; }).join('') : '<tr><td colspan="7" class="empty">Aucun bus ne correspond à la recherche.</td></tr>') + '</tbody></table></div>';
    } else if (p === 'chauffeurs') {
      var nd2 = needDriver();
      c = head('Chauffeurs', 'Affectez les chauffeurs aux bus et aux lignes de transport.')
        + (nd2 ? '<div class="alert"><div><span class="k">' + esc(nd2.line) + ' ' + esc(nd2.period) + ' · chauffeur requis</span><p>' + esc(nd2.bus) + ' · ' + esc(nd2.time) + ' — choisissez et affectez un chauffeur disponible.</p></div><button class="btn sm" data-act="modal" data-m="assign">Affecter un chauffeur</button></div>' : '')
        + '<div class="tools"><button class="btn sm" data-act="modal" data-m="driver" data-id="">Ajouter un chauffeur</button><button class="btn ghost sm" data-act="modal" data-m="assign">Affecter un chauffeur</button></div>'
        + '<div class="tablewrap"><table><thead><tr><th>Chauffeur</th><th>Téléphone</th><th>Bus attribué</th><th>Statut</th><th>Suivi GPS</th><th></th></tr></thead><tbody>'
        + D.drivers.map(function (d) {
          var b = driverBus(d.id);
          return '<tr><td><b>' + esc(d.name) + '</b></td><td>' + esc(d.phone) + '</td><td>' + (b ? esc(b.id) : '—') + '</td><td>' + badge(!d.active ? 'Désactivé' : b ? 'Actif' : 'Disponible') + '</td>'
            + '<td><button class="btn ghost sm" data-act="newLink" data-id="' + esc(d.id) + '">Nouveau lien</button> <button class="btn ghost sm" data-act="revokeLink" data-id="' + esc(d.id) + '">Révoquer</button> <small>' + esc(d.gps) + '</small></td>'
            + '<td><button class="btn ghost sm" data-act="modal" data-m="driver" data-id="' + esc(d.id) + '">Modifier</button> <button class="btn ghost sm" data-act="toggleAcc" data-kind="driver" data-ref="' + esc(d.id) + '">' + (d.active ? 'Désactiver' : 'Activer') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>'
        + '<div class="info"><b>Suivi GPS sans compte</b>Le chauffeur n\u2019a pas de connexion : copiez son lien et envoyez-le-lui (WhatsApp, SMS). Il l\u2019ouvre sur son téléphone pour démarrer le trajet et partager sa position. « Modifier » permet de régénérer le lien s\u2019il est perdu.</div>';
    } else if (p === 'lignes') {
      c = head('Lignes de transport', 'Itinéraires, arrêts et horaires.') + '<div class="tools"><button class="btn sm" data-act="modal" data-m="line" data-id="">Ajouter une ligne</button></div><div class="cards">'
        + D.lines.map(function (l) {
          var nb = D.buses.filter(function (b) { return b.line === l.id; }).length, ns = lineStudents(l.id);
          return '<div class="panel line"><div style="display:flex;justify-content:space-between;gap:8px;align-items:start"><h3>' + esc(l.id + ' · ' + l.name) + '</h3><span class="badge b-info">' + nb + ' bus</span></div><p class="stops">' + esc(l.stops.join(' · ')) + '</p>'
            + '<div class="t"><div><span class="lbl">Matin</span><b>' + esc(l.morning) + '</b></div><div><span class="lbl">Après-midi</span><b>' + esc(l.afternoon) + '</b></div></div><div class="progress"><i style="width:' + Math.min(100, 30 + ns * 20) + '%"></i></div>'
            + '<div style="display:flex;justify-content:space-between;align-items:center"><span class="hint">' + ns + ' étudiant' + (ns > 1 ? 's' : '') + '</span><button class="btn ghost sm" data-act="modal" data-m="line" data-id="' + esc(l.id) + '">Modifier</button></div></div>';
        }).join('') + '</div>';
    } else if (p === 'etudiants') {
      var qs = U.q.stu.toLowerCase(), rs = D.students.filter(function (s) { return !qs || (s.name + ' ' + s.id).toLowerCase().indexOf(qs) >= 0; });
      c = head('Étudiants', 'Chaque étudiant ne peut monter que dans le bus de la ligne qui lui est attribuée.')
        + '<div class="tools"><input class="in" id="q-stu" data-filter="stu" placeholder="Rechercher un nom ou un identifiant" aria-label="Rechercher un nom ou un identifiant" value="' + esc(U.q.stu) + '"><button class="btn sm" data-act="modal" data-m="import">Importer des étudiants</button></div>'
        + '<div class="tablewrap"><table><thead><tr><th>N° étudiant</th><th>Nom</th><th>Ligne</th><th>Arrêt</th><th>Bus autorisé</th><th></th></tr></thead><tbody>'
        + (rs.length ? rs.map(function (s) { return '<tr><td><b>' + esc(s.id) + '</b></td><td>' + esc(s.name) + '</td><td>' + esc(s.line) + '</td><td>' + esc(s.stop) + '</td><td>' + esc(s.bus || '—') + '</td><td><button class="btn ghost sm" data-act="resetPwd" data-ref="' + esc(s.id) + '">Réinitialiser le mot de passe</button></td></tr>'; }).join('') : '<tr><td colspan="6" class="empty">Aucun étudiant trouvé.</td></tr>') + '</tbody></table></div>';
    } else if (p === 'comptes') {
      var acc = D.accounts.slice();
      D.students.forEach(function (s) { acc.push({ kind: 'student', ref: s.id, name: s.name, role: 'Étudiant', first: s.first, active: s.active }); });
      c = head('Comptes', 'Gestion des rôles et des accès.')
        + (isSuper() ? '<div class="tools"><button class="btn sm" data-act="modal" data-m="admin">Créer un compte administrateur</button></div>' : '<p class="hint">Seul un super-administrateur peut créer des comptes administrateur.</p>')
        + '<div class="tablewrap"><table><thead><tr><th>Compte</th><th>Rôle</th><th>1re connexion</th><th>Accès</th><th></th></tr></thead><tbody>'
        + acc.map(function (a) {
          var self = a.kind === 'admin' && a.ref === D.me.username, locked = a.kind === 'admin' && !isSuper();
          return '<tr><td><b>' + esc(a.name) + '</b></td><td>' + esc(a.role) + '</td><td>' + badge(a.first) + '</td><td>' + badge(a.active ? 'Active' : 'Désactivé') + '</td><td>' + (self || locked ? '' : '<button class="btn ghost sm" data-act="toggleAcc" data-kind="' + a.kind + '" data-ref="' + esc(a.ref) + '">' + (a.active ? 'Désactiver' : 'Activer') + '</button>') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        + '<div class="panel"><h3>Politique d\u2019accès aux comptes</h3><p class="hint">Les comptes sont créés par l\u2019administration avec un mot de passe provisoire. À la première connexion, la personne doit choisir un mot de passe personnel.<br>Les administrateurs peuvent activer ou désactiver un compte. La création et la gestion des comptes administrateurs sont réservées au super-administrateur.</p></div>';
    } else if (p === 'trajets') {
      c = head('Trajets', 'Démarrer un trajet active le suivi en direct pour les étudiants de cette ligne.')
        + '<div class="tablewrap"><table><thead><tr><th>Ligne</th><th>Période</th><th>Départ</th><th>Bus</th><th>Statut</th><th>Action</th></tr></thead><tbody>'
        + D.trips.map(function (t) {
          var nod = !driverOfBus(by(D.buses, t.bus));
          var act = t.status === 'Prévu' ? '<button class="btn ghost sm" data-act="startTrip" data-id="' + esc(t.id) + '"' + (nod ? ' disabled title="Affectez d\u2019abord un chauffeur"' : '') + '>Démarrer</button>'
            : (t.status === 'En cours' ? '<button class="btn ghost sm" data-act="endTrip" data-id="' + esc(t.id) + '">Terminer</button>' : '—');
          return '<tr><td><b>' + esc(t.line) + '</b></td><td>' + esc(t.period) + '</td><td>' + esc(t.time) + '</td><td>' + esc(t.bus) + '</td><td>' + badge(t.status) + '</td><td>' + act + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        + '<div class="info"><b>Suivi en direct</b>Le début d\u2019un trajet active le suivi pour les étudiants de la ligne. La fin du trajet le désactive. Les trajets reviennent à « Prévu » chaque nuit à minuit.</div>'
        + '<div class="panel"><h3>Fonctionnement du suivi GPS par téléphone</h3><ol class="steps"><li><b>Enregistrement du numéro</b> : le numéro du chauffeur est associé à son bus et à sa ligne.</li><li><b>Démarrage</b> : le chauffeur lance le trajet depuis son téléphone (page Chauffeur).</li><li><b>Transmission</b> : latitude, longitude et horodatage sont envoyés toutes les 10 secondes.</li><li><b>Traitement</b> : le serveur enregistre la position et calcule l\u2019heure d\u2019arrivée estimée.</li><li><b>Affichage</b> : la carte de l\u2019étudiant montre le bus et son arrivée estimée.</li><li><b>Fin du trajet</b> : la transmission s\u2019arrête et le suivi est désactivé.</li></ol>'
        + '<p class="hint" style="margin-top:10px">Sans position reçue depuis 30 secondes, la dernière position connue reste affichée avec l\u2019alerte « Signal GPS perdu ».</p></div>';
    } else if (p === 'reclamations') {
      var sel = by(D.claims, U.selClaim) || D.claims[0], ss = sel ? by(D.students, sel.student) : null;
      c = head('Réclamations', 'Signalements et demandes des étudiants. Les changements de statut leur sont envoyés.')
        + '<div class="twocol"><div class="tablewrap"><table><thead><tr><th>ID</th><th>Étudiant</th><th>Objet</th><th>Statut</th></tr></thead><tbody>'
        + D.claims.map(function (x) { var s = by(D.students, x.student); return '<tr class="click' + (sel && sel.id === x.id ? ' sel' : '') + '" tabindex="0" data-act="selClaim" data-id="' + esc(x.id) + '"><td><b>' + esc(x.id) + '</b></td><td>' + esc(s ? s.name : '') + '</td><td>' + esc(x.subject) + '</td><td>' + badge(x.status) + '</td></tr>'; }).join('') + '</tbody></table></div>'
        + (sel ? '<form class="panel" data-form="reply" style="display:grid;gap:12px"><div><span class="hint">' + esc(sel.id + ' · ' + M.when(sel.at)) + '</span><h3 style="font-size:16px;margin:4px 0">' + esc(sel.subject) + '</h3><p class="hint">' + esc(sel.desc) + '</p><p class="hint">' + esc(ss ? ss.name + ' · ' + ss.id : '') + '</p></div>'
          + '<label class="field"><span>Statut</span><select class="in" id="r-status">' + ['Envoyé', 'À l\'étude', 'En cours', 'Résolu'].map(function (s) { return '<option' + (sel.status === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></label>'
          + '<label class="field"><span>Répondre à l\u2019étudiant</span><textarea class="in" id="r-text" placeholder="Rédigez une réponse...">' + esc(sel.reply) + '</textarea></label><div><button class="btn sm">Envoyer la réponse</button></div></form>' : '<p class="empty">Aucune réclamation.</p>') + '</div>';
    } else if (p === 'notifications') {
      var hist = D.notifs.filter(function (n) { return n.origin === 'admin'; });
      c = head('Notifications', 'Ce qui demande votre attention, et les annonces envoyées aux étudiants.')
        + '<div class="panel"><h3>Reçues (' + D.inbox.length + ')</h3><div class="rows">' + (D.inbox.length ? D.inbox.map(function (n) { return '<div><span><b>' + esc(n.title) + '</b><small>' + esc(n.msg) + '</small></span><button class="btn ghost sm" data-act="page" data-p="' + esc(n.page) + '">Ouvrir</button></div>'; }).join('') : '<p class="empty">Rien à traiter.</p>') + '</div></div>'
        + '<div class="twocol"><form class="panel" data-form="notif" style="display:grid;gap:12px"><h3>Nouvelle annonce</h3>'
        + '<label class="field"><span>Destinataires</span><select class="in" id="n-to"><option value="all">Tous les étudiants</option>' + D.lines.map(function (l) { return '<option value="' + esc(l.id) + '">Ligne ' + esc(l.id) + '</option>'; }).join('') + '</select></label>'
        + '<label class="field"><span>Type</span><select class="in" id="n-type"><option>Retard</option><option>Mise à jour</option><option>Urgent</option><option>Information</option></select></label>'
        + '<label class="field"><span>Message</span><textarea class="in" id="n-msg" required maxlength="500" placeholder="Ex. La ligne L02 a 15 minutes de retard."></textarea></label><div><button class="btn sm">Envoyer la notification</button></div></form>'
        + '<div class="panel"><h3>Notifications envoyées</h3><div class="rows">' + (hist.length ? hist.map(function (n) { return '<div><span><b>' + esc(n.type + ' · ' + n.dest) + '</b><small>' + esc(n.msg) + '</small></span><small>' + esc(M.label(n.at)) + '</small></div>'; }).join('') : '<p class="empty">Aucune annonce.</p>') + '</div></div></div>';
    } else {
      var s = D.settings;
      var tg = function (k, t, d) { return '<div class="toggle"><span><b>' + t + '</b><small>' + d + '</small></span><button class="sw" role="switch" aria-checked="' + (s[k] ? 'true' : 'false') + '" aria-label="' + esc(t) + '" data-act="toggleSetting" data-k="' + k + '"></button></div>'; };
      c = head('Paramètres', 'Règles de l\u2019application étudiants.')
        + '<div class="panel"><h3>Règles et préférences de transport</h3>'
        + tg('coursOff', 'Horaires de cours (suivi désactivé)', 'Carte grisée de 09:00 à 17:00, sauf pendant les trajets en cours.')
        + tg('limiteMidi', 'Heure limite de réservation pour midi', 'Les étudiants doivent réserver avant 10:30. La réservation n\u2019est pas encore disponible dans cette version.')
        + tg('controle', 'Contrôle d\u2019embarquement', 'Refuser la montée dans un autre bus que celui attribué.')
        + tg('alerte10', 'Alerter les étudiants 10 min avant l\u2019arrivée du bus', 'Notification instantanée.')
        + '<p class="hint" style="margin-top:8px">Les changements s\u2019appliquent à l\u2019application étudiants.</p></div>'
        + '<form class="panel" data-form="general"><h3>Général</h3><div class="formgrid"><label class="field"><span>Nom de l\u2019université</span><input class="in" id="g-univ" value="' + esc(s.univ) + '"></label>'
        + '<label class="field"><span>Heures de service</span><input class="in" id="g-service" value="' + esc(s.service) + '"></label>'
        + '<label class="field"><span>Capacité par défaut</span><input class="in" id="g-cap" type="number" min="1" value="' + s.capDefaut + '"></label></div><div style="margin-top:12px"><button class="btn sm">Enregistrer</button></div></form>';
    }
    return c;
  }

  function modal() {
    var m = U.modal; if (!m) return '';
    var t = m.type;
    function wrap(title, inner, close) {
      return '<div class="modalback" data-act="closeModal"><form class="modal" data-form="' + t + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h3>' + esc(title) + '</h3>' + inner
        + (m.err ? '<p class="err" role="alert">' + esc(m.err) + '</p>' : '')
        + '<div class="actions"><button type="button" class="btn ghost sm" data-act="closeModal">' + (close || 'Annuler') + '</button>' + (close ? '' : '<button class="btn sm">Enregistrer</button>') + '</div></form></div>';
    }
    if (t === 'bus') {
      var b = m.id ? by(D.buses, m.id) : { id: '', plate: '', cap: D.settings.capDefaut, status: 'Disponible', line: '', driver: '' };
      var free = D.drivers.filter(function (d) { var db = driverBus(d.id); return d.active && (!db || db.id === b.id); });
      return wrap(m.id ? 'Modifier ' + b.id : 'Ajouter un bus',
        '<label class="field"><span>Plaque</span><input class="in" id="m-plate" required value="' + esc(b.plate) + '" placeholder="12345-A-6"></label>'
        + '<label class="field"><span>Capacité</span><input class="in" id="m-cap" type="number" min="1" required value="' + b.cap + '"></label>'
        + '<label class="field"><span>Chauffeur</span><select class="in" id="m-driver">' + opt('', 'Non affecté', !b.driver) + free.map(function (d) { return opt(d.id, d.name, b.driver === d.id); }).join('') + '</select></label>'
        + '<label class="field"><span>Ligne</span><select class="in" id="m-line">' + opt('', 'Aucune', !b.line) + D.lines.map(function (l) { return opt(l.id, l.id + ' · ' + l.name, b.line === l.id); }).join('') + '</select></label>'
        + '<label class="field"><span>Statut</span><select class="in" id="m-status">' + ['Active', 'Maintenance', 'Inactif', 'Disponible'].map(function (s) { return opt(s, s, b.status === s); }).join('') + '</select></label>');
    }
    if (t === 'driver') {
      var dv = m.id ? by(D.drivers, m.id) : { name: '', phone: '' };
      return wrap(m.id ? 'Modifier ' + dv.name : 'Ajouter un chauffeur', '<label class="field"><span>Nom</span><input class="in" id="m-name" required value="' + esc(dv.name) + '"></label><label class="field"><span>Téléphone</span><input class="in" id="m-phone" required value="' + esc(dv.phone) + '" placeholder="+212 6.. .. .. .."></label>'
        + (m.id ? '<p><button type="button" class="btn ghost sm" data-act="newLink" data-id="' + esc(m.id) + '">Générer un nouveau lien GPS</button></p><p class="hint">L\u2019ancien lien cessera de fonctionner.</p>' : '<p class="hint">Un lien GPS privé est créé : copiez-le tout de suite, il n\u2019est affiché qu\u2019une fois.</p>'));
    }
    if (t === 'assign') {
      var nb = D.buses.filter(function (b) { return !b.driver && b.status !== 'Maintenance' && b.status !== 'Inactif'; }), nd3 = needDriver(), fd = D.drivers.filter(function (d) { return d.active && !driverBus(d.id); });
      if (!nb.length || !fd.length) return wrap('Affecter un chauffeur', '<p>' + (!fd.length ? 'Aucun chauffeur disponible. Ajoutez un chauffeur dans la page Chauffeurs.' : 'Aucun bus disponible sans chauffeur.') + '</p>', 'Fermer');
      return wrap('Affecter un chauffeur',
        '<label class="field"><span>Bus</span><select class="in" id="m-bus">' + nb.map(function (b) { return opt(b.id, b.id + (b.line ? ' · ' + b.line : ''), nd3 && nd3.bus === b.id); }).join('') + '</select></label>'
        + '<label class="field"><span>Chauffeur disponible</span><select class="in" id="m-driver">' + fd.map(function (d) { return opt(d.id, d.name + ' · ' + d.phone); }).join('') + '</select></label>');
    }
    if (t === 'line') {
      var l = m.id ? by(D.lines, m.id) : { id: '', name: '', morning: '07:00', afternoon: '17:30', geo: [] };
      var rows = l.geo.slice(0, Math.max(0, l.geo.length - 1)).map(function (g) { return g.name + ' ; ' + g.lat + ' ; ' + g.lng; }).join('\n');
      return wrap(m.id ? 'Modifier ' + l.id : 'Ajouter une ligne', '<label class="field"><span>Nom de la ligne</span><input class="in" id="m-name" required value="' + esc(l.name) + '" placeholder="Ex. Casablanca Centre"></label>'
        + '<label class="field"><span>Départ du matin</span><input class="in" id="m-am" type="time" required value="' + esc(l.morning) + '"></label><label class="field"><span>Départ de l\u2019après-midi</span><input class="in" id="m-pm" type="time" required value="' + esc(l.afternoon) + '"></label>'
        + '<label class="field"><span>Arrêts dans l\u2019ordre du trajet (un par ligne : Nom ; latitude ; longitude)</span><textarea class="in" id="m-stops" required style="min-height:130px" placeholder="Maarif ; 33.5800 ; -7.6350">' + esc(rows) + '</textarea></label>'
        + '<p class="hint">Le terminus est toujours le campus. Les coordonnées servent à la carte et à l\u2019heure d\u2019arrivée (clic droit sur Google Maps \u2192 copier les coordonnées).</p>');
    }
    if (t === 'import') return wrap('Importer des étudiants', '<p class="hint">Une ligne par étudiant : N° étudiant ; Nom ; Ligne ; Arrêt. Un mot de passe provisoire est généré pour chaque compte.</p><textarea class="in" id="m-csv" required style="min-height:130px" placeholder="MU-2025-0101 ; Nora Alami ; L01 ; Maarif">MU-2025-0101 ; Nora Alami ; L01 ; Maarif\nMU-2025-0102 ; Karim Berrada ; L03 ; Dar Bouazza</textarea>');
    if (t === 'admin') return wrap('Créer un compte administrateur', '<label class="field"><span>Nom</span><input class="in" id="m-name" required></label><label class="field"><span>E-mail (identifiant)</span><input class="in" id="m-mail" type="email" required></label><label class="field"><span>Rôle</span><select class="in" id="m-role"><option>Administrateur</option><option>Super-administrateur</option></select></label>');
    if (t === 'link') return wrap('Lien GPS de ' + m.name, '<p class="hint">Copiez ce lien maintenant (affiché une seule fois, à activer sous 72 h) et envoyez-le au chauffeur. Toute personne qui le possède peut envoyer la position de ce bus : ne le publiez pas.</p><p><span class="code" style="word-break:break-all">' + esc(m.url) + '</span></p>', 'Fermer');
    if (t === 'pwd') return wrap('Mots de passe provisoires', '<p class="hint">Notez-les maintenant : ils ne seront plus affichés. Chaque personne devra en choisir un nouveau à sa première connexion.</p>' + m.items.map(function (i) { return '<p><b>' + esc(i.name) + '</b> (' + esc(i.ref) + ')<br><span class="code">' + esc(i.pwd) + '</span></p>'; }).join('') + (m.note ? '<p class="err">' + esc(m.note) + '</p>' : ''), 'Fermer');
    return '';
  }

  function render() {
    var sn = M.snapshotForm(), root = document.getElementById('app');
    if (!M.token()) {
      root.innerHTML = '<div class="adminlogin"><form data-form="login"><span class="logo"><img alt="Université Mundiapolis" src="/img/logo.png" style="height:44px"></span><h2>Administration</h2>'
        + '<input class="in" id="a-id" aria-label="Identifiant" placeholder="Identifiant" autocomplete="username" required><input class="in" id="a-pw" aria-label="Mot de passe" type="password" placeholder="Mot de passe" autocomplete="current-password" required>'
        + (U.errA ? '<p class="err" role="alert">' + esc(U.errA) + '</p>' : '') + '<button class="btn">Se connecter</button><p class="hint">Accès réservé aux administrateurs.</p></form></div>';
    } else if (U.mustChange) {
      root.innerHTML = '<div class="adminlogin"><div style="background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:32px;width:min(100%,380px)">' + M.passwordForm(U.errA) + '</div></div>';
    } else if (!D) {
      root.innerHTML = '<p class="empty">Chargement…</p>';
    } else {
      var side = '<nav class="side" aria-label="Menu"><div class="brandtxt"><b>MUNDIAPOLIS</b><span>Transport intelligent · Admin</span></div>'
        + PAGES.map(function (x) { return '<button data-act="page" data-p="' + x[0] + '"' + (U.page === x[0] ? ' aria-current="page"' : '') + '>' + x[1] + '</button>'; }).join('') + '</nav>';
      var title = PAGES.filter(function (x) { return x[0] === U.page; })[0][1];
      root.innerHTML = '<div class="admin">' + side + '<div class="main"><div class="top"><span>' + esc(title) + '</span><span class="who"><button class="link" data-act="page" data-p="notifications" aria-label="Notifications reçues">Notifications' + (D.inbox.length ? ' <span class="dot" style="position:static;display:inline-block">' + D.inbox.length + '</span>' : '') + '</button> ' + esc(D.me.name) + ' <span class="av">' + esc(D.me.name.charAt(0).toUpperCase()) + '</span><button class="link" data-act="logout">Se déconnecter</button></span></div><div class="content">' + page() + '</div></div></div>' + modal();
    }
    M.restoreForm(sn);
  }

  // ---------- data ----------
  function refresh(force) {
    if (!M.token() || U.mustChange) return Promise.resolve();
    return M.api('GET', '/admin/snapshot').then(function (s) {
      var j = JSON.stringify(s), changed = j !== lastJson;
      lastJson = j; D = s;
      if (changed || force) render();
    }).catch(function (e) { if (e.status === 403) { M.toast('Accès refusé : ce compte n\u2019est pas un compte administrateur.'); logout(); } });
  }
  function after(msg) { if (msg) M.toast(msg); return refresh(true); }
  function fail(e) { if (U.modal) { U.modal.err = e.message; render(); } else M.toast(e.message); }
  function logout() { M.setToken(null); D = null; lastJson = ''; U.mustChange = false; U.modal = null; clearInterval(timer); render(); }
  M.onAuthLost = logout;

  // ---------- events ----------
  document.addEventListener('input', function (e) {
    var k = e.target.dataset && e.target.dataset.filter;
    if (!k) return;
    if (k === 'bus') U.q.bus = e.target.value; else if (k === 'stu') U.q.stu = e.target.value; else if (k === 'busf') U.f.bus = e.target.value;
    render();
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var a = el.dataset.act;
    if (a === 'closeModal') { if (e.target !== el && el.classList.contains('modalback')) return; U.modal = null; return render(); }
    if (a === 'page') { U.page = el.dataset.p; return render(); }
    if (a === 'logout') return logout();
    if (a === 'modal') { U.modal = { type: el.dataset.m, id: el.dataset.id || '' }; return render(); }
    if (a === 'selClaim') { U.selClaim = el.dataset.id; return render(); }
    if (a === 'startTrip') return M.api('POST', '/admin/trips/' + encodeURIComponent(el.dataset.id) + '/start').then(function () { return after('Trajet démarré : le suivi est actif pour les étudiants.'); }).catch(fail);
    if (a === 'endTrip') return M.api('POST', '/admin/trips/' + encodeURIComponent(el.dataset.id) + '/end').then(function () { return after('Trajet terminé : le suivi est désactivé.'); }).catch(fail);
    if (a === 'toggleSetting') { var o = {}; o[el.dataset.k] = !D.settings[el.dataset.k]; return M.api('PUT', '/admin/settings', o).then(function () { return after('Paramètre enregistré.'); }).catch(fail); }
    if (a === 'toggleAcc') return M.api('POST', '/admin/accounts/toggle', { kind: el.dataset.kind, ref: el.dataset.ref }).then(function () { return after('Accès mis à jour.'); }).catch(fail);
    if (a === 'revokeLink') {
      if (!confirm('Révoquer le lien GPS ?')) return;
      return M.api('DELETE', '/admin/drivers/' + encodeURIComponent(el.dataset.id) + '/token').then(function () { return after('Lien révoqué.'); }).catch(fail);
    }
    if (a === 'newLink') {
      if (!confirm('Générer un nouveau lien ? L\u2019ancien cessera de fonctionner.')) return;
      return M.api('POST', '/admin/drivers/' + encodeURIComponent(el.dataset.id) + '/token').then(function (r) {
        var dv2 = by(D.drivers, el.dataset.id); var url = linkOf(r); U.modal = { type: 'link', name: dv2.name, url: url }; if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { M.toast('Lien copié.'); }, function () {}); return refresh(true);
      }).catch(fail);
    }
    if (a === 'resetPwd') {
      var st = by(D.students, el.dataset.ref);
      if (!confirm('Réinitialiser le mot de passe de ' + (st ? st.name : el.dataset.ref) + ' ?')) return;
      return M.api('POST', '/admin/students/' + encodeURIComponent(el.dataset.ref) + '/reset-password').then(function (r) {
        U.modal = { type: 'pwd', items: [{ name: st ? st.name : '', ref: el.dataset.ref, pwd: r.pwd }] }; return refresh(true);
      }).catch(fail);
    }
  });
  document.addEventListener('submit', function (e) {
    var form = e.target.closest('form[data-form]'); if (!form) return;
    e.preventDefault();
    var k = form.dataset.form;
    function v(id) { var x = form.querySelector('#' + id); return x ? x.value : ''; }
    var done = function (msg) { U.modal = null; return after(msg); };
    if (k === 'login') {
      M.api('POST', '/auth/login', { app: 'admin', username: v('a-id'), password: v('a-pw') }).then(function (r) {
        M.setToken(r.token); U.errA = ''; U.mustChange = r.mustChange;
        if (r.mustChange) return render();
        return refresh(true).then(function () { clearInterval(timer); timer = setInterval(refresh, 4000); });
      }).catch(function (er) { U.errA = er.message; render(); });
    } else if (k === 'chpwd') {
      if (v('np1') !== v('np2')) { U.errA = 'Les deux mots de passe sont différents.'; return render(); }
      M.api('POST', '/auth/change-password', { password: v('np1') }).then(function () {
        U.mustChange = false; U.errA = ''; return refresh(true).then(function () { timer = setInterval(refresh, 4000); });
      }).catch(function (er) { U.errA = er.message; render(); });
    } else if (k === 'bus') {
      var body = { plate: v('m-plate'), cap: v('m-cap'), driver: v('m-driver'), line: v('m-line'), status: v('m-status') };
      var id = U.modal.id;
      M.api(id ? 'PUT' : 'POST', id ? '/admin/buses/' + encodeURIComponent(id) : '/admin/buses', body).then(function () { return done('Bus enregistré.'); }).catch(fail);
    } else if (k === 'driver') {
      var did = U.modal.id, dbody = { name: v('m-name'), phone: v('m-phone') };
      M.api(did ? 'PUT' : 'POST', did ? '/admin/drivers/' + encodeURIComponent(did) : '/admin/drivers', dbody).then(function (r) {
        if (did) return done('Chauffeur mis à jour.');
        U.modal = { type: 'link', name: r.name, url: location.origin + '/track/?k=' + r.token }; return refresh(true);
      }).catch(fail);
    } else if (k === 'assign') {
      M.api('POST', '/admin/assign', { bus: v('m-bus'), driver: v('m-driver') }).then(function () { return done('Chauffeur affecté.'); }).catch(fail);
    } else if (k === 'line') {
      var lid = U.modal.id, lb = { name: v('m-name'), morning: v('m-am'), afternoon: v('m-pm'), stops: v('m-stops') };
      M.api(lid ? 'PUT' : 'POST', lid ? '/admin/lines/' + encodeURIComponent(lid) : '/admin/lines', lb).then(function () { return done(lid ? 'Ligne mise à jour.' : 'Ligne créée. Affectez-lui des bus et des étudiants.'); }).catch(fail);
    } else if (k === 'import') {
      M.api('POST', '/admin/students/import', { csv: v('m-csv') }).then(function (r) {
        U.modal = { type: 'pwd', items: r.created.map(function (c) { return { name: c.name, ref: c.id, pwd: c.pwd }; }), note: (r.errors && r.errors.length) ? r.errors.join(' · ') : '' };
        return refresh(true);
      }).catch(fail);
    } else if (k === 'admin') {
      M.api('POST', '/admin/accounts', { name: v('m-name'), email: v('m-mail'), role: v('m-role') }).then(function (r) {
        U.modal = { type: 'pwd', items: [{ name: v('m-name'), ref: v('m-mail'), pwd: r.pwd }] }; return refresh(true);
      }).catch(fail);
    } else if (k === 'reply') {
      var sel = by(D.claims, U.selClaim) || D.claims[0];
      M.api('PUT', '/admin/complaints/' + encodeURIComponent(sel.id), { status: v('r-status'), reply: v('r-text') }).then(function () { return after('Réponse envoyée à l\u2019étudiant.'); }).catch(fail);
    } else if (k === 'notif') {
      M.api('POST', '/admin/notifications', { to: v('n-to'), type: v('n-type'), message: v('n-msg') }).then(function () { form.querySelector('#n-msg').value = ''; return after('Notification envoyée.'); }).catch(fail);
    } else if (k === 'general') {
      M.api('PUT', '/admin/settings', { univ: v('g-univ'), service: v('g-service'), capDefaut: v('g-cap') }).then(function () { return after('Paramètres enregistrés.'); }).catch(fail);
    }
  });

  render();
  if (M.token()) {
    M.api('GET', '/auth/me').then(function (r) { U.mustChange = r.mustChange; if (r.role !== 'ADMIN' && r.role !== 'SUPER_ADMIN') return logout(); return refresh(true).then(function () { timer = setInterval(refresh, 4000); }); }).catch(function () { render(); });
  }
})();
