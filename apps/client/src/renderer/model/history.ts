export type History<T> = { past: T[]; future: T[] };
export const emptyHistory = <T>(): History<T> => ({ past: [], future: [] });
export const record = <T>(h: History<T>, before: T, limit = 100): History<T> => ({
  past: [...h.past, before].slice(-limit),
  future: [],
});
export function undo<T>(h: History<T>, now: T) {
  if (!h.past.length) return null;
  return { h: { past: h.past.slice(0, -1), future: [...h.future, now] }, value: h.past[h.past.length - 1] };
}
export function redo<T>(h: History<T>, now: T) {
  if (!h.future.length) return null;
  return { h: { past: [...h.past, now], future: h.future.slice(0, -1) }, value: h.future[h.future.length - 1] };
}
