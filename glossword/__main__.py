"""python -m glossword index <dump> | convert <puz>... --lang arb --lang apc | gloss <word>... --lang arb
| generate --lang arb --size mini --count 5 | lexicon --lang arb"""

import argparse
import json
import sys
from pathlib import Path

from .generate import GRIDS, generate, to_puzzle
from .gloss import ROOT, glosser, record
from .index import build
from .puzzle import read_puz, reclue, to_ipuz
from .words import LEVELS, pool


def main() -> int:
    parser = argparse.ArgumentParser(prog="glossword")
    sub = parser.add_subparsers(dest="command", required=True)
    index = sub.add_parser("index", help="build the gloss index from a wiktextract dump")
    index.add_argument("dump", type=Path)
    convert = sub.add_parser("convert", help="turn .puz files into ipuz with foreign-language clues")
    convert.add_argument("files", type=Path, nargs="+")
    convert.add_argument("--out", type=Path, default=ROOT / "out")
    convert.add_argument("--min-coverage", type=float, default=0.8, metavar="0-1",
                         help="skip a puzzle when fewer of its answers have a gloss (default 0.8)")
    convert.add_argument("--show", action="store_true", help="print every answer and its new clue")
    convert.add_argument("--review", action="store_true",
                         help="list the answers without a trusted gloss, with candidates")
    words = sub.add_parser("gloss", help="look words up")
    words.add_argument("words", nargs="+")
    make = sub.add_parser("generate", help="make new puzzles from words with trusted glosses")
    make.add_argument("--size", choices=GRIDS, default="mini", help="mini 5x5 or 6x6, midi 8x8 or 9x9")
    make.add_argument("--level", choices=LEVELS, default="medium", help="how common the words are")
    make.add_argument("--count", type=int, default=1)
    make.add_argument("--seed", type=int, default=1, help="another seed, other puzzles")
    make.add_argument("--out", type=Path, default=ROOT / "out")
    make.add_argument("--show", action="store_true", help="print the grids and clues")
    lex = sub.add_parser("lexicon", help="fill a language's empty cells in lexicon.tsv")
    lex.add_argument("--level", choices=LEVELS, default="medium", help="how common the words are")
    for p in (convert, words, make, lex):
        p.add_argument("--lang", action="append", required=True, help="repeat for several")
    args = parser.parse_args()

    if args.command == "index":
        build(args.dump, ROOT / "data" / "glosses.sqlite")
        return 0
    glossers = [glosser(tag) for tag in args.lang]
    if args.command == "gloss":
        for word in args.words:
            for g in glossers:
                print(word, g.lang.tag, g.gloss(word), sep="\t")
        return 0

    if args.command == "lexicon":
        for g in glossers:
            print(g.lang.tag, record(g, [w.answer for w in pool(g, args.level, 9)]), "added")
        return 0

    if args.command == "generate":
        args.out.mkdir(parents=True, exist_ok=True)
        for g in glossers:
            longest = max(len(row) for grid in GRIDS[args.size] for row in grid.split())
            candidates = pool(g, args.level, longest)
            used = []
            for i, (rows, filled) in enumerate(
                    generate(candidates, args.size, args.count, args.seed), 1):
                name = f"{args.size.title()} {args.level} {args.seed}-{i}"
                r = to_puzzle(rows, filled, name)
                used += [w.answer for w in filled]
                target = args.out / f"{name} [{g.lang.tag}].ipuz"
                target.write_text(json.dumps(to_ipuz(r, g.lang.name), ensure_ascii=False, indent=1),
                                  encoding="utf-8")
                borrowed = sum(x.borrowed for x in r.glosses)
                print("WROTE  ", target.name, f"({len(filled)} words"
                      + (f", {borrowed} borrowed from {g.lang.fallback})" if borrowed else ")"))
                if args.show:
                    print("\n".join("    " + " ".join(c or "#" for c in row) for row in r.puzzle.grid))
                    for e, x in zip(r.puzzle.entries, r.glosses):
                        print(f"  {e.number:>2}{e.direction[0]} {e.answer:<8} {x.text}")
            record(g, used)
        return 0
    failed = False
    review: dict[str, dict[str, list[str]]] = {}
    for path in args.files:
        try:
            puzzle = read_puz(path)
        except Exception as error:  # a bad file shouldn't stop the batch
            print(f"FAILED  {path.name}: {error}", file=sys.stderr)
            failed = True
            continue
        for g in glossers:
            r = reclue(puzzle, g)
            missing = [e.answer for e, x in zip(puzzle.entries, r.glosses) if x is None]
            borrowed = sum(x is not None and x.borrowed for x in r.glosses)
            info = f"{path.stem} [{g.lang.tag}] {r.coverage:.0%} glossed"
            info += f", {borrowed} borrowed from {g.lang.fallback}" if borrowed else ""
            info += f", missing: {' '.join(missing)}" if missing else ""
            if args.show:
                for e, x in zip(puzzle.entries, r.glosses):
                    print(f"  {e.number:>2}{e.direction[0]} {e.answer:<12} {x.text if x else '-'}")
            if missing and args.review:
                for answer in missing:
                    review.setdefault(g.lang.tag, {})[answer] = g.suggestions(answer)
            if r.coverage < args.min_coverage:
                print("SKIPPED", info)
                continue
            args.out.mkdir(parents=True, exist_ok=True)
            target = args.out / f"{path.stem} [{g.lang.tag}].ipuz"
            target.write_text(json.dumps(to_ipuz(r, g.lang.name), ensure_ascii=False, indent=1),
                              encoding="utf-8")
            print("WROTE  ", info)
    for tag, answers in review.items():
        args.out.mkdir(parents=True, exist_ok=True)
        lines = [f"{a}\t\t{' | '.join(s)}\n" for a, s in sorted(answers.items())]
        target = args.out / f"review-{tag}.tsv"
        target.write_text("# answer\tgloss (fill in, then copy to lexicon.tsv)\tcandidates\n"
                          + "".join(lines), encoding="utf-8")
        print(f"REVIEW   {target}: {len(answers)} answers without a trusted gloss")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
