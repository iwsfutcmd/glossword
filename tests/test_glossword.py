import json
import sqlite3
import unicodedata

import puz
import pytest

from glossword import index
from glossword import lexicon
from glossword.gloss import Glosser, Language, feature, language
from glossword.puzzle import read_puz, reclue, to_ipuz


def tr(word, sense, *targets):
    return [{"word": w, "lang_code": c, "sense": sense, "tags": list(t)} for c, w, *t in targets]


def entry(word, lang, pos, gloss, **more):
    return {"word": word, "lang_code": lang, "pos": pos, "senses": [{"glosses": [gloss]}], **more}


DUMP = [
    entry("fish", "en", "noun", "animal", translations=tr("fish", "animal", ("ar", "سَمَك"), ("fr", "poisson"), ("de", "Fisch"))
          + tr("fish", "period", ("fr", "autre"))),
    entry("head", "en", "noun", "body part", translations=tr("head", "part", ("ar", "رَأْس"), ("ar", "راس", "North-Levantine-Arabic"))),
    entry("coat", "en", "noun", "garment", translations=tr("coat", "garment", ("ar", "مِعْطَف"), ("fr", "manteau"))),
    {"word": "coats", "lang_code": "en", "pos": "noun",
     "senses": [{"glosses": ["plural of coat"], "form_of": [{"word": "coat"}], "tags": ["form-of", "plural"]}]},
    entry("معطف", "ar", "noun", "coat", forms=[{"form": "مَعَاطِف", "tags": ["plural"]}]),
    entry("mosquito", "en", "noun", "insect", translations=tr("mosquito", "insect", ("ar", "بَعُوضَة"))),
    entry("بعوضة", "ar", "noun", "pest"),
    entry("طبش", "apc", "verb", "to slam", forms=[{"form": "طَبَش I", "tags": ["canonical"]}]),
]


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    folder = tmp_path_factory.mktemp("index")
    dump = folder / "dump.jsonl"
    dump.write_text("".join(json.dumps(d, ensure_ascii=False) + "\n" for d in DUMP), encoding="utf-8")
    index.build(dump, folder / "g.sqlite", workers=2)
    return sqlite3.connect(folder / "g.sqlite")


@pytest.fixture
def arb(db):
    return Glosser(db, language("arb"))


@pytest.fixture
def apc(db, arb):
    return Glosser(db, language("apc"), fallback=arb)


def test_every_line_is_indexed_once(db):
    assert db.execute("SELECT count(*) FROM tr").fetchone()[0] == 9


def test_plain_gloss_without_vowel_marks(arb):
    assert arb.gloss("FISH").text == "سمك"


def test_main_sense_wins(db):
    assert Glosser(db, Language("fr", codes=["fr"])).gloss("FISH").text.startswith("poisson")


def test_all_translations_are_given(db):
    lang = Language("ar", codes=["ar"], strip_marks=True, separator="، ")
    assert Glosser(db, lang).gloss("HEAD").text == "رأس، راس"


def test_plural_uses_the_real_plural_or_a_label(db, arb):
    assert arb.gloss("COATS").text == "معاطف"
    assert Glosser(db, language("fr")).gloss("COATS").text == "manteau (pl.)"


def test_word_known_to_mean_something_else_is_only_suggested(arb):
    assert arb.gloss("PEST") is None
    assert arb.suggestions("PEST") == ["بعوضة"]


def test_dialects_are_kept_apart(arb, apc):
    assert arb.gloss("HEAD").text == "رأس"
    assert apc.gloss("HEAD").text == "راس"
    assert apc.gloss("SLAM").text == "طبش"


def test_translation_spelled_like_the_answer(db):
    de = Glosser(db, Language("de", codes=["de"]))
    assert not de.same_word("FISH")
    db.execute("INSERT INTO tr VALUES ('fish','fish','noun','x',1,0,'de','fish','','')")
    assert de.same_word("FISH")
    db.rollback()


def test_borrowed_gloss_says_so(apc):
    g = apc.gloss("FISH")
    assert g.borrowed and g.text == "سمك (فصحى)"


def test_levantine_third_person_is_labelled(apc):
    assert apc._inflect("أكل", "verb", "third") == "أكل (مضارع)"


def test_override_wins(db):
    assert Glosser(db, language("arb"), {"fish": "حوت"}).gloss("FISH").text == "حوت"


@pytest.mark.parametrize("tags,want", [
    ("form-of participle past", "past"), ("form-of participle present", "ing"),
    ("form-of present singular third-person", "third"), ("form-of plural", "plural"), ("alt-of", None)])
def test_feature(tags, want):
    assert feature(tags) == want


def test_puz_to_ipuz(tmp_path, arb):
    p = puz.Puzzle()
    p.width, p.height, p.title = 5, 2, "T"
    p.solution, p.fill = "FISH.HEADX", "----.-----"
    p.clues = [f"old {i}" for i in range(20)]
    numbering = p.clue_numbering()
    p.clues = p.clues[:len(numbering.across) + len(numbering.down)]
    p.save(str(tmp_path / "t.puz"))
    read = read_puz(tmp_path / "t.puz")
    out = to_ipuz(reclue(read, arb), "Arabic")
    assert out["solution"][0] == ["F", "I", "S", "H", "#"]
    assert out["puzzle"][0][4] == "#" and out["puzzle"][0][0] == 1
    assert out["clues"]["Across"][0] == [1, "سمك"]
    assert out["clues"]["Across"][1][1].startswith("old")  # no gloss: the original clue stays
    text = json.dumps(out, ensure_ascii=False)
    assert unicodedata.is_normalized("NFC", text)


def test_javanese_comes_out_in_one_script():
    pytest.importorskip("transliterasi_jawa")
    from glossword.scripts import javanese_aksara, javanese_latin
    assert javanese_latin("\ua9ae\ua9b6\ua9a0\ua9c0") == javanese_latin("wit") == "wit"
    assert javanese_aksara("wit") == "\ua9ae\ua9b6\ua9a0\ua9c0"
    assert javanese_latin("ire\u014b") == "ireng"


def test_override_alternatives_scripts_and_bans(db):
    g = Glosser(db, language("arb"), {"fish": "سَمَك, حوت", "head": "-"})
    assert g.gloss("FISH").text == "سمك، حوت"
    assert g.gloss("HEAD") is None
    pytest.importorskip("transliterasi_jawa")
    assert Glosser(db, language("jv-Java"), {"tree": "wit"}).gloss("TREE").text == "\ua9ae\ua9b6\ua9a0\ua9c0"


def test_a_clue_gives_only_the_best_few(db):
    assert Glosser(db, language("fr"), {"fish": "a, b, c, d, e"}).gloss("FISH").text == "a, b, c"


def test_lexicon_keeps_reviewed_cells_and_marks_new_ones(tmp_path):
    path = tmp_path / "lexicon.tsv"
    path.write_text("english\tfr\tjv\nfish\tpoisson\tiwak\n", encoding="utf-8")
    assert lexicon.add("fr", {"FISH": "wrong", "CAT": "chat"}, path) == 1
    assert lexicon.add("tr", {"FISH": "balık"}, path) == 1
    assert lexicon.load("fr", path) == {"fish": "poisson", "cat": "~chat"}
    assert lexicon.load("jv-Java", path) == {"fish": "iwak"}
    assert lexicon.load("tr", path) == {"fish": "~balık"}


def test_unreviewed_mark_is_not_shown(db):
    assert Glosser(db, language("fr"), {"fish": "~poisson, x"}).gloss("FISH").text == "poisson, x"


def test_the_lexicon_file_is_tidy():
    text = lexicon.PATH.read_text(encoding="utf-8")
    assert lexicon.dump(*lexicon.parse(text)) == text
    assert '"' not in text
