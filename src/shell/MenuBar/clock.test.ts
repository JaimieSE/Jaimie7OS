import { formatClock } from './clock';

const at = (h: number, m: number, s: number) => new Date(2026, 11, 20, h, m, s);

describe('formatClock', () => {
  it.each([
    [0, 5, 9, '12:05 AM', '00:05'],
    [9, 7, 0, '9:07 AM', '09:07'],
    [12, 0, 0, '12:00 PM', '12:00'],
    [15, 7, 9, '3:07 PM', '15:07'],
    [23, 59, 59, '11:59 PM', '23:59'],
  ])('%i:%i:%i', (h, m, s, twelve, twentyFour) => {
    expect(formatClock(at(h, m, s), '12h', false)).toBe(twelve);
    expect(formatClock(at(h, m, s), '24h', false)).toBe(twentyFour);
  });

  it('adds seconds when asked', () => {
    expect(formatClock(at(15, 7, 9), '12h', true)).toBe('3:07:09 PM');
    expect(formatClock(at(0, 0, 0), '24h', true)).toBe('00:00:00');
  });
});
