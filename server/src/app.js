const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const config = require('./config');
const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const projectsRouter = require('./routes/projects');
const workflowRouter = require('./routes/workflow');
const { requireAuth } = require('./middleware/auth');
const { sanitizeInput, checkOrigin, limiter } = require('./middleware/security');
const { errorHandler } = require('./services/http');

function createApp({ rateLimits = config.NODE_ENV !== 'test' } = {}) {
  const app = express();
  app.use(helmet());
  if (rateLimits) {
    app.use('/api', limiter(5000));
    app.use(['/api/auth/login', '/api/auth/password'], limiter(20));
  }
  app.use(checkOrigin);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/projects/:projectId', requireAuth, workflowRouter);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
