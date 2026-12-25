"""Fills crossword grids from a pool of glossed words."""

import random
import time

from .puzzle import Entry, Puzzle, Reclued
from .words import Word

#: "." is a square, "#" a block. Every run of squares, both ways, must be at least 3 long. Every square is
#: in two words.
GRIDS = {
    "mini": [
        "##... #.... ..... ....# ...##",
        "...## ....# ..... #.... ##...",
        "#...# ..... ..... ..... #...#",
        "#.... ..... ..... ..... ....#",
        "....# ..... ..... ..... #....",
        "##... ##... ..... ...## ...##",
        "...## ...## ..... ##... ##...",
        "###... ###... ##.... ....## ...### ...###",
        "###... ##.... ##.... ....## ....## ...###",
        "###... ###... #..... .....# ...### ...###",
        "...### ...### ....## ##.... ###... ###...",
    ],
    # 7x7 for languages with several thousand words. The 8x8 and 9x9 grids are built of short
    # words, which leave far more solutions, and fill from about 2,000.
    "midi": [
        "...##... ...##... ....#... ###....# #....### ...#.... ...##... ...##...",
        "...##... ...#.... ...#.... ##...### ###...## ....#... ....#... ...##...",
        "...##... ....#... ....#... ###....# #....### ...#.... ...#.... ...##...",
        "...##... ...#.... ...#.... #....### ###....# ....#... ....#... ...##...",
        "###...### ###...### ###....## ....#.... ...###... ....#.... ##....### ###...### ###...###",
        "###...### ###...### ##....### ....#.... ...###... ....#.... ###....## ###...### ###...###",
        "...###... ...###... ....##... ###.....# ###...### #.....### ...##.... ...###... ...###...",
        "...###... ...##.... ...##.... ##....### ###...### ###....## ....##... ....##... ...###...",
        "###...# ##..... ##..... ...#... .....## .....## #...###",
        "#...### .....## .....## ...#... ##..... ##..... ###...#",
        "#...### ....### ......# ...#... #...... ###.... ###...#",
        "#...### ....### .....## ...#... ##..... ###.... ###...#",
        "###...# ###.... ##..... ...#... .....## ....### #...###",
    ],
}


def slots(rows: list[str]) -> list[tuple[str, list[tuple[int, int]]]]:
    """Every run of squares: its direction and cells."""
    h, w = len(rows), len(rows[0])
    lines = [("Across", [(r, c) for c in range(w)]) for r in range(h)]
    lines += [("Down", [(r, c) for r in range(h)]) for c in range(w)]
    found = []
    for direction, line in lines:
        run = []
        for cell in [*line, None]:
            if cell and rows[cell[0]][cell[1]] == ".":
                run.append(cell)
            else:
                if run:
                    found.append((direction, run))
                run = []
    return found


class Filler:
    def __init__(self, words: list[Word], rng: random.Random):
        self.rng = rng
        self.by_length: dict[int, list[Word]] = {}
        for w in words:
            self.by_length.setdefault(len(w.answer), []).append(w)
        self.index = {(n, w.answer): i for n, ws in self.by_length.items() for i, w in enumerate(ws)}
        # masks[length][position, letter]: a bit for each word with that letter there.
        self.masks: dict[int, dict[tuple[int, str], int]] = {}
        for n, ws in self.by_length.items():
            m = self.masks.setdefault(n, {})
            for i, w in enumerate(ws):
                for p, c in enumerate(w.answer):
                    m[p, c] = m.get((p, c), 0) | 1 << i

    def fill(self, rows: list[str], avoid: set[str], score, limit: int = 400) -> list[Word] | None:
        """One word per slot, or None if `limit` steps weren't enough."""
        cells = [s[1] for s in slots(rows)]
        crossing: dict[tuple[int, int], list[tuple[int, int]]] = {}
        for i, run in enumerate(cells):
            for p, cell in enumerate(run):
                crossing.setdefault(cell, []).append((i, p))
        start = []
        for run in cells:
            ws = self.by_length.get(len(run), [])
            start.append(sum(1 << i for i, w in enumerate(ws) if w.lemma not in avoid))
        chosen: list[Word | None] = [None] * len(cells)
        steps = 0
        index = self.index

        def narrow(options: list[int], changed: set[int]) -> bool:
            """Drops words no crossing word can agree with, until nothing changes."""
            while changed:
                slot = changed.pop()
                masks = self.masks.get(len(cells[slot]), {})
                for p, cell in enumerate(cells[slot]):
                    for i, q in crossing[cell]:
                        if i == slot:
                            continue
                        theirs, fits = self.masks.get(len(cells[i]), {}), 0
                        for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
                            if options[slot] & masks.get((p, c), 0):
                                fits |= theirs.get((q, c), 0)
                        kept = options[i] & fits
                        if not kept:
                            return False
                        if kept != options[i]:
                            options[i] = kept
                            changed.add(i)
            return True

        def solve(options: list[int], used: frozenset[str]) -> bool:
            nonlocal steps
            open_ = [i for i, w in enumerate(chosen) if w is None]
            if not open_:
                return True
            slot = min(open_, key=lambda i: options[i].bit_count())
            ws, bits, picks = self.by_length.get(len(cells[slot]), []), options[slot], []
            while bits:
                low = bits & -bits
                picks.append(ws[low.bit_length() - 1])
                bits ^= low
            picks = [w for w in picks if w.lemma not in used and w.answer.lower() not in used]
            picks.sort(key=lambda w: score(w) + self.rng.gauss(0, 1), reverse=True)
            for w in picks:
                steps += 1
                if steps > limit:
                    return False
                after = options[:]
                after[slot] = 1 << index[len(w.answer), w.answer]
                if narrow(after, {slot}):
                    chosen[slot] = w
                    if solve(after, used | {w.lemma, w.answer.lower()}):
                        return True
                    chosen[slot] = None
            return False

        if not all(start) or not narrow(start, set(range(len(cells)))):
            return None
        return chosen if solve(start, frozenset()) else None  # type: ignore[return-value]


def word_score(w: Word) -> float:
    """What a learner would rather meet: common words, in their base form, in their own variety."""
    return min(w.zipf, 5.5) - 0.7 * bool(w.gloss.feature) - 1.0 * w.gloss.borrowed


def to_puzzle(rows: list[str], words: list[Word], title: str) -> Reclued:
    runs = slots(rows)
    letters = {cell: c for (_, run), w in zip(runs, words, strict=True)
               for cell, c in zip(run, w.answer, strict=True)}
    grid = [[letters.get((r, c)) for c in range(len(row))] for r, row in enumerate(rows)]
    starts = {cell: i + 1 for i, cell in enumerate(sorted({run[0] for _, run in runs}))}
    numbers = [[starts.get((r, c), 0) for c in range(len(row))] for r, row in enumerate(rows)]
    entries, glosses = [], []
    for direction in ("Across", "Down"):
        for (d, run), w in sorted(zip(runs, words, strict=True), key=lambda x: starts[x[0][1][0]]):
            if d == direction:
                entries.append(Entry(d, starts[run[0]], w.answer, ""))
                glosses.append(w.gloss)
    return Reclued(Puzzle(title, "", "", grid, numbers, entries), glosses)


def generate(words: list[Word], size: str, count: int, seed: int, seconds: float = 6.0):
    """Yields `count` puzzles. Each is the best of the fills found in `seconds`; words come back
    within a batch only when a grid can't be filled without them, and as few as possible."""
    rng = random.Random(seed)
    filler = Filler(words, rng)
    avoid: set[str] = set()
    for _ in range(count):
        best = None
        for fresh in (True, False):
            def score(w: Word) -> float:
                return word_score(w) - 3 * (w.lemma in avoid)

            grids = GRIDS[size][:]
            rng.shuffle(grids)
            end, tried = time.monotonic() + seconds, 0
            while tried < 200 and (time.monotonic() < end
                                   or (best is None and tried < 3 * len(grids))):
                # Stay with one grid once it has a fill: the easiest grids score best, and
                # comparing across grids would make every puzzle the same shape.
                rows = best[1] if best else grids[tried % len(grids)].split()
                tried += 1
                filled = filler.fill(rows, avoid if fresh else set(), score)
                if filled:
                    value = sum(map(score, filled)) / len(filled)
                    if best is None or value > best[0]:
                        best = value, rows, filled
            if best:
                break
        if best is None:
            raise ValueError(f"the word pool ({len(words)} words) can't fill a {size} grid")
        _, rows, filled = best
        avoid |= {w.lemma for w in filled}
        yield rows, filled
