package io.dogstats.repository;

import io.dogstats.model.MetricEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public interface MetricRepository extends JpaRepository<MetricEntity, Long> {
    List<MetricEntity> findByTimestampAfterOrderByTimestampAsc(Instant timestamp);
    List<MetricEntity> findByNameAndTimestampAfterOrderByTimestampAsc(String name, Instant timestamp);
}
