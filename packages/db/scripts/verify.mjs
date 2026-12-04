// Independent verifier: downloads the public export and recomputes every hash.
//   node --experimental-strip-types scripts/verify.mjs [baseUrl | file.jsonl]
// Anyone can run this against a public deployment: no database access needed.
import { readFile } from "node:fs/promises";
import { GENESIS_PREV_HASH, verifyLink } from "../src/hash.ts";

const target = process.argv[2] ?? process.env.PUBLIC_URL ?? "http://localhost:3000";
const PAGE = 5000;

async function* lines() {
  if (!/^https?:\/\//.test(target)) {
    for (const l of (await readFile(target, "utf8")).split("\n")) if (l.trim()) yield JSON.parse(l);
    return;
  }
  for (let from = 1; ; from += PAGE) {
    const res = await fetch(`${target.replace(/\/$/, "")}/api/v1/chain/export?from=${from}&to=${from + PAGE - 1}`);
    if (!res.ok) throw new Error(`export failed: HTTP ${res.status}`);
    const body = (await res.text()).split("\n").filter((l) => l.trim());
    for (const l of body) yield JSON.parse(l);
    if (body.length < PAGE) return;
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
