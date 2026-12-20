package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.*;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

/** Demo data from the design report (fictional people, coordinates are approximate). Runs only on an empty database. */
@Component
public class DataSeeder implements CommandLineRunner {
    private final Domain d;

    public DataSeeder(Domain d) {
        this.d = d;
    }

    @Override
    public void run(String... args) {
        if (d.lines.count() > 0) return;
        // campus (demo coordinates)
        String campus = "Campus Mundiapolis;33.4700;-7.5900";
        line("L01", "Casablanca Centre", "Place des Nations Unies;33.5990;-7.6180|Maarif;33.5800;-7.6350|Gauthier;33.5680;-7.6280|" + campus, "07:00", "17:30");
        line("L02", "Ain Diab / Hay Hassani", "Ain Diab;33.5930;-7.6770|Hay Hassani;33.5560;-7.6620|Oulfa;33.5400;-7.6400|" + campus, "07:15", "17:30");
        line("L03", "Bouskoura", "Bouskoura;33.4450;-7.6480|Dar Bouazza;33.4600;-7.6990|" + campus, "07:10", "17:45");
        line("L04", "Californie", "Californie;33.5380;-7.6170|Oasis;33.5500;-7.6050|Bourgogne;33.5850;-7.6100|" + campus, "07:20", "17:45");

        driver("D1", "Youssef Amrani", "+212 661 90 11 22");
        driver("D2", "Sara El Idrissi", "+212 662 12 34 56");
        driver("D3", "Omar Bennis", "+212 663 45 67 89");
        driver("D4", "Hicham Alaoui", "+212 664 98 76 54");
        driver("D5", "Khadija Naciri", "+212 665 33 22 44");
        driver("D6", "Rachid Tazi", "+212 666 55 66 77");
        driver("D7", "Imane Serrada", "+212 667 88 99 00");

        bus("BUS-01", "13245-A-6", 30, "Active", "D1", "L01");
        bus("BUS-02", "23439-B-6", 28, "Active", "D2", "L02");
        bus("BUS-03", "34567-C-6", 30, "Maintenance", null, null);
        bus("BUS-04", "45678-D-6", 25, "Active", "D3", "L03");
        bus("BUS-05", "56789-E-6", 30, "Inactif", null, null);
        bus("BUS-06", "67890-F-6", 28, "Active", "D4", "L04");
        bus("BUS-07", "78901-G-6", 30, "Active", "D5", "L01");
        bus("BUS-08", "89012-H-6", 28, "Disponible", null, "L02");

        student("MU-2024-0817", "Meriem Benali", "L01", "Place des Nations Unies", "BUS-01", false, true);
        student("MU-2024-0622", "Yassine Kabbaj", "L01", "Maarif", "BUS-01", true, true);
        student("MU-2023-1190", "Salma Ouazzani", "L02", "Ain Diab", "BUS-02", false, true);
        student("MU-2024-0311", "Anas Lahlou", "L03", "Bouskoura", "BUS-04", false, true);
        student("MU-2023-0745", "Lina Chraibi", "L04", "Californie", "BUS-06", false, true);
        student("MU-2024-0868", "Adam Zniber", "L02", "Hay Hassani", "BUS-02", true, false);

        d.createAccount("admin", "admin2026", "SUPER_ADMIN", "Admin", false);

        trip("T1", "L01", "Matin", "07:00", "BUS-01", "TERMINE");
        trip("T2", "L02", "Matin", "07:15", "BUS-02", "TERMINE");
        trip("T3", "L03", "Matin", "07:10", "BUS-04", "TERMINE");
        trip("T4", "L01", "Après-midi", "17:30", "BUS-01", "PREVU");
        trip("T5", "L02", "Après-midi", "17:30", "BUS-08", "PREVU");
        trip("T6", "L04", "Après-midi", "17:45", "BUS-06", "PREVU");
        trip("T7", "L03", "Après-midi", "17:45", "BUS-04", "PREVU");

        complaint("C-1042", "MU-2024-0817", "Retard du bus à l'arrêt", "Le bus L01 est arrivé avec 20 minutes de retard à Place des Nations Unies.", "À l'étude", "", 2);
        complaint("C-1036", "MU-2024-0817", "Changer d'arrêt", "Je souhaite passer de Place des Nations Unies à Maarif.", "Envoyé", "", 26);
        complaint("C-1035", "MU-2023-1190", "Conduite du chauffeur", "Conduite brusque ce matin sur la corniche.", "En cours", "", 27);
        complaint("C-1031", "MU-2024-0817", "Objet perdu dans le bus", "J'ai oublié une veste bleue dans le bus du soir.", "Résolu", "Votre veste a été retrouvée, passez à la loge du campus.", 96);

        notif("Urgent", "ADMIN", "urgent", "Urgent", "Veuillez consulter les annonces sur le transport.", "ALL", 140);
        notif("Mise à jour", "ADMIN", "maj", "Mise à jour", "Le passage du matin est à l'heure.", "L01", 28);
        notif("Retard", "ADMIN", "retard", "Retard de service", "La ligne L02 a 15 minutes de retard.", "ALL", 3);

        d.putSetting("coursOff", "true");
        d.putSetting("limiteMidi", "false");
        d.putSetting("controle", "true");
        d.putSetting("alerte10", "true");
        d.putSetting("univ", "Université Mundiapolis");
        d.putSetting("service", "06:00 – 20:00");
        d.putSetting("capDefaut", "30");
    }

    private void line(String code, String name, String stops, String am, String pm) {
        Line l = new Line();
        l.code = code;
        l.name = name;
        l.stops = stops;
        l.morning = am;
        l.afternoon = pm;
        d.lines.save(l);
    }

    private void driver(String id, String name, String phone) {
        Driver x = new Driver();
        x.id = id;
        x.name = name;
        x.phone = phone;
        x.trackToken = d.newToken();
        d.drivers.save(x);
    }

    private void bus(String code, String plate, int cap, String status, String driver, String line) {
        Bus b = new Bus();
        b.code = code;
        b.plate = plate;
        b.capacity = cap;
        b.status = status;
        b.driverId = driver;
        b.lineCode = line;
        d.buses.save(b);
    }

    private void student(String number, String name, String line, String stop, String bus, boolean mustChange, boolean active) {
        Student s = new Student();
        s.studentNumber = number;
        s.name = name;
        s.lineCode = line;
        s.stop = stop;
        s.busCode = bus;
        d.students.save(s);
        Account a = d.createAccount(number, "mundia2026", "STUDENT", name, mustChange);
        a.active = active;
        d.accounts.save(a);
    }

    private void trip(String id, String line, String period, String time, String bus, String status) {
        Trip t = new Trip();
        t.id = id;
        t.lineCode = line;
        t.period = period;
        t.departure = time;
        t.busCode = bus;
        t.status = status;
        d.trips.save(t);
    }

    private void complaint(String id, String student, String subject, String desc, String status, String reply, int hoursAgo) {
        Complaint c = new Complaint();
        c.id = id;
        c.studentNumber = student;
        c.subject = subject;
        c.description = desc;
        c.status = status;
        c.reply = reply;
        c.createdAt = Instant.now().minus(hoursAgo, ChronoUnit.HOURS);
        d.complaints.save(c);
    }

    private void notif(String type, String origin, String kind, String title, String msg, String target, int hoursAgo) {
        Notification n = new Notification();
        n.type = type;
        n.origin = origin;
        n.kind = kind;
        n.title = title;
        n.message = msg;
        n.target = target;
        n.createdAt = Instant.now().minus(hoursAgo, ChronoUnit.HOURS);
        d.notifications.save(n);
    }
}
