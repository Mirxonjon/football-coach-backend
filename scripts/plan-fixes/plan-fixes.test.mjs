// node --test scripts/plan-fixes/plan-fixes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRILLS, verdict } from '../fix-plans.mjs';
import { NEW_PLANS, PLAN_FIXES } from './plans.mjs';

test('a plan is corrected once, and one the admin changed is left alone', () => {
  const fix = PLAN_FIXES.r69p8;
  const old = { title: { uz: 'a', ru: 'b' }, focus: { uz: 'c', ru: 'd' }, phases: fix.from };
  assert.equal(verdict(fix, old), 'fix');
  assert.equal(verdict(fix, { ...old, phases: fix.to, title: fix.title, focus: fix.focus }), 'done');
  assert.equal(verdict(fix, { ...old, phases: { ...fix.from, main: ['r69-57'] } }), 'edited');
});
test('FIFA sessions use only drills added here, each once', () => {
  const have = new Set(DRILLS.map((d) => d.id));
  assert.equal(have.size, DRILLS.length);
  for (const p of NEW_PLANS) for (const d of Object.values(p.phases).flat()) assert.ok(have.has(d), d);
});
