// Independent verifier: downloads the public export and recomputes every hash.
//   node --experimental-strip-types scripts/verify.mjs [baseUrl | file.jsonl]
// Anyone can run this against a public deployment: no database access needed.
import { readFile } from "node:fs/promises";
import { GENESIS_PREV_HASH, verifyLink } from "../src/hash.ts";

const target = process.argv[2] ?? process.env.PUBLIC_URL ?? "http://localhost:3000";
const PAGE = 100; // the export is paginated (max 100 per request)

async function* lines() {
  if (!/^https?:\/\//.test(target)) {
    for (const l of (await readFile(target, "utf8")).split("\n")) if (l.trim()) yield JSON.parse(l);
    return;
  }
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${target.replace(/\/$/, "")}/api/v1/chain/export?offset=${offset}&limit=${PAGE}`);
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 5000)); // rate limited: wait and retry the same page
      offset -= PAGE;
      continue;
    }
    if (!res.ok) throw new Error(`export failed: HTTP ${res.status}`);
    const body = (await res.text()).split("\n").filter((l) => l.trim());
    for (const l of body) yield JSON.parse(l);
    if (!res.headers.get("x-next-offset")) return;
  }
}

let prev = GENESIS_PREV_HASH;
let expected = 1;
let count = 0;
let hidden = 0;
const problems = [];

for await (const link of lines()) {
  if (link.position !== expected) problems.push(`#${expected}: missing (got #${link.position})`);
  if (link.prev_hash !== prev) problems.push(`#${link.position}: prev_hash does not match #${link.position - 1}`);
  const v = await verifyLink(link);
  if (!v.linkHashOk) problems.push(`#${link.position}: link hash mismatch`);
  if (v.contentHashOk === false) problems.push(`#${link.position}: content hash mismatch`);
  if (link.status === "hidden") hidden++;
  prev = link.hash;
  expected = link.position + 1;
  count++;
}

console.log(`links checked: ${count} (hidden: ${hidden})`);
console.log(`head hash:     ${prev}`);
if (problems.length) {
  console.error(`INVALID — ${problems.length} problem(s):`);
  for (const p of problems.slice(0, 50)) console.error("  " + p);
  process.exit(1);
}
console.log("VALID — every link is intact and chained.");
