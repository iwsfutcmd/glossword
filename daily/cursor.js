// Where the cursor goes, following the rules of the New York Times crossword. No page in here, so
// that it can be tested on its own.
//   words     [{dir, cells}], all across in order, then all down
//   at        {word, pos}: an index into words, and a cell in it
//   open(c)   whether the cursor should stop at a cell (empty, or pencilled in)
const Cursor = {
  // What each platform starts with. A phone runs on to the next clue; a computer stays in the word.
  defaults: mobile => ({skipFilled: true, skipPencil: false, jumpBack: true, autoAdvance: mobile,
    backspaceAcross: mobile, space: mobile ? 'toggle' : 'clear', arrow: 'stay', timer: true}),
  // The next (or previous) clue that still has an open square, at its first one. If none has, just
  // the neighbouring clue, at its start.
  clue(words, at, open, back) {
    const n = words.length, by = back ? n - 1 : 1;
    for (let k = 1, w = (at.word + by) % n; k <= n; k++, w = (w + by) % n) {
      const pos = words[w].cells.find(open);
      if (pos !== undefined) return {word: w, pos};
    }
    const w = (at.word + by) % n;
    return {word: w, pos: words[w].cells[0]};
  },
  // After a letter. `was` is whether the square had one before: writing over a word goes square by
  // square, filling one skips what is filled, then goes back to the word's first gap.
  advance(words, at, open, was, set) {
    const cells = words[at.word].cells, k = cells.indexOf(at.pos), after = cells.slice(k + 1);
    if (was && after.length) return {word: at.word, pos: after[0]};
    const pos = (set.jumpBack ? [...after, ...cells.slice(0, k)] : after).find(open);
    if (pos !== undefined) return {word: at.word, pos};
    return set.autoAdvance ? Cursor.clue(words, at, open) : at;
  },
  // Backspace in an empty square: one square back, or into the end of the clue before.
  retreat(words, at, set) {
    const cells = words[at.word].cells, k = cells.indexOf(at.pos);
    if (k > 0) return {word: at.word, pos: cells[k - 1]};
    if (!set.backspaceAcross) return at;
    const w = (at.word + words.length - 1) % words.length;
    return {word: w, pos: words[w].cells.at(-1)};
  },
};
if (typeof module !== 'undefined') module.exports = Cursor;
