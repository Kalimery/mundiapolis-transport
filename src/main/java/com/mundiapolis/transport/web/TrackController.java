package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.*;

import static com.mundiapolis.transport.web.Domain.error;

/** GPS page opened by the driver from the link the admin gives (no account): start trip, send position every 10 s, end trip. */
@RestController
@RequestMapping("/api/track/{token}")
public class TrackController {
    private final Domain d;

    public TrackController(Domain d) {
        this.d = d;
    }

    private Driver me(String token) {
        Driver dr = token == null || token.length() < 20 ? null : d.drivers.findByTrackToken(token);
        if (dr == null || !dr.active) throw error(HttpStatus.NOT_FOUND, "Lien invalide ou chauffeur désactivé.");
        return dr;
    }

    private Bus busOf(Driver dr) {
        List<Bus> list = d.buses.findByDriverId(dr.id);
        return list.isEmpty() ? null : list.get(0);
    }

    private Trip tripOf(Bus b) {
        if (b == null) return null;
        Trip planned = null;
        for (Trip t : d.sortedTrips()) {
            if (!t.busCode.equals(b.code)) continue;
            if ("EN_COURS".equals(t.status)) return t;
            if ("PREVU".equals(t.status) && planned == null) planned = t;
        }
        return planned;
    }

    @GetMapping("/me")
    public Map<String, Object> info(@PathVariable String token) {
        Driver dr = me(token);
        Bus b = busOf(dr);
        Trip t = tripOf(b);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("driver", d.driverView(dr));
        m.put("bus", b == null ? null : d.busView(b));
        m.put("trip", t == null ? null : d.tripView(t));
        if (t != null) {
            Line l = d.lines.findById(t.lineCode).orElse(null);
            m.put("line", l == null ? null : d.lineView(l));
        }
        return m;
    }

    @PostMapping("/trip/start")
    public Map<String, Object> start(@PathVariable String token) {
        Driver dr = me(token);
        Trip t = tripOf(busOf(dr));
        if (t == null) throw error(HttpStatus.CONFLICT, "Aucun trajet prévu pour votre bus.");
        if ("PREVU".equals(t.status)) d.startTrip(t);
        return d.tripView(t);
    }

    /** body: lat, lng */
    @PostMapping("/position")
    public Map<String, Object> position(@PathVariable String token, @RequestBody Map<String, Object> body) {
        Driver dr = me(token);
        Trip t = tripOf(busOf(dr));
        if (t == null || !"EN_COURS".equals(t.status)) throw error(HttpStatus.CONFLICT, "Aucun trajet en cours.");
        double lat, lng;
        try {
            lat = Double.parseDouble(String.valueOf(body.get("lat")));
            lng = Double.parseDouble(String.valueOf(body.get("lng")));
        } catch (NumberFormatException e) {
            throw error(HttpStatus.BAD_REQUEST, "Position invalide.");
        }
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) throw error(HttpStatus.BAD_REQUEST, "Position invalide.");
        d.addPosition(t, lat, lng);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true);
        return m;
    }

    @PostMapping("/trip/end")
    public Map<String, Object> end(@PathVariable String token) {
        Driver dr = me(token);
        Trip t = tripOf(busOf(dr));
        if (t == null || !"EN_COURS".equals(t.status)) throw error(HttpStatus.CONFLICT, "Aucun trajet en cours.");
        d.endTrip(t);
        return d.tripView(t);
    }
}
