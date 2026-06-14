const os = require('os');

const BACKEND_URL = 'http://localhost:8080/api/v1';

console.log('🐕 DogStats Agent is starting...');
console.log(`Backend endpoint target: ${BACKEND_URL}`);

// Helpers for CPU usage calculation
function getCpuUsage() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (let cpu of cpus) {
        for (let type in cpu.times) {
            total += cpu.times[type];
        }
        idle += cpu.times.idle;
    }
    return { idle, total };
}

let lastCpuReading = getCpuUsage();

function calculateCpuPercent() {
    const current = getCpuUsage();
    const idleDiff = current.idle - lastCpuReading.idle;
    const totalDiff = current.total - lastCpuReading.total;
    lastCpuReading = current;
    
    if (totalDiff === 0) return 0;
    const usage = 1.0 - (idleDiff / totalDiff);
    return Math.round(usage * 1000) / 10; // 1 decimal place, e.g. 12.5%
}

// Function to collect and post metrics
async function collectMetrics() {
    try {
        const cpu = calculateCpuPercent();
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        const memoryPercent = Math.round((usedMem / totalMem) * 1000) / 10;
        
        // Mock disk and network data
        const diskPercent = 45.2 + (Math.random() * 2 - 1); // Hover around 45%
        const networkRx = Math.round(50 + Math.random() * 200); // KB/s
        const networkTx = Math.round(20 + Math.random() * 100); // KB/s

        const host = os.hostname();
        const timestamp = new Date().toISOString();

        const metrics = [
            { name: 'system.cpu', value: cpu, host, timestamp },
            { name: 'system.memory', value: memoryPercent, host, timestamp },
            { name: 'system.disk', value: parseFloat(diskPercent.toFixed(1)), host, timestamp },
            { name: 'system.network.rx', value: networkRx, host, timestamp },
            { name: 'system.network.tx', value: networkTx, host, timestamp }
        ];

        const res = await fetch(`${BACKEND_URL}/metrics`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(metrics)
        });

        if (!res.ok) {
            console.error(`[-] Failed to post metrics: Status ${res.status}`);
        }
    } catch (err) {
        console.error('[-] Error posting metrics:', err.message);
    }
}

// Mock application log templates
const SERVICES = ['gateway-service', 'auth-service', 'payment-service', 'inventory-service', 'notification-service'];
const LOG_LEVELS = ['INFO', 'WARN', 'ERROR'];

const LOG_TEMPLATES = {
    INFO: [
        'Received request GET /api/v1/products',
        'Authentication successful for user_id={userId}',
        'Payment authorized successfully for order_id={orderId}',
        'Inventory verification completed for {itemCount} items',
        'Email notification queued for delivery',
        'Cached response retrieved for /api/v1/categories',
        'Health check pulse OK'
    ],
    WARN: [
        'Slow database query detected: duration={duration}ms',
        'Connection pool utilization at {utilization}%',
        'Rate limiting warning for IP 192.168.1.{ipSegment}',
        'Token expiry nearing for user_id={userId}',
        'Redis cache miss rate exceeded 30%'
    ],
    ERROR: [
        'Failed to charge credit card for order_id={orderId}: Insufficient funds',
        'Database connection timeout while connecting to replica',
        'Inventory stock depletion for product_id={productId}',
        'Failed to dispatch SMS notification: Provider timeout (504)',
        'NullPointerException in AuthenticationFilter line 42'
    ]
};

async function generateLogs() {
    try {
        const logsCount = Math.floor(Math.random() * 4) + 1; // 1 to 4 logs at a time
        const logs = [];

        for (let i = 0; i < logsCount; i++) {
            const level = Math.random() < 0.85 ? 'INFO' : (Math.random() < 0.8 ? 'WARN' : 'ERROR');
            const service = SERVICES[Math.floor(Math.random() * SERVICES.length)];
            const templates = LOG_TEMPLATES[level];
            let message = templates[Math.floor(Math.random() * templates.length)];

            // Fill placeholders
            message = message
                .replace('{userId}', Math.floor(Math.random() * 10000))
                .replace('{orderId}', 'ord_' + Math.random().toString(36).substr(2, 9))
                .replace('{productId}', 'prod_' + Math.floor(Math.random() * 1000))
                .replace('{itemCount}', Math.floor(Math.random() * 5) + 1)
                .replace('{duration}', Math.floor(Math.random() * 400) + 100)
                .replace('{utilization}', Math.floor(Math.random() * 20) + 80)
                .replace('{ipSegment}', Math.floor(Math.random() * 255));

            logs.push({
                level,
                message,
                service,
                timestamp: new Date().toISOString()
            });
        }

        const res = await fetch(`${BACKEND_URL}/logs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(logs)
        });

        if (!res.ok) {
            console.error(`[-] Failed to post logs: Status ${res.status}`);
        }
    } catch (err) {
        console.error('[-] Error posting logs:', err.message);
    }
}

// Generate APM Traces (Spans)
function uuid() {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

async function generateTrace() {
    try {
        const traceId = uuid();
        const spans = [];
        const traceStartTime = Date.now();

        // 1. Gateway Span (Root)
        const gatewaySpanId = uuid();
        const isCheckout = Math.random() < 0.6;
        const apiPath = isCheckout ? 'POST /api/v1/checkout' : 'GET /api/v1/products';
        const gatewayDuration = isCheckout ? (300 + Math.floor(Math.random() * 200)) : (40 + Math.floor(Math.random() * 60));
        
        const hasError = isCheckout && Math.random() < 0.15; // 15% error rate on checkout

        // A. Gateway Span
        spans.push({
            traceId,
            spanId: gatewaySpanId,
            parentSpanId: null,
            name: apiPath,
            serviceName: 'gateway-service',
            startTime: new Date(traceStartTime).toISOString(),
            endTime: new Date(traceStartTime + gatewayDuration).toISOString(),
            status: hasError ? 'ERROR' : 'OK',
            errorMessage: hasError ? 'Checkout failed: Internal processing error' : null
        });

        let currentOffset = 5;

        // B. Auth Service Span
        const authSpanId = uuid();
        const authDuration = 15 + Math.floor(Math.random() * 20);
        spans.push({
            traceId,
            spanId: authSpanId,
            parentSpanId: gatewaySpanId,
            name: 'GET /api/v1/auth/verify',
            serviceName: 'auth-service',
            startTime: new Date(traceStartTime + currentOffset).toISOString(),
            endTime: new Date(traceStartTime + currentOffset + authDuration).toISOString(),
            status: 'OK'
        });
        currentOffset += authDuration + 5;

        if (isCheckout) {
            // C. Payment Service Span
            const paymentSpanId = uuid();
            const paymentDuration = 180 + Math.floor(Math.random() * 100);
            const paymentStartTime = traceStartTime + currentOffset;
            
            spans.push({
                traceId,
                spanId: paymentSpanId,
                parentSpanId: gatewaySpanId,
                name: 'POST /api/v1/payments/charge',
                serviceName: 'payment-service',
                startTime: new Date(paymentStartTime).toISOString(),
                endTime: new Date(paymentStartTime + paymentDuration).toISOString(),
                status: hasError ? 'ERROR' : 'OK',
                errorMessage: hasError ? 'Insufficient funds' : null
            });

            // Grandchild 1: Database read card profile
            const db1SpanId = uuid();
            const db1Duration = 10 + Math.floor(Math.random() * 15);
            spans.push({
                traceId,
                spanId: db1SpanId,
                parentSpanId: paymentSpanId,
                name: 'SELECT * FROM users_cards WHERE user_id = ?',
                serviceName: 'database',
                startTime: new Date(paymentStartTime + 5).toISOString(),
                endTime: new Date(paymentStartTime + 5 + db1Duration).toISOString(),
                status: 'OK'
            });

            // Grandchild 2: Call Stripe API
            const stripeSpanId = uuid();
            const stripeDuration = paymentDuration - db1Duration - 30;
            spans.push({
                traceId,
                spanId: stripeSpanId,
                parentSpanId: paymentSpanId,
                name: 'POST https://api.stripe.com/v1/charges',
                serviceName: 'stripe-api',
                startTime: new Date(paymentStartTime + db1Duration + 15).toISOString(),
                endTime: new Date(paymentStartTime + db1Duration + 15 + stripeDuration).toISOString(),
                status: hasError ? 'ERROR' : 'OK',
                errorMessage: hasError ? 'Charge failed' : null
            });

            currentOffset += paymentDuration + 5;

            if (!hasError) {
                // D. Inventory Service Span
                const inventorySpanId = uuid();
                const inventoryDuration = 30 + Math.floor(Math.random() * 30);
                const invStartTime = traceStartTime + currentOffset;

                spans.push({
                    traceId,
                    spanId: inventorySpanId,
                    parentSpanId: gatewaySpanId,
                    name: 'POST /api/v1/inventory/reserve',
                    serviceName: 'inventory-service',
                    startTime: new Date(invStartTime).toISOString(),
                    endTime: new Date(invStartTime + inventoryDuration).toISOString(),
                    status: 'OK'
                });

                // Grandchild: DB Update Inventory
                const db2SpanId = uuid();
                const db2Duration = 15 + Math.floor(Math.random() * 10);
                spans.push({
                    traceId,
                    spanId: db2SpanId,
                    parentSpanId: inventorySpanId,
                    name: 'UPDATE inventory SET stock = stock - 1 WHERE id = ?',
                    serviceName: 'database',
                    startTime: new Date(invStartTime + 5).toISOString(),
                    endTime: new Date(invStartTime + 5 + db2Duration).toISOString(),
                    status: 'OK'
                });

                currentOffset += inventoryDuration + 5;

                // E. Notification Service Span (Async email sending)
                const notifySpanId = uuid();
                const notifyDuration = 20 + Math.floor(Math.random() * 20);
                spans.push({
                    traceId,
                    spanId: notifySpanId,
                    parentSpanId: gatewaySpanId,
                    name: 'POST /api/v1/notification/send',
                    serviceName: 'notification-service',
                    startTime: new Date(traceStartTime + currentOffset).toISOString(),
                    endTime: new Date(traceStartTime + currentOffset + notifyDuration).toISOString(),
                    status: 'OK'
                });
            }
        } else {
            // Products API flow
            const dbSpanId = uuid();
            const dbDuration = 10 + Math.floor(Math.random() * 20);
            spans.push({
                traceId,
                spanId: dbSpanId,
                parentSpanId: gatewaySpanId,
                name: 'SELECT * FROM products LIMIT 50',
                serviceName: 'database',
                startTime: new Date(traceStartTime + currentOffset).toISOString(),
                endTime: new Date(traceStartTime + currentOffset + dbDuration).toISOString(),
                status: 'OK'
            });
        }

        const res = await fetch(`${BACKEND_URL}/traces`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(spans)
        });

        if (!res.ok) {
            console.error(`[-] Failed to post trace: Status ${res.status}`);
        }
    } catch (err) {
        console.error('[-] Error posting traces:', err.message);
    }
}

// Start polling loops
setInterval(collectMetrics, 5000); // System stats every 5s
setInterval(generateLogs, 7000);    // Application logs every 7s
setInterval(generateTrace, 10000);   // Tracing every 10s

// Run initially
collectMetrics();
generateLogs();
generateTrace();

console.log('[+] DogStats Agent is running. Press Ctrl+C to terminate.');
