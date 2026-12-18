const { Router } = require('express');
const { db, isConnected } = require('../db');

const router = Router();

router.get('/', async (req, res) => {
  let connected = false;
  if (isConnected()) {
    try {
      await db.execute('select 1');
      connected = true;
    } catch {
      connected = false;
    }
  }
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'degraded',
    db: connected ? 'connected' : 'disconnected',
  });
});

module.exports = router;
