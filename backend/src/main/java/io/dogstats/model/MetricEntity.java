package io.dogstats.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "metrics")
public class MetricEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(name = "metric_value", nullable = false)
    private Double value;

    @Column(name = "recorded_at", nullable = false)
    private Instant timestamp;

    private String host;

    public MetricEntity() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public Double getValue() { return value; }
    public void setValue(Double value) { this.value = value; }
    public Instant getTimestamp() { return timestamp; }
    public void setTimestamp(Instant timestamp) { this.timestamp = timestamp; }
    public String getHost() { return host; }
    public void setHost(String host) { this.host = host; }
}
