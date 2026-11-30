const { createPool, migrate } = require('./db');
const { migratePlatform } = require('./platform');
const { createMailer } = require('./mail');
const { createApp } = require('./app');

async function main() {
  if (process.env.NODE_ENV === 'production' && !process.env.HASH_PEPPER) {
    throw new Error('HASH_PEPPER is required in production (auth code/token hashes must be HMAC-peppered)');
  }
  const pool = createPool();
  await migrate(pool);
  await migratePlatform(pool);
  const mailer = createMailer();
  const server = createApp({ pool, mailer });
  const port = Number(process.env.PORT || 8080);
  server.listen(port, () => console.log(`item-users listening on ${port}`));
}

main().catch((e) => { console.error(e); process.exit(1); });
