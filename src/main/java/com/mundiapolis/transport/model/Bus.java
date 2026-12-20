package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "buses")
public class Bus {
    @Id public String code;
    public String plate;
    public int capacity;
    /** Active, Maintenance, Inactif or Disponible */
    public String status;
    public String driverId;
    public String lineCode;
    public Bus() {}
}
