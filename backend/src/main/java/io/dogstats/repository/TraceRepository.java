package io.dogstats.repository;

import io.dogstats.model.TraceEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public interface TraceRepository extends JpaRepository<TraceEntity, Long> {
    List<TraceEntity> findByTraceIdOrderByStartTimeAsc(String traceId);

    List<TraceEntity> findByStartTimeAfterOrderByStartTimeDesc(Instant since);

    @Query("SELECT DISTINCT t.traceId FROM TraceEntity t WHERE t.startTime >= :since")
    List<String> findDistinctTraceIdsSince(Instant since);
}
