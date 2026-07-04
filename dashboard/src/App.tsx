import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, 
  ShieldAlert, 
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
  Layers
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

interface EdgeStats {
  source: string;
  target: string;
  calls: number;
  errors: number;
  totalDurationMs: number;
  averageLatencyMs: number;
  errorRatePercent: number;
}

interface TopologyData {
  nodes: string[];
  edges: EdgeStats[];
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
  
  // Topology States
  const [apmSubTab, setApmSubTab] = useState<'explorer' | 'servicemap'>('explorer');
  const [topologyData, setTopologyData] = useState<TopologyData>({ nodes: [], edges: [] });
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<EdgeStats | null>(null);
  
  // Filter States
  const [logSearch, setLogSearch] = useState('');
  const [logLevelFilter, setLogLevelFilter] = useState<string>('ALL');
  const [logServiceFilter, setLogServiceFilter] = useState<string>('ALL');
  const [distinctServices, setDistinctServices] = useState<string[]>([]);
  
  // System Connection States
  const [isConnected, setIsConnected] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);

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

  const fetchTopology = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/topology?minutes=30`);
      if (res.ok) {
        const data = await res.json();
        setTopologyData(data);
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
        setTopologyData({ nodes: [], edges: [] });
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
        fetchTopology();
        if (selectedTraceId) {
          fetchTraceDetails(selectedTraceId);
        }
      });

      eventSource.onerror = () => {
        setIsConnected(false);
        eventSource?.close();
        
        // Start polling fallback
        if (!pollingInterval) {
          pollingInterval = setInterval(() => {
            fetchMetrics();
            fetchLogs();
            fetchTraceSummaries();
            fetchServices();
            fetchTopology();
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
    fetchTopology();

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
            <div className="tab-view apm-view animate-fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '16px' }}>
              <div className="sub-tab-header glass-panel" style={{ display: 'flex', gap: '12px', padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'rgba(0, 0, 0, 0.2)' }}>
                <button 
                  className={`sub-tab-btn ${apmSubTab === 'explorer' ? 'active' : ''}`}
                  onClick={() => setApmSubTab('explorer')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: apmSubTab === 'explorer' ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
                    border: 'none',
                    color: apmSubTab === 'explorer' ? '#818cf8' : 'var(--text-muted)',
                    padding: '8px 16px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '13px',
                    transition: 'all 0.2s'
                  }}
                >
                  <Layers style={{ width: '14px', height: '14px' }} />
                  <span>Trace Explorer</span>
                </button>
                <button 
                  className={`sub-tab-btn ${apmSubTab === 'servicemap' ? 'active' : ''}`}
                  onClick={() => { setApmSubTab('servicemap'); fetchTopology(); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: apmSubTab === 'servicemap' ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
                    border: 'none',
                    color: apmSubTab === 'servicemap' ? '#818cf8' : 'var(--text-muted)',
                    padding: '8px 16px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '13px',
                    transition: 'all 0.2s'
                  }}
                >
                  <Activity style={{ width: '14px', height: '14px' }} />
                  <span>Service Dependency Map</span>
                </button>
              </div>

              {apmSubTab === 'explorer' ? (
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
              ) : (
                <ServiceTopologyMap 
                  data={topologyData}
                  hoveredNode={hoveredNode}
                  setHoveredNode={setHoveredNode}
                  hoveredEdge={hoveredEdge}
                  setHoveredEdge={setHoveredEdge}
                />
              )}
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

// Service Topology Map Component
function ServiceTopologyMap({ 
  data, 
  hoveredNode, 
  setHoveredNode,
  hoveredEdge,
  setHoveredEdge 
}: { 
  data: TopologyData; 
  hoveredNode: string | null; 
  setHoveredNode: (node: string | null) => void;
  hoveredEdge: EdgeStats | null;
  setHoveredEdge: (edge: EdgeStats | null) => void;
}) {
  const width = 800;
  const height = 500;
  const cx = width / 2;
  const cy = height / 2;
  const radius = 160;

  if (!data || !data.nodes || data.nodes.length === 0) {
    return (
      <div className="empty-state glass-panel" style={{ padding: '60px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '520px' }}>
        <Activity className="empty-icon spinner" style={{ width: '48px', height: '48px', color: 'var(--color-primary)', marginBottom: '16px' }} />
        <h3>Reconstructing Service Topology...</h3>
        <p style={{ color: 'var(--text-dim)', maxWidth: '400px', margin: '8px auto 0' }}>Awaiting APM traces from the local agent to dynamically map out microservice dependency relationships.</p>
      </div>
    );
  }

  // Position nodes in a circle
  const nodePositions: { [key: string]: { x: number; y: number } } = {};
  data.nodes.forEach((node, i) => {
    const angle = (i / data.nodes.length) * 2 * Math.PI - Math.PI / 2;
    nodePositions[node] = {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle)
    };
  });

  // Helper to color nodes based on type
  const getNodeColor = (node: string) => {
    if (node === 'database') return '#14b8a6';
    if (node === 'stripe-api') return '#ec4899';
    if (node === 'gateway-service') return 'var(--color-primary)';
    if (node === 'auth-service') return '#3b82f6';
    if (node === 'payment-service') return '#8b5cf6';
    if (node === 'inventory-service') return 'var(--color-cyan)';
    if (node === 'notification-service') return '#10b981';
    return '#6b7280';
  };

  return (
    <div className="topology-map-container" style={{ display: 'flex', flexDirection: 'column', flex: 1, height: '100%', gap: '16px' }}>
      <div className="topology-map-card glass-panel" style={{ position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, padding: '24px', borderRadius: '12px', minHeight: '520px', overflow: 'hidden' }}>
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px', marginBottom: '16px' }}>
          <div>
            <h3 style={{ margin: '0 0 4px 0', fontSize: '16px', fontWeight: 'bold' }}>Microservices Dependency Graph</h3>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-dim)' }}>Visualizing live REST and DB connection channels. Moving dash speed represents relative load.</p>
          </div>
          <div style={{ display: 'flex', gap: '16px', fontSize: '11px', fontWeight: 600 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }}></span> Healthy
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }}></span> High Error (&gt;10%)
            </span>
          </div>
        </div>

        <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: '100%', overflow: 'visible', maxHeight: '460px' }}>
            <defs>
              <marker id="arrow-green" viewBox="0 0 10 10" refX="28" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
              </marker>
              <marker id="arrow-red" viewBox="0 0 10 10" refX="28" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#ef4444" />
              </marker>
              <marker id="arrow-orange" viewBox="0 0 10 10" refX="28" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" />
              </marker>
              <filter id="node-shadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000" floodOpacity="0.4" />
              </filter>
            </defs>

            {/* Edges */}
            {data.edges.map((edge, idx) => {
              const sourcePos = nodePositions[edge.source];
              const targetPos = nodePositions[edge.target];
              if (!sourcePos || !targetPos) return null;

              const isHighlighted = hoveredNode === null || hoveredNode === edge.source || hoveredNode === edge.target;
              const isHovered = hoveredEdge === edge;

              let strokeColor = '#10b981';
              let markerId = 'arrow-green';
              if (edge.errorRatePercent > 10) {
                strokeColor = '#ef4444';
                markerId = 'arrow-red';
              } else if (edge.errorRatePercent > 0) {
                strokeColor = '#f59e0b';
                markerId = 'arrow-orange';
              }

              // Calls drive dash animation speed
              const speed = Math.max(0.4, 2.5 - edge.calls * 0.1) + 's';

              return (
                <g 
                  key={idx} 
                  onMouseEnter={() => setHoveredEdge(edge)}
                  onMouseLeave={() => setHoveredEdge(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <line
                    x1={sourcePos.x}
                    y1={sourcePos.y}
                    x2={targetPos.x}
                    y2={targetPos.y}
                    stroke="transparent"
                    strokeWidth="12"
                  />
                  <line
                    x1={sourcePos.x}
                    y1={sourcePos.y}
                    x2={targetPos.x}
                    y2={targetPos.y}
                    className="topology-edge-line"
                    stroke={strokeColor}
                    strokeWidth={isHovered ? 3.5 : 2}
                    strokeOpacity={isHighlighted ? (isHovered ? 1.0 : 0.6) : 0.15}
                    markerEnd={`url(#${markerId})`}
                    style={{
                      strokeDasharray: '6, 6',
                      animation: `flow-traffic ${speed} linear infinite`
                    }}
                  />
                </g>
              );
            })}

            {/* Nodes */}
            {data.nodes.map((node) => {
              const pos = nodePositions[node];
              if (!pos) return null;

              const isHighlighted = hoveredNode === null || hoveredNode === node;
              const nodeColor = getNodeColor(node);
              const hasErrors = data.edges.some(e => (e.source === node || e.target === node) && e.errorRatePercent > 10);

              return (
                <g
                  key={node}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  onMouseEnter={() => setHoveredNode(node)}
                  onMouseLeave={() => setHoveredNode(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    r={hoveredNode === node ? 32 : 24}
                    fill="transparent"
                    stroke={hasErrors ? '#ef4444' : nodeColor}
                    strokeWidth="2"
                    strokeOpacity={isHighlighted ? 0.35 : 0.08}
                  />
                  <circle
                    r={hoveredNode === node ? 28 : 20}
                    fill="#0f111a"
                    stroke={isHighlighted ? (hasErrors ? '#ef4444' : nodeColor) : '#1e202c'}
                    strokeWidth={hoveredNode === node ? 3 : 2}
                    filter="url(#node-shadow)"
                  />
                  <text
                    y={hoveredNode === node ? 45 : 35}
                    textAnchor="middle"
                    fill={isHighlighted ? '#ffffff' : 'var(--text-dim)'}
                    fontSize="11"
                    fontWeight="700"
                  >
                    {node}
                  </text>
                  <text
                    y="5"
                    textAnchor="middle"
                    fill={nodeColor}
                    fontSize={hoveredNode === node ? "13" : "11"}
                    fontWeight="800"
                  >
                    {node === 'database' ? 'DB' : node.substring(0, 2).toUpperCase()}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Connection Stats Tooltip */}
          {hoveredEdge && (
            <div 
              className="topology-tooltip glass-panel animate-fade-in"
              style={{
                position: 'absolute',
                top: '0px',
                left: '0px',
                padding: '16px',
                borderRadius: '8px',
                background: 'rgba(11, 12, 19, 0.95)',
                border: `1px solid ${hoveredEdge.errorRatePercent > 10 ? '#ef4444' : 'var(--border-color)'}`,
                boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
                zIndex: 10,
                minWidth: '240px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '6px' }}>
                <span style={{ fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-dim)', fontWeight: 700 }}>Connection Status</span>
                <span className={`status-tag ${hoveredEdge.errorRatePercent > 10 ? 'error' : 'ok'}`} style={{ fontSize: '9px' }}>
                  {hoveredEdge.errorRatePercent > 10 ? 'Degraded' : 'Operational'}
                </span>
              </div>
              <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', fontWeight: 'bold' }}>
                {hoveredEdge.source} <span style={{ color: 'var(--text-dim)' }}>➔</span> {hoveredEdge.target}
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Throughput:</span>
                  <span style={{ fontWeight: 600 }}>{hoveredEdge.calls} total calls</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Avg Latency:</span>
                  <span style={{ fontWeight: 600, color: 'var(--color-cyan)' }}>{hoveredEdge.averageLatencyMs} ms</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Error Rate:</span>
                  <span style={{ fontWeight: 600, color: hoveredEdge.errorRatePercent > 0 ? '#ef4444' : '#10b981' }}>{hoveredEdge.errorRatePercent}%</span>
                </div>
              </div>
            </div>
          )}

          {/* Service Stats Tooltip */}
          {hoveredNode && !hoveredEdge && (
            <div 
              className="topology-tooltip glass-panel animate-fade-in"
              style={{
                position: 'absolute',
                top: '0px',
                left: '0px',
                padding: '16px',
                borderRadius: '8px',
                background: 'rgba(11, 12, 19, 0.95)',
                border: '1px solid var(--border-color)',
                boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
                zIndex: 10,
                minWidth: '220px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '6px' }}>
                <span style={{ fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-dim)', fontWeight: 700 }}>Service Unit</span>
                <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '4px', background: 'rgba(16,185,129,0.15)', color: '#10b981', fontWeight: 700 }}>Active</span>
              </div>
              <h4 style={{ margin: '0 0 6px 0', fontSize: '14px', fontWeight: 'bold' }}>{hoveredNode}</h4>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                Currently handles <strong>{data.edges.filter(e => e.source === hoveredNode).length}</strong> downstream targets and receives traffic from <strong>{data.edges.filter(e => e.target === hoveredNode).length}</strong> upstream clients.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
