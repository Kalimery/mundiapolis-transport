package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "accounts")
public class Account {
    @Id public String username;
    public String passwordHash;
    /** STUDENT, DRIVER, ADMIN or SUPER_ADMIN */
    public String role;
    public String displayName;
    public boolean active = true;
    /** true until the user has chosen a personal password */
    public boolean mustChange = false;
    public Account() {}
}
