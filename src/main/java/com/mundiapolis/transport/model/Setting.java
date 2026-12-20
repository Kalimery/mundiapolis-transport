package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "settings")
public class Setting {
    @Id public String name;
    public String val;
    public Setting() {}
}
