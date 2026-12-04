// Applies SQL migrations in order and (re)provisions the restricted app role.
// Runs with the OWNER connection (MIGRATE_DATABASE_URL). Plain JS on purpose:
// the migrate container needs only `pg`.
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = process.env.MIGRATIONS_DIR ?? join(here, "..", "migrations");
const url = process.env.MIGRATE_DATABASE_URL;
const appPassword = process.env.CHAIN_APP_PASSWORD;

if (!url) throw new Error("MIGRATE_DATABASE_URL is required");
if (!appPassword) throw new Error("CHAIN_APP_PASSWORD is required");

async function connectWithRetry(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    const c = new pg.Client({ connectionString: url });
    try {
      await c.connect();
      return c;
    } catch (err) {
      await c.end().catch(() => {});
      if (i === attempts) throw err;
      console.log(`[migrate] waiting for postgres (${i}/${attempts})…`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

const client = await connectWithRetry();

await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
)`);

const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
const { rows } = await client.query("SELECT name FROM schema_migrations");
const applied = new Set(rows.map((r) => r.name));

for (const file of files) {
  if (applied.has(file)) continue;
  const sql = await readFile(join(migrationsDir, file), "utf8");
  console.log(`[migrate] applying ${file}`);
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

// Restricted role used by the web app: read + append only.
const pw = client.escapeLiteral(appPassword);
const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'chain_app'");
if (rowCount === 0) {
  await client.query(`CREATE ROLE chain_app LOGIN PASSWORD ${pw}`);
  console.log("[migrate] created role chain_app");
} else {
  await client.query(`ALTER ROLE chain_app WITH LOGIN PASSWORD ${pw}`);
}

await client.query(`
  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM chain_app;
  GRANT USAGE ON SCHEMA public TO chain_app;
  GRANT SELECT, INSERT ON links, batons, reports, moderation_log TO chain_app;
  GRANT UPDATE (status, reports_count) ON links TO chain_app;
  GRANT UPDATE (used_by_position, used_at, opened_count) ON batons TO chain_app;
  GRANT SELECT ON chain_state TO chain_app;
  GRANT UPDATE (head_position, head_hash, updated_at) ON chain_state TO chain_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limits TO chain_app;
  GRANT INSERT ON link_contacts TO chain_app; -- write-only: e-mails can never be read back by the app
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO chain_app;
`);

console.log("[migrate] done");
await client.end();
