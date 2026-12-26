"""Rewrites README.md with a download link for every puzzle in generated/."""

import re
import tomllib
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
RAW = "https://github.com/iwsfutcmd/glossword/raw/main/"
names = tomllib.loads((ROOT / "languages.toml").read_text(encoding="utf-8"))


def order(path: Path):
    return ("Mini", "Midi").index(path.name.split()[0]), [int(n) for n in re.findall(r"\d+", path.name)]


lines = ["# glossword", "",
         "Crosswords for language learners: English answers, clues in the language you are learning.",
         "Tap a puzzle to download it, then open it in [Forkyz](https://gitlab.com/Hague/forkyz).", ""]
for folder in sorted((ROOT / "generated").iterdir()):
    if folder.is_dir():
        lines += [f"## {names.get(folder.name, {}).get('name', folder.name)}", ""]
        lines += [f"- [{f.stem.split(' [')[0]}]({RAW}{quote(str(f.relative_to(ROOT)))})"
                  for f in sorted(folder.glob("*.ipuz"), key=order)] + [""]
lines += ["Glosses come from [Wiktionary](https://en.wiktionary.org) (CC BY-SA), through "
          "[wiktextract](https://github.com/tatuylonen/wiktextract), and from Claude. The words are in "
          "[the lexicon](https://github.com/iwsfutcmd/katantra/blob/main/words/en/translations.tsv), where `~` marks a translation nobody has reviewed. To run it, see [CLAUDE.md](CLAUDE.md).", ""]
(ROOT / "README.md").write_text("\n".join(lines), encoding="utf-8")
