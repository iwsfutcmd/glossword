/**
 * glossword-sync: keeps the daily puzzles' solves under a private link (README.md).
 *
 * The link's code is all there is to know a player by. It comes in a header, never in an address,
 * so that it isn't written to logs. Each code has its own small database.
 */
import { DurableObject } from "cloudflare:workers";
import Streak, { type Solve } from "../../daily/streak.js";
import { solves } from "./solve.ts";

type Env = { PLAYERS: DurableObjectNamespace<Player>; LIMIT: RateLimit };
type Answer = { rev: number; records: Record<string, Solve> };

const ORIGIN = "https://iwsfutcmd.github.io";
const CODE = /^Bearer ([\w-]{22,64})$/;
const MAX_BODY = 512 * 1024;
/** Years of a few languages' puzzles a day. */
const MAX_SOLVES = 20000;

export class Player extends DurableObject<Env> {
  /** Takes in what a device has, and answers with whatever changed since it last asked. */
  async sync(since: number, incoming: Record<string, Solve>): Promise<Answer> {
    const sql = this.ctx.storage.sql;
    const known = sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'solves'").toArray().length > 0;
    if (!known) {
      // Asking about a code that was never used leaves nothing behind.
      if (Object.keys(incoming).length === 0) return { rev: 0, records: {} };
      sql.exec("CREATE TABLE solves (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL)");
    }
    const { rev: last, n } = sql.exec<{ rev: number; n: number }>("SELECT coalesce(max(rev), 0) AS rev, count(*) AS n FROM solves").one();
    let rev = last, count = n;
    for (const [id, solve] of Object.entries(incoming)) {
      const row = sql.exec<{ body: string }>("SELECT body FROM solves WHERE id = ?", id).toArray()[0];
      const mine = row && (JSON.parse(row.body) as Solve);
      if (!mine && ++count > MAX_SOLVES) continue;
      const merged = Streak.merge(mine, solve);
      if (merged === mine) continue;
      rev = last + 1;
      sql.exec("INSERT OR REPLACE INTO solves (id, rev, body) VALUES (?, ?, ?)", id, rev, JSON.stringify(merged));
    }
    const records: Record<string, Solve> = {};
    for (const r of sql.exec<{ id: string; body: string }>("SELECT id, body FROM solves WHERE rev > ?", since > last ? 0 : since))
      records[r.id] = JSON.parse(r.body) as Solve;
    return { rev, records };
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = request.headers.get("Origin"), { pathname } = new URL(request.url);
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    if (origin === ORIGIN) headers.set("Access-Control-Allow-Origin", ORIGIN);
    const say = (status: number, body: unknown) => Response.json(body, { status, headers });
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "GET, POST");
      headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      headers.set("Access-Control-Max-Age", "86400");
      return new Response(null, { status: 204, headers });
    }
    if (request.method === "GET" && pathname === "/v1/health") return say(200, { ok: true });
    if (request.method !== "POST" || pathname !== "/v1/sync") return say(404, { error: "not-found" });
    const { success } = await env.LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "local" });
    if (!success) return say(429, { error: "too-many-requests" });
    const code = CODE.exec(request.headers.get("Authorization") ?? "")?.[1];
    if (!code) return say(401, { error: "bad-code" });
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return say(413, { error: "too-large" });
    const text = await request.text();
    if (text.length > MAX_BODY) return say(413, { error: "too-large" });
    let body: unknown;
    try { body = JSON.parse(text); } catch { return say(400, { error: "bad-json" }); }
    const { since, records } = (body ?? {}) as { since?: unknown; records?: unknown };
    const incoming = solves(records);
    if (!Number.isSafeInteger(since) || (since as number) < 0 || !incoming) return say(400, { error: "bad-request" });
    return say(200, await env.PLAYERS.get(env.PLAYERS.idFromName(code)).sync(since as number, incoming));
  },
} satisfies ExportedHandler<Env>;
