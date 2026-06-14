package io.dogstats.controller;

import io.dogstats.model.LogEntity;
import io.dogstats.model.MetricEntity;
import io.dogstats.model.TraceEntity;
import io.dogstats.repository.LogRepository;
import io.dogstats.repository.MetricRepository;
import io.dogstats.repository.TraceRepository;
import io.dogstats.service.SseService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1")
@CrossOrigin(origins = "*")
public class MonitoringController {

    private final MetricRepository metricRepository;
    private final LogRepository logRepository;
    private final TraceRepository traceRepository;
    private final SseService sseService;

    public MonitoringController(MetricRepository metricRepository,
                                LogRepository logRepository,
                                TraceRepository traceRepository,
                                SseService sseService) {
        this.metricRepository = metricRepository;
        this.logRepository = logRepository;
        this.traceRepository = traceRepository;
        this.sseService = sseService;
    }

    // --- INGESTION ENDPOINTS ---

    @PostMapping("/metrics")
    public List<MetricEntity> ingestMetrics(@RequestBody List<MetricEntity> metrics) {
        Instant now = Instant.now();
        for (MetricEntity m : metrics) {
            if (m.getTimestamp() == null) {
                m.setTimestamp(now);
            }
        }
        List<MetricEntity> saved = metricRepository.saveAll(metrics);
        sseService.broadcast("metrics", saved);
        return saved;
    }

    @PostMapping("/logs")
    public List<LogEntity> ingestLogs(@RequestBody List<LogEntity> logs) {
        Instant now = Instant.now();
        for (LogEntity l : logs) {
            if (l.getTimestamp() == null) {
                l.setTimestamp(now);
            }
        }
        List<LogEntity> saved = logRepository.saveAll(logs);
        sseService.broadcast("logs", saved);
        return saved;
    }

    @PostMapping("/traces")
    public List<TraceEntity> ingestTraces(@RequestBody List<TraceEntity> spans) {
        Instant now = Instant.now();
        for (TraceEntity span : spans) {
            if (span.getStartTime() == null) {
                span.setStartTime(now);
            }
            if (span.getEndTime() == null) {
                span.setEndTime(now.plusMillis(50));
            }
            long duration = ChronoUnit.MILLIS.between(span.getStartTime(), span.getEndTime());
            span.setDurationMs(Math.max(duration, 0L));
            if (span.getStatus() == null) {
                span.setStatus("OK");
            }
        }
        List<TraceEntity> saved = traceRepository.saveAll(spans);
        sseService.broadcast("traces", saved);
        return saved;
    }

    // --- QUERY ENDPOINTS ---

    @GetMapping("/metrics")
    public List<MetricEntity> getMetrics(@RequestParam(defaultValue = "15") int minutes) {
        Instant since = Instant.now().minus(minutes, ChronoUnit.MINUTES);
        return metricRepository.findByTimestampAfterOrderByTimestampAsc(since);
    }

    @GetMapping("/logs")
    public Page<LogEntity> getLogs(
            @RequestParam(required = false) String level,
            @RequestParam(required = false) String service,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "60") int minutes,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        Instant since = Instant.now().minus(minutes, ChronoUnit.MINUTES);
        String cleanLevel = (level != null && !level.isEmpty() && !level.equalsIgnoreCase("ALL")) ? level.toUpperCase() : null;
        String cleanService = (service != null && !service.isEmpty() && !service.equalsIgnoreCase("ALL")) ? service : null;
        String cleanSearch = (search != null && !search.isEmpty()) ? search : null;

        return logRepository.queryLogs(cleanLevel, cleanService, cleanSearch, since, PageRequest.of(page, size));
    }

    @GetMapping("/logs/services")
    public List<String> getLogServices() {
        return logRepository.findDistinctServices();
    }

    @GetMapping("/traces")
    public List<TraceSummary> getTraces(@RequestParam(defaultValue = "30") int minutes) {
        Instant since = Instant.now().minus(minutes, ChronoUnit.MINUTES);
        List<TraceEntity> allSpans = traceRepository.findByStartTimeAfterOrderByStartTimeDesc(since);

        Map<String, List<TraceEntity>> spansByTrace = allSpans.stream()
                .collect(Collectors.groupingBy(TraceEntity::getTraceId));

        List<TraceSummary> summaries = new ArrayList<>();
        for (Map.Entry<String, List<TraceEntity>> entry : spansByTrace.entrySet()) {
            String traceId = entry.getKey();
            List<TraceEntity> spans = entry.getValue();

            TraceEntity root = spans.stream()
                    .filter(s -> s.getParentSpanId() == null || s.getParentSpanId().isEmpty())
                    .findFirst()
                    .orElse(spans.stream()
                            .min(Comparator.comparing(TraceEntity::getStartTime))
                            .orElse(null));

            if (root == null) continue;

            Instant start = spans.stream().map(TraceEntity::getStartTime).min(Instant::compareTo).orElse(root.getStartTime());
            Instant end = spans.stream().map(TraceEntity::getEndTime).max(Instant::compareTo).orElse(root.getEndTime());
            long duration = ChronoUnit.MILLIS.between(start, end);

            boolean hasError = spans.stream().anyMatch(s -> "ERROR".equalsIgnoreCase(s.getStatus()));

            TraceSummary summary = new TraceSummary();
            summary.traceId = traceId;
            summary.rootServiceName = root.getServiceName();
            summary.rootSpanName = root.getName();
            summary.startTime = start;
            summary.durationMs = duration;
            summary.spanCount = spans.size();
            summary.status = hasError ? "ERROR" : "OK";
            summaries.add(summary);
        }

        summaries.sort((a, b) -> b.startTime.compareTo(a.startTime));
        return summaries;
    }

    @GetMapping("/traces/{traceId}")
    public List<TraceEntity> getTraceDetails(@PathVariable String traceId) {
        return traceRepository.findByTraceIdOrderByStartTimeAsc(traceId);
    }

    @PostMapping("/clear")
    public Map<String, String> clearData() {
        metricRepository.deleteAll();
        logRepository.deleteAll();
        traceRepository.deleteAll();
        return Map.of("message", "All monitor databases cleared successfully");
    }

    // --- SSE STREAM ENDPOINT ---

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamEvents() {
        return sseService.registerClient();
    }

    // --- DTO ---

    public static class TraceSummary {
        public String traceId;
        public String rootServiceName;
        public String rootSpanName;
        public Instant startTime;
        public long durationMs;
        public int spanCount;
        public String status;

        public String getTraceId() { return traceId; }
        public String getRootServiceName() { return rootServiceName; }
        public String getRootSpanName() { return rootSpanName; }
        public Instant getStartTime() { return startTime; }
        public long getDurationMs() { return durationMs; }
        public int getSpanCount() { return spanCount; }
        public String getStatus() { return status; }
    }
}
