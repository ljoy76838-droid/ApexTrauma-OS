'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { TraumaStore } = require('./lib/store');
const { TelemetrySimulator } = require('./lib/simulator');

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const maxBytes = 1024 * 1024; // 1MB guard
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function createApp(options = {}) {
  const sseClients = new Set();

  function broadcast(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  const store = new TraumaStore({
    ...options.storeOptions,
    onEvent: (eventName, payload) => {
      if (eventName === 'state:sync') {
        broadcast('state:sync', { ...payload, snapshot: store.getSnapshot() });
      } else {
        broadcast(eventName, payload);
      }
    }
  });

  const simulator = new TelemetrySimulator(store, { tickMs: options.tickMs || 1000 });
  if (options.autoStartSimulator !== false) {
    simulator.start();
  }

  // Keep-alive heartbeat for proxies & idle connections
  const heartbeatTimer = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': ping\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 15_000);
  heartbeatTimer.unref();

  function serveStatic(req, res, pathname) {
    let safePath = decodeURIComponent(pathname.split('?')[0]);
    if (safePath === '/') safePath = '/index.html';
    const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
    if (!resolved.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(resolved, (err, stats) => {
      if (err || !stats.isFile()) {
        // Fallback to index.html for SPA routes without extension
        if (!path.extname(safePath)) {
          const fallback = path.join(PUBLIC_DIR, 'index.html');
          fs.readFile(fallback, (fbErr, content) => {
            if (fbErr) {
              res.writeHead(404);
              res.end('Not Found');
              return;
            }
            res.writeHead(200, {
              'Content-Type': 'text/html; charset=utf-8',
              'X-Content-Type-Options': 'nosniff',
              'X-Frame-Options': 'SAMEORIGIN',
              'Referrer-Policy': 'strict-origin-when-cross-origin'
            });
            res.end(content);
          });
          return;
        }
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(resolved).pipe(res);
    });
  }

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    // Health
    if (pathname === '/api/health' && method === 'GET') {
      return sendJSON(res, 200, {
        ok: true,
        status: 'online',
        clients: sseClients.size,
        tickCount: store.state.meta.tickCount,
        uptimeSec: Math.round(process.uptime())
      });
    }

    // Real-time SSE stream
    if (pathname === '/api/stream' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('retry: 2500\n\n');
      res.write(`event: snapshot\ndata: ${JSON.stringify(store.getSnapshot())}\n\n`);
      sseClients.add(res);
      broadcast('clients', { count: sseClients.size });

      req.on('close', () => {
        sseClients.delete(res);
        broadcast('clients', { count: sseClients.size });
      });
      return;
    }

    // REST API
    if (pathname.startsWith('/api/')) {
      try {
        if (pathname === '/api/state' && method === 'GET') {
          return sendJSON(res, 200, store.getSnapshot());
        }

        if (pathname === '/api/export/json' && method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="apextrauma-snapshot.json"',
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify(store.getSnapshot(), null, 2));
        }

        if (pathname === '/api/export/csv' && method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="apextrauma-patients.csv"',
            'Cache-Control': 'no-store'
          });
          return res.end(store.exportPatientsCSV());
        }

        // Patients
        if (pathname === '/api/patients' && method === 'POST') {
          const body = await readBody(req);
          const patient = store.admitPatient(body);
          return sendJSON(res, 201, { ok: true, patient });
        }

        const patientMatch = pathname.match(/^\/api\/patients\/([^/]+)$/);
        if (patientMatch && method === 'PATCH') {
          const body = await readBody(req);
          const patient = store.updatePatient(decodeURIComponent(patientMatch[1]), body);
          return sendJSON(res, 200, { ok: true, patient });
        }

        const assignMatch = pathname.match(/^\/api\/patients\/([^/]+)\/assign-bed$/);
        if (assignMatch && method === 'POST') {
          const body = await readBody(req);
          const result = store.assignBed(decodeURIComponent(assignMatch[1]), body.bedId, body.actor);
          return sendJSON(res, 200, { ok: true, ...result });
        }

        const interveneMatch = pathname.match(/^\/api\/patients\/([^/]+)\/intervention$/);
        if (interveneMatch && method === 'POST') {
          const body = await readBody(req);
          const patient = store.applyIntervention(decodeURIComponent(interveneMatch[1]), body.action, body.actor);
          return sendJSON(res, 200, { ok: true, patient });
        }

        // Beds
        const bedMatch = pathname.match(/^\/api\/beds\/([^/]+)$/);
        if (bedMatch && method === 'PATCH') {
          const body = await readBody(req);
          const bed = store.updateBedStatus(decodeURIComponent(bedMatch[1]), body.status, body.actor);
          return sendJSON(res, 200, { ok: true, bed });
        }

        // Blood Radar
        if (pathname === '/api/blood/dispatch' && method === 'POST') {
          const body = await readBody(req);
          const dispatch = store.dispatchBlood(body);
          return sendJSON(res, 201, { ok: true, dispatch });
        }

        if (pathname === '/api/blood/restock' && method === 'POST') {
          const body = await readBody(req);
          const bank = store.restockBank(body.bankId, body.bloodType, body.units, body.actor);
          return sendJSON(res, 200, { ok: true, bank });
        }

        // EMS Fleet
        if (pathname === '/api/fleet/dispatch' && method === 'POST') {
          const body = await readBody(req);
          const unit = store.dispatchFleetUnit(body);
          return sendJSON(res, 201, { ok: true, unit });
        }

        const fleetArriveMatch = pathname.match(/^\/api\/fleet\/([^/]+)\/receive$/);
        if (fleetArriveMatch && method === 'POST') {
          const body = await readBody(req);
          const result = store.receiveFleetPatient(decodeURIComponent(fleetArriveMatch[1]), body.actor);
          return sendJSON(res, 200, { ok: true, ...result });
        }

        // Alerts
        const alertMatch = pathname.match(/^\/api\/alerts\/([^/]+)$/);
        if (alertMatch && method === 'PATCH') {
          const body = await readBody(req);
          const alert = store.updateAlert(decodeURIComponent(alertMatch[1]), body.action, body.actor);
          return sendJSON(res, 200, { ok: true, alert });
        }

        // Simulation
        if (pathname === '/api/simulation' && method === 'POST') {
          const body = await readBody(req);
          const simulation = store.setSimulation(body);
          return sendJSON(res, 200, { ok: true, simulation });
        }

        if (pathname === '/api/reset' && method === 'POST') {
          const snapshot = store.resetDemoState();
          return sendJSON(res, 200, { ok: true, snapshot });
        }

        return sendJSON(res, 404, { ok: false, error: 'API endpoint not found.' });
      } catch (err) {
        return sendJSON(res, 400, { ok: false, error: err.message || 'Bad request.' });
      }
    }

    if (method === 'GET' || method === 'HEAD') {
      return serveStatic(req, res, pathname);
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  });

  function close() {
    clearInterval(heartbeatTimer);
    simulator.stop();
    for (const res of sseClients) {
      try { res.end(); } catch { /* ignore */ }
    }
    sseClients.clear();
    store.saveNow();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, store, simulator, close };
}

if (require.main === module) {
  const app = createApp();
  app.server.listen(PORT, HOST, () => {
    console.log(`\n  ApexTrauma-OS v2.0.0 running on http://localhost:${PORT}`);
    console.log(`  Real-time SSE telemetry active at /api/stream\n`);
  });

  const shutdown = () => {
    console.log('\n[server] Shutting down gracefully...');
    app.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
