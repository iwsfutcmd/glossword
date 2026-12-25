// Dates and streaks, with no page or storage in them, so that they can be tested on their own.
// A day is a local calendar date, "YYYY-MM-DD". Date arithmetic is done in UTC, where no day is
// 23 or 25 hours long.
const Streak = {
  today(now = new Date()) {
    const two = n => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  },
  shift(day, by) {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
  },
  // Whether a saved puzzle keeps its day's streak: solved on that very day, not given away.
  counts(record) {
    return !!record && !!record.doneOn && record.doneOn === record.date && !record.revealed;
  },
  // `kept` is the set of days that count. A streak is alive until the end of the day after its
  // last solve, so today, still unsolved, never shows it as lost.
  of(kept, today) {
    let current = 0;
    for (let d = kept.has(today) ? today : Streak.shift(today, -1); kept.has(d); d = Streak.shift(d, -1)) current++;
    let best = 0;
    for (const d of kept) {
      if (kept.has(Streak.shift(d, -1))) continue;
      let n = 0;
      for (let e = d; kept.has(e); e = Streak.shift(e, 1)) n++;
      best = Math.max(best, n);
    }
    return {current, best, safe: kept.has(today)};
  },
  // Two copies of the same puzzle, from two devices: a solved one wins, the earlier solve first
  // (a later replay can't undo a streak), else the one touched last.
  merge(a, b) {
    if (!a || !b) return a || b;
    if (a.doneOn && b.doneOn && !a.revealed !== !b.revealed) return a.revealed ? b : a;
    if (a.doneOn && b.doneOn) return a.doneOn !== b.doneOn ? (a.doneOn < b.doneOn ? a : b) : (a.at <= b.at ? a : b);
    if (a.doneOn || b.doneOn) return a.doneOn ? a : b;
    return a.at >= b.at ? a : b;
  },
};
if (typeof module !== 'undefined') module.exports = Streak;
