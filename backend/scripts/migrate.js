// Deliberately plain JS (no build step needed) so `npm run migrate` works
// even before `npm run build` has ever been run.
require('dotenv/config');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/job_scheduler',
});

async function main() {
  await pool.query(`CREATE TABLE IF NOT EXISTS _migrations (
    filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

  const dir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const already = await pool.query('SELECT 1 FROM _migrations WHERE filename = $1', [file]);
    if (already.rowCount) {
      console.log(`skip  ${file} (already applied)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    console.log(`apply ${file}`);
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO _migrations (filename) VALUES ($1)', [file]);
      await pool.query('COMMIT');
    } catch (err) {
      await pool.query('ROLLBACK');
      console.error(`FAILED ${file}:`, err.message);
      process.exit(1);
    }
  }
  console.log('Migrations up to date.');
  await pool.end();
}

main();
