package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "drivers")
public class Driver {
    @Id public String id;
    public String name;
    public String phone;
    public boolean active = true;
    /** Secret in the GPS link the admin gives to the driver (no login). */
    @Column(unique = true) public String trackToken;
    /** SHA-256 of the device id bound at first authorization. */
    public String trackDevice;
    /** The link must be activated before this instant. */
    public Instant trackExpiresAt;
    public Driver() {}
}
