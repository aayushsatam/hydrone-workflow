const config = require('./config');
const { connectDb } = require('./db');
const { createApp } = require('./app');

async function main() {
  await connectDb(config.DATABASE_URL);
  createApp().listen(config.PORT, (err) => {
    if (err) throw err;
    console.log(`Workflow API listening on http://localhost:${config.PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
