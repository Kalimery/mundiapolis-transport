package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "notifications")
public class Notification {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) public Long id;
    /** ADMIN (announcement) or SYSTEM (automatic) */
    public String origin;
    /** retard, maj, urgent, approche, commence */
    public String kind;
    public String type;
    public String title;
    @Column(length = 1000) public String message;
    /** "ALL", a line code, or a student number */
    public String target;
    public Instant createdAt;
    public String tripId;
    public Notification() {}
}
