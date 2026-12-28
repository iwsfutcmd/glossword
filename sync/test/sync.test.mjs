// Runs the service in Cloudflare's own runtime, on this machine, and talks to it as the page does.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { unstable_startWorker } from "wrangler";

let worker;
before(async () => { worker = await unstable_startWorker({ config: new URL("../wrangler.jsonc", import.meta.url).pathname, dev: { server: { port: 0 }, inspector: false, persist: false, logLevel: "error" } }); await worker.ready; });
after(() => worker.dispose());

const code = () => randomBytes(18).toString("base64url");
const ask = async (key, body, init = {}) => {
  const r = await worker.fetch("http://x/v1/sync", { method: "POST", headers: { Authorization: `Bearer ${key}`, Origin: "https://iwsfutcmd.github.io" }, body: JSON.stringify(body), ...init });
  return { status: r.status, origin: r.headers.get("Access-Control-Allow-Origin"), ...(await r.json()) };
};
const solve = (date, more) => ({ [`mini-${date}`]: { kind: "mini", date, fill: "AB", at: 1, seconds: 3, ...more } });

test("a second device gets what the first one sent, then only what is new", async () => {
  const k = code(), a = solve("2027-01-01", { doneOn: "2027-01-01" }), b = solve("2027-01-02");
  assert.deepEqual((await ask(k, { since: 0, records: {} })).records, {});
  const first = await ask(k, { since: 0, records: a });
  assert.equal(first.rev, 1);
  assert.deepEqual((await ask(k, { since: 0, records: {} })).records, a);
  const second = await ask(k, { since: 0, records: b });
  assert.deepEqual([second.rev, second.records], [2, { ...a, ...b }]);
  assert.deepEqual((await ask(k, { since: 1, records: {} })).records, b);
  assert.deepEqual((await ask(k, { since: 99, records: {} })).records, { ...a, ...b });
});
test("a solve is never lost to an unfinished copy", async () => {
  const k = code(), done = solve("2027-01-01", { doneOn: "2027-01-01", at: 5 });
  await ask(k, { since: 0, records: done });
  const r = await ask(k, { since: 0, records: solve("2027-01-01", { at: 99 }) });
  assert.deepEqual([r.rev, r.records], [1, done]);
});
test("each language's puzzles are kept apart", async () => {
  const k = code(), fr = { "fr-mini-2027-01-01": { ...solve("2027-01-01")["mini-2027-01-01"], lang: "fr" } };
  await ask(k, { since: 0, records: { ...fr, ...solve("2027-01-01") } });
  assert.deepEqual((await ask(k, { since: 0, records: {} })).records, { ...fr, ...solve("2027-01-01") });
  assert.equal((await ask(k, { since: 0, records: { "mini-2027-01-01": fr["fr-mini-2027-01-01"] } })).status, 400);
});
test("codes don't see each other", async () => {
  await ask(code(), { since: 0, records: solve("2027-01-01") });
  assert.deepEqual((await ask(code(), { since: 0, records: {} })).records, {});
});
test("refuses what isn't a solve, a weak code, and other sites", async () => {
  const k = code();
  for (const records of [null, [], { x: 1 }, solve("2027-01-01", { extra: 1 }), solve("2027-01-01", { fill: "A".repeat(999) }), solve("2027-01-01", { at: "1" }), { "mini-2027-01-02": solve("2027-01-01")["mini-2027-01-01"] }, solve("2027-01-01", { constructor: 1 })])
    assert.equal((await ask(k, { since: 0, records })).status, 400);
  assert.equal((await ask(k, { since: -1, records: {} })).status, 400);
  assert.equal((await ask("short", { since: 0, records: {} })).status, 401);
  assert.equal((await ask(k, {}, { body: "{" })).status, 400);
  assert.equal((await ask(k, {}, { body: "x".repeat(600 * 1024) })).status, 413);
  const good = await ask(k, { since: 0, records: {} });
  assert.deepEqual([good.origin, good.rev], ["https://iwsfutcmd.github.io", 0]);
  const other = await worker.fetch("http://x/v1/health", { headers: { Origin: "https://example.com" } });
  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});
