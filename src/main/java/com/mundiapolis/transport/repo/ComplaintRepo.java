package com.mundiapolis.transport.repo;

import com.mundiapolis.transport.model.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ComplaintRepo extends JpaRepository<Complaint, String> {
    List<Complaint> findAllByOrderByCreatedAtDesc();
    List<Complaint> findByStudentNumberOrderByCreatedAtDesc(String studentNumber);
}
