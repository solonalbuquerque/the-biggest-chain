import { randomInt } from "node:crypto";
import type pg from "pg";
import { getPool, withTx } from "./client.ts";
import {
  GENESIS_PREV_HASH,
  computeContentHash,
  computeLinkHash,
  type ContentFields,
} from "./hash.ts";
import { mediaUrl } from "./media.ts";
import type {
  AppendResult,
  BatonOutcome,
  BatonState,
  ChainHead,
  NewLinkInput,
  PublicLink,
} from "./types.ts";

export const REPORTS_TO_HIDE = Number(process.env.REPORTS_TO_HIDE ?? 3);

const LINK_SELECT = `
  SELECT l.*, b.origin_position AS handed_from
  FROM links l LEFT JOIN batons b ON b.id = l.via_baton_id`;

interface LinkRow {
  position: number;
  kind: PublicLink["kind"];
  text: string | null;
  code: string | null;
  code_lang: string | null;
  media_sha256: string | null;
  media_mime: string | null;
  media_meta: PublicLink["media_meta"];
  author_name: string | null;
  author_url: string | null;
  author_kind: "human" | "agent";
  agent_model: string | null;
  handed_from: number | null;
  content_hash: string;
  prev_hash: string;
  hash: string;
  status: "visible" | "hidden";
  created_at: Date;
}

function contentOf(r: LinkRow): ContentFields {
  return {
    kind: r.kind!,
    text: r.text,
    code: r.code,
    code_lang: r.code_lang,
    media_sha256: r.media_sha256,
    media_mime: r.media_mime,
    author_name: r.author_name,
    author_url: r.author_url,
    author_kind: r.author_kind,
    agent_model: r.agent_model,
  };
}

export function toPublic(r: LinkRow): PublicLink {
  const base = {
    position: r.position,
    handed_from: r.handed_from,
    content_hash: r.content_hash,
    prev_hash: r.prev_hash,
    hash: r.hash,
    status: r.status,
    created_at: r.created_at.toISOString(),
  };
  if (r.status === "hidden") {
    return {
      ...base,
      kind: null,
      text: null,
      code: null,
      code_lang: null,
      media_sha256: null,
      media_mime: null,
      media_url: null,
      media_meta: null,
      author_name: null,
      author_url: null,
      author_kind: null,
      agent_model: null,
    };
  }
  return {
    ...base,
    kind: r.kind,
    text: r.text,
    code: r.code,
    code_lang: r.code_lang,
    media_sha256: r.media_sha256,
    media_mime: r.media_mime,
    media_url: r.media_sha256 && r.media_mime ? mediaUrl(r.media_sha256, r.media_mime) : null,
    media_meta: r.media_meta,
    author_name: r.author_name,
    author_url: r.author_url,
    author_kind: r.author_kind,
    agent_model: r.agent_model,
  };
}

// ───────────────────────── Reads ─────────────────────────

export async function getHead(): Promise<ChainHead> {
  const { rows } = await getPool().query("SELECT head_position, head_hash FROM chain_state WHERE id = 1");
  return { position: rows[0].head_position, hash: rows[0].head_hash };
}

export async function getLink(position: number): Promise<PublicLink | null> {
  const { rows } = await getPool().query<LinkRow>(`${LINK_SELECT} WHERE l.position = $1`, [position]);
  return rows[0] ? toPublic(rows[0]) : null;
}

/** Newest first. `before` is an exclusive cursor on position. */
export async function listLinks(opts: { before?: number; limit?: number } = {}): Promise<PublicLink[]> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  const params: unknown[] = [limit];
  let where = "";
  if (opts.before) {
    params.push(opts.before);
    where = "WHERE l.position < $2";
  }
  const { rows } = await getPool().query<LinkRow>(
    `${LINK_SELECT} ${where} ORDER BY l.position DESC LIMIT $1`,
    params,
  );
  return rows.map(toPublic);
}

export async function getBaton(code: string, opts: { countOpen?: boolean } = {}): Promise<BatonState | null> {
  const pool = getPool();
  const q = opts.countOpen
    ? "UPDATE batons SET opened_count = opened_count + 1 WHERE code = $1 RETURNING code, origin_position, used_by_position"
    : "SELECT code, origin_position, used_by_position FROM batons WHERE code = $1";
  const { rows } = await pool.query(q, [code.toUpperCase()]);
  if (!rows[0]) return null;
  const [origin, head] = await Promise.all([getLink(rows[0].origin_position), getHead()]);
  if (!origin) return null;
  return {
    code: rows[0].code,
    origin,
    used: rows[0].used_by_position !== null,
    used_by_position: rows[0].used_by_position,
    head,
    distance: head.position - origin.position,
  };
}

// ───────────────────────── Append ─────────────────────────

// No look-alikes (0/O, 1/I/L, 2/Z, 5/S, 8/B): codes get read aloud and retyped.
const BATON_ALPHABET = "34679ACDEFGHJKMNPQRTUVWXY";

function newBatonCode(): string {
  let out = "";
  for (let i = 0; i < 8; i++) out += BATON_ALPHABET[randomInt(BATON_ALPHABET.length)];
  return out;
}

async function consumeBaton(c: pg.PoolClient, code: string, position: number) {
  const used = await c.query(
    `UPDATE batons SET used_by_position = $1, used_at = now()
     WHERE code = $2 AND used_by_position IS NULL
     RETURNING id`,
    [position, code.toUpperCase()],
  );
  if (used.rowCount) return { id: used.rows[0].id as number, outcome: "consumed" as BatonOutcome };
  const exists = await c.query("SELECT 1 FROM batons WHERE code = $1", [code.toUpperCase()]);
  return { id: null, outcome: (exists.rowCount ? "already_used" : "invalid") as BatonOutcome };
}

/**
 * Appends a link to the end of the chain in one transaction:
 * lock head → consume baton (optional) → hash → insert → mint new baton →
 * advance head → notify. The DB triggers re-check position and prev_hash.
 */
export async function appendLink(input: NewLinkInput, batonCode?: string | null): Promise<AppendResult> {
  const result = await withTx(async (c) => {
    const st = await c.query("SELECT head_position, head_hash FROM chain_state WHERE id = 1 FOR UPDATE");
    const position: number = st.rows[0].head_position + 1;
    const prevHash: string = st.rows[0].head_hash ?? GENESIS_PREV_HASH;

    let batonId: number | null = null;
    let outcome: BatonOutcome = "none";
    if (batonCode) {
      const b = await consumeBaton(c, batonCode, position);
      batonId = b.id;
      outcome = b.outcome;
    }

    const content: ContentFields = {
      kind: input.kind,
      text: input.text,
      code: input.code,
      code_lang: input.code_lang,
      media_sha256: input.media_sha256,
      media_mime: input.media_mime,
      author_name: input.author_name,
      author_url: input.author_url,
      author_kind: input.author_kind,
      agent_model: input.agent_model,
    };
    const createdAt = new Date().toISOString();
    const contentHash = await computeContentHash(content);
    const hash = await computeLinkHash({
      position,
      prev_hash: prevHash,
      content_hash: contentHash,
      created_at: createdAt,
    });

    await c.query(
      `INSERT INTO links (position, kind, text, code, code_lang, media_sha256, media_mime, media_meta,
         author_name, author_url, author_kind, agent_model, via_baton_id, locale,
         content_hash, prev_hash, hash, ip_hash, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        position,
        content.kind,
        content.text,
        content.code,
        content.code_lang,
        content.media_sha256,
        content.media_mime,
        input.media_meta ? JSON.stringify(input.media_meta) : null,
        content.author_name,
        content.author_url,
        content.author_kind,
        content.agent_model,
        batonId,
        input.locale,
        contentHash,
        prevHash,
        hash,
        input.ip_hash,
        createdAt,
      ],
    );

    if (input.author_email) {
      await c.query("INSERT INTO link_contacts (position, email) VALUES ($1, $2)", [position, input.author_email]);
    }

    let code = newBatonCode();
    for (let attempt = 0; ; attempt++) {
      try {
        await c.query("SAVEPOINT baton");
        await c.query("INSERT INTO batons (code, origin_position) VALUES ($1, $2)", [code, position]);
        await c.query("RELEASE SAVEPOINT baton");
        break;
      } catch (err) {
        await c.query("ROLLBACK TO SAVEPOINT baton");
        if (attempt >= 4) throw err;
        code = newBatonCode();
      }
    }

    await c.query(
      "UPDATE chain_state SET head_position = $1, head_hash = $2, updated_at = now() WHERE id = 1",
      [position, hash],
    );
    await c.query("SELECT pg_notify('chain_events', $1)", [JSON.stringify({ type: "link", position })]);

    return { position, code, outcome };
  });

  const link = await getLink(result.position);
  return { link: link!, baton: { code: result.code }, baton_outcome: result.outcome };
}

// ───────────────────────── Reports ─────────────────────────

export async function reportLink(
  position: number,
  ipHash: string,
  reason: string | null,
): Promise<{ found: boolean; already: boolean; hidden: boolean }> {
  return withTx(async (c) => {
    const exists = await c.query("SELECT status FROM links WHERE position = $1", [position]);
    if (!exists.rowCount) return { found: false, already: false, hidden: false };
    const ins = await c.query(
      `INSERT INTO reports (position, ip_hash, reason) VALUES ($1, $2, $3)
       ON CONFLICT (position, ip_hash) DO NOTHING RETURNING id`,
      [position, ipHash, reason],
    );
    if (!ins.rowCount) return { found: true, already: true, hidden: exists.rows[0].status === "hidden" };
    const upd = await c.query(
      "UPDATE links SET reports_count = reports_count + 1 WHERE position = $1 RETURNING reports_count, status",
      [position],
    );
    const { reports_count, status } = upd.rows[0];
    if (status === "visible" && reports_count >= REPORTS_TO_HIDE) {
      await c.query("UPDATE links SET status = 'hidden' WHERE position = $1", [position]);
      await c.query(
        "INSERT INTO moderation_log (position, action, source, reason) VALUES ($1, 'hide', 'reports', $2)",
        [position, `${reports_count} reports`],
      );
      await c.query("SELECT pg_notify('chain_events', $1)", [JSON.stringify({ type: "status", position })]);
      return { found: true, already: false, hidden: true };
    }
    return { found: true, already: false, hidden: status === "hidden" };
  });
}

// ───────────────────────── Export & verify ─────────────────────────

export interface ExportLine {
  position: number;
  created_at: string;
  prev_hash: string;
  content_hash: string;
  hash: string;
  status: "visible" | "hidden";
  handed_from: number | null;
  media_url: string | null;
  content: ContentFields | null;
}

export async function exportRange(from: number, to: number): Promise<ExportLine[]> {
  const { rows } = await getPool().query<LinkRow>(
    `${LINK_SELECT} WHERE l.position BETWEEN $1 AND $2 ORDER BY l.position ASC`,
    [from, to],
  );
  return rows.map((r) => ({
    position: r.position,
    created_at: r.created_at.toISOString(),
    prev_hash: r.prev_hash,
    content_hash: r.content_hash,
    hash: r.hash,
    status: r.status,
    handed_from: r.handed_from,
    media_url:
      r.status === "visible" && r.media_sha256 && r.media_mime ? mediaUrl(r.media_sha256, r.media_mime) : null,
    content: r.status === "visible" ? contentOf(r) : null,
  }));
}

export interface ChainVerification {
  valid: boolean;
  checked: number;
  head: ChainHead;
  problems: string[];
  verified_at: string;
}

const g = globalThis as unknown as { __chainVerify?: { at: number; result: ChainVerification } };

/** Recomputes every hash server-side (hidden content included). Cached for 30s. */
export async function verifyChain(): Promise<ChainVerification> {
  if (g.__chainVerify && Date.now() - g.__chainVerify.at < 30_000) return g.__chainVerify.result;
  const pool = getPool();
  const head = await getHead();
  const problems: string[] = [];
  let prev = GENESIS_PREV_HASH;
  let expected = 1;
  const BATCH = 2000;
  for (let from = 1; from <= head.position; from += BATCH) {
    const { rows } = await pool.query<LinkRow>(
      `${LINK_SELECT} WHERE l.position BETWEEN $1 AND $2 ORDER BY l.position ASC`,
      [from, from + BATCH - 1],
    );
    for (const r of rows) {
      if (r.position !== expected) problems.push(`#${expected}: missing`);
      if (r.prev_hash !== prev) problems.push(`#${r.position}: prev_hash mismatch`);
      if ((await computeContentHash(contentOf(r))) !== r.content_hash) problems.push(`#${r.position}: content hash mismatch`);
      const h = await computeLinkHash({
        position: r.position,
        prev_hash: r.prev_hash,
        content_hash: r.content_hash,
        created_at: r.created_at.toISOString(),
      });
      if (h !== r.hash) problems.push(`#${r.position}: link hash mismatch`);
      prev = r.hash;
      expected = r.position + 1;
    }
  }
  if (head.position > 0 && prev !== head.hash) problems.push("head hash does not match last link");
  const result: ChainVerification = {
    valid: problems.length === 0,
    checked: expected - 1,
    head,
    problems: problems.slice(0, 100),
    verified_at: new Date().toISOString(),
  };
  g.__chainVerify = { at: Date.now(), result };
  return result;
}

// ───────────────────────── Rate limit ─────────────────────────

/** Fixed-window counter in Postgres. Returns true when the call is allowed. */
export async function hit(key: string, windowSeconds: number, max: number): Promise<boolean> {
  const pool = getPool();
  const { rows } = await pool.query(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2) * $2), 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [key, windowSeconds],
  );
  if (Math.random() < 0.01) {
    pool.query("DELETE FROM rate_limits WHERE window_start < now() - interval '2 days'").catch(() => {});
  }
  return rows[0].count <= max;
}
