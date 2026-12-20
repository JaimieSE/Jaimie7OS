import { ERROR, formatNumber, INITIAL, isCalcKey, keyFromKeyboard, MAX_DIGITS, press, type CalcState } from './calculator';

/** Presses each key in turn. Keys are separated by spaces; 'Backspace' counts as one key. */
const run = (keys: string, from: CalcState = INITIAL) => keys.split(' ').filter(Boolean).reduce<CalcState>(press, from);
const display = (keys: string) => run(keys).display;

describe('press', () => {
  it('starts at 0', () => {
    expect(INITIAL.display).toBe('0');
  });

  it('does the four operations', () => {
    expect(display('1 2 + 3 0 =')).toBe('42');
    expect(display('5 - 8 =')).toBe('-3');
    expect(display('6 * 7 =')).toBe('42');
    expect(display('1 / 4 =')).toBe('0.25');
  });

  it('chains operations left to right and shows each running total', () => {
    expect(display('2 + 3 *')).toBe('5');
    expect(display('2 + 3 * 4 =')).toBe('20');
  });

  it('replaces the operation when two are pressed in a row', () => {
    expect(display('9 + - 4 =')).toBe('5');
  });

  it('repeats the last operation on repeated =', () => {
    expect(display('2 + 3 = =')).toBe('8');
    expect(display('2 + 3 = = =')).toBe('11');
    expect(display('1 0 - 2 = =')).toBe('6');
    // "5 + =" uses the first operand twice, as on a desk calculator.
    expect(display('5 + =')).toBe('10');
    expect(display('5 + = =')).toBe('15');
  });

  it('starts a new calculation when a digit follows =', () => {
    expect(display('2 + 3 = 7')).toBe('7');
    expect(display('2 + 3 = 7 =')).toBe('7');
    expect(display('2 + 3 = * 2 =')).toBe('10');
  });

  it('handles decimal points', () => {
    expect(display('.')).toBe('0.');
    expect(display('. 5')).toBe('0.5');
    expect(display('1 . . 5')).toBe('1.5');
    expect(display('1 . 5 . 2')).toBe('1.52');
    expect(display('0 . 1 + 0 . 2 =')).toBe('0.3');
    expect(display('3 .  =')).toBe('3');
    expect(display('2 + . =')).toBe('2');
  });

  it('ignores leading zeros', () => {
    expect(display('0 0 0')).toBe('0');
    expect(display('0 0 7')).toBe('7');
    expect(display('0 . 0 0 7')).toBe('0.007');
  });

  it('shows Error on division by zero and recovers', () => {
    expect(display('8 / 0 =')).toBe(ERROR);
    expect(display('0 / 0 =')).toBe(ERROR);
    expect(display('8 / 0 + 1 =')).toBe('1');
    expect(display('8 / 0 = 4')).toBe('4');
    expect(display('8 / 0 = C')).toBe('0');
    expect(display('8 / 0 = Backspace')).toBe('0');
    expect(display('8 / 0 = ± %')).toBe(ERROR);
    expect(display('8 / 0 = 4 + 1 =')).toBe('5');
    // Dividing by zero mid-chain also errors.
    expect(display('8 / 0 +')).toBe(ERROR);
  });

  it('rounds long results to 12 significant digits', () => {
    expect(display('2 / 3 =')).toBe('0.666666666667');
    expect(display('1 / 3 =')).toBe('0.333333333333');
    expect(display('1 0 / 3 =')).toBe('3.33333333333');
  });

  it('uses exponent notation for very large and very small results', () => {
    expect(display('9 9 9 9 9 9 9 9 9 9 9 9 + 1 =')).toBe('1e+12');
    expect(display('1 2 3 4 5 6 7 8 9 0 1 2 * 1 0 0 0 =')).toBe('1.23456789012e+14');
    expect(display('1 / 1 0 0 0 0 0 0 0 0 0 0 =')).toBe('1e-10');
    // Squaring a 12-digit number again and again overflows to Error rather than Infinity.
    expect(display(`9 9 9 9 9 9 9 9 9 9 9 9 * ${'= '.repeat(30)}`)).toBe(ERROR);
  });

  it(`refuses more than ${MAX_DIGITS} digits`, () => {
    expect(display('1 2 3 4 5 6 7 8 9 0 1 2 3 4')).toBe('123456789012');
    expect(display('1 2 3 4 5 6 7 8 9 0 1 2 .')).toBe('123456789012');
    expect(display('0 . 1 2 3 4 5 6 7 8 9 0 1 2')).toBe('0.12345678901');
  });

  it('changes sign', () => {
    expect(display('5 ±')).toBe('-5');
    expect(display('5 ± ±')).toBe('5');
    expect(display('±')).toBe('0');
    expect(display('5 ± + 2 =')).toBe('-3');
    expect(display('0 . ± 5')).toBe('-0.5');
    expect(display('2 + 3 = ±')).toBe('-5');
  });

  it('works out percentages', () => {
    expect(display('5 0 %')).toBe('0.5');
    expect(display('5 0 + 1 0 % =')).toBe('55');
    expect(display('2 0 0 - 5 % =')).toBe('190');
    expect(display('2 0 0 * 5 % =')).toBe('10');
  });

  it('deletes the last digit with Backspace, but not from a result', () => {
    expect(display('1 2 3 Backspace')).toBe('12');
    expect(display('7 Backspace')).toBe('0');
    expect(display('7 ± Backspace')).toBe('0');
    expect(display('1 . Backspace 5')).toBe('15');
    expect(display('2 + 3 = Backspace')).toBe('5');
    expect(display('Backspace Backspace')).toBe('0');
  });

  it('clears everything with C', () => {
    expect(run('2 + 3 C')).toEqual(INITIAL);
    expect(display('2 + 3 C 4 =')).toBe('4');
  });

  it('ignores malformed keys', () => {
    const state = run('1 2 +');
    for (const bad of [undefined, null, 12, '', '12', '**', 'eval', '1+1', 'c', {}, [], NaN, 'constructor', '__proto__', 'toString']) {
      expect(press(state, bad)).toBe(state);
    }
  });
});

describe('formatNumber', () => {
  it('formats boundary values', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(-0)).toBe('0');
    expect(formatNumber(999999999999)).toBe('999999999999');
    expect(formatNumber(1e12)).toBe('1e+12');
    expect(formatNumber(-1e12)).toBe('-1e+12');
    expect(formatNumber(1e-9)).toBe('1e-9');
    expect(formatNumber(1.5e-10)).toBe('1.5e-10');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(Number.MAX_VALUE)).toBe('1.79769313486e+308');
    expect(formatNumber(Number.MIN_VALUE)).toBe('5e-324');
  });

  it('turns non-finite numbers into Error', () => {
    expect(formatNumber(Infinity)).toBe(ERROR);
    expect(formatNumber(-Infinity)).toBe(ERROR);
    expect(formatNumber(NaN)).toBe(ERROR);
  });
});

describe('keyFromKeyboard', () => {
  it('maps keyboard keys to calculator keys', () => {
    expect(keyFromKeyboard('7')).toBe('7');
    expect(keyFromKeyboard('+')).toBe('+');
    expect(keyFromKeyboard('*')).toBe('*');
    expect(keyFromKeyboard('/')).toBe('/');
    expect(keyFromKeyboard('Enter')).toBe('=');
    expect(keyFromKeyboard('=')).toBe('=');
    expect(keyFromKeyboard('Escape')).toBe('C');
    expect(keyFromKeyboard('c')).toBe('C');
    expect(keyFromKeyboard('Backspace')).toBe('Backspace');
    expect(keyFromKeyboard(',')).toBe('.');
  });

  it('ignores other keys', () => {
    for (const k of ['a', 'Tab', ' ', 'F1', '77', '', 'ArrowUp', 'Shift']) expect(keyFromKeyboard(k)).toBeNull();
  });

  it('only produces keys the reducer accepts', () => {
    for (const k of ['0', '9', '.', ',', '+', '-', '*', 'x', '/', '%', 'Enter', '=', 'Escape', 'c', 'Backspace', 'Delete']) {
      expect(isCalcKey(keyFromKeyboard(k))).toBe(true);
    }
  });
});
