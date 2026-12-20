package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "gps_positions")
public class GpsPosition {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) public Long id;
    public String tripId;
    public String busCode;
    public double lat;
    public double lng;
    public Instant ts;
    public GpsPosition() {}
}
