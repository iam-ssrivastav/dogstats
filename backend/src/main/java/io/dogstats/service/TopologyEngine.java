package io.dogstats.service;

import io.dogstats.model.TraceEntity;
import io.dogstats.repository.TraceRepository;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class TopologyEngine {

    private final TraceRepository traceRepository;

    public TopologyEngine(TraceRepository traceRepository) {
        this.traceRepository = traceRepository;
    }

    public Map<String, Object> generateTopology(int minutes) {
        Instant since = Instant.now().minus(minutes, ChronoUnit.MINUTES);
        List<TraceEntity> spans = traceRepository.findByStartTimeAfterOrderByStartTimeDesc(since);

        // Group spans by traceId to reconstruct full request trees
        Map<String, List<TraceEntity>> traces = spans.stream().collect(Collectors.groupingBy(TraceEntity::getTraceId));

        Set<String> nodes = new HashSet<>();
        Map<String, EdgeStats> edges = new HashMap<>();

        for (List<TraceEntity> traceSpans : traces.values()) {
            Map<String, TraceEntity> spanMap = traceSpans.stream().collect(Collectors.toMap(TraceEntity::getSpanId, s -> s));

            for (TraceEntity child : traceSpans) {
                nodes.add(child.getServiceName());
                
                // If it has a parent, it means there's a directed edge: Parent Service -> Child Service
                if (child.getParentSpanId() != null && spanMap.containsKey(child.getParentSpanId())) {
                    TraceEntity parent = spanMap.get(child.getParentSpanId());
                    
                    // Avoid self-loops in the macro topology view
                    if (!parent.getServiceName().equals(child.getServiceName())) {
                        String edgeKey = parent.getServiceName() + "->" + child.getServiceName();
                        
                        edges.computeIfAbsent(edgeKey, k -> new EdgeStats(parent.getServiceName(), child.getServiceName()))
                             .addCall(child.getDurationMs(), "ERROR".equalsIgnoreCase(child.getStatus()));
                    }
                }
            }
        }

        return Map.of(
            "nodes", nodes,
            "edges", edges.values()
        );
    }

    public static class EdgeStats {
        public String source;
        public String target;
        public long calls = 0;
        public long errors = 0;
        public long totalDurationMs = 0;

        public EdgeStats(String source, String target) {
            this.source = source;
            this.target = target;
        }

        public void addCall(long duration, boolean isError) {
            this.calls++;
            this.totalDurationMs += duration;
            if (isError) this.errors++;
        }
        
        public double getAverageLatencyMs() {
            return calls == 0 ? 0 : Math.round(((double) totalDurationMs / calls) * 10.0) / 10.0;
        }
        
        public double getErrorRatePercent() {
            return calls == 0 ? 0 : Math.round(((double) errors / calls) * 1000.0) / 10.0;
        }
    }
}
