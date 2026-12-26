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
/** a drill from these files as a Drill row (without its place in the list and its ages) */
export const drillData = (d) => {
  const bullets = (l) => d.points.map((x) => `• ${x[l]}`).join('\n');
  return {
    titleUz: d.name.uz, titleRu: d.name.ru, descriptionUz: d.desc.uz, descriptionRu: d.desc.ru,
    tipsUz: bullets('uz'), tipsRu: bullets('ru'), mediaType: 'ANIMATION',
    animation: { format: 'pf', width: 200, height: 110, dia: d.dia, source: d.source ?? null, scene: d.scene },
    durationMin: d.min, players: d.players, category: d.cat, ageLabel: d.age, equipmentUz: d.equip.uz, equipmentRu: d.equip.ru,
    diagram: d.dia, points: d.points, benefit: d.benefit, bookKey: d.source ?? null,
  };
};
/** ids of the age categories a label such as "U9–U10" or "U15+" covers */
export const agesOf = (cats, label) => {
  const [lo, hi = label.includes('+') ? 99 : lo] = label.match(/\d+/g).map(Number);
  return cats.filter((c) => c.minAge <= hi && c.maxAge >= lo).map((c) => ({ id: c.id }));
};
