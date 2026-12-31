import datetime
import itertools
import json
import re
import shutil
import subprocess
import unicodedata
from pathlib import Path

import pytest

from glossword.generate import slots

DAILY = Path(__file__).resolve().parent.parent / "daily"
SCHEDULES = {p.name: json.loads(p.read_text(encoding="utf-8")) for p in sorted(DAILY.glob("puzzles*.json"))}
every = pytest.mark.parametrize("puzzles", SCHEDULES.values(), ids=SCHEDULES)


def test_every_schedule_is_offered_and_every_language_has_one():
    app = (DAILY / "app.js").read_text(encoding="utf-8")
    offered = re.findall(r"{tag: '([^']+)', id: '([^']*)'", app)
    assert {"puzzles.json" if t == "apc" else f"puzzles-{t}.json" for t, _ in offered} == set(SCHEDULES)
    for tag, _ in offered:
        name = "puzzles.json" if tag == "apc" else f"puzzles-{tag}.json"
        assert {p["lang"] for p in SCHEDULES[name]} == {tag}


def test_scripts_of_a_language_share_their_grids():
    # Solves are saved once for both, so a square must mean the same in each.
    for pair in (("jv-Latn", "jv-Java"), ("chg", "chg-Latn")):
        same = [[(p["date"], p["kind"], p["grid"]) for p in SCHEDULES[f"puzzles-{t}.json"]] for t in pair]
        assert same[0] == same[1]


def test_languages_do_not_share_their_answers():
    # From the first day tools/mix.py filled: before it, each language was made on its own.
    days = {}
    for name, puzzles in SCHEDULES.items():
        if name not in ("puzzles-jv-Java.json", "puzzles-chg-Latn.json"):
            for p in puzzles:
                if p["date"] >= "2026-12-30":
                    runs = slots(["".join("#" if c == "#" else "." for c in row) for row in p["grid"]])
                    words = {"".join(p["grid"][r][c] for r, c in run) for _, run in runs}
                    days.setdefault((p["date"], p["kind"]), []).append((p["lang"], words))
    for (date, kind), made in days.items():
        for (a, x), (b, y) in itertools.combinations(made, 2):
            assert len(x & y) <= (3 if kind == "mini" else 7), f"{date} {kind}: {a} and {b} share {sorted(x & y)}"


def test_clues_are_in_their_own_script_and_nfc():
    script = {"apc": "ARABIC", "arb": "ARABIC", "chg": "ARABIC", "jv-Java": "JAVANESE", "mr": "DEVANAGARI", "lzh": "CJK UNIFIED"}
    for puzzles in SCHEDULES.values():
        for p in puzzles:
            for _, text in p["across"] + p["down"]:
                assert text == unicodedata.normalize("NFC", text)
                letters = [c for c in text if c.isalpha() and c not in "\u02be\u02bf"]  # hamza and ʿayn in Latin
                assert all(unicodedata.name(c).startswith(script.get(p["lang"], "LATIN")) for c in letters), text
                assert p["dir"] == ("rtl" if script.get(p["lang"]) == "ARABIC" else "ltr")


@every
def test_every_day_has_a_mini_and_a_midi_and_no_day_is_missing(puzzles):
    assert [p["kind"] for p in puzzles] == ["mini", "midi"] * (len(puzzles) // 2)
    first = datetime.date.fromisoformat(puzzles[0]["date"])
    assert [p["date"] for p in puzzles] == [
        (first + datetime.timedelta(i // 2)).isoformat() for i in range(len(puzzles))]
    assert len({tuple(p["grid"]) for p in puzzles}) == len(puzzles)


@every
def test_clues_match_the_grid(puzzles):
    for p in puzzles:
        runs = slots(["".join("#" if c == "#" else "." for c in row) for row in p["grid"]])
        starts = {c: i + 1 for i, c in enumerate(sorted({run[0] for _, run in runs}))}
        for way in ("Across", "Down"):
            clues = p[way.lower()]
            assert [n for n, _ in clues] == sorted(starts[r[0]] for d, r in runs if d == way)
            assert all(text and "فصحى" not in text for _, text in clues)


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node")
def test_streaks():
    script = """
const assert = require('assert'), S = require('./streak.js'), of = (d, t) => S.of(new Set(d), t);
assert.deepEqual(of([], '2027-01-01'), {current: 0, best: 0, safe: false});
assert.deepEqual(of(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01'), {current: 3, best: 3, safe: true});
assert.deepEqual(of(['2026-12-30', '2026-12-31'], '2027-01-01'), {current: 2, best: 2, safe: false});
assert.deepEqual(of(['2026-12-28', '2026-12-29', '2026-12-31'], '2027-01-02'), {current: 0, best: 2, safe: false});
assert.equal(S.shift('2027-03-14', 1), '2027-03-15');  // clocks change
assert.equal(S.shift('2028-02-28', 1), '2028-02-29');
assert.equal(S.today(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
const r = (o) => ({date: '2027-01-01', at: 1, ...o}), day = '2027-01-01';
assert(S.counts(r({doneOn: day})) && !S.counts(r({doneOn: '2027-01-02'})) && !S.counts(r({doneOn: day, revealed: true})) && !S.counts(r({})) && !S.counts());
const a = r({doneOn: day, at: 5}), b = r({fill: 'X', at: 9}), c = r({doneOn: '2027-01-03', at: 99}), d = r({doneOn: day, at: 2, revealed: true});
for (const o of [b, c, d]) { assert.equal(S.merge(a, o), a); assert.equal(S.merge(o, a), a); }
assert.equal(S.merge(undefined, b), b); assert.equal(S.merge(r({at: 1}), b), b);
"""
    subprocess.run(["node", "-e", script], cwd=DAILY, check=True)


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node")
def test_cursor():
    # A 3x3 grid: 0-2, 3-5, 6-8. Words 0-2 are across, 3-5 down.
    script = """
const assert = require('assert'), C = require('./cursor.js'), phone = C.defaults(true), desk = C.defaults(false);
const words = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8]].map(cells => ({cells}));
const empty = (...cells) => c => cells.includes(c), all = c => true, at = (word, pos) => ({word, pos});
assert.deepEqual(C.clue(words, at(0, 0), empty(5, 7)), at(1, 5));  // full clues are skipped, and full squares
assert.deepEqual(C.clue(words, at(0, 0), empty(0)), at(3, 0));  // down follows across
assert.deepEqual(C.clue(words, at(5, 2), empty(0)), at(0, 0));  // and across follows down
assert.deepEqual(C.clue(words, at(0, 0), empty(4), true), at(4, 4));
assert.deepEqual(C.clue(words, at(0, 1), empty()), at(1, 3));  // all full: the next clue
assert.deepEqual(C.clue(words, at(0, 1), empty(), true), at(5, 2));
assert.deepEqual(C.advance(words, at(0, 0), empty(2), false, phone), at(0, 2));  // skips filled
assert.deepEqual(C.advance(words, at(0, 0), empty(2), true, phone), at(0, 1));  // writing over doesn't
assert.deepEqual(C.advance(words, at(0, 2), empty(1, 4), false, phone), at(0, 1));  // back to the gap
assert.deepEqual(C.advance(words, at(0, 2), empty(4), false, phone), at(1, 4));  // on to the next clue
assert.deepEqual(C.advance(words, at(0, 2), empty(4), false, desk), at(0, 2));  // a computer stays
assert.deepEqual(C.advance(words, at(0, 2), empty(1, 4), false, {...phone, jumpBack: false}), at(1, 4));
assert.deepEqual(C.retreat(words, at(0, 1), phone), at(0, 0));
assert.deepEqual(C.retreat(words, at(1, 3), phone), at(0, 2));
assert.deepEqual(C.retreat(words, at(0, 0), phone), at(5, 8));
assert.deepEqual(C.retreat(words, at(1, 3), desk), at(1, 3));
"""
    subprocess.run(["node", "-e", script], cwd=DAILY, check=True)
