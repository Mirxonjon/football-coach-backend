import { ageRange, dueReminder, planBand } from './reminder';

const at = (s: string) => new Date(s + '+05:00');
const trial = { startDate: at('2027-01-05T21:00'), endDate: at('2027-01-12T21:00') }; // Tuesday evening
const sent = (kind: string, when: string) => ({ kind, createdAt: at(when) });

describe('what the bot writes and when', () => {
  const due = (now: string, x = {}) => dueReminder({ trial, paid: true, sent: [], ...x }, at(now));

  it('trial: a session on the second day, a warning the day before the end, then that it is over', () => {
    expect(due('2027-01-05T22:00')).toBeNull();
    expect(due('2027-01-06T10:00')).toBe('day2');
    expect(due('2027-01-07T10:00', { sent: [sent('day2', '2027-01-06T10:00')] })).toBeNull();
    expect(due('2027-01-11T10:00')).toBe('trial1'); // a Monday, but still the trial: no weekly drill
    expect(due('2027-01-12T10:00')).toBeNull();
    expect(due('2027-01-13T10:00', { paid: false })).toBe('trial0');
    expect(due('2027-01-13T10:00')).toBeNull(); // has bought a subscription
    expect(due('2027-01-16T10:00', { paid: false })).toBeNull(); // too late to say
  });
  it('after the trial, or without one: every Monday, once', () => {
    const old = { trial: null, paid: false };
    expect(due('2027-01-17T10:00', old)).toBeNull();
    const w = due('2027-01-18T10:00', old);
    expect(w).toMatch(/^w\d+$/);
    expect(due('2027-01-18T11:00', { ...old, sent: [sent(w!, '2027-01-18T10:00')] })).toBeNull();
    expect(due('2027-01-25T10:00', { ...old, sent: [sent(w!, '2027-01-18T10:00')] })).not.toBe(w);
  });
  it('never two messages on one day', () => {
    expect(due('2027-01-18T11:00', { trial: { startDate: at('2027-01-10T09:00'), endDate: at('2027-01-17T09:00') }, paid: false, sent: [sent('trial0', '2027-01-18T10:00')] })).toBeNull();
  });
});

it('the age band of a ready session comes from what the coach wrote', () => {
  const bands = ['5–6', '7–8', '9–10', '11–12', '13–14', '15–17', 'Pro'];
  const band = (a: unknown) => planBand(a, bands);
  expect([band('U9–U10'), band('U8–U12'), band('U15+'), band('Pro'), band('U4'), band('U5–U6'), band('U20')]).toEqual(['9–10', '9–10', '15–17', 'Pro', '5–6', '5–6', 'Pro']);
  expect([band(undefined), band('bolalar'), band('2015'), ageRange('')]).toEqual([undefined, undefined, undefined, null]);
});
