package com.mundiapolis.transport.repo;

import com.mundiapolis.transport.model.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface BusRepo extends JpaRepository<Bus, String> {
    List<Bus> findByDriverId(String driverId);
}
