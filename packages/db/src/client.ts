import pg from "pg";

// bigint (int8) → number. Positions stay far below 2^53.
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));

const g = globalThis as unknown as { __chainPool?: pg.Pool };

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

export function getPool(): pg.Pool {
  if (!g.__chainPool) {
    g.__chainPool = new pg.Pool({ connectionString: databaseUrl(), max: 10 });
    g.__chainPool.on("error", (err) => console.error("[db] idle client error", err));
  }
  return g.__chainPool;
}

export async function withTx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export { pg };
