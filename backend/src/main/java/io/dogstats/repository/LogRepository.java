package io.dogstats.repository;

import io.dogstats.model.LogEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public interface LogRepository extends JpaRepository<LogEntity, Long> {

    @Query("SELECT l FROM LogEntity l WHERE " +
           "(:level IS NULL OR l.level = :level) AND " +
           "(:service IS NULL OR l.service = :service) AND " +
           "(:search IS NULL OR LOWER(l.message) LIKE LOWER(CONCAT('%', :search, '%'))) AND " +
           "l.timestamp >= :since " +
           "ORDER BY l.timestamp DESC")
    Page<LogEntity> queryLogs(
            @Param("level") String level,
            @Param("service") String service,
            @Param("search") String search,
            @Param("since") Instant since,
            Pageable pageable
    );

    @Query("SELECT DISTINCT l.service FROM LogEntity l")
    List<String> findDistinctServices();
}
