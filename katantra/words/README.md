# words/

Lists of a language's words, with what is known of each: how often it is seen, how it is spelled, what it is in other languages.
They are not lexicons: `languages/<lang>/lexemes.yaml` says how a word is built, and few words have an entry there.

`words/<lang>/lists.json` describes the lists beside it (`schemas/word-lists.schema.json`): their columns, sources, what made
them and **each one's licence**, which is often not the grammars':

- counts and spellings from Wikimedia's projects, and translations from Wiktionary: CC BY-SA 4.0 (`LICENSE-CC-BY-SA`)
- counts from the Leipzig corpora: CC BY 4.0 (`LICENSE-CC-BY`)
- the owner's rulings: CC BY 4.0 (`LICENSE-CC-BY`)
- `jv/rw.txt`, a bare list of the words a dictionary has: facts, with no licence granted and none claimed. Never add anything
  else of the book.

A list with `made` is written by a tool in the project it names: run that, never edit the list. The others are edited by hand.
