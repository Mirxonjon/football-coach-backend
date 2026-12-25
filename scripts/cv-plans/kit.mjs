// Shared helpers for the session-plan files in this folder.
export const T = (uz, ru) => ({ uz, ru });
export const P = (id, t, l, ...p) => ({ id, t, ...(l ? { l } : {}), p });
export const q = (o) => ({ ...o, quiet: true });
/** the still drawing shows only the first moves (the animation shows all): keeps the arrows readable */
export const cut = (n, o) => ({ ...o, drawTo: n });
/** a second ball that only starts later would lie on the still drawing from the first step: the first ball comes back for that attack instead */
const oneBall = (balls) => {
  const [a, b] = balls;
  if (balls.length !== 2 || b[0] !== 0) return balls;
  const from = b.findIndex((x) => x !== 0), last = a.findLast((x) => x !== 0);
  return [[...Array.from({ length: from }, (_, i) => a[i] || last), ...b.slice(from)]];
};
/** steps = positions; notes = one [uz, ru] per movement, shown as the whole text of the step; book = steps in the still drawing */
export const scene = (speed, field, players, balls, notes, book) => ({
  steps: notes.length + 1, speed, field, players, balls: oneBall(balls), ...(book ? { book } : {}),
  notes: Object.fromEntries(notes.map((n, i) => [i, n])), noteOnly: notes.map((_, i) => i),
});
export const lines = (...l) => l.join('\n');
export const plan = (id, ages, group, title, focus, d) => ({ id, ages, group, title, focus, phases: { warm: d.slice(0, 1), main: d.slice(1), cool: [] }, source: '' });
