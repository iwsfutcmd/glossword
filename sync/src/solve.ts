/** What a saved puzzle may hold (daily/app.js writes it). Anything else is refused, not stored. */
import type { Solve } from "../../daily/streak.js";

const DAY = /^\d{4}-\d\d-\d\d$/;
const SQUARES = 625;
const square = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= 0 && (x as number) < SQUARES;
const count = (x: unknown): boolean => typeof x === "number" && Number.isFinite(x) && x >= 0;
const squares = (x: unknown): boolean => Array.isArray(x) && x.length <= SQUARES && x.every(square);
const flag = (x: unknown): boolean => typeof x === "boolean";
const plain = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

const FIELDS: Record<string, (x: unknown) => boolean> = {
  kind: (x) => typeof x === "string" && /^[a-z]{1,20}$/.test(x),
  date: (x) => typeof x === "string" && DAY.test(x),
  lang: (x) => typeof x === "string" && /^[a-z]{2,3}$/.test(x),
  doneOn: (x) => typeof x === "string" && DAY.test(x),
  fill: (x) => typeof x === "string" && x.length <= SQUARES,
  rebus: (x) => plain(x) && Object.entries(x).every(([k, v]) => square(Number(k)) && typeof v === "string" && v.length <= 40),
  at: count, seconds: count, revealed: flag, auto: flag,
  help: squares, pen: squares, sure: squares, wrong: squares, mod: squares,
};
const NEEDED = ["kind", "date", "at"];

export const solves = (x: unknown): Record<string, Solve> | null => {
  if (!plain(x)) return null;
  const entries = Object.entries(x);
  const good = entries.every(([id, s]) =>
    plain(s) && id === `${s["lang"] ? `${s["lang"]}-` : ""}${s["kind"]}-${s["date"]}` && NEEDED.every((k) => k in s) &&
    Object.entries(s).every(([k, v]) => Object.hasOwn(FIELDS, k) && FIELDS[k]!(v)));
  return good ? (x as Record<string, Solve>) : null;
};
