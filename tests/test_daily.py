import datetime
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from glossword.generate import slots

DAILY = Path(__file__).resolve().parent.parent / "daily"
puzzles = json.loads((DAILY / "puzzles.json").read_text(encoding="utf-8"))


def test_every_day_has_a_mini_and_a_midi_and_no_day_is_missing():
    assert [p["kind"] for p in puzzles] == ["mini", "midi"] * (len(puzzles) // 2)
    first = datetime.date.fromisoformat(puzzles[0]["date"])
    assert [p["date"] for p in puzzles] == [
        (first + datetime.timedelta(i // 2)).isoformat() for i in range(len(puzzles))]
    assert len({tuple(p["grid"]) for p in puzzles}) == len(puzzles)


def test_clues_match_the_grid():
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
