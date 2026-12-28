"""Adds generated puzzles to a language's daily schedule (a JSON array, a puzzle a line): daily/puzzles-<lang>.json,
or daily/puzzles.json for Levantine, the first. A language new here also goes in LANGS in daily/app.js.

    python -m glossword generate --lang apc --size mini --count 30 --seed 40 --out out/daily
    python -m glossword generate --lang apc --size midi --count 30 --seed 40 --out out/daily
    python tools/daily.py out/daily --lang apc [--start 2027-02-23]

New days follow the last scheduled one, each with a mini and a midi. Days already scheduled never
change. Clues are looked up again, so lexicon edits made since generating count, and a puzzle
with a word that is now banned or has only a borrowed gloss is left out. Puzzles that share answers
are kept apart. Javanese and Chagatai have the same grids in both their scripts: `--lang jv-Latn` writes jv-Java's schedule too, and
`--lang chg` chg-Latn's.
"""

import argparse
import datetime
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from glossword.generate import slots  # noqa: E402
from glossword.gloss import glosser  # noqa: E402

KINDS = ("mini", "midi")
#: The same language in another script: the same days, with its own clues (the page keeps one streak for both).
SCRIPTS = {"jv-Latn": "jv-Java", "chg": "chg-Latn"}
#: Scripts written right to left, by the first strong letter of a clue (the page uses this for layout).
RTL = ("R", "AL")
#: How many days back a repeated answer counts against a puzzle.
SPAN = 14


def direction(text: str) -> str:
    import unicodedata
    return next(("rtl" if unicodedata.bidirectional(c) in RTL else "ltr" for c in text
                 if unicodedata.bidirectional(c) in (*RTL, "L")), "ltr")


def schedule(lang: str) -> Path:
    return ROOT / "daily" / ("puzzles.json" if lang == "apc" else f"puzzles-{lang}.json")


def write(lang: str, days: list[dict]) -> None:
    schedule(lang).write_text("[\n" + ",\n".join(json.dumps(d, ensure_ascii=False) for d in days) + "\n]\n",
                              encoding="utf-8")


def solution(path: Path) -> list[str]:
    return ["".join(c if c else "#" for c in row)
            for row in json.loads(path.read_text(encoding="utf-8"))["solution"]]


def read(rows: list[str], g) -> dict | None:
    """One puzzle as the page wants it, or None if a word no longer has a gloss of its own."""
    runs = slots(["".join("#" if c == "#" else "." for c in row) for row in rows])
    starts = {cell: i + 1 for i, cell in enumerate(sorted({run[0] for _, run in runs}))}
    clues = {"Across": [], "Down": []}
    for d, run in sorted(runs, key=lambda x: starts[x[1][0]]):
        gloss = g.gloss("".join(rows[r][c] for r, c in run))
        if gloss is None or gloss.borrowed:
            return None
        clues[d].append([starts[run[0]], gloss.text])
    return {"lang": g.lang.tag, "dir": direction(clues["Across"][0][1]), "grid": rows,
            "across": clues["Across"], "down": clues["Down"]}


def answers(p: dict) -> set[str]:
    rows = ["".join("#" if c == "#" else "." for c in row) for row in p["grid"]]
    return {"".join(p["grid"][r][c] for r, c in run) for _, run in slots(rows)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--lang", required=True)
    parser.add_argument("--start", type=datetime.date.fromisoformat, help="first day, if none is scheduled")
    args = parser.parse_args()
    file = schedule(args.lang)
    days = json.loads(file.read_text(encoding="utf-8")) if file.exists() else []
    before = len(days)
    day = (datetime.date.fromisoformat(days[-1]["date"]) + datetime.timedelta(1) if days
           else args.start or datetime.date.today())
    g, have = glosser(args.lang), {"/".join(d["grid"]) for d in days}
    pool = {k: [] for k in KINDS}
    for path in sorted(args.folder.rglob("*.ipuz")):
        p, kind = read(solution(path), g), path.name.split()[0].lower()
        if p is None:
            print("left out:", path.name)
        elif "/".join(p["grid"]) not in have:
            pool[kind].append(p)
            have.add("/".join(p["grid"]))
    seen = [answers(d) for d in days]
    added = 0
    while all(pool.values()):
        for kind in KINDS:
            recent = seen[-2 * SPAN:]
            best = min(pool[kind], key=lambda p: sum(
                len(answers(p) & s) * (i + 1) for i, s in enumerate(recent)) / len(answers(p)))
            pool[kind].remove(best)
            seen.append(answers(best))
            days.append({"date": day.isoformat(), "kind": kind, **best})
        day += datetime.timedelta(1)
        added += 1
    write(args.lang, days)
    if args.lang in SCRIPTS:
        other = SCRIPTS[args.lang]
        g, file = glosser(other), schedule(other)
        twin = json.loads(file.read_text(encoding="utf-8")) if file.exists() else []
        twin += [{"date": d["date"], "kind": d["kind"], **read(d["grid"], g)} for d in days[len(twin):]]
        write(other, twin)
    print(f"{added} days added; scheduled to {days[-1]['date'] if days else 'nothing'}")


if __name__ == "__main__":
    main()
