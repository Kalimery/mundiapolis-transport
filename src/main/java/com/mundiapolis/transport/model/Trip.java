package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "trips")
public class Trip {
    @Id public String id;
    public String lineCode;
    /** Matin or Après-midi */
    public String period;
    public String departure;
    public String busCode;
    /** PREVU, EN_COURS or TERMINE */
    public String status = "PREVU";
    public Instant startedAt;
    public Instant endedAt;
    public Trip() {}
}
