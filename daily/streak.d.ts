// Types for the sync service (../sync), which merges solves by the same rules as the page.
export type Solve = { kind: string; date: string; lang?: string; at: number; doneOn?: string; revealed?: boolean; [field: string]: unknown };
declare const Streak: { merge(a: Solve | undefined, b: Solve | undefined): Solve };
export default Streak;
