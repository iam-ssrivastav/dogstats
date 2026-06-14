package io.dogstats.service;

import io.dogstats.model.MetricEntity;
import io.dogstats.repository.MetricRepository;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.stream.Collectors;

@Service
public class TimeSeriesService {

    private final MetricRepository metricRepository;
    private final SseService sseService;
    
    // In-memory ring buffer for lightning fast queries (O(N) iteration over recent memory, avoiding DB)
    private final Queue<MetricEntity> metricBuffer = new ConcurrentLinkedQueue<>();
    private static final int MAX_BUFFER_SIZE = 10000;

    public TimeSeriesService(MetricRepository metricRepository, SseService sseService) {
        this.metricRepository = metricRepository;
        this.sseService = sseService;
    }

    public List<MetricEntity> ingest(List<MetricEntity> metrics) {
        Instant now = Instant.now();
        for (MetricEntity m : metrics) {
            if (m.getTimestamp() == null) {
                m.setTimestamp(now);
            }
            metricBuffer.offer(m);
            if (metricBuffer.size() > MAX_BUFFER_SIZE) {
                metricBuffer.poll();
            }
        }
        
        // Asynchronously save to H2 to unblock the ingestion thread completely
        saveToDatabase(metrics);
        
        sseService.broadcast("metrics", metrics);
        return metrics;
    }

    @Async
    protected void saveToDatabase(List<MetricEntity> metrics) {
        metricRepository.saveAll(metrics);
    }

    public List<MetricEntity> getMetricsSince(Instant since) {
        // Fast in-memory query filters only what's needed without touching JDBC
        return metricBuffer.stream()
                .filter(m -> m.getTimestamp().isAfter(since))
                .collect(Collectors.toList());
    }
    
    public void clearBuffer() {
        metricBuffer.clear();
        metricRepository.deleteAll();
    }
}
