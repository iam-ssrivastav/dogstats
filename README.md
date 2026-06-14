# 🐕 DogStats — Open Source Datadog Alternative

A lightweight, self-hosted infrastructure monitoring platform with real-time metrics, log exploration, APM distributed tracing, and alert management.

## Architecture

```
┌──────────────┐       ┌──────────────────────┐       ┌──────────────────────┐
│  Any App /   │──────▶│  Backend (Spring Boot)│◀─────▶│  Dashboard (React)   │
│  Agent       │ POST  │  Port 8080            │  SSE  │  Port 5174           │
│              │       │  H2 Database          │       │  Vite + TypeScript   │
└──────────────┘       └──────────────────────┘       └──────────────────────┘
```

### Components

| Component | Stack | Purpose |
|-----------|-------|---------|
| **backend/** | Java 17 · Spring Boot 3.3 · H2 | REST API for metric/log/trace ingestion and querying, SSE live streaming |
| **dashboard/** | React 18 · TypeScript · Vite | Premium dark-themed monitoring dashboard with charts, flame graphs, log explorer |
| **agent/** | Node.js (zero deps) | Example agent that collects real host CPU/Memory metrics + generates synthetic microservice logs & APM traces |

## 🔌 How to Integrate DogStats into Your Project

DogStats uses a simple, language-agnostic REST API. You do not need any heavy, vendor-specific SDKs. You can integrate it into **any project (Python, Java, Node, Go, etc.)** simply by making HTTP POST requests to the backend.

### 1. Sending Logs

Post your application logs directly to DogStats to view them in the real-time log explorer.

**Node.js Example:**
```javascript
fetch('http://localhost:8080/api/v1/logs', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify([{
    level: 'ERROR',
    service: 'my-node-backend',
    message: 'Failed to connect to Redis cache',
    timestamp: new Date().toISOString()
  }])
});
```

**Python Example:**
```python
import requests
from datetime import datetime, timezone

requests.post('http://localhost:8080/api/v1/logs', json=[{
    "level": "INFO",
    "service": "my-python-worker",
    "message": "Processed 500 background jobs successfully",
    "timestamp": datetime.now(timezone.utc).isoformat()
}])
```

### 2. Sending Metrics

Push time-series metrics (e.g., CPU, memory, active users, queue length) to visualize them on the dashboard.

**cURL Example:**
```bash
curl -X POST http://localhost:8080/api/v1/metrics \
  -H "Content-Type: application/json" \
  -d '[{
    "name": "system.cpu",
    "value": 45.2,
    "host": "production-server-1",
    "timestamp": "2023-10-25T14:30:00Z"
  }]'
```

### 3. Sending APM Traces

To populate the Flame Graphs for distributed tracing, send span objects.

```javascript
fetch('http://localhost:8080/api/v1/traces', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify([{
    traceId: 'trace-12345',
    spanId: 'span-abc',
    parentSpanId: null, // Null indicates the root span
    name: 'POST /api/checkout',
    serviceName: 'payment-gateway',
    startTime: new Date(Date.now() - 500).toISOString(),
    endTime: new Date().toISOString(),
    status: 'OK'
  }])
});
```

---

## 🚀 Quick Start (Running DogStats)

### 1. Start the Backend

```bash
cd backend
mvn spring-boot:run
```
*Backend will be available at `http://localhost:8080`.*

### 2. Start the Dashboard

```bash
cd dashboard
npm install
npm run dev
```
*Dashboard will be available at `http://localhost:5174`.*

### 3. Start the Demo Agent (Optional)

```bash
cd agent
node agent.js
```
*The agent immediately begins posting real host metrics and synthetic application telemetry to the backend so you can see data flowing instantly.*

## License
MIT
