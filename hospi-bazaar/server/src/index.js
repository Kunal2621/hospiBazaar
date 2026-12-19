'use strict';

const config = require('./config');
const app = require('./app');
const { pool } = require('./db');
const jobs = require('./jobs');
const realtime = require('./services/realtime');

if (config.env === 'production') {
  if (config.payments.mode !== 'razorpay' || !config.payments.keyId || !config.payments.keySecret || !config.payments.webhookSecret) {
    throw new Error('Production startup blocked: complete Razorpay configuration is required (mock mode is disabled)');
  }
}
const jobsHandle = config.runJobs && config.env !== 'test' ? jobs.start() : null;

const server = app.listen(config.port, () => {
  console.log(`Hospi Bazaar API listening on http://localhost:${config.port} (${config.env})`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully...`);
  const forceTimer = setTimeout(() => {
    console.error('Forced shutdown after drain timeout');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    realtime.closeAll();
    await new Promise((resolve) => server.close(resolve));
    if (jobsHandle) await jobsHandle.drain();
    await pool.end();
    clearTimeout(forceTimer);
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
