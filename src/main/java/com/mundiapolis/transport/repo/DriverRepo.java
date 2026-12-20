package com.mundiapolis.transport.repo;

import com.mundiapolis.transport.model.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface DriverRepo extends JpaRepository<Driver, String> {
    Driver findFirstByPhone(String phone);
    Driver findByTrackToken(String token);
}
