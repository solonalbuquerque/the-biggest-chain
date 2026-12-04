import "server-only";
import pg from "pg";
import { databaseUrl, getHead, getLink, type ChainEvent, type ChainHead, type PublicLink } from "@chain/db";

/**
 * One LISTEN connection per server process, fanned out to every SSE client.
 * The link is fetched once per event, not once per client.
 */
export type Broadcast =
  | { event: "link"; data: { link: PublicLink; head: ChainHead } }
  | { event: "status"; data: { link: PublicLink } };

type Subscriber = (msg: Broadcast) => void;

interface Hub {
  subscribers: Set<Subscriber>;
  client: pg.Client | null;
  connecting: Promise<void> | null;
}

const g = globalThis as unknown as { __chainHub?: Hub };
const hub: Hub = (g.__chainHub ??= { subscribers: new Set(), client: null, connecting: null });

async function handle(raw: string | undefined) {
  if (!raw) return;
  let ev: ChainEvent;
  try {
    ev = JSON.parse(raw);
  } catch {
    return;
  }
  const link = await getLink(ev.position);
  if (!link) return;
  const msg: Broadcast =
    ev.type === "link" ? { event: "link", data: { link, head: await getHead() } } : { event: "status", data: { link } };
  for (const s of hub.subscribers) {
    try {
      s(msg);
    } catch {
      /* subscriber gone */
    }
  }
}

async function connect(): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl() });
  client.on("notification", (n) => void handle(n.payload).catch((e) => console.error("[realtime]", e)));
  client.on("error", (err) => {
    console.error("[realtime] listener error, reconnecting", err.message);
    hub.client = null;
    client.end().catch(() => {});
    setTimeout(() => void ensureListening().catch(() => {}), 2000);
  });
  await client.connect();
  await client.query("LISTEN chain_events");
  hub.client = client;
}

function ensureListening(): Promise<void> {
  if (hub.client) return Promise.resolve();
  if (!hub.connecting) {
    hub.connecting = connect().finally(() => {
      hub.connecting = null;
    });
  }
  return hub.connecting;
}

export async function subscribe(fn: Subscriber): Promise<() => void> {
  hub.subscribers.add(fn);
  await ensureListening();
  return () => hub.subscribers.delete(fn);
}
