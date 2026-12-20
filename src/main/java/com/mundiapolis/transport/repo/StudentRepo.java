package com.mundiapolis.transport.repo;

import com.mundiapolis.transport.model.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface StudentRepo extends JpaRepository<Student, String> {
    List<Student> findByLineCode(String lineCode);
}
