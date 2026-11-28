const { createPool, migrate } = require('./db');
const { createMailer } = require('./mail');
const { createApp } = require('./app');

async function main() {
  const pool = createPool();
  await migrate(pool);
  const mailer = createMailer();
  const server = createApp({ pool, mailer });
  const port = Number(process.env.PORT || 8080);
  server.listen(port, () => console.log(`item-users listening on ${port}`));
}

main().catch((e) => { console.error(e); process.exit(1); });
