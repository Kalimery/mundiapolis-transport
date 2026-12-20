package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "lines")
public class Line {
    @Id public String code;
    public String name;
    /** "Name;lat;lng|Name;lat;lng|..." in travel order, the campus is the last point */
    @Column(length = 1000) public String stops;
    public String morning;
    public String afternoon;
    public Line() {}
}
