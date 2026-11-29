const { Client } = require('pg');
const { pg } = require('./start-db');

async function init() {
  try {
    await pg.initialise();
  } catch (e) {}
  try {
    await pg.start();
  } catch (e) {}

  const client = new Client({
    host: 'localhost',
    port: 5432,
    user: 'vaultify_user',
    password: 'vaultify_secure_password_2026',
    database: 'postgres',
  });

  await client.connect();
  const res = await client.query("SELECT 1 FROM pg_database WHERE datname = 'vaultify_db'");
  if (res.rowCount === 0) {
    await client.query('CREATE DATABASE vaultify_db');
    console.log('Database vaultify_db created successfully');
  } else {
    console.log('Database vaultify_db already exists');
  }

  // Also create a test database for isolated testing
  const testRes = await client.query("SELECT 1 FROM pg_database WHERE datname = 'vaultify_test_db'");
  if (testRes.rowCount === 0) {
    await client.query('CREATE DATABASE vaultify_test_db');
    console.log('Database vaultify_test_db created successfully');
  } else {
    console.log('Database vaultify_test_db already exists');
  }

  await client.end();
}

init().catch(console.error);

