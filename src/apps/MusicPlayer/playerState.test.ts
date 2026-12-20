import { clamp, formatTime, knownDuration, playerState } from './playerState';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('playerState', () => {
  it('keeps a valid file id', () => expect(playerState({ fileId: ID })).toEqual({ fileId: ID }));
  it.each([undefined, 7, 'nope', { id: ID }, [ID]])('rejects %j', (fileId) => expect(playerState({ fileId })).toEqual({ fileId: null }));
});

describe('formatTime', () => {
  it.each([
    [0, '0:00'],
    [0.99, '0:00'],
    [1, '0:01'],
    [59.999, '0:59'],
    [60, '1:00'],
    [75.9, '1:15'],
    [600, '10:00'],
    [3600 + 5, '60:05'],
  ])('%d -> %s', (s, out) => expect(formatTime(s)).toBe(out));
  it.each([NaN, Infinity, -Infinity, -1, -0.5])('%d -> 0:00', (s) => expect(formatTime(s)).toBe('0:00'));
});

describe('knownDuration', () => {
  it.each([
    [12.5, 12.5],
    [0, 0],
    [NaN, 0],
    [Infinity, 0],
    [-3, 0],
  ])('%d -> %d', (d, out) => expect(knownDuration(d)).toBe(out));
});

describe('clamp', () => {
  it('keeps values in range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(NaN, 0, 10)).toBe(0);
    expect(clamp(Infinity, 0, 10)).toBe(0);
  });
});
