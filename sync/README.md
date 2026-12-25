# glossword-sync

A small Cloudflare Worker that keeps the daily puzzles' solves under a private link, so that a
streak survives cleared browser data and follows the player to another device. Free plan, no
secrets, no names or addresses: a player is a random code, and whoever has the link has the streak.

    npx wrangler@4 deploy      # from this folder; the first time, `npx wrangler@4 login` before it

It answers at `https://glossword-sync.iwsfutcmd.workers.dev` (`RELAY` in `../daily/app.js`). The
page offers the link only once `/v1/health` answers.

- `POST /v1/sync`, `Authorization: Bearer <code>`, `{since, records}`: merges the records in, by
  the rules of `../daily/streak.js`, and answers `{rev, records}` with what changed after `since`.
- Each code has a SQLite database of its own (a Durable Object). An unused code leaves none.
- `src/solve.ts` lists the fields a record may hold. Add a field there, and deploy, before the page
  writes it.
- Tests run it in Cloudflare's runtime locally: `npm ci && npm run typecheck && npm test`.
