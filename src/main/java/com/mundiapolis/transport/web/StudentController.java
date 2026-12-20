package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.*;
import com.mundiapolis.transport.security.Guard;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

import static com.mundiapolis.transport.web.Domain.error;
import static com.mundiapolis.transport.web.Domain.str;

@RestController
@RequestMapping("/api/student")
public class StudentController {
    private final Domain d;

    public StudentController(Domain d) {
        this.d = d;
    }

    private Student me(HttpServletRequest req) {
        Account a = Guard.student(req);
        return d.students.findById(a.username).orElseThrow(() -> error(HttpStatus.NOT_FOUND, "Dossier étudiant introuvable"));
    }

    /** Everything the mobile app needs in one call; the app polls it every few seconds while tracking. */
    @GetMapping("/snapshot")
    public Map<String, Object> snapshot(HttpServletRequest req) {
        Student s = me(req);
        Line l = d.lines.findById(s.lineCode).orElseThrow();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("me", d.studentView(s));
        m.put("line", d.lineView(l));
        Trip next = d.nextTripOfLine(s.lineCode);
        m.put("nextTrip", next == null ? null : d.tripView(next));
        m.put("live", d.liveView(s, l));
        m.put("settings", d.settingsView());
        Bus b = s.busCode == null ? null : d.buses.findById(s.busCode).orElse(null);
        m.put("bus", b == null ? null : d.busView(b));
        List<Map<String, Object>> notifs = new ArrayList<>();
        for (Notification n : d.notifications.findAllByOrderByIdDesc()) {
            if ("ALL".equals(n.target) || n.target.equals(s.lineCode) || n.target.equals(s.studentNumber))
                notifs.add(d.notificationView(n));
        }
        m.put("notifs", notifs);
        List<Map<String, Object>> claims = new ArrayList<>();
        for (Complaint c : d.complaints.findByStudentNumberOrderByCreatedAtDesc(s.studentNumber)) claims.add(d.complaintView(c));
        m.put("claims", claims);
        return m;
    }

    /** body: category, subject (optional), description */
    @PostMapping("/complaints")
    public Map<String, Object> complaint(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        Student s = me(req);
        String desc = str(body, "description");
        if (desc.isEmpty()) throw error(HttpStatus.BAD_REQUEST, "La description est obligatoire.");
        String subject = str(body, "subject").isEmpty() ? str(body, "category") : str(body, "subject");
        if (subject.isEmpty()) subject = "Réclamation";
        Complaint c = new Complaint();
        Set<String> ids = new HashSet<>();
        d.complaints.findAll().forEach(x -> ids.add(x.id));
        int n = 1042;
        while (ids.contains("C-" + n)) n++;
        c.id = "C-" + n;
        c.studentNumber = s.studentNumber;
        c.subject = subject.length() > 120 ? subject.substring(0, 120) : subject;
        c.description = desc.length() > 2000 ? desc.substring(0, 2000) : desc;
        c.status = "Envoyé";
        c.createdAt = Instant.now();
        d.complaints.save(c);
        return d.complaintView(c);
    }

    /** Boarding check: a student may only board the bus of the assigned line (setting "controle"). */
    @PostMapping("/board")
    public Map<String, Object> board(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        Student s = me(req);
        String bus = str(body, "bus").toUpperCase();
        if (d.flag("controle", true) && !bus.equals(s.busCode))
            throw error(HttpStatus.FORBIDDEN, "Ce bus n'est pas celui de votre ligne. Votre bus : " + s.busCode + ".");
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true);
        m.put("bus", bus);
        return m;
    }
}
