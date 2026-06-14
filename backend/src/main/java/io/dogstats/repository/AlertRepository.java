package io.dogstats.repository;

import io.dogstats.model.AlertEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;

public interface AlertRepository extends JpaRepository<AlertEntity, String> {
    List<AlertEntity> findByTimestampAfterOrderByTimestampDesc(Instant timestamp);
}
