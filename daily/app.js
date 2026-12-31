{
// All the page's own words, so that it can be translated in one place.
const T = {
  name: 'Glossword daily', langs: {apc: 'Levantine Arabic', arb: 'Modern Standard Arabic', es: 'Spanish', fr: 'French', nl: 'Dutch', ht: 'Haitian Creole', mr: 'Marathi', lzh: 'Classical Chinese', 'jv-Latn': 'Javanese', 'jv-Java': 'Javanese, in aksara Jawa', chg: 'Chagatai', 'chg-Latn': 'Chagatai, in Latin script'}, pick: 'Clue language',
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
  linked: 'Your streak is saved under your private link.', unsaved: 'Not saved online yet. The page will keep trying.',
  link: {make: 'Keep my streak safe', show: 'Show my private link', title: 'Your private link', bad: 'That isn’t one of this page’s private links.',
    why: 'A private link saves your streak outside this browser. Open it again after clearing your browser, or on another device, and everything comes back.',
    keep: 'Send it to yourself, somewhere you’ll find it again. Anyone who has it can see and change your streak, so keep it private.',
    paste: 'Already have one? Paste it here:', create: 'Make my link', use: 'Use this link', copy: 'Copy', copied: 'Copied.', share: 'Share',
    found: 'Solves on this device', join: 'This device already has solves of its own. Add them to the streak in this link?', add: 'Add them', apart: 'Leave them out',
    other: 'A different streak', swap: 'This device already saves to another private link. Switch to this one? The other streak stays safe under its own link.', yes: 'Switch', no: 'Stay'},
  back: 'Back', help: 'Check, reveal and clear', about: 'About this puzzle', settings: 'Puzzle preferences', pencil: 'Pencil', rebus: 'Rebus',
  prev: 'Previous clue', next: 'Next clue', across: 'Across', down: 'Down', turn: 'Switch direction', erase: 'Delete',
  view: 'Clue view', grid: 'Back to the grid', pause: 'Pause', paused: 'The puzzle is paused', unpause: 'Continue', done: 'Done', shut: 'Close',
  menu: {auto: 'Autocheck', 'check-square': 'Check Square', 'check-word': 'Check Word', 'check-puzzle': 'Check Puzzle',
    'reveal-square': 'Reveal Square', 'reveal-word': 'Reveal Word', 'reveal-puzzle': 'Reveal Puzzle',
    'clear-puzzle': 'Clear Puzzle', 'reset-puzzle': 'Reset Puzzle'},
  options: {within: 'When moving within a word:', skipFilled: 'Skip filled squares',
    endOf: 'At the end of a word:', jumpBack: 'Jump back to the first blank', autoAdvance: 'Jump to the next clue',
    spacebar: 'Spacebar:', clear: 'Clear the square and advance', toggle: 'Switch between Across and Down',
    arrows: 'An arrow key that changes direction:', stay: 'Stays in the same square', move: 'Moves in the direction of the arrow',
    theme: 'Color themes', light: 'Light (Default)', dark: 'Dark',
    other: 'Other', sound: 'Play music when solved', haptic: 'Enable haptic feedback', timer: 'Show timer', restore: 'Restore defaults'},
  close: 'Almost there', wrong: 'The grid is full, but at least one square is wrong.', again: 'Keep trying',
  won: 'Solved!', late: 'Solved. Earlier days don’t change the streak.', gave: 'Here are the answers.', then: k => `Play the ${k}`, home: 'All puzzles',
  load: 'The puzzles didn’t load. Check your connection.', loading: 'Loading…', retry: 'Try again',
};
const UI = document.documentElement.lang;
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const num = n => new Intl.NumberFormat(UI).format(n);
const niceDate = (d, o) => new Intl.DateTimeFormat(UI, {timeZone: 'UTC', ...o}).format(new Date(d + 'T00:00Z'));
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const KINDS = ['mini', 'midi'];

// The clue languages, each with its own schedule. `id` begins its puzzles' ids: Levantine was first and has
// none, and Javanese is one language in two scripts, with the same grids, solves and streak in both.
const LANGS = [
  {tag: 'apc', id: '', own: 'العربية الشامية', file: 'puzzles.json'},
  {tag: 'arb', id: 'arb', own: 'العربية الفصحى'},
  {tag: 'es', id: 'es', own: 'español'},
  {tag: 'fr', id: 'fr', own: 'français'},
  {tag: 'nl', id: 'nl', own: 'Nederlands'},
  {tag: 'ht', id: 'ht', own: 'kreyòl ayisyen'},
  {tag: 'mr', id: 'mr', own: 'मराठी'},
  {tag: 'lzh', id: 'lzh', own: '文言'},
  {tag: 'jv-Latn', id: 'jv', own: 'basa Jawa'},
  {tag: 'jv-Java', id: 'jv', own: 'ꦧꦱꦗꦮ'},
  {tag: 'chg', id: 'chg', own: 'چغتای تیلی'},
  {tag: 'chg-Latn', id: 'chg', own: 'čaǧatay tili'},
];
let lang = LANGS[0];
let puzzles = new Map(), days = [], older = 28;
let today = Streak.today();

// ---- Saved solves: this browser first, then the account's private database (on claude.ai) or
// the sync service (../sync), under the code in the player's private link.
const RELAY = 'https://glossword-sync.iwsfutcmd.workers.dev';
let records = {}, who = 'anon', store = null, sync = window.claude ? 'wait' : 'alone';
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: the database has it */ } },
};
who = ls.get('glossword.who') || 'anon';
records = ls.get('glossword.' + who) || {};
lang = LANGS.find(l => l.tag === ls.get('glossword.lang')) || lang;
const same = (a, b) => !!a && !!b && a.at === b.at && a.doneOn === b.doneOn;
const busy = {}, dirty = new Set();
const timers = {};
function save(id, soon) {
  ls.set('glossword.' + who, records);
  dirty.add(id);
  if (linkCode()) return linkSoon(soon ? 0 : 3000);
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
  if (!window.claude) {
    if (linkCode()) return linkSync();
    // The link is only offered while there is a service to keep it.
    try { relay = (await fetch(RELAY + '/v1/health')).ok; } catch { return; }
    if (relay && !$('home').hidden) home();
    return;
  }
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

// ---- The private link: its code is the only key there is, kept after the # so that no server logs it.
const LINK = /^save=([\w-]{22,64})$/;
const linkCode = () => !window.claude && who.startsWith('link-') ? who.slice(5) : null;
const linkOf = code => location.href.split('#')[0] + '#save=' + code;
let relay = false, sending = false, linkTimer, state = {rev: 0};
function linkLoad() { state = ls.get('glossword.sync.' + who) || {rev: 0, unsent: Object.keys(records)}; state.unsent.forEach(id => dirty.add(id)); }
function linkKeep() { ls.set('glossword.sync.' + who, {rev: state.rev, unsent: [...dirty]}); }
if (linkCode()) { sync = 'wait'; linkLoad(); }
function linkSoon(ms) {
  linkKeep();
  clearTimeout(linkTimer);
  if (ms) linkTimer = setTimeout(linkSync, ms); else linkSync();
}
async function linkSync() {
  const mine = who;
  if (!linkCode() || sending) return;
  sending = true;
  clearTimeout(linkTimer);
  const sent = {};
  for (const id of [...dirty].slice(0, 200)) if (records[id]) sent[id] = JSON.stringify(records[id]); else dirty.delete(id);
  const body = `{"since":${state.rev},"records":{${Object.entries(sent).map(([id, r]) => JSON.stringify(id) + ':' + r).join()}}}`;
  let answer = null;
  try {
    // keepalive lets the last save finish after the page is closed; browsers allow it for small ones.
    const r = await fetch(RELAY + '/v1/sync', {method: 'POST', headers: {Authorization: 'Bearer ' + linkCode()}, body, keepalive: body.length < 50000});
    if (r.ok) answer = await r.json();
  } catch { /* offline: tried again below */ }
  sending = false;
  if (who !== mine) return linkSync();
  if (!answer) { setSync('unsaved'); linkTimer = setTimeout(linkSync, 30000); return; }
  for (const id in sent) if (JSON.stringify(records[id]) === sent[id]) dirty.delete(id);
  if (answer.rev < state.rev) for (const id in records) dirty.add(id);  // the service lost something: send it all again
  let changed = false;
  for (const id in answer.records) {
    const m = Streak.merge(records[id], answer.records[id]);
    if (!same(m, records[id])) { records[id] = m; changed = true; if (cur?.id === id) adopt(); }
    else if (!same(m, answer.records[id])) dirty.add(id);
  }
  state.rev = answer.rev;
  ls.set('glossword.' + who, records); linkKeep();
  setSync('linked');
  if (changed && !$('home').hidden) home();
  if (dirty.size) linkTimer = setTimeout(linkSync, 1500);
}
// Saves under this link from now on, `along` with the solves this browser had, if wanted.
function linkUse(code, along) {
  const own = records, id = 'link-' + code;
  if (cur) { leave(); location.hash = ''; }
  dirty.clear();
  who = id; records = ls.get('glossword.' + id) || {};
  linkLoad();
  if (along) for (const k in own) { records[k] = Streak.merge(records[k], own[k]); dirty.add(k); }
  ls.set('glossword.' + id, records); linkKeep();
  ls.set('glossword.who', id);
  if (along) ls.set('glossword.anon', {});
  sync = 'wait';
  if (puzzles.size && !cur) home();
  return linkSync();
}
// A private link was opened, or pasted.
function linkOpen(code) {
  const L = T.link;
  if (window.claude) return;
  if (linkCode() === code) return linkSync();
  if (linkCode()) return modal(L.other, [L.swap], [[L.yes, () => linkUse(code)], [L.no, () => {}]], true);
  if (Object.keys(records).length) return modal(L.found, [L.join], [[L.add, () => linkUse(code, true)], [L.apart, () => linkUse(code)]], true);
  linkUse(code);
}
function linkShow(note) {
  const L = T.link, url = linkOf(linkCode());
  const box = el('input', {value: url, readOnly: true, dir: 'ltr', ariaLabel: L.title, onclick: e => e.target.select()});
  const copy = async () => { let ok = true; try { await navigator.clipboard.writeText(url); } catch { ok = false; } linkShow(ok && L.copied); if (!ok) $('modal').querySelector('input').select(); };
  modal(L.title, [L.why, box, ...note ? [note] : [], L.keep], [[L.copy, copy],
    ...navigator.share ? [[L.share, () => navigator.share({title: T.name, url}).catch(() => {})]] : []], true);
}
function linkMenu(note) {
  const L = T.link;
  if (linkCode()) return linkShow();
  const box = el('input', {type: 'text', dir: 'ltr', ariaLabel: L.paste, autocomplete: 'off', spellcheck: false});
  modal(L.make, [L.why, L.paste, box, ...typeof note === 'string' ? [note] : []], [
    [L.create, async () => {
      const code = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_');
      await linkUse(code, true);
      linkShow();
    }],
    [L.use, () => { const m = LINK.exec(box.value.trim().split('#')[1] || ''); if (m) linkOpen(m[1]); else linkMenu(L.bad); }]], true);
}

// ---- Home
const idOf = (kind, date) => (lang.id && lang.id + '-') + kind + '-' + date;
// What an address asks for: "mini" is today's in the language chosen, "fr-mini-2026-12-28" one puzzle, "fr" a language.
function wanted(hash) {
  const [, tag, id = '', kind, date] = /^(?:([a-z]{2,3}(?:-[A-Z][a-z]{3})?)|(?:([a-z]{2,3})-)?(mini|midi)(?:-(\d{4}-\d\d-\d\d))?)$/.exec(hash) || [];
  if (tag) return {to: LANGS.find(l => l.tag === tag) || (lang.id === tag ? lang : null) || LANGS.find(l => l.id === tag)};
  if (!kind) return {};
  return {kind, date, to: !id && !date || lang.id === id ? lang : LANGS.find(l => l.id === id)};
}
const streak = kind => Streak.of(new Set(Object.values(records).filter(r => r.kind === kind && (r.lang || '') === lang.id && Streak.counts(r)).map(r => r.date)), today);
function preview(p) {
  const n = p.grid.length;
  const cells = p.grid.flatMap((row, r) => [...row].map((c, x) => c === '#' ? '' : `<rect x="${x + .06}" y="${r + .06}" width=".88" height=".88"/>`));
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('class', 'mini'); s.setAttribute('aria-hidden', 'true');
  s.style.fill = 'var(--field)'; s.innerHTML = cells.join('');
  return s;
}
function home() {
  $('name').textContent = T.name;
  $('sub').textContent = `${niceDate(today, {weekday: 'long', month: 'long', day: 'numeric'})}. ${T.sub(T.langs[lang.tag])}`;
  $('langs').hidden = false; $('langs').ariaLabel = T.pick; $('langs').value = lang.tag;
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
  $('link').hidden = !linkCode() && !relay; $('link').textContent = linkCode() ? T.link.show : T.link.make; $('link').onclick = linkMenu;
}

// ---- The puzzle on screen. Layout, sizes, keys and cursor follow the New York Times crossword.
let cur = null;
const MOBILE = matchMedia('(pointer: coarse)').matches || innerWidth < 768;
const LETTER = MOBILE ? 19.3 : 22;
document.documentElement.classList.add(MOBILE ? 'mobile' : 'desktop');
const DEFAULTS = {...Cursor.defaults(MOBILE), theme: 'light', sound: true, haptic: true};
const settings = {...DEFAULTS, ...ls.get('glossword.settings')};
const theme = () => document.documentElement.classList.toggle('dark', settings.theme === 'dark');
theme();
const svg = (tag, attrs, ...kids) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
};
const stroke = {fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'};
const icon = (d, w = 24, h = 24) => svg('svg', {viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true'}, svg('path', {d, ...stroke}));
const solid = (d, w = 24, h = 24) => svg('svg', {viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true'}, svg('path', {d, fill: 'currentColor', 'fill-rule': 'evenodd'}));
const teeth = Array.from({length: 8}, (_, i) => { // a gear, one tooth at a time
  const at = (a, d) => { const t = (i + a) * Math.PI / 4; return `${(12 + d * Math.sin(t)).toFixed(2)} ${(12 - d * Math.cos(t)).toFixed(2)}`; };
  return `${i ? 'L' : 'M'}${at(-.27, 8.4)}L${at(-.2, 12)}L${at(.2, 12)}L${at(.27, 8.4)}`;
}).join('');
const SOLID = {
  view: 'M1 3h3.4v3.2H1zM7 3h16v3.2H7zM1 10.4h3.4v3.2H1zM7 10.4h16v3.2H7zM1 17.8h3.4V21H1zM7 17.8h16V21H7z',
  info: 'M9.4 1h5v4.6h-5zM7 8.4h7.4v11H17V23H7v-3.6h2.6V12H7z',
  pencil: 'M1 23l1.6-6.4L14.4 4.8l4.8 4.8L7.4 21.4zM15.9 3.3l1.8-1.8a1.8 1.8 0 0 1 2.5 0l2.3 2.3a1.8 1.8 0 0 1 0 2.5l-1.8 1.8z',
  gear: teeth + 'ZM12 8.4a3.6 3.6 0 1 0 0 7.2a3.6 3.6 0 1 0 0-7.2Z',
  help: 'M12 0a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 18a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  grid: 'M1 1h22v7H8v15H1zM10.2 3v3h3.4V3zM16.4 3v3h3.4V3zM3 10.2v3h3v-3zM3 16.4v3h3v-3z',
};
const ICON = {
  back: 'M20 12H4M11 5l-7 7 7 7', pause: 'M9 6v12M15 6v12',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 11v6M12 7.4v.2',
  help: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6',
  gear: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M10.3 3h3.4l.5 2.6 1.9 1.1 2.5-.9 1.7 3-2 1.7v2.2l2 1.7-1.7 3-2.5-.9-1.9 1.1-.5 2.6h-3.4l-.5-2.6-1.9-1.1-2.5.9-1.7-3 2-1.7v-2.2l-2-1.7 1.7-3 2.5.9 1.9-1.1z',
  pencil: 'M4 20l1.2-4.6L16.6 4a1.6 1.6 0 0 1 2.3 0l1.1 1.1a1.6 1.6 0 0 1 0 2.3L8.6 18.8zM14.5 6.1l3.4 3.4',
  erase: 'M9 5h11a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H9l-6.5-7zM11.5 9l6 6M17.5 9l-6 6',
};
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
  cur = {id, p, n, words, number, inWord, answer: p.grid.join(''), word: 0, pos: words[0].cells[0], ticking: Date.now(), pencil: false};
  cur.rec = structuredClone(records[id]) || {kind: p.kind, date: p.date, ...lang.id && {lang: lang.id}, fill: '', help: [], seconds: 0, at: 0};
  $('game').setAttribute('aria-label', `${T.kind[p.kind]}, ${niceDate(p.date, {month: 'long', day: 'numeric'})}`);
  $('grid').style.setProperty('--n', n);
  // Cells are drawn on a 33-unit square; align() sizes the number.
  $('grid').replaceChildren(...[...cur.answer].map((a, i) => {
    if (a === '#') return el('div', {className: 'c x'});
    const b = el('button', {className: 'c', tabIndex: -1, onclick: () => pick(i)});
    const s = svg('svg', {viewBox: '0 0 33 33', 'aria-hidden': 'true'}, svg('path', {class: 'mark'}),
      svg('text', {x: 2, y: 11.5, 'font-size': 11}), svg('text', {class: 'g', x: 16.5, y: MOBILE ? 26.3 : 30, 'font-size': LETTER, 'text-anchor': 'middle'}));
    if (number[i]) s.childNodes[1].textContent = number[i];
    b.append(s);
    return b;
  }));
  $('lists').replaceChildren(...['across', 'down'].map(dir => el('div', {className: 'list'}, el('h3', {textContent: T[dir]}), el('div', {className: 'scroll'},
    ...words.map((w, i) => ({w, i})).filter(x => x.w.dir === dir).map(({w, i}) => {
      const b = el('button', {id: 'w' + i, tabIndex: -1, onclick: () => go(i)}, el('b', {textContent: w.n}), el('bdi', {textContent: w.clue, lang: p.lang}));
      b.dir = p.dir;
      return b;
    })))));
  $('view').replaceChildren(...['across', 'down'].flatMap(dir => [el('h3', {textContent: T[dir]}),
    ...words.map((w, i) => ({w, i})).filter(x => x.w.dir === dir).map(({w, i}) => {
      const item = el('div', {id: 'v' + i, className: 'item', onclick: () => go(i)},
        el('p', {}, el('span', {textContent: w.n + '.'}), el('bdi', {textContent: w.clue, lang: p.lang})),
        el('div', {className: 'squares'}, ...w.cells.map(c => el('button', {tabIndex: -1, onclick: e => { e.stopPropagation(); place({word: i, pos: c}); draw(); }}))));
      item.dir = p.dir;
      return item;
    })]));
  $('menu').hidden = $('prefs').hidden = $('rebusP').hidden = true; $('game').classList.remove('typing'); closeModal(); listing(false);
  const first = [...cur.answer].findIndex((a, i) => a !== '#' && !letter(i));
  if (first >= 0) { cur.pos = first; cur.word = inWord.across[first] ?? inWord.down[first]; }
  finishView(); draw(); align();
}
const fillOf = () => (cur.rec.fill || '').padEnd(cur.answer.length, ' ');
const letter = i => { const c = fillOf()[i]; return c === ' ' ? '' : cur.rec.rebus?.[i] || c; };
const has = (list, i) => !!cur.rec[list]?.includes(i);
const mark = (list, i, on) => { cur.rec[list] = (cur.rec[list] || []).filter(x => x !== i); if (on) cur.rec[list].push(i); };
// A square known to be right is locked, whether it was checked or shown.
const locked = i => has('sure', i) || has('help', i) && letter(i) === cur.answer[i];
const isOpen = i => !locked(i) && (!settings.skipFilled || !letter(i) || !settings.skipPencil && has('pen', i));
const place = at => { cur.word = at.word; cur.pos = at.pos; };
function adopt() { cur.rec = structuredClone(records[cur.id]); if (cur.rec.doneOn) finishView(); draw(); }
function draw() {
  const w = cur.words[cur.word], done = !!cur.rec.doneOn;
  const other = cur.inWord[w.dir === 'across' ? 'down' : 'across'][cur.pos];
  [...$('grid').children].forEach((e, i) => {
    if (cur.answer[i] === '#') return;
    const [line, , g] = e.firstChild.childNodes, text = letter(i);
    g.textContent = text;
    g.setAttribute('font-size', text.length > 1 ? Math.max(6, 30 / text.length) : LETTER);
    g.setAttribute('class', 'g' + (has('sure', i) ? ' sure' : has('pen', i) ? ' pen' : ''));
    const wrong = has('wrong', i), shown = has('help', i), was = has('mod', i);
    line.setAttribute('class', 'mark' + (wrong ? ' wrong' : shown ? ' shown' : ' was'));
    line.setAttribute('d', wrong ? 'M0 33L33 0' : shown || was ? 'M22 0H33V11Z' : '');
    e.className = 'c' + (i === cur.pos ? ' on' : w.cells.includes(i) ? ' w' : '');
    e.ariaLabel = `${Math.floor(i / cur.n) + 1}, ${i % cur.n + 1}: ${letter(i) || '–'}`;
  });
  $('clue').dir = cur.p.dir;
  $('clue').replaceChildren(...MOBILE ? [] : [el('b', {textContent: w.n + T[w.dir][0]})], el('bdi', {textContent: w.clue, lang: cur.p.lang}));
  cur.words.forEach((x, i) => {
    const b = $('w' + i);
    b.className = i === cur.word ? 'cur' : (i === other ? 'cross ' : '') + (x.cells.every(letter) ? 'full' : '');
    if (i === cur.word || i === other) { // keep both clues in view, without moving the page
      const box = b.parentNode, top = b.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top + b.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top;
    }
  });
  if (!$('view').hidden) cur.words.forEach((x, i) => {
    const item = $('v' + i), now = i === cur.word;
    item.classList.toggle('cur', now);
    [...item.lastChild.children].forEach((b, k) => {
      const c = x.cells[k];
      b.textContent = letter(c);
      b.className = (now && c === cur.pos ? 'on ' : '') + (has('wrong', c) ? 'wrong' : has('sure', c) ? 'sure' : has('pen', c) ? 'pen' : '');
      b.ariaLabel = `${k + 1}: ${letter(c) || '–'}`;
    });
    if (!now) return;
    const box = $('view'), top = item.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top - (item.previousSibling.tagName === 'H3' ? 28 : 0);
    else if (top + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + item.offsetHeight - box.clientHeight;
  });
  $('pencilB').classList.toggle('picked', cur.pencil); $('pencilB').ariaPressed = String(cur.pencil);
  $('clock').hidden = !settings.timer;
  tick();
}
// The clue view, in place of the grid: the same puzzle, one clue under another.
function listing(on) {
  $('game').classList.toggle('listing', on);
  $('view').hidden = $('fab').hidden = !on;
  $('viewB').classList.toggle('picked', on); $('viewB').ariaPressed = String(on);
  if (on) $('game').style.setProperty('--kbh', $('kb').offsetHeight + $('win').offsetHeight + 'px');
  if (cur) { if (on) draw(); else align(); }
}
// From the clue list: the first empty square of that clue.
function go(i) { place({word: i, pos: cur.words[i].cells.find(c => !letter(c)) ?? cur.words[i].cells[0]}); draw(); }
function hop(back) { place(Cursor.clue(cur.words, cur, isOpen, back)); draw(); }
function turn() { cur.word = cur.inWord[cur.words[cur.word].dir === 'across' ? 'down' : 'across'][cur.pos] ?? cur.word; draw(); }
function pick(i) {
  if (i === cur.pos) return turn();
  cur.pos = i;
  cur.word = cur.inWord[cur.words[cur.word].dir][i] ?? cur.inWord.across[i] ?? cur.inWord.down[i];
  draw();
}
function put(i, text) {
  if (locked(i)) return;
  const f = [...fillOf()];
  f[i] = text.length > 1 ? '*' : text || ' ';
  cur.rec.fill = f.join('');
  const more = {...cur.rec.rebus};
  delete more[i];
  if (text.length > 1) more[i] = text;
  cur.rec.rebus = more;
  mark('pen', i, cur.pencil && text);
  if (has('wrong', i)) { mark('wrong', i, false); mark('mod', i, true); }
  if (cur.rec.auto && text) check([i]);
}
function check(cells) {
  for (const i of cells) {
    if (!letter(i)) continue;
    const right = letter(i) === cur.answer[i];
    mark('sure', i, right); mark('wrong', i, !right);
    if (right) mark('pen', i, false);
  }
}
function touch(soon) {
  lap(); cur.rec.at = Date.now(); records[cur.id] = structuredClone(cur.rec);
  save(cur.id, soon);
}
function type(ch) {
  if (cur.rec.doneOn || paused()) return;
  if (rebusOn()) { $('rebusI').value = ($('rebusI').value + ch).slice(0, 12); return; }
  const was = !!letter(cur.pos);
  // Where to go is decided by the grid as it was before this letter.
  const to = Cursor.advance(cur.words, cur, i => i !== cur.pos && isOpen(i), was, settings);
  put(cur.pos, ch); place(to); touch();
  if (!won()) draw();
}
function erase() {
  if (cur.rec.doneOn || paused()) return;
  if (rebusOn()) { $('rebusI').value = $('rebusI').value.slice(0, -1); return; }
  if (!letter(cur.pos) || locked(cur.pos)) place(Cursor.retreat(cur.words, cur, settings));
  put(cur.pos, ''); touch(); draw();
}
// Several letters in one square. The keys on screen type into the box, and ••• again finishes; touching
// the box brings up the device's own keyboard, for anything else. Going elsewhere keeps what was typed.
const rebusOn = () => !$('rebusP').hidden;
function rebus() {
  if (cur.rec.doneOn || paused()) return;
  if (rebusOn()) return rebusDone(true, true);
  listing(false);
  $('rebusI').value = letter(cur.pos);
  $('rebusP').hidden = false;
  if (!MOBILE) { $('rebusI').focus({preventScroll: true}); $('rebusI').select(); }
}
function rebusDone(keepIt, move) {
  if (!rebusOn()) return;
  $('rebusP').hidden = true; $('game').classList.remove('typing');
  $('rebusI').blur();
  const text = $('rebusI').value.trim().toUpperCase();
  if (!keepIt || !cur || text === letter(cur.pos)) return;
  const to = Cursor.advance(cur.words, cur, i => i !== cur.pos && isOpen(i), !!letter(cur.pos), settings);
  put(cur.pos, text);
  if (text && move) place(to);
  touch();
  if (!won()) draw();
}
const keep = () => rebusDone(true);
function pencil() { cur.pencil = !cur.pencil; draw(); }
function step(dr, dc) {
  const dir = dr ? 'down' : 'across', turned = cur.words[cur.word].dir !== dir && cur.inWord[dir][cur.pos] !== undefined;
  if (turned && settings.arrow === 'stay') return turn();
  let r = Math.floor(cur.pos / cur.n) + dr, c = cur.pos % cur.n + dc;
  while (r >= 0 && c >= 0 && r < cur.n && c < cur.n) {
    const i = r * cur.n + c;
    if (cur.answer[i] !== '#') { cur.pos = i; cur.word = cur.inWord[dir][i] ?? cur.inWord.across[i] ?? cur.inWord.down[i]; return draw(); }
    r += dr; c += dc;
  }
  if (turned) turn();
}
function won() {
  const squares = [...cur.answer].map((a, i) => i).filter(i => cur.answer[i] !== '#');
  if (squares.some(i => !letter(i))) return false;
  if (squares.some(i => letter(i) !== cur.answer[i])) {
    draw();
    modal(T.close, [T.wrong], [[T.again, closeModal]]);
    return true;
  }
  cur.rec.doneOn = Streak.today(); touch(true);
  if (!cur.rec.revealed) tune();
  finishView(true); draw();
  return true;
}
// On a computer the clue bar sits over the grid, exactly as wide.
function align() {
  if (!cur) return;
  // The app's numbers are under a quarter of a square high, but never too small to read.
  const cell = $('grid').clientWidth / cur.n, size = MOBILE ? Math.min(11, Math.max(7.5, 10 / cell * 33)) : 11;
  for (const t of $('grid').querySelectorAll('text:not(.g)')) { t.setAttribute('font-size', size); t.setAttribute('x', MOBILE ? 1 : 2); t.setAttribute('y', MOBILE ? size * .94 : 11.5); }
  if (MOBILE) return;
  const g = $('grid').getBoundingClientRect(), root = $('game').getBoundingClientRect();
  $('game').style.setProperty('--gridx', g.left - root.left + 'px'); $('game').style.setProperty('--gridw', g.width + 'px');
}
addEventListener('resize', align);
function finishView(fresh) {
  const r = cur.rec, kind = cur.p.kind, s = streak(kind), other = KINDS.find(k => k !== kind);
  $('kb').hidden = !MOBILE || !!r.doneOn;
  $('game').classList.toggle('done', !!r.doneOn);
  $('win').hidden = !r.doneOn;
  if (!r.doneOn) return;
  const nextUp = puzzles.has(idOf(other, today)) && !records[idOf(other, today)]?.doneOn;
  const buttons = [...nextUp ? [[T.then(T.kind[other].toLowerCase()), () => location.hash = other]] : [], [T.home, () => location.hash = '']];
  const title = r.revealed ? T.gave : Streak.counts(r) ? T.won : T.late;
  const lines = r.revealed ? [] : [T.solved(clock(r.seconds))];
  if (Streak.counts(r) && s.current) lines.push(el('b', {className: 'count', textContent: num(s.current)}), `${T.kind[kind]}: ${T.days(s.current)}`);
  $('win').replaceChildren(el('p', {textContent: title}), el('div', {className: 'row'}, ...buttons.map(([t, f]) => el('button', {textContent: t, onclick: f}))));
  if (fresh) modal(title, lines, buttons, true);
}
function help(what) {
  $('menu').hidden = true; $('helpB').ariaExpanded = 'false';
  if (cur.rec.doneOn) return;
  keep();
  const all = [...cur.answer].map((a, i) => i).filter(i => cur.answer[i] !== '#'), word = cur.words[cur.word].cells;
  const [verb, scope] = what.split('-'), cells = scope === 'square' ? [cur.pos] : scope === 'word' ? word : all;
  if (verb === 'auto') { cur.rec.auto = !cur.rec.auto; if (cur.rec.auto) check(all); }
  if (verb === 'check') check(cells);
  if (verb === 'reveal') {
    for (const i of cells) if (!locked(i)) { put(i, cur.answer[i]); mark('wrong', i, false); mark('pen', i, false); mark('mod', i, false); mark('help', i, true); }
    if (scope === 'puzzle') cur.rec.revealed = true;
  }
  if (verb === 'clear') {
    cells.forEach(i => { put(i, ''); if (!letter(i)) { mark('wrong', i, false); mark('mod', i, false); } });
  }
  if (verb === 'reset') {
    Object.assign(cur.rec, {fill: '', rebus: {}, pen: [], sure: [], wrong: [], mod: [], help: [], auto: false, seconds: 0});
    cur.ticking = Date.now(); place({word: 0, pos: cur.words[0].cells[0]});
  }
  touch();
  if (verb !== 'reveal' || !won()) draw();
}
const MENU = ['auto', 'check-square', 'check-word', 'check-puzzle', 'reveal-square', 'reveal-word', 'reveal-puzzle', 'clear-puzzle', 'reset-puzzle'];
function menu() {
  $('menu').replaceChildren(...MENU.map(k => {
    const b = el('button', {textContent: T.menu[k], onclick: () => help(k)});
    b.setAttribute('role', 'menuitem');
    if (k === 'auto') b.classList.toggle('ticked', !!cur.rec.auto);
    if (cur.rec.auto && k.startsWith('check')) b.disabled = true;
    return b;
  }));
  $('menu').hidden = false; $('helpB').ariaExpanded = 'true';
}
// A short rising figure when a puzzle is solved.
function tune() {
  if (!settings.sound) return;
  try {
    const a = new AudioContext(), t0 = a.currentTime + .05;
    [392, 494, 587, 784, 587, 784].forEach((f, i) => {
      const o = a.createOscillator(), g = a.createGain(), t = t0 + i * .13;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + (i === 5 ? .9 : .3));
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 1);
    });
    setTimeout(() => a.close(), 2500);
  } catch { /* no sound here */ }
}
const buzz = () => { if (settings.haptic) try { navigator.vibrate?.(8); } catch { /* not allowed here */ } };

// ---- Dialogs
let after = null;
function modal(title, lines, buttons, x, then) {
  after = then || null;
  const box = el('div', {className: 'box'}, ...x ? [el('button', {className: 'x', textContent: '×', ariaLabel: T.shut, onclick: closeModal})] : [],
    el('h3', {id: 'modalT', textContent: title}), ...lines.map(l => typeof l === 'string' ? el('p', {textContent: l}) : l),
    el('div', {className: 'row'}, ...buttons.map(([t, f]) => el('button', {textContent: t, onclick: () => { closeModal(); f(); }}))));
  $('modal').replaceChildren(box);
  $('modal').hidden = false;
  box.querySelector('.row button')?.focus({preventScroll: true});
}
function closeModal() { if ($('modal').hidden) return; $('modal').hidden = true; const f = after; after = null; f?.(); }
const paused = () => $('game').classList.contains('paused');
function pause() {
  if (!cur || cur.rec.doneOn || paused()) return;
  keep(); lap(); cur.ticking = 0;
  $('game').classList.add('paused');
  tick();
  modal(T.paused, [], [[T.unpause, () => {}]], false, () => { $('game').classList.remove('paused'); if (cur) cur.ticking = Date.now(); });
}
// [heading, settings to tick] or [heading, a setting, its values]
const OPTIONS = [['within', ['skipFilled']], ['endOf', ['jumpBack', 'autoAdvance']],
  ...MOBILE ? [] : [['spacebar', 'space', ['clear', 'toggle']], ['arrows', 'arrow', ['stay', 'move']]],
  ['theme', 'theme', ['light', 'dark']], ['other', ['sound', ...MOBILE && navigator.vibrate ? ['haptic'] : [], 'timer']]];
function options() {
  const O = T.options, change = (k, v) => { settings[k] = v; ls.set('glossword.settings', settings); theme(); draw(); };
  const back = el('button', {id: 'prefsX', ariaLabel: T.back, onclick: () => { $('prefs').hidden = true; $('gearB').focus(); }}, icon(ICON.back));
  $('prefs').replaceChildren(el('div', {className: 'bar'}, back, el('h2', {textContent: T.settings})), el('div', {className: 'all'},
    ...OPTIONS.map(([head, keys, values]) => el('fieldset', {}, el('legend', {textContent: O[head]}),
      ...(values || keys).map(v => el('label', {}, el('span', {textContent: O[v]}), el('input', values ? {type: 'radio', name: keys, checked: settings[keys] === v, onchange: () => change(keys, v)}
        : {type: 'checkbox', checked: settings[v], onchange: e => change(v, e.target.checked)}))))),
    el('button', {className: 'restore', textContent: O.restore, onclick: () => { Object.assign(settings, DEFAULTS); ls.set('glossword.settings', settings); theme(); draw(); options(); }})));
  $('prefs').hidden = false;
  back.focus({preventScroll: true});
}

// The timer runs only while the puzzle is on screen, unsolved and not paused.
function lap() {
  if (!cur) return;
  if (cur.ticking && !cur.rec.doneOn) cur.rec.seconds = (cur.rec.seconds || 0) + (Date.now() - cur.ticking) / 1000;
  cur.ticking = document.hidden || paused() ? 0 : Date.now();
}
function tick() {
  if (!cur || $('game').hidden) return;
  const extra = cur.ticking && !cur.rec.doneOn ? (Date.now() - cur.ticking) / 1000 : 0;
  $('time').textContent = clock((cur.rec.seconds || 0) + extra);
}
setInterval(tick, 1000);

// ---- Views: "" is home, "mini" and "midi" are today's, "mini-2026-12-25" is an earlier day's.
function route() {
  if (cur) { leave(); closeModal(); cur = null; }
  today = Streak.today();
  const link = LINK.exec(location.hash.slice(1));
  // Out of the address bar, so that a screenshot or a shared address doesn't give it away.
  if (link) { history.replaceState(null, '', location.pathname + location.search); linkOpen(link[1]); }
  const h = location.hash.slice(1), ask = wanted(h);
  if (ask.to && ask.to !== lang) return choose(ask.to);
  if (ask.to && !ask.kind) history.replaceState(null, '', location.pathname + location.search);  // chosen, and no longer asked for
  const id = ask.kind ? idOf(ask.kind, ask.date || today) : '';
  const ok = puzzles.has(id) && puzzles.get(id).date <= today;
  $('home').hidden = ok; $('game').hidden = !ok;
  if (ok) open(id); else home();
  scrollTo(0, 0);
}
function leave() {
  if (!cur) return;
  keep();
  if (cur.rec.doneOn || !cur.rec.at) return;
  lap(); records[cur.id] = structuredClone(cur.rec); save(cur.id, true);
}
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leave(); pause(); return; }
  linkSync();
  if (Streak.today() !== today) { if (cur) today = Streak.today(); else route(); }
});
addEventListener('pagehide', leave);
addEventListener('online', () => linkSync());
setInterval(() => { if (!cur && puzzles.size && Streak.today() !== today) route(); }, 30000);

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (!$('modal').hidden) { // a dialog keeps the keyboard until it is closed
    if (k === 'Escape') closeModal();
    if (k === 'Tab') {
      const all = [...$('modal').querySelectorAll('button,input')], i = all.indexOf(document.activeElement);
      all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
      e.preventDefault();
    }
    return;
  }
  if (!cur) return;
  if (rebusOn()) {
    if (k === 'Enter' || k === 'Escape') { rebusDone(k === 'Enter', true); e.preventDefault(); }
    else if (document.activeElement === $('rebusI')) return;
    else if (k === 'Backspace') erase();
    else if (k.length === 1 && k !== ' ') type(k.toUpperCase());
    return;
  }
  if (!$('prefs').hidden) { if (k === 'Escape') $('prefsX').click(); return; }
  if (k === 'Escape' && !$('menu').hidden) { $('menu').hidden = true; $('helpB').ariaExpanded = 'false'; $('helpB').focus(); return; }
  // A focused button outside the grid keeps its own Enter, Space and Tab.
  if (document.activeElement?.closest?.('.bar,.menu,.win') && ['Enter', ' ', 'Tab'].includes(k)) return;
  if (k.length === 1 && /[\p{L}\p{N}]/u.test(k)) type(k.toUpperCase());
  else if (k === 'Backspace' || k === 'Delete') erase();
  else if (e.shiftKey && k.startsWith('Arrow')) hop(k === 'ArrowLeft' || k === 'ArrowUp');
  else if (k === 'ArrowLeft') step(0, -1);
  else if (k === 'ArrowRight') step(0, 1);
  else if (k === 'ArrowUp') step(-1, 0);
  else if (k === 'ArrowDown') step(1, 0);
  else if (k === ' ') {
    if (settings.space === 'toggle') turn();
    else if (!cur.rec.doneOn) {
      const cells = cur.words[cur.word].cells;
      put(cur.pos, ''); cur.pos = cells[cells.indexOf(cur.pos) + 1] ?? cur.pos; touch(); draw();
    }
  }
  else if (k === 'Escape') rebus();
  else if (k === 'Tab' || k === 'Enter') hop(e.shiftKey);
  else return;
  e.preventDefault();
});
addEventListener('pointerdown', e => { if (!$('menu').hidden && !e.target.closest('#menu,#helpB')) { $('menu').hidden = true; $('helpB').ariaExpanded = 'false'; } });

const tool = (id, name, label, f) => { $(id).append(SOLID[name] && (MOBILE || !ICON[name]) ? solid(SOLID[name]) : icon(ICON[name])); $(id).ariaLabel = label; $(id).onclick = f; };
tool('back', 'back', T.back, () => location.hash = '');
tool('viewB', 'view', T.view, () => listing($('view').hidden));
tool('helpB', 'help', T.help, () => $('menu').hidden ? menu() : ($('menu').hidden = true, $('helpB').ariaExpanded = 'false'));
tool('infoB', 'info', T.about, () => modal(`${T.kind[cur.p.kind]}, ${niceDate(cur.p.date, {weekday: 'long', month: 'long', day: 'numeric'})}`, [T.sub(T.langs[cur.p.lang] || cur.p.lang), T.rule], [[T.done, () => {}]], true));
tool('gearB', 'gear', T.settings, options);
tool('pencilB', 'pencil', T.pencil, pencil);
$('fab').append(solid(SOLID.grid)); $('fab').ariaLabel = T.grid; $('fab').onclick = () => listing(false);
$('rebusB').textContent = $('rebusL').textContent = T.rebus; $('rebusB').onclick = rebus;
$('rebusB').onmousedown = e => e.preventDefault();  // leaves the box focused, so that the click finishes it
$('rebusI').onfocus = () => $('game').classList.add('typing');
$('rebusI').onblur = keep;
addEventListener('pointerdown', e => { if (cur && rebusOn() && !e.target.closest('#rebusP,#kb,#rebusB,#modal')) keep(); });
$('clock').append(icon(ICON.pause)); $('clock').ariaLabel = T.pause; $('clock').onclick = pause;
for (const [id, label, back] of [['prev', T.prev, true], ['next', T.next, false]]) {
  $(id).append(svg('svg', {viewBox: '0 0 8 13', width: 8, height: 13, 'aria-hidden': 'true'}, svg('path', {d: 'M1.2 1.2l5 5.3-5 5.3', ...stroke, 'stroke-width': 2.4, 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter'}))); $(id).ariaLabel = label; $(id).onclick = () => hop(back);
}
$('clue').onclick = () => { if (MOBILE) turn(); };

// The keyboard: letters, Rebus (•••) and delete.
const ACTS = {erase, rebus};
$('kb').replaceChildren(...['QWERTYUIOP', 'ASDFGHJKL', ['<rebus', ...'ZXCVBNM', '<erase']].map(row => el('div', {}, ...[...row].map(k => {
    const act = k.length > 1 && k.slice(1), b = el('button', {tabIndex: -1, className: act ? 'act' : ''});
    const press = () => act ? ACTS[act]() : type(k);
    if (!act) b.textContent = k;
    else {
      b.dataset.do = act;
      b.ariaLabel = T[act];
      b.append(act === 'rebus' ? svg('svg', {viewBox: '0 0 22 6', width: 22, height: 6, 'aria-hidden': 'true'}, svg('path', {d: 'M3 0a3 3 0 1 0 0 6a3 3 0 1 0 0-6M11 0a3 3 0 1 0 0 6a3 3 0 1 0 0-6M19 0a3 3 0 1 0 0 6a3 3 0 1 0 0-6', fill: 'currentColor'}))
        : svg('svg', {viewBox: '0 0 24 19', width: 24, height: 19, 'aria-hidden': 'true'}, svg('path', {d: 'M8 0H22a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H8L0 9.5Z', fill: 'currentColor'}), svg('path', {d: 'M11 5.5l8 8M19 5.5l-8 8', stroke: 'var(--keybg)', 'stroke-width': 1.7})));
    }
    b.onpointerdown = e => { e.preventDefault(); buzz(); b.classList.add('down'); press(); };
    // Assistive technology clicks without a pointer.
    b.onclick = e => { if (e.detail === 0) press(); };
    return b;
  }))));
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => document.querySelectorAll('.kb .down').forEach(b => b.classList.remove('down')));

// Fonts come once the page is up: a stylesheet in the page's head would keep it blank until they answer.
document.head.append(el('link', {rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;700&family=Noto+Serif+TC:wght@400;700&family=Rubik:wght@400;500;700&family=Noto+Sans+Devanagari:wght@400;700&family=Noto+Sans+Javanese:wght@400;700&display=swap'}));

// The schedule: fresh if it comes in good time, else the copy kept from last time.
function start(list) {
  puzzles.clear();
  for (const p of list) puzzles.set(idOf(p.kind, p.date), p);
  days = [...new Set(list.map(p => p.date))].sort();
  $('today').replaceChildren();
  route();
  if (!connected) { connected = true; connect(); }
  // Ask the browser not to clear the streak away by itself when it runs short of space.
  if (Object.keys(records).length) navigator.storage?.persist?.().catch(() => {});
}
let connected = false;
function choose(to) {
  if (cur) { leave(); cur = null; }
  lang = to; ls.set('glossword.lang', to.tag); older = 28;
  return load();
}
async function load() {
  const mine = lang, file = mine.file || `puzzles-${mine.tag}.json`, keep = 'glossword.puzzles.' + mine.tag;
  puzzles.clear();
  $('home').hidden = false; $('game').hidden = true; $('name').textContent = T.name; $('sub').textContent = T.loading;
  for (const id of ['today', 'days']) $(id).replaceChildren();
  const kept = ls.get(keep), stop = new AbortController();
  const slow = setTimeout(() => stop.abort(), kept ? 4000 : 20000);
  let list = null;
  try {
    const r = await fetch(file, {signal: stop.signal});
    if (r.ok) { list = await r.json(); ls.set(keep, list); }
  } catch (e) { console.warn(e); }
  clearTimeout(slow);
  if (mine !== lang) return;  // another was chosen meanwhile
  list ||= kept;
  if (list) return start(list);
  $('sub').textContent = T.load;
  $('today').replaceChildren(el('button', {className: 'plain', textContent: T.retry, onclick: load}));
}
$('langs').append(...LANGS.map(l => el('option', {value: l.tag, lang: l.tag, textContent: l.own + (T.langs[l.tag] === l.own ? '' : ` \u2068(${T.langs[l.tag]})\u2069`)})));
$('langs').onchange = e => choose(LANGS.find(l => l.tag === e.target.value));
load();
}
