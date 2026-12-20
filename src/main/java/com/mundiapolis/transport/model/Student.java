package com.mundiapolis.transport.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "students")
public class Student {
    @Id public String studentNumber;
    public String name;
    public String lineCode;
    public String stop;
    public String busCode;
    public Student() {}
}
