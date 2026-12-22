package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.*;
import com.mundiapolis.transport.repo.*;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/** Shared business rules and JSON views used by the REST controllers. */
@Service
public class Domain {
    public record Stop(String name, double lat, double lng) {}

    public static final double AVERAGE_SPEED_KMH = 25.0;
    public static final long GPS_LOST_SECONDS = 30;

    public final AccountRepo accounts;
    public final StudentRepo students;
    public final LineRepo lines;
    public final BusRepo buses;
    public final DriverRepo drivers;
    public final TripRepo trips;
    public final GpsPositionRepo positions;
    public final ComplaintRepo complaints;
    public final NotificationRepo notifications;
    public final SettingRepo settings;
    public final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    public Domain(AccountRepo accounts, StudentRepo students, LineRepo lines, BusRepo buses, DriverRepo drivers,
                  TripRepo trips, GpsPositionRepo positions, ComplaintRepo complaints,
                  NotificationRepo notifications, SettingRepo settings) {
        this.accounts = accounts;
        this.students = students;
        this.lines = lines;
        this.buses = buses;
        this.drivers = drivers;
        this.trips = trips;
        this.positions = positions;
        this.complaints = complaints;
        this.notifications = notifications;
        this.settings = settings;
    }

    // ---------- helpers ----------
    public static ResponseStatusException error(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }

    public static String str(Map<String, Object> body, String key) {
        Object v = body.get(key);
        return v == null ? "" : String.valueOf(v).trim();
    }

    public String tempPassword() {
        String alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 8; i++) sb.append(alphabet.charAt(random.nextInt(alphabet.length())));
        return sb.toString();
    }

    /** 192-bit URL-safe secret for a driver GPS link. */
    public String newToken() {
        byte[] b = new byte[24];
        random.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    public static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                    .digest(s.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Stores only the hash; the returned secret is shown once. The previous link and device stop working. */
    public String issueLink(Driver dr) {
        String token = newToken();
        dr.trackToken = sha256(token);
        dr.trackDevice = null;
        dr.trackExpiresAt = Instant.now().plus(Duration.ofHours(72));
        drivers.save(dr);
        return token;
    }

    /** Keeps the daily trips (morning + afternoon) of a bus in line with the line it serves. */
    public void syncTrips(Bus b) {
        List<Trip> all = trips.findAll();
        Set<String> ids = new HashSet<>();
        for (Trip t : all) ids.add(t.id);
        for (Trip t : all)
            if (t.busCode.equals(b.code) && "PREVU".equals(t.status) && !t.lineCode.equals(b.lineCode)) { trips.delete(t); ids.remove(t.id); }
        if (b.lineCode == null || b.lineCode.isBlank()) return;
        Line l = lines.findById(b.lineCode).orElse(null);
        if (l == null) return;
        for (String period : new String[]{"Matin", "Après-midi"}) {
            boolean exists = false;
            for (Trip t : all) if (t.busCode.equals(b.code) && t.lineCode.equals(b.lineCode) && t.period.equals(period)) exists = true;
            if (exists) continue;
            Trip t = new Trip();
            t.id = nextId("T", ids);
            ids.add(t.id);
            t.lineCode = l.code;
            t.period = period;
            t.departure = "Matin".equals(period) ? l.morning : l.afternoon;
            t.busCode = b.code;
            t.status = "PREVU";
            trips.save(t);
        }
    }

    /** "ok", "waiting" (no position yet) or "lost" (no position for 30 s) for a running trip. */
    public String signalOf(Trip t) {
        GpsPosition p = positions.findFirstByTripIdOrderByTsDesc(t.id);
        if (p == null) return Duration.between(t.startedAt == null ? Instant.now() : t.startedAt, Instant.now()).getSeconds() > GPS_LOST_SECONDS ? "lost" : "waiting";
        return Duration.between(p.ts, Instant.now()).getSeconds() > GPS_LOST_SECONDS ? "lost" : "ok";
    }

    public static String normalizePhone(String phone) {
        return phone == null ? "" : phone.replaceAll("[\\s.-]", "");
    }

    public String nextId(String prefix, Set<String> existing) {
        int n = existing.size() + 1;
        while (existing.contains(prefix + n)) n++;
        return prefix + n;
    }

    public Account createAccount(String username, String password, String role, String displayName, boolean mustChange) {
        Account a = new Account();
        a.username = username;
        a.passwordHash = encoder.encode(password);
        a.role = role;
        a.displayName = displayName;
        a.active = true;
        a.mustChange = mustChange;
        return accounts.save(a);
    }

    public String setting(String name, String fallback) {
        return settings.findById(name).map(s -> s.val).orElse(fallback);
    }

    public boolean flag(String name, boolean fallback) {
        return Boolean.parseBoolean(setting(name, String.valueOf(fallback)));
    }

    public void putSetting(String name, String val) {
        Setting s = new Setting();
        s.name = name;
        s.val = val;
        settings.save(s);
    }

    public Map<String, Object> settingsView() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("coursOff", flag("coursOff", true));
        m.put("limiteMidi", flag("limiteMidi", false));
        m.put("controle", flag("controle", true));
        m.put("alerte10", flag("alerte10", true));
        m.put("univ", setting("univ", "Université Mundiapolis"));
        m.put("service", setting("service", "06:00 – 20:00"));
        m.put("capDefaut", Integer.parseInt(setting("capDefaut", "30")));
        return m;
    }

    // ---------- geography ----------
    public List<Stop> parseStops(Line l) {
        List<Stop> out = new ArrayList<>();
        if (l.stops == null || l.stops.isBlank()) return out;
        for (String part : l.stops.split("\\|")) {
            String[] f = part.split(";");
            if (f.length >= 3) out.add(new Stop(f[0], Double.parseDouble(f[1]), Double.parseDouble(f[2])));
        }
        return out;
    }

    /** Stops without the final campus point. */
    public List<Stop> stopsOnly(Line l) {
        List<Stop> all = parseStops(l);
        return all.size() > 1 ? all.subList(0, all.size() - 1) : all;
    }

    public static double distanceKm(double lat1, double lng1, double lat2, double lng2) {
        double r = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1), dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * r * Math.asin(Math.sqrt(a));
    }

    public Stop studentStop(Student s, Line l) {
        for (Stop st : stopsOnly(l)) if (st.name().equals(s.stop)) return st;
        List<Stop> all = stopsOnly(l);
        return all.isEmpty() ? null : all.get(0);
    }

    // ---------- views ----------
    public Map<String, Object> lineView(Line l) {
        Map<String, Object> m = new LinkedHashMap<>();
        List<String> names = new ArrayList<>();
        List<Map<String, Object>> geo = new ArrayList<>();
        for (Stop s : parseStops(l)) {
            Map<String, Object> g = new LinkedHashMap<>();
            g.put("name", s.name());
            g.put("lat", s.lat());
            g.put("lng", s.lng());
            geo.add(g);
        }
        for (Stop s : stopsOnly(l)) names.add(s.name());
        m.put("id", l.code);
        m.put("name", l.name);
        m.put("stops", names);
        m.put("geo", geo);
        m.put("morning", l.morning);
        m.put("afternoon", l.afternoon);
        return m;
    }

    public Map<String, Object> busView(Bus b) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", b.code);
        m.put("plate", b.plate);
        m.put("cap", b.capacity);
        m.put("status", b.status);
        m.put("driver", b.driverId);
        m.put("line", b.lineCode);
        return m;
    }

    public Map<String, Object> driverView(Driver d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", d.id);
        m.put("name", d.name);
        m.put("phone", d.phone);
        m.put("active", d.active);
        m.put("gps", d.trackToken == null ? "Aucun lien" : d.trackDevice != null ? "Autorisé" : "En attente");
        return m;
    }

    public Map<String, Object> studentView(Student s) {
        Account a = accounts.findById(s.studentNumber).orElse(null);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.studentNumber);
        m.put("name", s.name);
        m.put("line", s.lineCode);
        m.put("stop", s.stop);
        m.put("bus", s.busCode);
        m.put("first", a != null && a.mustChange ? "En attente" : "Effectuée");
        m.put("active", a == null || a.active);
        return m;
    }

    public Map<String, Object> tripView(Trip t) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", t.id);
        m.put("line", t.lineCode);
        m.put("period", t.period);
        m.put("time", t.departure);
        m.put("bus", t.busCode);
        m.put("status", switch (t.status) {
            case "EN_COURS" -> "En cours";
            case "TERMINE" -> "Terminé";
            default -> "Prévu";
        });
        return m;
    }

    public Map<String, Object> complaintView(Complaint c) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", c.id);
        m.put("student", c.studentNumber);
        m.put("subject", c.subject);
        m.put("desc", c.description);
        m.put("status", c.status);
        m.put("reply", c.reply == null ? "" : c.reply);
        m.put("at", c.createdAt.toString());
        return m;
    }

    public Map<String, Object> notificationView(Notification n) {
        Map<String, Object> m = new LinkedHashMap<>();
        String dest = "ALL".equals(n.target) ? "Tous les étudiants"
                : n.target.startsWith("L") ? "Ligne " + n.target : n.target;
        m.put("id", n.id);
        m.put("origin", n.origin.toLowerCase());
        m.put("kind", n.kind);
        m.put("type", n.type);
        m.put("title", n.title);
        m.put("msg", n.message);
        m.put("to", "ALL".equals(n.target) ? "all" : n.target);
        m.put("dest", dest);
        m.put("at", n.createdAt.toString());
        return m;
    }

    public List<Trip> sortedTrips() {
        List<Trip> all = new ArrayList<>(trips.findAll());
        all.sort(Comparator.comparing((Trip t) -> "Matin".equals(t.period) ? 0 : 1)
                .thenComparing(t -> t.departure == null ? "" : t.departure)
                .thenComparing(t -> t.id));
        return all;
    }

    // ---------- notifications ----------
    public Notification notify(String origin, String kind, String type, String title, String message, String target, String tripId) {
        Notification n = new Notification();
        n.origin = origin;
        n.kind = kind;
        n.type = type;
        n.title = title;
        n.message = message;
        n.target = target;
        n.createdAt = Instant.now();
        n.tripId = tripId;
        return notifications.save(n);
    }

    // ---------- trips and live tracking ----------
    public Trip startTrip(Trip t) {
        if (!"PREVU".equals(t.status)) throw error(HttpStatus.CONFLICT, "Ce trajet n'est pas prévu");
        Bus b = buses.findById(t.busCode).orElseThrow(() -> error(HttpStatus.CONFLICT, "Bus introuvable"));
        if (b.driverId == null || b.driverId.isBlank())
            throw error(HttpStatus.CONFLICT, "Affectez d'abord un chauffeur au bus " + b.code);
        for (Trip other : trips.findAll())
            if (other.busCode.equals(t.busCode) && "EN_COURS".equals(other.status))
                throw error(HttpStatus.CONFLICT, "Ce bus a déjà un trajet en cours");
        // trip ids are reused every day: forget yesterday's positions so they are never shown as the live bus
        positions.deleteAll(positions.findByTripId(t.id));
        t.status = "EN_COURS";
        t.startedAt = Instant.now();
        t.endedAt = null;
        trips.save(t);
        String when = "Matin".equals(t.period) ? "tournée du matin" : "tournée de l'après-midi";
        notify("SYSTEM", "commence", "Trajet commencé", "Trajet commencé",
                "Votre bus " + t.lineCode + " a commencé sa " + when + ".", t.lineCode, t.id);
        return t;
    }

    public Trip endTrip(Trip t) {
        t.status = "TERMINE";
        t.endedAt = Instant.now();
        return trips.save(t);
    }

    public Trip liveTripOfLine(String lineCode) {
        for (Trip t : sortedTrips()) if (t.lineCode.equals(lineCode) && "EN_COURS".equals(t.status)) return t;
        return null;
    }

    public Trip nextTripOfLine(String lineCode) {
        for (Trip t : sortedTrips()) if (t.lineCode.equals(lineCode) && "PREVU".equals(t.status)) return t;
        return null;
    }

    public GpsPosition addPosition(Trip t, double lat, double lng) {
        if (!"EN_COURS".equals(t.status)) throw error(HttpStatus.CONFLICT, "Le trajet n'est pas en cours");
        GpsPosition p = new GpsPosition();
        p.tripId = t.id;
        p.busCode = t.busCode;
        p.lat = lat;
        p.lng = lng;
        p.ts = Instant.now();
        positions.save(p);
        if (flag("alerte10", true)) approachAlerts(t, p);
        return p;
    }

    private void approachAlerts(Trip t, GpsPosition p) {
        Line l = lines.findById(t.lineCode).orElse(null);
        if (l == null) return;
        for (Student s : students.findByLineCode(t.lineCode)) {
            Stop st = studentStop(s, l);
            if (st == null) continue;
            double min = distanceKm(p.lat, p.lng, st.lat(), st.lng()) / AVERAGE_SPEED_KMH * 60.0;
            if (min <= 10 && !notifications.existsByTripIdAndTargetAndKind(t.id, s.studentNumber, "approche")) {
                String where = s.stop;
                notify("SYSTEM", "approche", "Bus en approche", "Bus en approche",
                        "Votre bus est à " + Math.max(1, (int) Math.round(min)) + " minutes de l'arrêt " + where + ".",
                        s.studentNumber, t.id);
            }
        }
    }

    /** Live tracking block shown to a student of the line. */
    public Map<String, Object> liveView(Student s, Line l) {
        Map<String, Object> m = new LinkedHashMap<>();
        Trip t = liveTripOfLine(s.lineCode);
        m.put("active", t != null);
        if (t == null) return m;
        Bus b = buses.findById(t.busCode).orElse(null);
        Driver d = b != null && b.driverId != null ? drivers.findById(b.driverId).orElse(null) : null;
        GpsPosition p = positions.findFirstByTripIdOrderByTsDesc(t.id);
        m.put("tripId", t.id);
        m.put("period", t.period);
        m.put("bus", t.busCode);
        m.put("driverName", d == null ? "" : d.name);
        if (p != null) {
            m.put("lat", p.lat);
            m.put("lng", p.lng);
            m.put("ts", p.ts.toString());
            boolean lost = Duration.between(p.ts, Instant.now()).getSeconds() > GPS_LOST_SECONDS;
            m.put("lost", lost);
            Stop st = studentStop(s, l);
            if (st != null) {
                double km = distanceKm(p.lat, p.lng, st.lat(), st.lng());
                m.put("etaMin", (int) Math.round(km / AVERAGE_SPEED_KMH * 60.0));
                m.put("arrived", km < 0.08);
            }
        } else {
            m.put("lost", false);
            m.put("waiting", true);
        }
        return m;
    }

    /** Trips are daily: reset every night at 00:00. */
    @Scheduled(cron = "0 0 0 * * *")
    public void resetTrips() {
        for (Trip t : trips.findAll()) {
            t.status = "PREVU";
            t.startedAt = null;
            t.endedAt = null;
            trips.save(t);
        }
        Instant cutoff = Instant.now().minus(Duration.ofDays(7));
        positions.deleteAll(positions.findAll().stream().filter(p -> p.ts.isBefore(cutoff)).toList());
    }
}
