package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

import static com.mundiapolis.transport.web.Domain.error;

/** Driver GPS link (no account): bind the phone once, then send positions only while the admin's trip is running. */
@RestController
@RequestMapping("/api/track/{token}")
public class TrackController {
    private final Domain d;

    public TrackController(Domain d) {
        this.d = d;
    }

    private Driver me(String token) {
        Driver dr = d.drivers.findByTrackToken(Domain.sha256(token));
        if (dr == null || !dr.active) throw error(HttpStatus.NOT_FOUND, "Lien invalide ou révoqué.");
        return dr;
    }

    private Driver bound(String token, String device) {
        Driver dr = me(token);
        if (dr.trackDevice == null || !dr.trackDevice.equals(Domain.sha256(device)))
            throw error(HttpStatus.FORBIDDEN, "Appareil non autorisé. Demandez un nouveau lien.");
        return dr;
    }

    private Trip running(Driver dr) {
        for (Bus b : d.buses.findByDriverId(dr.id))
            for (Trip t : d.sortedTrips())
                if (t.busCode.equals(b.code) && "EN_COURS".equals(t.status)) return t;
        return null;
    }

    /** The first device to authorize owns the link until it is regenerated or revoked. */
    @PostMapping("/authorize")
    public synchronized Map<String, Object> authorize(@PathVariable String token, @RequestHeader("X-Device") String device) {
        Driver dr = me(token);
        if (dr.trackDevice == null) {
            if (device.length() < 32) throw error(HttpStatus.BAD_REQUEST, "Appareil invalide.");
            if (dr.trackExpiresAt == null || Instant.now().isAfter(dr.trackExpiresAt))
                throw error(HttpStatus.NOT_FOUND, "Lien expiré. Demandez un nouveau lien.");
            dr.trackDevice = Domain.sha256(device);
            d.drivers.save(dr);
        }
        return status(token, device);
    }

    @GetMapping("/status")
    public Map<String, Object> status(@PathVariable String token, @RequestHeader("X-Device") String device) {
        return Map.of("active", running(bound(token, device)) != null);
    }

    /** body: lat, lng, accuracy (metres, optional) */
    @PostMapping("/position")
    public Map<String, Object> position(@PathVariable String token, @RequestHeader("X-Device") String device,
                                        @RequestBody Map<String, Object> body) {
        Trip t = running(bound(token, device));
        if (t == null) throw error(HttpStatus.CONFLICT, "Aucun trajet en cours.");
        double lat = number(body.get("lat")), lng = number(body.get("lng"));
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat == 0 && lng == 0))
            throw error(HttpStatus.BAD_REQUEST, "Position invalide.");
        if (body.get("accuracy") != null && number(body.get("accuracy")) > 200)
            throw error(HttpStatus.BAD_REQUEST, "Position trop imprécise.");
        GpsPosition last = d.positions.findFirstByTripIdOrderByTsDesc(t.id);
        boolean duplicate = last != null && last.lat == lat && last.lng == lng && last.ts.isAfter(Instant.now().minusSeconds(5));
        if (!duplicate) d.addPosition(t, lat, lng);
        return Map.of("ok", true);
    }

    private static double number(Object o) {
        try {
            double v = Double.parseDouble(String.valueOf(o));
            if (Double.isFinite(v)) return v;
        } catch (NumberFormatException e) {
            // rejected below
        }
        throw error(HttpStatus.BAD_REQUEST, "Position invalide.");
    }
}
