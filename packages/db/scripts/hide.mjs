// Emergency moderation (no admin panel in the MVP).
//   node scripts/hide.mjs hide   <position> "<reason>"
//   node scripts/hide.mjs unhide <position> "<reason>"
// Only flips `status`; content, hashes and numbering are never touched.
// Every action is recorded in the append-only moderation_log.
import pg from "pg";

const [action, positionArg, ...reasonParts] = process.argv.slice(2);
const reason = reasonParts.join(" ").trim();
const position = Number(positionArg);

if (!["hide", "unhide"].includes(action) || !Number.isInteger(position) || position < 1 || !reason) {
  console.error('usage: hide.mjs <hide|unhide> <position> "<reason>"');
  process.exit(1);
}

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error("MIGRATE_DATABASE_URL (or DATABASE_URL) is required");

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN");
  const status = action === "hide" ? "hidden" : "visible";
  const res = await client.query("UPDATE links SET status = $1 WHERE position = $2 RETURNING position", [status, position]);
  if (res.rowCount === 0) throw new Error(`link #${position} not found`);
  await client.query(
    "INSERT INTO moderation_log (position, action, source, reason) VALUES ($1, $2, 'admin', $3)",
    [position, action, reason],
  );
  await client.query("SELECT pg_notify('chain_events', $1)", [JSON.stringify({ type: "status", position })]);
  await client.query("COMMIT");
  console.log(`link #${position} → ${status}`);
} catch (err) {
  await client.query("ROLLBACK");
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
