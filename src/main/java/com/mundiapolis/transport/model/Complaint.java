package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "complaints")
public class Complaint {
    @Id public String id;
    public String studentNumber;
    public String subject;
    @Column(length = 2000) public String description;
    /** Envoyé, A l etude, En cours or Résolu */
    public String status = "Envoyé";
    @Column(length = 2000) public String reply;
    public Instant createdAt;
    public Complaint() {}
}
