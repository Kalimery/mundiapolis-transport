package com.mundiapolis.transport.repo;

import com.mundiapolis.transport.model.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface GpsPositionRepo extends JpaRepository<GpsPosition, Long> {
    GpsPosition findFirstByTripIdOrderByTsDesc(String tripId);
    List<GpsPosition> findByTripId(String tripId);
}
