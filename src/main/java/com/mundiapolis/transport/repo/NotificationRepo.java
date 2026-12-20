package com.mundiapolis.transport.repo;

import com.mundiapolis.transport.model.*;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface NotificationRepo extends JpaRepository<Notification, Long> {
    List<Notification> findAllByOrderByIdDesc();
    boolean existsByTripIdAndTargetAndKind(String tripId, String target, String kind);
}
