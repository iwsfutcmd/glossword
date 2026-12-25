{
// All the page's own words, so that it can be translated in one place.
const T = {
  name: 'Glossword daily', langs: {apc: 'Levantine Arabic', arb: 'Modern Standard Arabic', fr: 'French', nl: 'Dutch', ht: 'Haitian Creole', jv: 'Javanese'},
  sub: l => `English answers, clues in ${l}`,
  kind: {mini: 'Mini', midi: 'Midi'},
  days: () => 'day streak', best: n => `Best: ${n}`,
  risk: 'Solve today to keep it', none: 'Solve today to start one', safe: 'Safe until tomorrow',
  fresh: 'Not started', going: 'In progress', solved: t => `Solved in ${t}`, shown: 'Answers shown',
  play: 'Play', resume: 'Continue', look: 'See the grid', missing: 'No puzzle scheduled',
  past: 'Earlier days', key: 'Filled: solved on its day. Outlined: finished later.', more: 'Show older days',
  rule: 'A puzzle counts for the streak if you finish it on its own day, by your device’s clock. Check and single-letter or word hints are fine; showing the whole grid isn’t.',
  low: n => `${n} more days are scheduled after today. Ask Claude for more puzzles.`,
  local: 'Your streak is saved in this browser only for now. Open the page signed in to Claude to sync it.',
  alone: 'Your streak is saved in this browser. Play in the same one each day, or add the page to your home screen.',
  synced: 'Your streak is synced to your account.', wait: 'Connecting to your saved streak…',
  back: 'Back', help: 'Help', prev: 'Previous clue', next: 'Next clue', across: 'Across', down: 'Down', erase: 'Delete',
  check: 'Check grid', letter: 'Show letter', word: 'Show word', all: 'Show all answers', clear: 'Clear grid',
  wrong: 'The grid is full, but something is off. Help → Check grid marks it.', clean: 'No mistakes so far.',
  won: 'Solved!', late: 'Solved. Earlier days don’t change the streak.', gave: 'Here are the answers.', then: k => `Play the ${k}`, home: 'All puzzles',
  load: 'The puzzles didn’t load. Check your connection and reload the page.',
};
const UI = document.documentElement.lang;
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const num = n => new Intl.NumberFormat(UI).format(n);
const niceDate = (d, o) => new Intl.DateTimeFormat(UI, {timeZone: 'UTC', ...o}).format(new Date(d + 'T00:00Z'));
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const KINDS = ['mini', 'midi'];

let puzzles = new Map(), days = [], older = 28;
let today = Streak.today();

// ---- Saved solves: this browser first, then the account's private database.
let records = {}, who = 'anon', store = null, sync = window.claude ? 'wait' : 'alone';
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: the database has it */ } },
};
who = ls.get('glossword.who') || 'anon';
records = ls.get('glossword.' + who) || {};
const same = (a, b) => !!a && !!b && a.at === b.at && a.doneOn === b.doneOn;
const busy = {}, dirty = new Set();
const timers = {};
function save(id, soon) {
  ls.set('glossword.' + who, records);
  dirty.add(id);
  clearTimeout(timers[id]);
  if (store) timers[id] = setTimeout(() => push(id), soon ? 0 : 1500);
}
async function push(id) {
  if (!store || busy[id] || !dirty.has(id)) return;
  busy[id] = true;
  dirty.delete(id);
  const sent = JSON.stringify(records[id]);
  let ok = true;
  try { await store.doc(id).set(JSON.parse(sent)); }
  catch (e) { ok = false; dirty.add(id); if (e?.code !== 'unavailable' && e?.code !== 'resource_exhausted') setSync('local'); }
  busy[id] = false;
  if (ok) { if (sync !== 'synced') setSync('synced'); if (dirty.has(id)) push(id); }
  else if (sync !== 'local') setTimeout(() => push(id), 4000 + Math.random() * 3000);
}
function setSync(s) { sync = s; if (!$('home').hidden) $('sync').textContent = T[s]; }
async function connect() {
  if (!window.claude) return;  // hosted outside claude.ai: this browser is all there is
  const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]).catch(() => []);
  const id = await user?.id?.();
  if (!db || !id) return setSync('local');
  if (who !== id) {
    // What was solved here before the account was known belongs to it; another account's doesn't.
    const mine = ls.get('glossword.' + id) || {};
    if (who === 'anon') { for (const k in records) mine[k] = Streak.merge(mine[k], records[k]); ls.set('glossword.anon', {}); }
    records = mine; who = id;
    ls.set('glossword.who', id); ls.set('glossword.' + id, records);
    if (cur && records[cur.id]) adopt();
  }
  const slow = setTimeout(() => sync === 'wait' && setSync('local'), 10000);
  const coll = db.collection('data/users/' + id);
  coll.onSnapshot(snap => {
    if (snap.metadata.fromCache) return;
    clearTimeout(slow);
    const theirs = {};
    let changed = false;
    snap.docs.forEach(d => theirs[d.id] = d.data());
    for (const k in theirs) {
      const m = Streak.merge(records[k], theirs[k]);
      if (!same(m, records[k])) { records[k] = structuredClone(m); changed = true; if (cur?.id === k) adopt(); }
    }
    ls.set('glossword.' + who, records);
    store = coll;
    setSync('synced');
    for (const k in records) if (!same(records[k], theirs[k]) && !busy[k]) { dirty.add(k); clearTimeout(timers[k]); timers[k] = setTimeout(() => push(k), 1500); }
    if (changed && !$('home').hidden) home();
  }, () => { clearTimeout(slow); store = null; setSync('local'); });
}

// ---- Home
const idOf = (kind, date) => kind + '-' + date;
const streak = kind => Streak.of(new Set(Object.values(records).filter(r => r.kind === kind && Streak.counts(r)).map(r => r.date)), today);
function preview(p) {
  const n = p.grid.length;
  const cells = p.grid.flatMap((row, r) => [...row].map((c, x) => c === '#' ? '' : `<rect x="${x + .06}" y="${r + .06}" width=".88" height=".88"/>`));
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('class', 'mini'); s.setAttribute('aria-hidden', 'true');
  s.style.fill = 'var(--field)'; s.innerHTML = cells.join('');
  return s;
}
function home() {
  const any = puzzles.values().next().value;
  $('name').textContent = T.name;
  $('sub').textContent = `${niceDate(today, {weekday: 'long', month: 'long', day: 'numeric'})}. ${T.sub(T.langs[any.lang] || any.lang)}`;
  $('today').replaceChildren(...KINDS.map(kind => {
    const p = puzzles.get(idOf(kind, today)), r = records[idOf(kind, today)], s = streak(kind);
    const state = !p ? T.missing : r?.revealed ? T.shown : r?.doneOn ? T.solved(clock(r.seconds)) : r?.fill?.trim() ? T.going : T.fresh;
    const go = el('span', {className: 'go', textContent: r?.doneOn ? T.look : r?.fill?.trim() ? T.resume : T.play});
    const card = el('button', {id: 'card-' + kind, className: 'card' + (r?.doneOn ? ' done' : ''), disabled: !p, onclick: () => location.hash = kind},
      el('h2', {textContent: T.kind[kind]}), el('span', {className: 'state', textContent: state}),
      el('span', {className: 'streak'}, el('b', {textContent: num(s.current)}), el('span', {textContent: T.days(s.current)}),
        el('small', {textContent: `${s.safe ? T.safe : s.current ? T.risk : T.none}. ${T.best(num(s.best))}`})));
    if (p) card.append(preview(p), go);
    return card;
  }));
  const before = days.filter(d => d < today).reverse();
  $('pastT').textContent = T.past; $('pastK').textContent = T.key;
  $('pastT').hidden = $('pastK').hidden = !before.length;
  $('days').replaceChildren(...before.slice(0, older).map(d => el('div', {className: 'day'}, el('p', {textContent: niceDate(d, {month: 'short', day: 'numeric'})}),
    el('div', {}, ...KINDS.filter(k => puzzles.has(idOf(k, d))).map(k => {
      const r = records[idOf(k, d)];
      return el('button', {textContent: T.kind[k], className: Streak.counts(r) ? 'ok' : r?.doneOn && !r.revealed ? 'late' : '', onclick: () => location.hash = idOf(k, d)});
    })))));
  $('more').textContent = T.more; $('more').hidden = before.length <= older;
  $('more').onclick = () => { older += 28; home(); };
  const left = days.filter(d => d > today).length;
  $('rule').textContent = T.rule + (window.claude && left < 7 ? ' ' + T.low(num(left)) : '');
  $('sync').textContent = T[sync];
}

// ---- The puzzle on screen
let cur = null;
function open(id) {
  const p = puzzles.get(id), n = p.grid.length;
  const at = (r, c) => r >= 0 && c >= 0 && r < n && c < n && p.grid[r][c] !== '#';
  const words = [], number = {}, inWord = {across: {}, down: {}};
  let count = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!at(r, c)) continue;
    const starts = {across: !at(r, c - 1) && at(r, c + 1), down: !at(r - 1, c) && at(r + 1, c)};
    if (starts.across || starts.down) number[r * n + c] = ++count;
    for (const dir of ['across', 'down']) if (starts[dir]) {
      const cells = [];
      for (let y = r, x = c; at(y, x); dir === 'across' ? x++ : y++) cells.push(y * n + x);
      words.push({dir, n: count, cells, clue: p[dir].find(k => k[0] === count)[1]});
    }
  }
  words.sort((a, b) => a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : a.n - b.n);
  words.forEach((w, i) => w.cells.forEach(c => inWord[w.dir][c] = i));
  cur = {id, p, n, words, number, inWord, answer: p.grid.join(''), word: 0, pos: words[0].cells[0], bad: new Set(), ticking: Date.now()};
  cur.rec = records[id] || {kind: p.kind, date: p.date, fill: '', help: [], seconds: 0, at: 0};
  $('title').textContent = `${T.kind[p.kind]}, ${niceDate(p.date, {month: 'short', day: 'numeric'})}`;
  $('grid').style.setProperty('--n', n);
  $('grid').replaceChildren(...[...cur.answer].map((a, i) => {
    if (a === '#') return el('div', {className: 'c x'});
    const b = el('button', {className: 'c', tabIndex: -1, onclick: () => pick(i)});
    if (number[i]) b.append(el('i', {textContent: number[i]}));
    b.append(el('span'));
    return b;
  }));
  $('lists').replaceChildren(...['across', 'down'].map(dir => el('div', {}, el('h3', {textContent: T[dir]}),
    ...words.map((w, i) => ({w, i})).filter(x => x.w.dir === dir).map(({w, i}) => {
      const b = el('button', {id: 'w' + i, onclick: () => go(i)}, el('span', {textContent: w.n}), el('bdi', {textContent: w.clue, lang: p.lang}));
      b.dir = p.dir;
      return b;
    }))));
  $('win').hidden = $('say').hidden = $('menu').hidden = true;
  if (!cur.rec.doneOn) { const i = words.findIndex(w => w.cells.some(c => !letter(c))); if (i >= 0) go(i); }
  finishView(); draw();
}
const fillOf = () => (cur.rec.fill || '').padEnd(cur.answer.length, ' ');
const letter = i => { const c = fillOf()[i]; return c === ' ' ? '' : c; };
function adopt() { cur.rec = records[cur.id]; cur.bad.clear(); if (cur.rec.doneOn) finishView(); draw(); }
function draw() {
  const w = cur.words[cur.word], done = !!cur.rec.doneOn;
  [...$('grid').children].forEach((e, i) => {
    if (cur.answer[i] === '#') return;
    e.lastChild.textContent = letter(i);
    e.className = 'c' + (!done && i === cur.pos ? ' on' : w.cells.includes(i) ? ' w' : '') + (cur.bad.has(i) ? ' bad' : '') + (cur.rec.help?.includes(i) ? ' help' : '');
    e.ariaLabel = `${Math.floor(i / cur.n) + 1}, ${i % cur.n + 1}: ${letter(i) || '–'}`;
  });
  const clue = $('clue');
  clue.dir = cur.p.dir;
  clue.replaceChildren(el('bdi', {textContent: w.clue, lang: cur.p.lang}), el('span', {dir: 'ltr', textContent: `${w.n} ${T[w.dir]}`}));
  cur.words.forEach((x, i) => { const b = $('w' + i); b.className = (i === cur.word ? 'cur ' : '') + (x.cells.every(letter) ? 'full' : ''); });
  tick();
}
function go(i, end) {
  cur.word = (i + cur.words.length) % cur.words.length;
  const cells = cur.words[cur.word].cells;
  cur.pos = end ? cells.at(-1) : cells.find(c => !letter(c)) ?? cells[0];
  draw();
}
function turn() { const other = cur.words[cur.word].dir === 'across' ? 'down' : 'across'; cur.word = cur.inWord[other][cur.pos] ?? cur.word; draw(); }
function pick(i) {
  if (i === cur.pos) return turn();
  cur.pos = i;
  cur.word = cur.inWord[cur.words[cur.word].dir][i] ?? cur.word;
  draw();
}
function put(i, ch) {
  const f = [...fillOf()]; f[i] = ch || ' ';
  cur.rec.fill = f.join(''); cur.bad.delete(i);
}
function touch(soon) {
  lap(); cur.rec.at = Date.now(); records[cur.id] = cur.rec; $('say').hidden = true;
  save(cur.id, soon);
}
function type(ch) {
  if (cur.rec.doneOn) return;
  put(cur.pos, ch);
  const cells = cur.words[cur.word].cells, k = cells.indexOf(cur.pos);
  const open = cells.slice(k + 1).find(c => !letter(c));
  touch();
  if (won()) return;
  if (open !== undefined) cur.pos = open;
  else if (k < cells.length - 1) cur.pos = cells[k + 1];
  else { // on to the next clue with an empty square
    for (let j = 1; j < cur.words.length; j++) {
      const i = (cur.word + j) % cur.words.length;
      if (cur.words[i].cells.some(c => !letter(c))) return go(i);
    }
  }
  draw();
}
function erase() {
  if (cur.rec.doneOn) return;
  const cells = cur.words[cur.word].cells, k = cells.indexOf(cur.pos);
  if (!letter(cur.pos) && k > 0) cur.pos = cells[k - 1];
  else if (!letter(cur.pos)) return go(cur.word - 1, true);
  put(cur.pos, ''); touch(); draw();
}
function step(dr, dc) {
  const dir = dr ? 'down' : 'across';
  if (cur.words[cur.word].dir !== dir && cur.inWord[dir][cur.pos] !== undefined) return turn();
  let r = Math.floor(cur.pos / cur.n) + dr, c = cur.pos % cur.n + dc;
  while (r >= 0 && c >= 0 && r < cur.n && c < cur.n) {
    const i = r * cur.n + c;
    if (cur.answer[i] !== '#') { cur.pos = i; cur.word = cur.inWord[dir][i] ?? cur.word; return draw(); }
    r += dr; c += dc;
  }
}
function won() {
  const fill = fillOf(), open = [...cur.answer].some((a, i) => a !== '#' && fill[i] === ' ');
  if (open) return false;
  if ([...cur.answer].some((a, i) => a !== '#' && fill[i] !== a)) { say(T.wrong); return false; }
  cur.rec.doneOn = Streak.today(); touch(true);
  $('say').hidden = true;
  finishView(true); draw();
  return true;
}
function say(text) { $('say').textContent = text; $('say').hidden = false; }
function finishView(fresh) {
  const r = cur.rec, box = $('win');
  $('kb').hidden = $('helpB').hidden = !!r.doneOn;
  box.hidden = !r.doneOn;
  if (!r.doneOn) return;
  const kind = cur.p.kind, s = streak(kind), other = KINDS.find(k => k !== kind);
  const kids = [el('h3', {textContent: r.revealed ? T.gave : Streak.counts(r) ? T.won : T.late})];
  if (Streak.counts(r) && s.current) kids.push(el('p', {}, el('b', {textContent: num(s.current)}), `${T.kind[kind]}: ${T.days(s.current)}. ${T.solved(clock(r.seconds))}`));
  else if (!r.revealed) kids.push(el('p', {textContent: T.solved(clock(r.seconds))}));
  const row = el('div', {className: 'row'});
  if (puzzles.has(idOf(other, today)) && !records[idOf(other, today)]?.doneOn) row.append(el('button', {textContent: T.then(T.kind[other].toLowerCase()), onclick: () => location.hash = other}));
  row.append(el('button', {className: 'alt', textContent: T.home, onclick: () => location.hash = ''}));
  box.replaceChildren(...kids, row);
  if (fresh) [...$('grid').children].forEach((e, i) => setTimeout(() => e.classList.add('pop'), 30 + 14 * i));
}
function help(what) {
  $('menu').hidden = true; $('helpB').ariaExpanded = 'false';
  const wrong = i => letter(i) && letter(i) !== cur.answer[i];
  const all = [...cur.answer].map((a, i) => a === '#' ? -1 : i).filter(i => i >= 0);
  if (what === 'check') {
    cur.bad = new Set(all.filter(wrong)); draw();
    return cur.bad.size ? null : say(T.clean);
  }
  if (what === 'clear') { cur.rec.fill = ''; cur.bad.clear(); touch(); return go(0); }
  const cells = what === 'letter' ? [cur.pos] : what === 'word' ? cur.words[cur.word].cells : all;
  const given = cells.filter(i => letter(i) !== cur.answer[i]);
  given.forEach(i => put(i, cur.answer[i]));
  cur.rec.help = [...new Set([...(cur.rec.help || []), ...given])];
  if (what === 'all') cur.rec.revealed = true;
  touch();
  if (!won()) draw();
}
// The timer runs only while the puzzle is on screen and unsolved.
function lap() {
  if (!cur) return;
  if (cur.ticking && !cur.rec.doneOn) cur.rec.seconds = (cur.rec.seconds || 0) + (Date.now() - cur.ticking) / 1000;
  cur.ticking = document.hidden ? 0 : Date.now();
}
function tick() {
  if (!cur || $('game').hidden) return;
  const extra = cur.ticking && !cur.rec.doneOn ? (Date.now() - cur.ticking) / 1000 : 0;
  $('clock').textContent = clock((cur.rec.seconds || 0) + extra);
}
setInterval(tick, 1000);

// ---- Views: "" is home, "mini" and "midi" are today's, "mini-2026-12-25" is an earlier day's.
function route() {
  if (cur) { leave(); cur = null; }
  today = Streak.today();
  const h = location.hash.slice(1), id = KINDS.includes(h) ? idOf(h, today) : h;
  const ok = puzzles.has(id) && puzzles.get(id).date <= today;
  $('home').hidden = ok; $('game').hidden = !ok;
  if (ok) open(id); else home();
  scrollTo(0, 0);
}
function leave() {
  if (!cur || cur.rec.doneOn || !cur.rec.at) return;
  lap(); records[cur.id] = cur.rec; save(cur.id, true);
}
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leave(); return; }
  if (cur) { cur.ticking = Date.now(); if (cur.rec.doneOn) return; }
  if (Streak.today() !== today) { if (cur) today = Streak.today(); else route(); }
});
addEventListener('pagehide', leave);
setInterval(() => { if (!cur && puzzles.size && Streak.today() !== today) route(); }, 30000);

addEventListener('keydown', e => {
  if (!cur || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === 'Escape') { if (!$('menu').hidden) $('menu').hidden = true; else location.hash = ''; return; }
  // A focused button outside the grid keeps its own Enter, Space and Tab.
  const own = document.activeElement?.closest?.('.bar,.menu,.win');
  if (own && ['Enter', ' ', 'Tab'].includes(k)) return;
  if (/^[a-z]$/i.test(k)) type(k.toUpperCase());
  else if (k === 'Backspace' || k === 'Delete') erase();
  else if (k === 'ArrowLeft') step(0, -1);
  else if (k === 'ArrowRight') step(0, 1);
  else if (k === 'ArrowUp') step(-1, 0);
  else if (k === 'ArrowDown') step(1, 0);
  else if (k === ' ') turn();
  else if ((k === 'Tab' || k === 'Enter') && !cur.rec.doneOn) go(cur.word + (e.shiftKey ? -1 : 1));
  else return;
  e.preventDefault();
});
$('back').textContent = T.back; $('helpB').textContent = T.help;
$('back').onclick = () => location.hash = '';
$('prev').textContent = '‹'; $('next').textContent = '›';
$('prev').ariaLabel = T.prev; $('next').ariaLabel = T.next;
$('prev').onclick = () => go(cur.word - 1); $('next').onclick = () => go(cur.word + 1);
$('clue').onclick = turn;
$('helpB').onclick = () => { $('menu').hidden = !$('menu').hidden; $('helpB').ariaExpanded = String(!$('menu').hidden); };
$('menu').append(...['check', 'letter', 'word', 'all', 'clear'].map(k => el('button', {textContent: T[k], onclick: () => help(k)})));
$('kb').append(...['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM<'].map(row => el('div', {}, ...[...row].map(k => {
  const b = el('button', {tabIndex: -1, textContent: k === '<' ? '⌫' : k, className: k === '<' ? 'wide' : ''});
  if (k === '<') b.ariaLabel = T.erase;
  b.onpointerdown = e => { e.preventDefault(); k === '<' ? erase() : type(k); };
  return b;
}))));

fetch('puzzles.json').then(r => { if (!r.ok) throw r; return r.json(); }).then(list => {
  for (const p of list) puzzles.set(idOf(p.kind, p.date), p);
  days = [...new Set(list.map(p => p.date))].sort();
  route();
  connect();
}).catch(e => { console.error(e); $('home').hidden = false; $('name').textContent = T.name; $('sub').textContent = T.load; });
}
