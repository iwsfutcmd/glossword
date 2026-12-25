"""Reads a .puz crossword, gives it new clues, and writes ipuz."""

from dataclasses import dataclass
from pathlib import Path

import puz

from .gloss import Gloss, Glosser


@dataclass(frozen=True)
class Entry:
    direction: str
    number: int
    answer: str
    clue: str


@dataclass(frozen=True)
class Puzzle:
    title: str
    author: str
    copyright: str
    grid: list[list[str | None]]
    numbers: list[list[int]]
    entries: list[Entry]


def read_puz(path: Path) -> Puzzle:
    p = puz.read(str(path))
    if p.is_solution_locked():
        raise ValueError("its solution is locked (scrambled)")
    if p.has_rebus():
        raise ValueError("it has rebus squares (several letters in one)")
    w = p.width
    grid = [[None if c in ".:" else c for c in p.solution[r * w:(r + 1) * w]] for r in range(p.height)]
    numbers = [[0] * w for _ in grid]
    entries = []
    numbering = p.clue_numbering()
    for name, clues, step in (("Across", numbering.across, 1), ("Down", numbering.down, w)):
        for c in clues:
            cells = [c["cell"] + i * step for i in range(c["len"])]
            numbers[cells[0] // w][cells[0] % w] = c["num"]
            entries.append(Entry(name, c["num"], "".join(p.solution[i] for i in cells), c["clue"]))
    return Puzzle(p.title, p.author, p.copyright, grid, numbers, entries)


@dataclass(frozen=True)
class Reclued:
    puzzle: Puzzle
    glosses: list[Gloss | None]

    @property
    def coverage(self) -> float:
        return sum(g is not None for g in self.glosses) / len(self.glosses)


def reclue(puzzle: Puzzle, glosser: Glosser) -> Reclued:
    return Reclued(puzzle, [glosser.gloss(e.answer) for e in puzzle.entries])


def to_ipuz(r: Reclued, language: str) -> dict:
    """An answer without a gloss keeps its original clue, so the puzzle can still be solved."""
    p = r.puzzle
    clues: dict[str, list] = {"Across": [], "Down": []}
    for e, g in zip(p.entries, r.glosses, strict=True):
        clues[e.direction].append([e.number, g.text if g else e.clue])
    out = {
        "version": "http://ipuz.org/v2",
        "kind": ["http://ipuz.org/crossword#1"],
        "title": f"{p.title} [{language}]".strip(),
        "author": p.author,
        "copyright": p.copyright,
        "dimensions": {"width": len(p.grid[0]), "height": len(p.grid)},
        "puzzle": [["#" if c is None else n for c, n in zip(cs, ns, strict=True)]
                   for cs, ns in zip(p.grid, p.numbers, strict=True)],
        "solution": [["#" if c is None else c for c in row] for row in p.grid],
        "clues": clues,
    }
    return {k: v for k, v in out.items() if v != ""}
