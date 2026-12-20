package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.*;
import com.mundiapolis.transport.security.Guard;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.*;

import static com.mundiapolis.transport.web.Domain.error;
import static com.mundiapolis.transport.web.Domain.str;

/** Back-office API. Every method starts with a role check done on the server. */
@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private final Domain d;

    public AdminController(Domain d) {
        this.d = d;
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put(String.valueOf(kv[i]), kv[i + 1]);
        return m;
    }

    // ---------- everything the back-office displays ----------
    @GetMapping("/snapshot")
    public Map<String, Object> snapshot(HttpServletRequest req) {
        Account me = Guard.staff(req);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("me", map("name", me.displayName, "role", me.role, "username", me.username));
        List<Object> lines = new ArrayList<>();
        d.lines.findAll().stream().sorted(Comparator.comparing(l -> l.code)).forEach(l -> lines.add(d.lineView(l)));
        m.put("lines", lines);
        List<Object> buses = new ArrayList<>();
        d.buses.findAll().stream().sorted(Comparator.comparing(b -> b.code)).forEach(b -> buses.add(d.busView(b)));
        m.put("buses", buses);
        List<Object> drivers = new ArrayList<>();
        d.drivers.findAll().stream().sorted(Comparator.comparingInt(x -> Integer.parseInt(x.id.substring(1))))
                .forEach(x -> {
                    if (x.trackToken == null || x.trackToken.isBlank()) { x.trackToken = d.newToken(); d.drivers.save(x); }
                    Map<String, Object> v = d.driverView(x);
                    v.put("token", x.trackToken);
                    drivers.add(v);
                });
        m.put("drivers", drivers);
        List<Object> students = new ArrayList<>();
        d.students.findAll().stream().sorted(Comparator.comparing(s -> s.studentNumber))
                .forEach(s -> students.add(d.studentView(s)));
        m.put("students", students);
        List<Object> accounts = new ArrayList<>();
        for (Account a : d.accounts.findAll()) {
            if ("STUDENT".equals(a.role) || "DRIVER".equals(a.role)) continue;
            accounts.add(map("kind", "admin", "ref", a.username, "name", a.displayName,
                    "role", switch (a.role) {
                        case "SUPER_ADMIN" -> "Super-administrateur";
                        default -> "Administrateur";
                    }, "first", a.mustChange ? "En attente" : "Effectuée", "active", a.active));
        }
        m.put("accounts", accounts);
        List<Object> trips = new ArrayList<>();
        for (Trip t : d.sortedTrips()) trips.add(d.tripView(t));
        m.put("trips", trips);
        List<Object> claims = new ArrayList<>();
        for (Complaint c : d.complaints.findAllByOrderByCreatedAtDesc()) claims.add(d.complaintView(c));
        m.put("claims", claims);
        List<Object> notifs = new ArrayList<>();
        for (Notification n : d.notifications.findAllByOrderByIdDesc()) notifs.add(d.notificationView(n));
        m.put("notifs", notifs);
        m.put("settings", d.settingsView());
        m.put("inbox", inbox());
        m.put("week", List.of(List.of("Lun", 212), List.of("Mar", 231), List.of("Mer", 224), List.of("Jeu", 240), List.of("Ven", 198)));
        return m;
    }

    // ---------- buses ----------
    /** body: plate, cap, status, line, driver (all optional except plate) */
    @PostMapping("/buses")
    public Map<String, Object> addBus(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        Set<String> codes = new HashSet<>();
        d.buses.findAll().forEach(x -> codes.add(x.code));
        int n = codes.size() + 1;
        String code;
        do {
            code = "BUS-" + (n < 10 ? "0" + n : String.valueOf(n));
            n++;
        } while (codes.contains(code));
        Bus bus = new Bus();
        bus.code = code;
        return saveBus(bus, b);
    }

    @PutMapping("/buses/{code}")
    public Map<String, Object> editBus(HttpServletRequest req, @PathVariable String code, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        return saveBus(d.buses.findById(code).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Bus introuvable")), b);
    }

    private Map<String, Object> saveBus(Bus bus, Map<String, Object> b) {
        String plate = str(b, "plate");
        if (plate.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "La plaque est obligatoire.");
        int cap;
        try {
            cap = Integer.parseInt(str(b, "cap"));
        } catch (NumberFormatException e) {
            cap = Integer.parseInt(d.setting("capDefaut", "30"));
        }
        if (cap < 1 || cap > 200) throw error(HttpStatus.BAD_REQUEST, "Capacité invalide.");
        String status = str(b, "status");
        if (!List.of("Active", "Maintenance", "Inactif", "Disponible").contains(status))
            throw error(HttpStatus.BAD_REQUEST, "Statut invalide.");
        String driverId = str(b, "driver");
        if (!driverId.isEmpty()) {
            Driver dr = d.drivers.findById(driverId).orElseThrow(() -> error(HttpStatus.BAD_REQUEST, "Chauffeur introuvable."));
            if (!dr.active) throw error(HttpStatus.CONFLICT, dr.name + " est désactivé.");
        for (Bus other : d.buses.findByDriverId(dr.id))
                if (!other.code.equals(bus.code)) throw error(HttpStatus.CONFLICT, dr.name + " conduit déjà " + other.code + ".");
        }
        String lineCode = str(b, "line");
        if (!lineCode.isEmpty() && !d.lines.existsById(lineCode)) throw error(HttpStatus.BAD_REQUEST, "Ligne introuvable.");
        bus.plate = plate;
        bus.capacity = cap;
        bus.status = status;
        bus.driverId = driverId.isEmpty() ? null : driverId;
        bus.lineCode = lineCode.isEmpty() ? null : lineCode;
        Bus saved = d.buses.save(bus);
        d.syncTrips(saved);
        return d.busView(saved);
    }

    // ---------- drivers ----------
    /** body: name, phone. Creates the driver (no login) with a private GPS link token. */
    @PostMapping("/drivers")
    public Map<String, Object> addDriver(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        String name = str(b, "name"), phone = str(b, "phone");
        if (name.isEmpty() || phone.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Nom et téléphone obligatoires.");
        String user = Domain.normalizePhone(phone);
        if (user.length() < 8) throw error(HttpStatus.BAD_REQUEST, "Numéro de téléphone invalide.");
        Set<String> ids = new HashSet<>();
        for (Driver x : d.drivers.findAll()) {
            ids.add(x.id);
            if (Domain.normalizePhone(x.phone).equals(user)) throw error(HttpStatus.CONFLICT, "Ce numéro est déjà enregistré.");
        }
        Driver dr = new Driver();
        dr.id = d.nextId("D", ids);
        dr.name = name;
        dr.phone = phone;
        dr.active = true;
        dr.trackToken = d.newToken();
        d.drivers.save(dr);
        Map<String, Object> v = d.driverView(dr);
        v.put("token", dr.trackToken);
        return v;
    }

    /** Edit name/phone of a driver. */
    @PutMapping("/drivers/{id}")
    public Map<String, Object> editDriver(HttpServletRequest req, @PathVariable String id, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        Driver dr = d.drivers.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Chauffeur introuvable"));
        String name = str(b, "name"), phone = str(b, "phone");
        if (name.isEmpty() || Domain.normalizePhone(phone).length() < 8) throw error(HttpStatus.BAD_REQUEST, "Nom et téléphone valides obligatoires.");
        for (Driver x : d.drivers.findAll())
            if (!x.id.equals(id) && Domain.normalizePhone(x.phone).equals(Domain.normalizePhone(phone)))
                throw error(HttpStatus.CONFLICT, "Ce numéro est déjà enregistré.");
        dr.name = name;
        dr.phone = phone;
        return d.driverView(d.drivers.save(dr));
    }

    /** Invalidates the old GPS link and issues a new one (lost or shared phone). */
    @PostMapping("/drivers/{id}/token")
    public Map<String, Object> newLink(HttpServletRequest req, @PathVariable String id) {
        Guard.staff(req);
        Driver dr = d.drivers.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Chauffeur introuvable"));
        dr.trackToken = d.newToken();
        d.drivers.save(dr);
        return map("token", dr.trackToken);
    }

    /** body: bus, driver */
    @PostMapping("/assign")
    public Map<String, Object> assign(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        Bus bus = d.buses.findById(str(b, "bus")).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Bus introuvable"));
        Driver dr = d.drivers.findById(str(b, "driver")).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Chauffeur introuvable"));
        for (Bus other : d.buses.findByDriverId(dr.id))
            if (!other.code.equals(bus.code)) throw error(HttpStatus.CONFLICT, dr.name + " conduit déjà " + other.code + ".");
        bus.driverId = dr.id;
        if ("Disponible".equals(bus.status)) bus.status = "Active";
        return d.busView(d.buses.save(bus));
    }

    // ---------- lines ----------
    /**
     * Stops text: one stop per line, "Name ; latitude ; longitude". For an existing stop the coordinates may be omitted.
     * Returns the encoded stops (without the campus).
     */
    private List<String> buildStops(String text, List<Domain.Stop> known) {
        List<String> parts = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String raw : text.split("\\R")) {
            String r = raw.trim();
            if (r.isEmpty()) continue;
            String[] f = r.split("[;\\t]");
            String n = f[0].trim().replace("|", " ");
            if (n.isEmpty()) continue;
            if (!seen.add(n.toLowerCase())) throw error(HttpStatus.BAD_REQUEST, "Arrêt en double : " + n);
            double la, ln;
            if (f.length >= 3) {
                try {
                    la = Double.parseDouble(f[1].trim().replace(',', '.'));
                    ln = Double.parseDouble(f[2].trim().replace(',', '.'));
                } catch (NumberFormatException e) {
                    throw error(HttpStatus.BAD_REQUEST, "Coordonnées invalides pour l'arrêt " + n + ".");
                }
                if (la < -90 || la > 90 || ln < -180 || ln > 180) throw error(HttpStatus.BAD_REQUEST, "Coordonnées hors limites pour l'arrêt " + n + ".");
            } else {
                Domain.Stop k = null;
                for (Domain.Stop s0 : known) if (s0.name().equals(n)) k = s0;
                if (k == null) throw error(HttpStatus.BAD_REQUEST, "Indiquez la latitude et la longitude de l'arrêt " + n + " (format : Nom ; lat ; lng).");
                la = k.lat();
                ln = k.lng();
            }
            parts.add(n + ";" + la + ";" + ln);
        }
        if (parts.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Indiquez au moins un arrêt.");
        return parts;
    }

    private static void checkTimes(String am, String pm) {
        if (!am.matches("([01]\\d|2[0-3]):[0-5]\\d") || !pm.matches("([01]\\d|2[0-3]):[0-5]\\d"))
            throw error(HttpStatus.BAD_REQUEST, "Horaire invalide (HH:mm).");
    }

    /** body: name, morning, afternoon, stops. The code (L05...) is generated; the terminus is the campus shared by all lines. */
    @PostMapping("/lines")
    public Map<String, Object> createLine(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        String name = str(b, "name"), am = str(b, "morning"), pm = str(b, "afternoon");
        if (name.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Le nom de la ligne est obligatoire.");
        checkTimes(am, pm);
        int max = 0;
        Domain.Stop campus = null;
        List<Domain.Stop> known = new ArrayList<>();
        for (Line x : d.lines.findAll()) {
            try { max = Math.max(max, Integer.parseInt(x.code.substring(1))); } catch (NumberFormatException e) { /* custom code */ }
            List<Domain.Stop> all = d.parseStops(x);
            if (!all.isEmpty()) { campus = all.get(all.size() - 1); known.addAll(all); }
        }
        if (campus == null) campus = new Domain.Stop("Campus Mundiapolis", 33.4700, -7.5900);
        List<String> parts = buildStops(str(b, "stops"), known);
        parts.add(campus.name() + ";" + campus.lat() + ";" + campus.lng());
        Line l = new Line();
        l.code = String.format("L%02d", max + 1);
        l.name = name;
        l.stops = String.join("|", parts);
        l.morning = am;
        l.afternoon = pm;
        d.lines.save(l);
        return d.lineView(l);
    }

    /** body: name, morning, afternoon, stops (see buildStops). */
    @PutMapping("/lines/{code}")
    public Map<String, Object> editLine(HttpServletRequest req, @PathVariable String code, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        Line l = d.lines.findById(code).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Ligne introuvable"));
        String am = str(b, "morning"), pm = str(b, "afternoon"), name = str(b, "name");
        checkTimes(am, pm);
        List<Domain.Stop> old = d.parseStops(l);
        Domain.Stop campus = old.get(old.size() - 1);
        List<String> parts = buildStops(str(b, "stops"), old);
        parts.add(campus.name() + ";" + campus.lat() + ";" + campus.lng());
        l.stops = String.join("|", parts);
        if (!name.isEmpty()) l.name = name;
        l.morning = am;
        l.afternoon = pm;
        d.lines.save(l);
        for (Trip t : d.trips.findAll()) {
            if (t.lineCode.equals(l.code) && "PREVU".equals(t.status)) {
                t.departure = "Matin".equals(t.period) ? am : pm;
                d.trips.save(t);
            }
        }
        return d.lineView(l);
    }

    // ---------- inbox: what the administration has to look at ----------
    private List<Object> inbox() {
        List<Object> out = new ArrayList<>();
        for (Complaint c : d.complaints.findAllByOrderByCreatedAtDesc()) {
            if (!"Envoyé".equals(c.status)) continue;
            Student s = d.students.findById(c.studentNumber).orElse(null);
            out.add(map("kind", "reclamation", "title", "Nouvelle réclamation " + c.id,
                    "msg", (s == null ? c.studentNumber : s.name) + " : " + c.subject, "at", c.createdAt.toString(), "page", "reclamations"));
        }
        for (Trip t : d.sortedTrips()) {
            Bus bus = d.buses.findById(t.busCode).orElse(null);
            if ("EN_COURS".equals(t.status) && "lost".equals(d.signalOf(t)))
                out.add(map("kind", "gps", "title", "Signal GPS perdu",
                        "msg", "Ligne " + t.lineCode + " · " + t.busCode + " : aucune position reçue depuis plus de 30 s.", "at", java.time.Instant.now().toString(), "page", "trajets"));
            if ("PREVU".equals(t.status) && (bus == null || bus.driverId == null || bus.driverId.isBlank()))
                out.add(map("kind", "chauffeur", "title", "Chauffeur requis",
                        "msg", "Ligne " + t.lineCode + " · " + t.period + " (" + t.departure + ") : " + t.busCode + " n'a pas de chauffeur.", "at", java.time.Instant.now().toString(), "page", "chauffeurs"));
        }
        return out;
    }

    // ---------- students ----------
    /** body: csv with one student per line: "MU-2025-0101 ; Name ; L01 ; Stop" */
    @PostMapping("/students/import")
    public Map<String, Object> importStudents(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        List<String[]> rows = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int n = 0;
        for (String raw : str(b, "csv").split("\\R")) {
            n++;
            String r = raw.trim();
            if (r.isEmpty()) continue;
            String[] c = r.split("[;,\\t]");
            for (int i = 0; i < c.length; i++) c[i] = c[i].trim();
            if (c.length < 4 || !c[0].matches("MU-\\d{4}-\\d{4}") || !d.lines.existsById(c[2]))
                throw error(HttpStatus.BAD_REQUEST, "Ligne " + n + " invalide : " + r);
            if (d.students.existsById(c[0]) || !seen.add(c[0]))
                throw error(HttpStatus.CONFLICT, "Ligne " + n + " : " + c[0] + " existe déjà.");
            rows.add(c);
        }
        if (rows.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Aucun étudiant à importer.");
        List<Object> created = new ArrayList<>();
        for (String[] c : rows) {
            Student s = new Student();
            s.studentNumber = c[0];
            s.name = c[1];
            s.lineCode = c[2];
            s.stop = c[3];
            for (Bus bus : d.buses.findAll()) {
                if (c[2].equals(bus.lineCode) && "Active".equals(bus.status) && bus.driverId != null) {
                    s.busCode = bus.code;
                    break;
                }
            }
            d.students.save(s);
            String pwd = d.tempPassword();
            d.createAccount(s.studentNumber, pwd, "STUDENT", s.name, true);
            created.add(map("id", s.studentNumber, "name", s.name, "pwd", pwd));
        }
        return map("count", created.size(), "created", created);
    }

    @PostMapping("/students/{id}/reset-password")
    public Map<String, Object> resetPassword(HttpServletRequest req, @PathVariable String id) {
        Guard.staff(req);
        Student s = d.students.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Étudiant introuvable"));
        Account a = d.accounts.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Compte introuvable"));
        String pwd = d.tempPassword();
        a.passwordHash = d.encoder.encode(pwd);
        a.mustChange = true;
        d.accounts.save(a);
        return map("id", s.studentNumber, "name", s.name, "pwd", pwd);
    }

    // ---------- accounts ----------
    /** body: name, email, role (Administrateur | Super-administrateur). Super-administrator only. */
    @PostMapping("/accounts")
    public Map<String, Object> createAdmin(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.superAdmin(req);
        String name = str(b, "name"), email = str(b, "email").toLowerCase();
        if (name.isEmpty() || !email.contains("@")) throw error(HttpStatus.BAD_REQUEST, "Nom et e-mail valides obligatoires.");
        if (d.accounts.existsById(email)) throw error(HttpStatus.CONFLICT, "Ce compte existe déjà.");
        String pwd = d.tempPassword();
        d.createAccount(email, pwd, "Super-administrateur".equals(str(b, "role")) ? "SUPER_ADMIN" : "ADMIN", name, true);
        return map("ref", email, "name", name, "pwd", pwd);
    }

    /** body: kind (student | driver | admin), ref. Admin accounts can only be toggled by a super-administrator. */
    @PostMapping("/accounts/toggle")
    public Map<String, Object> toggle(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Account me = Guard.staff(req);
        String kind = str(b, "kind"), ref = str(b, "ref");
        if ("admin".equals(kind)) {
            Guard.superAdmin(req);
            if (me.username.equals(ref)) throw error(HttpStatus.CONFLICT, "Vous ne pouvez pas désactiver votre propre compte.");
        }
        if ("driver".equals(kind)) {
            Driver dr = d.drivers.findById(ref).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Chauffeur introuvable"));
            dr.active = !dr.active;
            d.drivers.save(dr);
            return map("active", dr.active);
        }
        Account a = d.accounts.findById(ref).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Compte introuvable"));
        a.active = !a.active;
        d.accounts.save(a);
        return map("active", a.active);
    }

    // ---------- trips ----------
    @PostMapping("/trips/{id}/start")
    public Map<String, Object> start(HttpServletRequest req, @PathVariable String id) {
        Guard.staff(req);
        Trip t = d.trips.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Trajet introuvable"));
        return d.tripView(d.startTrip(t));
    }

    @PostMapping("/trips/{id}/end")
    public Map<String, Object> end(HttpServletRequest req, @PathVariable String id) {
        Guard.staff(req);
        Trip t = d.trips.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Trajet introuvable"));
        if (!"EN_COURS".equals(t.status)) throw error(HttpStatus.CONFLICT, "Ce trajet n'est pas en cours.");
        return d.tripView(d.endTrip(t));
    }

    // ---------- complaints ----------
    /** body: status, reply. The student is notified of the change. */
    @PutMapping("/complaints/{id}")
    public Map<String, Object> reply(HttpServletRequest req, @PathVariable String id, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        Complaint c = d.complaints.findById(id).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Réclamation introuvable"));
        String status = str(b, "status");
        if (!List.of("Envoyé", "À l'étude", "En cours", "Résolu").contains(status)) throw error(HttpStatus.BAD_REQUEST, "Statut invalide.");
        c.status = status;
        c.reply = str(b, "reply");
        d.complaints.save(c);
        d.notify("SYSTEM", "maj", "Mise à jour", "Réclamation " + c.id,
                "Statut : " + c.status + (c.reply.isEmpty() ? "." : ". " + c.reply), c.studentNumber, null);
        return d.complaintView(c);
    }

    // ---------- announcements ----------
    /** body: to (ALL or line code), type (Retard | Mise à jour | Urgent | Information), message */
    @PostMapping("/notifications")
    public Map<String, Object> announce(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        String to = str(b, "to").isEmpty() ? "ALL" : str(b, "to");
        if (!"ALL".equals(to) && !d.lines.existsById(to)) throw error(HttpStatus.BAD_REQUEST, "Destinataire invalide.");
        String type = str(b, "type"), msg = str(b, "message");
        if (msg.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "Le message est obligatoire.");
        String kind = switch (type) {
            case "Retard" -> "retard";
            case "Urgent" -> "urgent";
            default -> "maj";
        };
        String title = "Retard".equals(type) ? "Retard de service" : type;
        return d.notificationView(d.notify("ADMIN", kind, type, title, msg.length() > 1000 ? msg.substring(0, 1000) : msg, to, null));
    }

    // ---------- settings ----------
    /** body: any of coursOff, limiteMidi, controle, alerte10 (booleans), univ, service, capDefaut */
    @PutMapping("/settings")
    public Map<String, Object> settings(HttpServletRequest req, @RequestBody Map<String, Object> b) {
        Guard.staff(req);
        for (String k : List.of("coursOff", "limiteMidi", "controle", "alerte10")) {
            if (b.containsKey(k)) d.putSetting(k, String.valueOf(Boolean.parseBoolean(String.valueOf(b.get(k)))));
        }
        if (b.containsKey("univ")) d.putSetting("univ", str(b, "univ"));
        if (b.containsKey("service")) d.putSetting("service", str(b, "service"));
        if (b.containsKey("capDefaut")) {
            try {
                int c = Integer.parseInt(str(b, "capDefaut"));
                if (c >= 1 && c <= 200) d.putSetting("capDefaut", String.valueOf(c));
            } catch (NumberFormatException ignored) {
                // keep the previous value
            }
        }
        return d.settingsView();
    }
}
