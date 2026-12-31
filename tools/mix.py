"""Fills the daily schedules of every language together, so that they don't share answers: someone who plays
Spanish and then French shouldn't meet the same words twice.

    python tools/mix.py --start 2027-02-23 --until 2027-04-30              # more days for every language
    python tools/mix.py --start 2027-01-10 --until 2027-02-22 --keep apc   # those days anew, but Levantine's only where missing
    python tools/mix.py --start 2026-12-31 --until 2027-02-22 --missing    # only what is missing: a new language, say

It needs the gloss index, takes about 10 seconds a day, and uses only words whose gloss in the lexicon is checked
(no `~`), so there are no new clues to read; to give a language more variety, check more of its words. It never
changes a day that may already have been played, anywhere: the first it may fill anew is the day after tomorrow.
With `--missing` nothing scheduled changes, so any day will do.
"""

import argparse
import collections
import datetime
import json
import os
import random
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]

import daily  # noqa: E402
from glossword.generate import GRIDS, Filler, slots, word_score  # noqa: E402
from glossword.gloss import glosser  # noqa: E402
from glossword.lexicon import PATH, column, parse  # noqa: E402
from glossword.words import pool  # noqa: E402

#: One of each language: its other script (daily.SCRIPTS) follows.
LANGS = ("apc", "arb", "es", "fr", "nl", "ht", "mr", "lzh", "jv-Latn", "chg")
#: What a word costs for each puzzle it is in, by days away: in another language, and in the same one.
OTHERS, OWN = (2.5, 0.8, 0.5, 0.3, 0.2), (5, 4, 3, 2.5, 2, 1.7, 1.4, 1.2, 1, 0.8, 0.6, 0.5, 0.4, 0.3, 0.2)
#: And for each puzzle in the whole schedule, times the number of puzzles, so that no word is everywhere.
ALWAYS = 12
#: What a word costs for each puzzle further away in the same language.
EVER = 0.5
#: Two puzzles, on any days, in any languages, that share more than this part of their answers feel like one.
TWIN = 0.25
FILLERS: dict[str, Filler] = {}


def checked(lang: str) -> list:
    """The words of a language that have a gloss someone has read."""
    columns, rows = parse(PATH.read_text(encoding="utf-8"))
    col = column(lang, columns)

    def good(w) -> bool:
        cell = rows.get(w.answer.lower(), {}).get(col, "")
        return bool(cell) and cell != "-" and not cell.startswith("~") and not w.gloss.borrowed

    return [w for w in pool(glosser(lang), "hard", 9) if good(w)]


def shape(p: dict) -> str:
    return " ".join("".join("#" if c == "#" else "." for c in row) for row in p["grid"])


def fill_day(day: str, todo: list, near: list, usual: dict, seconds: float) -> list:
    """Puzzles for one day. `near` is (language, days away, answers, shape) of every other puzzle."""
    rng, made, near = random.Random(day), [], near[:]
    rng.shuffle(todo)
    todo.sort(key=lambda x: x[1] == "mini")  # the midis first: they have the least choice
    for lang, kind in todo:
        if lang not in FILLERS:
            FILLERS[lang] = Filler(checked(lang), rng)
        filler, cost, shapes = FILLERS[lang], collections.Counter(usual), collections.Counter()
        filler.rng = rng
        for other, gap, words, form in near:
            costs = OWN if other == lang else OTHERS
            if other == lang and gap >= len(costs):
                for w in words:
                    cost[w] += EVER
            if gap < len(costs):
                for w in words:
                    cost[w] += costs[gap]
                shapes[form] += costs[gap]

        def score(w) -> float:
            return 0.3 * word_score(w) - cost[w.answer]

        grids = sorted(GRIDS[kind], key=lambda g: shapes[g] + rng.random())
        def twin(words: set) -> float:
            return max((len(words & x[2]) / min(len(words), len(x[2])) for x in near), default=0)

        end, best, tried = time.monotonic() + seconds, None, 0
        while time.monotonic() < end or (best is None and tried < 40 * len(grids)):
            rows = grids[tried // 4 % len(grids)].split()
            tried += 1
            filled = filler.fill(rows, set(), score, 250)
            if filled:
                value = sum(map(score, filled)) / len(filled) - 0.1 * shapes[" ".join(rows)] \
                    - 30 * max(0, twin({w.answer for w in filled}) - TWIN)
                if best is None or value > best[0]:
                    best = value, rows, filled
        if best is None:
            raise ValueError(f"{lang}: no {kind} for {day}")
        _, rows, filled = best
        letters = {cell: c for (_, run), w in zip(slots(rows), filled, strict=True)
                   for cell, c in zip(run, w.answer, strict=True)}
        grid = ["".join(letters.get((r, c), "#") for c in range(len(row))) for r, row in enumerate(rows)]
        made.append((lang, kind, grid))
        near.append((lang, 0, {w.answer for w in filled}, " ".join(rows)))
    return made


def main() -> None:
    parser = argparse.ArgumentParser()
    date = datetime.date.fromisoformat
    parser.add_argument("--start", type=date, required=True)
    parser.add_argument("--until", type=date, required=True)
    parser.add_argument("--keep", action="append", default=[], help="a language whose scheduled days stay as they are")
    parser.add_argument("--missing", action="store_true", help="keep every language's scheduled days")
    parser.add_argument("--seconds", type=float, default=2.5, help="to spend on a puzzle")
    args = parser.parse_args()
    if args.missing:
        args.keep = LANGS
    elif args.start < datetime.date.today() + datetime.timedelta(2):
        parser.error("today's and tomorrow's puzzles may have been played")
    have: dict[tuple, dict] = {}
    for lang in LANGS:
        file = daily.schedule(lang)  # a new language has none yet
        for p in json.loads(file.read_text(encoding="utf-8")) if file.exists() else []:
            if date(p["date"]) < args.start or date(p["date"]) > args.until or lang in args.keep:
                have[lang, p["date"], p["kind"]] = p
    days = [args.start + datetime.timedelta(i) for i in range((args.until - args.start).days + 1)]
    # Days filled at the same time can't see each other, so they are a week or more apart, and a puzzle that
    # turns out to be another's twin is dropped; the days with something missing are then filled one by one.
    workers = max(1, min(os.cpu_count() or 1, len(days) // 7))
    apart = -(-len(days) // workers)

    def missing(day: datetime.date) -> list:
        return [(x, k) for x in LANGS for k in daily.KINDS if (x, day.isoformat(), k) not in have]

    def fill(run: ProcessPoolExecutor, group: list) -> None:
        facts = [(k[0], date(k[1]), daily.answers(p), shape(p)) for k, p in have.items()]
        count = collections.Counter(w for f in facts for w in f[2])
        usual = {w: ALWAYS * n / len(facts) for w, n in count.items()}
        jobs = [(day.isoformat(), run.submit(fill_day, day.isoformat(), missing(day), [
            (x, abs((d - day).days), w, s) for x, d, w, s in facts], usual, args.seconds)) for day in group]
        new: list[set] = []
        for day, job in jobs:
            for lang, kind, grid in job.result():
                p = {"date": day, "kind": kind, **daily.read(grid, glosser(lang))}
                words = daily.answers(p)
                if len(group) == 1 or all(len(words & x) < 0.4 * min(len(words), len(x)) for x in new):
                    have[lang, day, kind] = p
                    new.append(words)

    with ProcessPoolExecutor(workers) as run:
        for i in range(apart):
            fill(run, days[i::apart])
            print(f"{i + 1}/{apart}", flush=True)
        for day in days:
            if missing(day):
                print(day, *(f"{x} {k}" for x, k in missing(day)), flush=True)
                fill(run, [day])
    for lang in LANGS:
        mine = sorted((p for k, p in have.items() if k[0] == lang),
                      key=lambda p: (p["date"], daily.KINDS.index(p["kind"])))
        daily.write(lang, mine)
        if other := daily.SCRIPTS.get(lang):
            g = glosser(other)
            old = {(p["date"], p["kind"]): p for p in json.loads(daily.schedule(other).read_text(encoding="utf-8"))}
            daily.write(other, [old[k] if (k := (p["date"], p["kind"])) in old and old[k]["grid"] == p["grid"]
                                else {"date": p["date"], "kind": p["kind"], **daily.read(p["grid"], g)} for p in mine])


if __name__ == "__main__":
    main()
