
const express = require('express');
const mongoose = require('mongoose');
const client = require('prom-client');

// Item model alag se pass hota hai, taki tests bina database ke chal sakein
function createApp({ Item, isDbReady }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  // Backend identity: stable/canary traffic visibility
  app.use((req, res, next) => {
    res.setHeader(
      'X-Backend-Name',
      process.env.BACKEND_NAME || 'unknown'
    );

    res.setHeader(
      'X-Backend-Version',
      process.env.BACKEND_VERSION || 'unknown'
    );

    res.setHeader(
      'X-Backend-Pod',
      process.env.HOSTNAME || 'unknown'
    );

    next();
  });

  // Prometheus metrics
  const registry = new client.Registry();
  client.collectDefaultMetrics({ register: registry });

  const httpDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status'],
    registers: [registry],
  });

  // Har request ka metric aur JSON log
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();

    res.on('finish', () => {
      const seconds =
        Number(process.hrtime.bigint() - start) / 1e9;

      const route = req.route ? req.route.path : 'unmatched';

      httpDuration.observe(
        {
          method: req.method,
          route,
          status: res.statusCode,
        },
        seconds
      );

      if (!['/healthz', '/readyz', '/metrics'].includes(req.path)) {
        console.log(JSON.stringify({
          level: 'info',
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          backend: process.env.BACKEND_NAME || 'unknown',
          version: process.env.BACKEND_VERSION || 'unknown',
          pod: process.env.HOSTNAME || 'unknown',
          ms: Math.round(seconds * 1000),
        }));
      }
    });

    next();
  });

  // Liveness: process zinda hai? DB check yahan jaan bujhkar nahi hai
  app.get('/healthz', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Readiness: kya traffic le sakte hain? DB connected hona chahiye
  app.get('/readyz', (req, res) => {
    const ready = isDbReady();

    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'db-not-connected',
    });
  });

  // Backend identity endpoint
  app.get('/api/backend-info', (req, res) => {
    res.json({
      backendName: process.env.BACKEND_NAME || 'unknown',
      backendVersion: process.env.BACKEND_VERSION || 'unknown',
      pod: process.env.HOSTNAME || 'unknown',
    });
  });

  // Prometheus metrics
  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', registry.contentType);
    res.end(await registry.metrics());
  });

  // Get all items
  app.get('/api/items', async (req, res) => {
    const items = await Item.find()
      .sort({ createdAt: -1 })
      .limit(100);

    res.json(items);
  });

  // Create item
  app.post('/api/items', async (req, res) => {
    const name =
      typeof req.body?.name === 'string'
        ? req.body.name.trim()
        : '';

    if (!name || name.length > 200) {
      return res.status(400).json({
        error: 'name zaroori hai (1 se 200 characters)',
      });
    }

    const item = await Item.create({ name });

    res.status(201).json(item);
  });

  // Delete item
  app.delete('/api/items/:id', async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'invalid id' });
    }

    const deleted = await Item.findByIdAndDelete(req.params.id);

    if (!deleted) {
      return res.status(404).json({ error: 'item nahi mila' });
    }

    res.status(204).end();
  });

  // Central error handler
  app.use((err, req, res, next) => {
    const status = err.status || 500;

    console.error(JSON.stringify({
      level: 'error',
      message: err.message,
    }));

    res.status(status).json({
      error: status < 500
        ? 'bad request'
        : 'internal server error',
    });
  });

  return app;
}

module.exports = { createApp };

