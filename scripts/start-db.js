const { default: EmbeddedPostgres } = require('embedded-postgres');
const path = require('path');

const pg = new EmbeddedPostgres({
  databaseDir: path.resolve(__dirname, '../.pgdata'),
  port: 5432,
  user: 'vaultify_user',
  password: 'vaultify_secure_password_2026',
  persistent: true,
});

async function main() {
  try {
    console.log('Ensuring PostgreSQL is running on port 5432...');
    await pg.initialise();
    await pg.start();
    console.log('PostgreSQL running on localhost:5432');
  } catch (err) {
    if (err.message && err.message.includes('already running')) {
      console.log('PostgreSQL already running.');
    } else {
      console.log('Notice during PG start:', err.message || err);
    }
  }
}

if (require.main === module) {
  main();
}

module.exports = { pg };

