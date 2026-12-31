# glossword

Crosswords for language learners. Take an existing English crossword grid, keep the answers, and
replace each clue with a plain gloss in the language being learned (FISH → سمك).

## Decisions
- Output is ipuz v2 (`http://ipuz.org/v2`, kind `http://ipuz.org/crossword#1`), UTF-8, read by Forkyz.
- Generated grids are minis (5×5 or 6×6) and midis (8×8 or 9×9).

## Rules
- Source puzzles are copyrighted: keep them in `puzzles/` (ignored by Git), never commit them.
- Clues are in the target language's own script, NFC.

## The lexicon
`katantra/` is a Git submodule, [Katantra](https://github.com/iwsfutcmd/katantra), where everything known about a language is kept
(the owner, 2026-12-26). Edit it in place, or let `generate` and `lexicon` add to it. First `git -C katantra switch main && git -C katantra pull` (a fresh checkout is on no branch); then
`npm test` there, commit and push there, straight to its main; then `git add katantra` here names the new commit. Push there
before here: nobody can fetch a commit that is only on this machine. In a cloud session, `add_repo` iwsfutcmd/katantra to push.
An empty `katantra/` (a plain clone, a new worktree) needs `git submodule update --init`; after a pull, `git submodule update`.

## The linguistics library
The owner's library is reached through the relay client in the sibling `../bookshelf` checkout
(override with `BOOKSHELF_DIR`). Use it to check glosses, forms and dialect.

    tools/library find <words>              # search the catalogue
    tools/library toc <path>
    tools/library text <path> --pages N-M
    tools/library page <path> <n>           # page image
    tools/library evict                     # empty the local cache when done

- Access here is read-only. The key is in `~/.config/bookshelf/env`, which the client reads itself:
  never print it, copy it or commit it.
- Follow "Answering questions" in `../bookshelf/CLAUDE.md`: read only the pages needed, cite the
  printed page, check non-Latin forms on the page image, never touch `_personal`.
- Never commit book text or page images.
- If PyICU has to be built again: `PKG_CONFIG_PATH=/opt/homebrew/opt/icu4c/lib/pkgconfig uv sync`.

## Using it

    python -m glossword index ../wiktionary_extract/raw-wiktextract-data.jsonl   # once, about 2 min
    python -m glossword convert puzzles/*.puz --lang arb --lang apc --review     # writes out/
    python -m glossword gloss fish coats --lang arb --lang tr
    python -m glossword generate --lang arb --size mini --level easy --count 10 --out generated/arb
    python -m pytest

(with `.venv/bin/python`, or `uv run`)

`uv sync` installs transliterasi-jawa from the macOS wheel built in `../transliterasi-jawa/dist` (`uv lock` here after a
rebuild: the lock holds its checksum). In a cloud session, clone iwsfutcmd/transliterasi-jawa with
its submodules and `pip install` it. Anywhere else use `uv sync --frozen --no-group javanese` and `uv run --frozen --no-group
javanese …`: everything works but Javanese. `tools/library` runs a plain `uv sync`, so there call
`PYTHONPATH=src python -m bookshelf.read` in `../bookshelf` instead, with `--no-store` for `text` and `toc`.

- The dump is https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz (about 3 GB compressed). Where disk is small, stream it and
  keep only the lines of the languages needed.
- Languages are data: any Wiktionary code works, and `languages.toml` tunes it. Keep language
  rules there, out of the code.
- A wrong gloss is worse than none. Doubtful ones go to `out/review-<lang>.tsv` with candidates;
  checked ones go in the lexicon, which always wins.
- The lexicon, `katantra/words/en/translations.tsv`, is the shared word list: a row per English word, a column per language (all scripts
  of a language share one, except `chg-Latn`). Commas separate translations, best first; `-` bans a word; `~` in front
  means straight from Wiktionary, unreviewed. Drop the `~` when a cell is checked. An invisible character is a `\uXXXX` escape there. `generate` adds
  the words it uses; `lexicon --lang tr` fills in a language's common words. Neither changes a
  filled cell.
- An answer without a gloss keeps its original English clue. Below `--min-coverage` (0.8) the
  puzzle is skipped.
- `generate` uses only words whose gloss is trusted and leads back to the same English word. The
  owner wants no word filter, and the few best translations in a clue (`MOST` in
  gloss.py), not all of them.
- Grids are fully crossed: every letter in two words, no lone squares (the owner's rule). When a
  language has too few words, widen its pool or use grids of short words, never looser grids.
- Javanese has a version per script (`jv-Latn`, `jv-Java`), converted by `../transliterasi-jawa`.
- After generating, run `python3 tools/readme.py`: the README is how the owner opens puzzles on a phone.
- The owner is happy for Claude to write glosses from its own knowledge (2026-12-24). Put them in
  the lexicon. Short
  words matter most, since dense grids run on them.
- Commit generated puzzles (`generated/`), never converted ones (`out/`, `puzzles/`).
- Known weak spot (`convert`): the sense chosen is the one most languages translate, not the commonest in
  English (BILL listed the beak before the invoice until the lexicon settled it).

## The daily puzzles

A mini and a midi a day, with a streak for each, made for Alice to play: Levantine, or another clue language the player
picks. The files in
`daily/` serve two places:

- GitHub Pages, from `main`: https://iwsfutcmd.github.io/glossword/daily/. No account needed: solves stay in the player's browser and, once they make a private
  link, in the sync service (`sync/`, a Cloudflare Worker the owner deploys; see its README).
- The claude.ai artifact "Glossword daily" (slug `52565dbf-7ca2-4ef8-bab2-b1158c00241d`), private to
  the owner, where solves also sync to their account.

- Clue languages are `LANGS` in `daily/app.js` (apc, arb, es, fr, nl, ht, mr, lzh, jv-Latn, jv-Java, chg, chg-Latn), each with its own schedule,
  `daily/puzzles-<lang>.json`, and its own streak. Levantine's is `puzzles.json` and its solves have no language in their ids,
  since they came first. Javanese has the same grids, solves and streak in both scripts: `tools/daily.py --lang jv-Latn` writes both
  schedules. So has Chagatai (`--lang chg`). `#fr` or `#fr-mini` in the address opens a language. Every schedule runs out on 2027-02-22: extend them all together.
- Read the clues before scheduling, and correct the lexicon. Chagatai (`chg`) is spelled as Katantra spells it, from Schluessel 2018
  where the book has the word and from Claude's knowledge where not; generate it with `--level hard`. `chg-Latn` is
  Schluessel's transliteration, in a lexicon column of its own (کول is köl or kül): a gloss added or changed in `chg` needs its
  Latin there, in the same order. Spanish clues are general Spanish (Katantra's grammar is Cuban), and Wiktionary's are
  full of slang and archaisms. Marathi's are Claude's own, compared with Wiktionary and Dhongde 1997; adjectives and participles
  are in the masculine singular (मोठा), verbs in -णे. Classical Chinese (`lzh`) is in
  Traditional characters, compared with Kroll 2017: classical words only, and nothing for what is modern (no taxi, no email).
- Languages must not share their answers (the owner, 2026-12-28): `python tools/mix.py --start … --until …` fills every schedule
  together, from words whose gloss is checked. Then push to `main`, and publish the files to the artifact. A new
  language gets its words checked in the lexicon first, then all its days from `tools/mix.py --missing`, which changes no other schedule. Never change
  a day that may have been played (up to tomorrow): saved solves are kept by kind and date.
- A private link's code is the whole key to a player's solves: never print, log or commit one. Records sent to
  the service may hold only the fields in `sync/src/solve.ts`; `streak.js` merges on both sides, so deploy
  the service when either changes.
- Solves live in the browser's storage and, on claude.ai, in the artifact's database under `data/users/<id>/`, one document per puzzle.
  Keep the ids and fields when changing `app.js`. `streak.js` has the rules.
- The puzzle view follows the New York Times crossword (the owner's choice, 2026-12-25): its Android
  app on a phone, measured from the owner's screenshots, and its website on a computer.
  Unlike theirs, Check and Reveal keep the streak, since a clue may be faulty (Reveal Puzzle doesn't). `cursor.js` has the cursor rules, tested in
  `tests/test_daily.py`. The icons and code are our own: use none of theirs, nor their name or fonts.
- The page's own words are all in `T` in `app.js`; clue direction comes from the schedule.
