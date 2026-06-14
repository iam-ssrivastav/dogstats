package io.dogstats.service;

import io.dogstats.model.AlertEntity;
import io.dogstats.model.MetricEntity;
import io.dogstats.repository.AlertRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class AlertingEngine {

    private final TimeSeriesService timeSeriesService;
    private final AlertRepository alertRepository;
    private final SseService sseService;

    // A simple cache to prevent alert spam (e.g., only one alert per minute per host)
    private Instant lastCpuAlert = Instant.MIN;

    public AlertingEngine(TimeSeriesService timeSeriesService, AlertRepository alertRepository, SseService sseService) {
        this.timeSeriesService = timeSeriesService;
        this.alertRepository = alertRepository;
        this.sseService = sseService;
    }

    @Scheduled(fixedRate = 5000) // Evaluate every 5 seconds
    public void evaluateAlerts() {
        // Evaluate CPU average over the last 30 seconds
        List<MetricEntity> recentMetrics = timeSeriesService.getMetricsSince(Instant.now().minusSeconds(30));
        
        Map<String, Double> avgCpuByHost = recentMetrics.stream()
                .filter(m -> "system.cpu".equals(m.getName()))
                .collect(Collectors.groupingBy(MetricEntity::getHost, Collectors.averagingDouble(MetricEntity::getValue)));

        for (Map.Entry<String, Double> entry : avgCpuByHost.entrySet()) {
            Double avgCpu = entry.getValue();
            // If CPU > 85%, and we haven't alerted in the last 60 seconds
            if (avgCpu > 85.0 && Instant.now().minusSeconds(60).isAfter(lastCpuAlert)) {
                lastCpuAlert = Instant.now();
                fireAlert("High CPU Usage", "CRITICAL", 
                    "Average CPU usage for host " + entry.getKey() + " has exceeded 85% over the last 30 seconds.", 
                    Math.round(avgCpu * 10.0) / 10.0, 85.0);
            }
        }
        
        // Similarly for memory
        Map<String, Double> avgMemByHost = recentMetrics.stream()
                .filter(m -> "system.memory".equals(m.getName()))
                .collect(Collectors.groupingBy(MetricEntity::getHost, Collectors.averagingDouble(MetricEntity::getValue)));

        for (Map.Entry<String, Double> entry : avgMemByHost.entrySet()) {
            Double avgMem = entry.getValue();
            if (avgMem > 95.0) { // Just evaluating, won't trigger with mock data hovering at 60-70% usually
                fireAlert("High Memory Usage", "WARNING", 
                    "Host " + entry.getKey() + " has Memory over 95%.", 
                    Math.round(avgMem * 10.0) / 10.0, 95.0);
            }
        }
    }

    private void fireAlert(String name, String severity, String message, Double current, Double threshold) {
        AlertEntity alert = new AlertEntity();
        alert.setName(name);
        alert.setSeverity(severity);
        alert.setMessage(message);
        alert.setCurrentValue(current);
        alert.setThreshold(threshold);
        alert.setTimestamp(Instant.now());
        
        alertRepository.save(alert);
        
        sseService.broadcast("alerts", List.of(alert));
    }
}
