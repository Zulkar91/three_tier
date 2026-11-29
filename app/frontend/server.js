const http = require('node:http');
const path = require('node:path');
const express = require('express');

const { PORT = 3000, BACKEND_URL = 'http://localhost:5000' } = process.env;

const app = express();
app.disable('x-powered-by');

app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

// Kaunsa pod jawab de raha hai (load balancing dekhne ke liye)
app.get('/info', (req, res) => res.json({
  pod: process.env.HOSTNAME || 'local',
  version: process.env.APP_VERSION || 'dev',
}));

// /api ki requests backend ko forward hoti hain, backend internet par expose nahi hota
app.use('/api', (req, res) => {
  const target = new URL(req.originalUrl, BACKEND_URL);
  const proxy = http.request(target, {
    method: req.method,
    headers: { ...req.headers, host: target.host },
    timeout: 10000,
  }, (backendRes) => {
    res.writeHead(backendRes.statusCode, backendRes.headers);
    backendRes.pipe(res);
  });
  proxy.on('timeout', () => proxy.destroy(new Error('backend timeout')));
  proxy.on('error', (err) => {
    console.error(JSON.stringify({ level: 'error', message: `proxy: ${err.message}` }));
    if (!res.headersSent) res.status(502).json({ error: 'backend available nahi hai' });
    else res.destroy();
  });
  req.pipe(proxy);
});

app.use(express.static(path.join(__dirname, 'public')));

if (require.main === module) {
  const server = app.listen(PORT, () =>
    console.log(JSON.stringify({ level: 'info', message: `Frontend port ${PORT} par` })));
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = app;
