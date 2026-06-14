import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, 
  ShieldAlert, 
  FileText, 
  Cpu, 
  Trash2, 
  CheckCircle, 
  AlertTriangle, 
  XCircle, 
  RefreshCw, 
  Terminal, 
  Server, 
  Flame,
  Search,
  Wifi,
  WifiOff,
  Database,
  ExternalLink,
  Layers,
  ArrowRight
} from 'lucide-react';
import './App.css';

// TypeScript Definitions matching Java Entities
interface MetricPoint {
  id?: number;
  name: string;
  value: number;
  timestamp: string;
  host: string;
}

interface LogEntry {
  id?: number;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
  service: string;
  timestamp: string;
}

interface TraceSummary {
  traceId: string;
  rootServiceName: string;
  rootSpanName: string;
  startTime: string;
  durationMs: number;
  spanCount: number;
  status: 'OK' | 'ERROR';
}

interface TraceSpan {
  id?: number;
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  name: string;
  serviceName: string;
  startTime: string;
  endTime: string;
  durationMs: number;
  status: 'OK' | 'ERROR';
  errorMessage?: string;
}

const BACKEND_URL = 'http://localhost:8080/api/v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'logs' | 'apm' | 'alerts'>('dashboard');
  
  // Data States
  const [metrics, setMetrics] = useState<MetricPoint[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedTraceSpans, setSelectedTraceSpans] = useState<TraceSpan[]>([]);
  
  // Filter States
  const [logSearch, setLogSearch] = useState('');
  const [logLevelFilter, setLogLevelFilter] = useState<string>('ALL');
  const [logServiceFilter, setLogServiceFilter] = useState<string>('ALL');
  const [distinctServices, setDistinctServices] = useState<string[]>([]);
  
  // System Connection States
  const [isConnected, setIsConnected] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);

  // Dynamic Host Metric Calculations
  const getLatestMetricValue = (name: string): number => {
    const filtered = metrics.filter(m => m.name === name);
    if (filtered.length === 0) return 0;
    return filtered[filtered.length - 1].value;
  };

  const currentCpu = getLatestMetricValue('system.cpu');
  const currentMemory = getLatestMetricValue('system.memory');
  const currentDisk = getLatestMetricValue('system.disk');
  const currentRx = getLatestMetricValue('system.network.rx');
  const currentTx = getLatestMetricValue('system.network.tx');

  // Alert Evaluations
  const alertRules = [
    { id: 'cpu-warn', name: 'Host CPU Utilization Warning', metric: 'system.cpu', threshold: 75, severity: 'WARN', message: 'CPU utilization exceeds 75%' },
    { id: 'cpu-crit', name: 'Host CPU Utilization Critical', metric: 'system.cpu', threshold: 90, severity: 'CRITICAL', message: 'CPU utilization exceeds 90% (Potential bottleneck)' },
    { id: 'mem-warn', name: 'Host Memory Utilization Warning', metric: 'system.memory', threshold: 80, severity: 'WARN', message: 'Memory usage is above 80%' },
    { id: 'mem-crit', name: 'Host Memory Utilization Critical', metric: 'system.memory', threshold: 95, severity: 'CRITICAL', message: 'Memory usage exceeds 95% (Risk of OutOfMemory)' }
  ];

  const activeAlerts = alertRules
    .map(rule => {
      const val = getLatestMetricValue(rule.metric);
      const isTriggered = val >= rule.threshold;
      return { ...rule, currentValue: val, isTriggered };
    })
    .filter(a => a.isTriggered);

  // Fetch Actions
  const fetchMetrics = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/metrics?minutes=10`);
      if (res.ok) {
        const data = await res.json();
        setMetrics(data);
        setBackendError(null);
      }
    } catch (e: any) {
      setBackendError('Backend unavailable. Is the Spring Boot server running on port 8080?');
    }
  };

  const fetchLogs = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/logs?minutes=60&size=100`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.content || []);
      }
    } catch (e) {}
  };

  const fetchServices = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/logs/services`);
      if (res.ok) {
        const data = await res.json();
        setDistinctServices(data);
      }
    } catch (e) {}
  };

  const fetchTraceSummaries = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/traces?minutes=30`);
      if (res.ok) {
        const data = await res.json();
        setTraces(data);
      }
    } catch (e) {}
  };

  const fetchTraceDetails = async (traceId: string) => {
    try {
      const res = await fetch(`${BACKEND_URL}/traces/${traceId}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedTraceSpans(data);
      }
    } catch (e) {}
  };

  const handleSelectTrace = (traceId: string) => {
    setSelectedTraceId(traceId);
    setSelectedTraceSpans([]);
    fetchTraceDetails(traceId);
  };

  const clearAllData = async () => {
    if (window.confirm('Are you sure you want to clear all metric, log, and trace databases?')) {
      setIsClearing(true);
      try {
        await fetch(`${BACKEND_URL}/clear`, { method: 'POST' });
        setMetrics([]);
        setLogs([]);
        setTraces([]);
        setSelectedTraceId(null);
        setSelectedTraceSpans([]);
      } catch (e) {
        alert('Failed to clear database');
      } finally {
        setIsClearing(false);
      }
    }
  };

  // SSE Synchronizer with Fallback Polling
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let pollingInterval: any = null;

    const connectSSE = () => {
      if (eventSource) eventSource.close();
      
      eventSource = new EventSource(`${BACKEND_URL}/stream`);

      eventSource.onopen = () => {
        setIsConnected(true);
        setIsPolling(false);
        setBackendError(null);
        if (pollingInterval) {
          clearInterval(pollingInterval);
          pollingInterval = null;
        }
      };

      eventSource.addEventListener('metrics', (e: any) => {
        const incoming = JSON.parse(e.data) as MetricPoint[];
        setMetrics(prev => {
          const combined = [...prev, ...incoming];
          // Group by name and keep last 60 points
          const grouped: { [key: string]: MetricPoint[] } = {};
          combined.forEach(m => {
            if (!grouped[m.name]) grouped[m.name] = [];
            grouped[m.name].push(m);
          });
          const sliced: MetricPoint[] = [];
          Object.keys(grouped).forEach(name => {
            sliced.push(...grouped[name].slice(-60));
          });
          return sliced;
        });
      });

      eventSource.addEventListener('logs', (e: any) => {
        const incoming = JSON.parse(e.data) as LogEntry[];
        setLogs(prev => [...incoming, ...prev].slice(0, 150));
        
        // Dynamically add new services to filter dropdown
        incoming.forEach(l => {
          setDistinctServices(services => {
            if (services.includes(l.service)) return services;
            return [...services, l.service];
          });
        });
      });

      eventSource.addEventListener('traces', () => {
        fetchTraceSummaries();
        if (selectedTraceId) {
          fetchTraceDetails(selectedTraceId);
        }
      });

      eventSource.onerror = () => {
        setIsConnected(false);
        eventSource?.close();
        
        // Start polling fallback
        if (!pollingInterval) {
          setIsPolling(true);
          pollingInterval = setInterval(() => {
            fetchMetrics();
            fetchLogs();
            fetchTraceSummaries();
            fetchServices();
          }, 3000);
        }
        // Attempt reconnect after 10s
        setTimeout(connectSSE, 10000);
      };
    };

    connectSSE();

    // Initial load
    fetchMetrics();
    fetchLogs();
    fetchTraceSummaries();
    fetchServices();

    return () => {
      if (eventSource) eventSource.close();
      if (pollingInterval) clearInterval(pollingInterval);
    };
  }, [selectedTraceId]);

  // Filter logs locally for faster UX
  const filteredLogs = logs.filter(log => {
    const matchSearch = logSearch === '' || log.message.toLowerCase().includes(logSearch.toLowerCase());
    const matchLevel = logLevelFilter === 'ALL' || log.level === logLevelFilter;
    const matchService = logServiceFilter === 'ALL' || log.service === logServiceFilter;
    return matchSearch && matchLevel && matchService;
  });

  return (
    <div className="app-container">
      {/* Header Bar */}
      <header className="main-header glass-panel">
        <div className="logo-section">
          <div className="pulse-logo glow-active">
            <Activity className="logo-icon" />
          </div>
          <h1>DogStats<span className="logo-badge">OSS</span></h1>
        </div>

        <div className="connection-status">
          {backendError ? (
            <div className="status-badge error">
              <WifiOff className="status-icon" />
              <span>Backend Offline</span>
            </div>
          ) : isConnected ? (
            <div className="status-badge connected">
              <Wifi className="status-icon glow-active" />
              <span>Live Connection (SSE)</span>
            </div>
          ) : (
            <div className="status-badge polling">
              <RefreshCw className="status-icon spinner" />
              <span>Polling Fallback</span>
            </div>
          )}

          <button className="clear-db-btn" onClick={clearAllData} disabled={isClearing}>
            <Trash2 className="icon-btn" />
            {isClearing ? 'Clearing...' : 'Clear DB'}
          </button>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <div className="workspace-layout">
        {/* Navigation Sidebar */}
        <aside className="sidebar glass-panel">
          <nav className="nav-menu">
            <button 
              className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              <Cpu className="nav-icon" />
              <span>System Metrics</span>
              {activeAlerts.length > 0 && (
                <span className="badge warning">{activeAlerts.length}</span>
              )}
            </button>

            <button 
              className={`nav-item ${activeTab === 'logs' ? 'active' : ''}`}
              onClick={() => setActiveTab('logs')}
            >
              <Terminal className="nav-icon" />
              <span>Logs Explorer</span>
            </button>

            <button 
              className={`nav-item ${activeTab === 'apm' ? 'active' : ''}`}
              onClick={() => setActiveTab('apm')}
            >
              <Flame className="nav-icon" />
              <span>APM & Traces</span>
            </button>

            <button 
              className={`nav-item ${activeTab === 'alerts' ? 'active' : ''}`}
              onClick={() => setActiveTab('alerts')}
            >
              <ShieldAlert className="nav-icon" />
              <span>Alert Monitor</span>
              {activeAlerts.length > 0 ? (
                <span className="badge danger">{activeAlerts.length}</span>
              ) : (
                <span className="badge success">OK</span>
              )}
            </button>
          </nav>

          <div className="agent-box">
            <h4>Agent Health</h4>
            <div className="agent-status-row">
              <div className="status-dot online"></div>
              <span>local-collector-daemon</span>
            </div>
            <div className="agent-details">
              <p>Platform: {navigator.platform}</p>
              <p>Ingestion Rate: ~5s</p>
            </div>
          </div>
        </aside>

        {/* Dynamic Tab Views */}
        <main className="view-content">
          {backendError && (
            <div className="system-error-banner glass-panel">
              <AlertTriangle className="error-banner-icon" />
              <div>
                <h3>Connection Error</h3>
                <p>{backendError}</p>
                <p className="instruction">Please run your Spring Boot application by executing <code>mvn spring-boot:run</code> inside <code>backend/</code>.</p>
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <div className="tab-view dashboard-view animate-fade-in">
              {/* Stat Cards Grid */}
              <div className="stats-grid">
                <div className="stat-card glass-panel">
                  <div className="card-header">
                    <span className="title">HOST CPU</span>
                    <Cpu className="card-icon cpu-col" />
                  </div>
                  <div className="value-row">
                    <span className="value">{currentCpu}%</span>
                    <span className={`trend ${currentCpu > 80 ? 'bad' : 'good'}`}>
                      {currentCpu > 80 ? 'High Load' : 'Healthy'}
                    </span>
                  </div>
                  <div className="gauge-track">
                    <div className="gauge-fill cpu-bg" style={{ width: `${currentCpu}%` }}></div>
                  </div>
                </div>

                <div className="stat-card glass-panel">
                  <div className="card-header">
                    <span className="title">MEMORY UTIL</span>
                    <Database className="card-icon mem-col" />
                  </div>
                  <div className="value-row">
                    <span className="value">{currentMemory}%</span>
                    <span className={`trend ${currentMemory > 85 ? 'bad' : 'good'}`}>
                      {currentMemory > 85 ? 'Warning' : 'Optimal'}
                    </span>
                  </div>
                  <div className="gauge-track">
                    <div className="gauge-fill mem-bg" style={{ width: `${currentMemory}%` }}></div>
                  </div>
                </div>

                <div className="stat-card glass-panel">
                  <div className="card-header">
                    <span className="title">DISK STORAGE</span>
                    <Server className="card-icon disk-col" />
                  </div>
                  <div className="value-row">
                    <span className="value">{currentDisk}%</span>
                    <span className="trend good">45.8 GB free</span>
                  </div>
                  <div className="gauge-track">
                    <div className="gauge-fill disk-bg" style={{ width: `${currentDisk}%` }}></div>
                  </div>
                </div>

                <div className="stat-card glass-panel">
                  <div className="card-header">
                    <span className="title">NET TRAFFIC</span>
                    <Activity className="card-icon net-col" />
                  </div>
                  <div className="value-row network-value">
                    <div>
                      <span className="label">RX:</span> <span className="value-small">{currentRx} KB/s</span>
                    </div>
                    <div>
                      <span className="label">TX:</span> <span className="value-small">{currentTx} KB/s</span>
                    </div>
                  </div>
                  <div className="network-indicator">
                    <div className="rx-bar" style={{ height: `${Math.min(currentRx / 3, 24)}px` }}></div>
                    <div className="tx-bar" style={{ height: `${Math.min(currentTx / 3, 24)}px` }}></div>
                  </div>
                </div>
              </div>

              {/* Time Series Charts Grid */}
              <div className="charts-grid">
                <div className="chart-wrapper glass-panel">
                  <MiniChart 
                    data={metrics.filter(m => m.name === 'system.cpu').map(m => ({ timestamp: m.timestamp, value: m.value }))}
                    title="CPU Load Over Time (%)"
                    unit="%"
                    color="#6366f1"
                    glowColor="rgba(99, 102, 241, 0.4)"
                    maxValue={100}
                  />
                </div>

                <div className="chart-wrapper glass-panel">
                  <MiniChart 
                    data={metrics.filter(m => m.name === 'system.memory').map(m => ({ timestamp: m.timestamp, value: m.value }))}
                    title="Memory Consumption Over Time (%)"
                    unit="%"
                    color="#06b6d4"
                    glowColor="rgba(6, 182, 212, 0.4)"
                    maxValue={100}
                  />
                </div>

                <div className="chart-wrapper glass-panel">
                  <MiniChart 
                    data={metrics.filter(m => m.name === 'system.network.rx').map(m => ({ timestamp: m.timestamp, value: m.value }))}
                    title="Network Ingress (system.network.rx)"
                    unit="KB/s"
                    color="#10b981"
                    glowColor="rgba(16, 185, 129, 0.4)"
                  />
                </div>

                <div className="chart-wrapper glass-panel">
                  <MiniChart 
                    data={metrics.filter(m => m.name === 'system.network.tx').map(m => ({ timestamp: m.timestamp, value: m.value }))}
                    title="Network Egress (system.network.tx)"
                    unit="KB/s"
                    color="#f59e0b"
                    glowColor="rgba(245, 158, 11, 0.4)"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="tab-view logs-view animate-fade-in">
              {/* Filter Toolbar */}
              <div className="toolbar glass-panel">
                <div className="search-box">
                  <Search className="search-icon" />
                  <input 
                    type="text" 
                    placeholder="Search logs (e.g. checkouts, db, failed)..." 
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                  />
                </div>

                <div className="filters">
                  <div className="filter-group">
                    <label>Severity</label>
                    <select value={logLevelFilter} onChange={(e) => setLogLevelFilter(e.target.value)}>
                      <option value="ALL">ALL SEVERITIES</option>
                      <option value="INFO">INFO</option>
                      <option value="WARN">WARNING</option>
                      <option value="ERROR">ERROR</option>
                    </select>
                  </div>

                  <div className="filter-group">
                    <label>Service</label>
                    <select value={logServiceFilter} onChange={(e) => setLogServiceFilter(e.target.value)}>
                      <option value="ALL">ALL SERVICES</option>
                      {distinctServices.map(srv => (
                        <option key={srv} value={srv}>{srv}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Logs Output Console */}
              <div className="console-panel glass-panel">
                <div className="console-header">
                  <div className="header-status">
                    <Terminal className="console-icon" />
                    <span>Streaming live log aggregates</span>
                  </div>
                  <span className="count-display">Showing {filteredLogs.length} events</span>
                </div>

                <div className="console-output">
                  {filteredLogs.length === 0 ? (
                    <div className="empty-console">
                      <Terminal className="empty-icon" />
                      <p>No matching logs streaming. Ensure the collector agent is running.</p>
                    </div>
                  ) : (
                    filteredLogs.map((log, idx) => (
                      <div className={`log-line level-${log.level.toLowerCase()}`} key={log.id || idx}>
                        <span className="timestamp">{formatTime(log.timestamp)}</span>
                        <span className={`service-badge service-${log.service}`}>{log.service}</span>
                        <span className="level-badge">{log.level}</span>
                        <span className="message">{log.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'apm' && (
            <div className="tab-view apm-view animate-fade-in">
              <div className="apm-workspace">
                {/* Traces List Panel (Left) */}
                <div className="traces-list-panel glass-panel">
                  <div className="panel-header">
                    <Layers className="panel-icon" />
                    <h3>Traces List</h3>
                  </div>
                  <div className="traces-container">
                    {traces.length === 0 ? (
                      <div className="empty-state">
                        <Flame className="empty-icon" />
                        <p>No APM traces ingested yet.</p>
                      </div>
                    ) : (
                      traces.map(trace => (
                        <div 
                          className={`trace-list-item ${selectedTraceId === trace.traceId ? 'selected' : ''} status-${trace.status.toLowerCase()}`}
                          key={trace.traceId}
                          onClick={() => handleSelectTrace(trace.traceId)}
                        >
                          <div className="trace-item-row">
                            <span className="operation">{trace.rootSpanName}</span>
                            <span className={`trace-status-dot ${trace.status.toLowerCase()}`}></span>
                          </div>
                          <div className="trace-item-row meta">
                            <span className="service">{trace.rootServiceName}</span>
                            <span className="duration">{trace.durationMs} ms</span>
                          </div>
                          <div className="trace-item-row meta-bottom">
                            <span>{trace.spanCount} spans</span>
                            <span>{formatTime(trace.startTime)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Flame Graph & Trace Details Panel (Right) */}
                <div className="trace-details-panel glass-panel">
                  {selectedTraceId ? (
                    selectedTraceSpans.length === 0 ? (
                      <div className="loading-state">
                        <RefreshCw className="spinner" />
                        <p>Loading trace spans...</p>
                      </div>
                    ) : (
                      <div className="details-content">
                        <div className="details-header">
                          <div className="header-meta">
                            <h2>{selectedTraceSpans[0]?.name}</h2>
                            <p className="trace-id">ID: <code>{selectedTraceId}</code></p>
                          </div>
                          <div className="header-stats">
                            <div className="stat">
                              <span className="label">Root Service</span>
                              <span className="value">{selectedTraceSpans[0]?.serviceName}</span>
                            </div>
                            <div className="stat">
                              <span className="label">Total Duration</span>
                              <span className="value cyan-col">
                                {computeTraceDuration(selectedTraceSpans)} ms
                              </span>
                            </div>
                            <div className="stat">
                              <span className="label">Total Spans</span>
                              <span className="value">{selectedTraceSpans.length}</span>
                            </div>
                          </div>
                        </div>

                        {/* Interactive Flame Graph component */}
                        <div className="flame-graph-container">
                          <h4>Interactive Spans Flame Graph</h4>
                          <FlameGraph spans={selectedTraceSpans} />
                        </div>
                        
                        {/* Spans List detail */}
                        <div className="spans-list-container">
                          <h4>Spans Table</h4>
                          <div className="spans-table">
                            <div className="table-header">
                              <span>Service</span>
                              <span>Span Operation</span>
                              <span>Offset</span>
                              <span>Duration</span>
                              <span>Status</span>
                            </div>
                            {selectedTraceSpans.map(span => {
                              const rootStart = new Date(selectedTraceSpans[0].startTime).getTime();
                              const offset = new Date(span.startTime).getTime() - rootStart;
                              return (
                                <div className={`table-row status-${span.status.toLowerCase()}`} key={span.spanId}>
                                  <span className={`cell-service service-${span.serviceName}`}>{span.serviceName}</span>
                                  <span className="cell-name">{span.name}</span>
                                  <span className="cell-offset">+{offset} ms</span>
                                  <span className="cell-duration">{span.durationMs} ms</span>
                                  <span className={`cell-status ${span.status.toLowerCase()}`}>
                                    {span.status}
                                    {span.errorMessage && (
                                      <span className="error-tooltip-anchor" title={span.errorMessage}>
                                        <AlertTriangle className="span-err-icon" />
                                      </span>
                                    )}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="select-prompt">
                      <Flame className="prompt-icon glow-active" />
                      <h3>Select a Trace to Inspect APM</h3>
                      <p>Select a trace from the left panel to render its execution span flame graph and distributed paths.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'alerts' && (
            <div className="tab-view alerts-view animate-fade-in">
              <div className="alerts-summary-header">
                <h2>Alert & Monitor Board</h2>
                <p>Real-time rule validation for infrastructure and performance thresholds.</p>
              </div>

              {activeAlerts.length === 0 ? (
                <div className="all-clear glass-panel">
                  <CheckCircle className="clear-icon" />
                  <div>
                    <h3>All Systems Operational</h3>
                    <p>Zero alerts triggered. All metrics are safely within their specified thresholds.</p>
                  </div>
                </div>
              ) : (
                <div className="triggered-alerts-container">
                  {activeAlerts.map(alert => (
                    <div className={`alert-card glass-panel critical-alert-card`} key={alert.id}>
                      <div className="alert-badge-container">
                        <XCircle className="alert-icon" />
                        <span className="badge-text">{alert.severity}</span>
                      </div>
                      <div className="alert-body">
                        <h3>{alert.name}</h3>
                        <p>{alert.message}</p>
                        <div className="alert-meta">
                          <span>Current: <strong>{alert.currentValue}%</strong></span>
                          <span>Threshold: <strong>{alert.threshold}%</strong></span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Alert Rules definition */}
              <div className="rules-section glass-panel">
                <h3>Active Alert Configurations</h3>
                <div className="rules-grid">
                  {alertRules.map(rule => (
                    <div className="rule-item" key={rule.id}>
                      <div className="rule-info">
                        <span className="name">{rule.name}</span>
                        <span className="details">Metrics source: <code>{rule.metric}</code></span>
                      </div>
                      <div className="rule-threshold">
                        <span>Threshold: <code>&gt;= {rule.threshold}%</code></span>
                        <span className={`severity-tag ${rule.severity.toLowerCase()}`}>{rule.severity}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

// Formatting Helper Functions
function formatTime(isoString: string): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  const pad = (n: number) => String(n).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${ms}`;
}

function computeTraceDuration(spans: TraceSpan[]): number {
  if (spans.length === 0) return 0;
  const start = new Date(spans[0].startTime).getTime();
  const end = Math.max(...spans.map(s => new Date(s.endTime).getTime()));
  return end - start;
}

// Custom Interactive SVG Chart Component
interface MiniChartProps {
  data: { timestamp: string; value: number }[];
  title: string;
  unit: string;
  color: string;
  glowColor: string;
  maxValue?: number;
}

function MiniChart({ data, title, unit, color, glowColor, maxValue }: MiniChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  if (data.length < 2) {
    return (
      <div className="chart-loading">
        <RefreshCw className="spinner" />
        <span>Awaiting metric payload...</span>
      </div>
    );
  }

  // Find min/max values
  const minVal = 0;
  const maxVal = maxValue || Math.max(...data.map(d => d.value), 5) * 1.1;

  const width = 450;
  const height = 140;
  const padding = { top: 15, bottom: 20, left: 10, right: 10 };

  // Generate SVG coordinates
  const points = data.map((d, i) => {
    const x = padding.left + (i / (data.length - 1)) * (width - padding.left - padding.right);
    const y = height - padding.bottom - ((d.value - minVal) / (maxVal - minVal)) * (height - padding.top - padding.bottom);
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath = points.length > 0 
    ? `${linePath} L ${points[points.length - 1].x} ${height - padding.bottom} L ${points[0].x} ${height - padding.bottom} Z` 
    : '';

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const xPos = e.clientX - rect.left - padding.left;
    const chartWidth = rect.width - padding.left - padding.right;
    const pct = Math.max(0, Math.min(1, xPos / chartWidth));
    const idx = Math.round(pct * (data.length - 1));
    setHoveredIdx(idx);
  };

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="custom-chart">
      <div className="chart-info-header">
        <h4>{title}</h4>
        {activePoint ? (
          <span className="hover-value" style={{ color }}>
            {activePoint.value.toFixed(1)} {unit}
            <span className="hover-time">({formatTime(activePoint.timestamp)})</span>
          </span>
        ) : (
          <span className="current-value">
            {data[data.length - 1].value.toFixed(1)} {unit}
          </span>
        )}
      </div>

      <svg 
        viewBox={`0 0 ${width} ${height}`} 
        className="chart-svg"
        ref={svgRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.45" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((p, idx) => {
          const y = padding.top + p * (height - padding.top - padding.bottom);
          const gridVal = maxVal - p * (maxVal - minVal);
          return (
            <g key={idx}>
              <line 
                x1={padding.left} 
                y1={y} 
                x2={width - padding.right} 
                y2={y} 
                stroke="rgba(255,255,255,0.03)" 
                strokeDasharray="4 4"
              />
              <text 
                x={padding.left} 
                y={y - 4} 
                fill="rgba(255,255,255,0.25)" 
                fontSize="8"
              >
                {gridVal.toFixed(0)}
              </text>
            </g>
          );
        })}

        {/* Chart Area Fill */}
        {areaPath && <path d={areaPath} fill={`url(#grad-${color})`} />}

        {/* Chart Stroke Line */}
        {linePath && (
          <path 
            d={linePath} 
            fill="none" 
            stroke={color} 
            strokeWidth="2.5" 
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0px 2px 4px ${glowColor})` }}
          />
        )}

        {/* Hover elements */}
        {activePoint && (
          <g>
            <line 
              x1={activePoint.x} 
              y1={padding.top} 
              x2={activePoint.x} 
              y2={height - padding.bottom} 
              stroke="rgba(255, 255, 255, 0.15)" 
              strokeDasharray="2 2"
            />
            <circle 
              cx={activePoint.x} 
              cy={activePoint.y} 
              r="5" 
              fill={color} 
              stroke="#fff" 
              strokeWidth="1.5"
            />
          </g>
        )}
      </svg>
    </div>
  );
}

// Flame Graph APM View Component
function FlameGraph({ spans }: { spans: TraceSpan[] }) {
  const [hoveredSpan, setHoveredSpan] = useState<TraceSpan | null>(null);

  if (spans.length === 0) return null;

  // Root details
  const rootStart = new Date(spans[0].startTime).getTime();
  const maxEnd = Math.max(...spans.map(s => new Date(s.endTime).getTime()));
  const totalDuration = maxEnd - rootStart || 1;

  // Dynamic color mapper for services
  const getServiceColor = (service: string, isErr: boolean) => {
    if (isErr) return 'var(--color-danger)';
    
    const colors: { [key: string]: string } = {
      'gateway-service': 'var(--color-primary)',
      'auth-service': '#3b82f6',
      'payment-service': '#8b5cf6',
      'inventory-service': 'var(--color-cyan)',
      'notification-service': '#10b981',
      'database': '#14b8a6',
      'stripe-api': '#ec4899'
    };
    return colors[service] || '#6b7280';
  };

  // Compute Tree depth/levels in code
  // Match each span to its depth recursively
  const getSpanDepth = (span: TraceSpan): number => {
    let depth = 0;
    let parentId = span.parentSpanId;
    while (parentId) {
      const parent = spans.find(s => s.spanId === parentId);
      if (parent) {
        depth++;
        parentId = parent.parentSpanId;
      } else {
        break;
      }
    }
    return depth;
  };

  // Compile spans with depth
  const spansWithDepth = spans.map(s => ({
    span: s,
    depth: getSpanDepth(s)
  }));

  const maxDepth = Math.max(...spansWithDepth.map(s => s.depth), 0);
  const rows: TraceSpan[][] = Array.from({ length: maxDepth + 1 }, () => []);

  spansWithDepth.forEach(sd => {
    rows[sd.depth].push(sd.span);
  });

  return (
    <div className="flame-graph-wrapper">
      <div className="flame-graph">
        {rows.map((rowSpans, depth) => (
          <div className="flame-graph-row" key={depth}>
            {rowSpans.map(span => {
              const start = new Date(span.startTime).getTime();
              const end = new Date(span.endTime).getTime();
              
              const leftPct = ((start - rootStart) / totalDuration) * 100;
              const widthPct = Math.max(((end - start) / totalDuration) * 100, 1.5); // Min 1.5% size
              const isErr = span.status === 'ERROR';

              return (
                <div 
                  className={`flame-span ${isErr ? 'has-error' : ''}`}
                  key={span.spanId}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    backgroundColor: getServiceColor(span.serviceName, isErr)
                  }}
                  onMouseEnter={() => setHoveredSpan(span)}
                  onMouseLeave={() => setHoveredSpan(null)}
                >
                  <span className="flame-span-text">
                    {span.serviceName}: {span.name} ({span.durationMs}ms)
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Dynamic hover detail footer card */}
      <div className="flame-tooltip-box glass-panel">
        {hoveredSpan ? (
          <div className="tooltip-active">
            <div className="row-head">
              <span className={`service-tag service-${hoveredSpan.serviceName}`}>{hoveredSpan.serviceName}</span>
              <span className={`status-tag ${hoveredSpan.status.toLowerCase()}`}>{hoveredSpan.status}</span>
            </div>
            <h3>{hoveredSpan.name}</h3>
            <div className="row-meta">
              <span>Duration: <strong>{hoveredSpan.durationMs} ms</strong></span>
              <span>Start Offset: <strong>+{new Date(hoveredSpan.startTime).getTime() - rootStart} ms</strong></span>
            </div>
            {hoveredSpan.errorMessage && (
              <div className="error-message">
                <AlertTriangle className="err-icon" />
                <span>Error details: <strong>{hoveredSpan.errorMessage}</strong></span>
              </div>
            )}
          </div>
        ) : (
          <div className="tooltip-placeholder">
            <p>Hover over a span bar inside the flame graph to view latency splits, service details, and operations.</p>
          </div>
        )}
      </div>
    </div>
  );
}
