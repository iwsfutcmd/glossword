import itertools
import random

import pytest

from glossword.generate import GRIDS, Filler, generate, slots, to_puzzle
from glossword.gloss import Gloss
from glossword.puzzle import to_ipuz
from glossword.words import Word

ALL = [(size, g.split()) for size, gs in GRIDS.items() for g in gs]


@pytest.mark.parametrize("size,rows", ALL)
def test_grids_are_sound(size, rows):
    side = {"mini": 5, "midi": 7, "lattice": 7}[size]
    assert len(rows) == side and all(len(r) == side for r in rows)
    assert all(len(run) >= 3 for _, run in slots(rows))
    # Every square crosses (in a lattice, is in a word), and all are connected.
    cells = [c for _, run in slots(rows) for c in run]
    squares = set(cells)
    assert squares == {(r, c) for r, row in enumerate(rows) for c, x in enumerate(row) if x == "."}
    assert size == "lattice" or all(cells.count(c) == 2 for c in squares)
    seen, todo = set(), [min(squares)]
    while todo:
        r, c = todo.pop()
        if (r, c) in squares - seen:
            seen.add((r, c))
            todo += [(r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)]
    assert seen == squares
    # Half-turn symmetry.
    assert [r[::-1] for r in rows[::-1]] == rows


def words():
    letters = ["".join(p) for n in (3, 4, 5) for p in itertools.product("AEST", repeat=n)]
    return [Word(w, Gloss(w.lower() + "!", "translation", w.lower()), 4.0) for w in letters]


def test_generated_puzzles_are_consistent_and_do_not_repeat():
    seen = set()
    for rows, filled in generate(words(), "mini", 3, seed=1, seconds=0.2):
        r = to_puzzle(rows, filled, "T")
        out = to_ipuz(r, "Test")
        answers = {}
        for (direction, run), w in zip(slots(rows), filled):
            got = "".join(out["solution"][a][b] for a, b in run)
            assert got == w.answer
            answers[direction, out["puzzle"][run[0][0]][run[0][1]]] = got
        for direction, clues in out["clues"].items():
            assert [n for n, _ in clues] == sorted(n for n, _ in clues)
            for n, text in clues:
                assert text == answers[direction, n].lower() + "!"
        assert len(answers) == len(filled) == len({w.answer for w in filled})
        assert not seen & {w.answer for w in filled}
        seen |= {w.answer for w in filled}


def test_impossible_pool_is_an_error():
    few = [w for w in words() if len(w.answer) == 3][:2]
    with pytest.raises(ValueError):
        list(generate(few, "mini", 1, seed=1, seconds=0.05))


def test_fill_respects_avoid():
    f = Filler(words(), random.Random(1))
    filled = f.fill(GRIDS["mini"][0].split(), {"sat", "eat"}, lambda w: 0)
    assert filled and not {"sat", "eat"} & {w.lemma for w in filled}
