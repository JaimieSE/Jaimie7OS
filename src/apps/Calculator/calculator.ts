/**
 * Calculator logic as a pure reducer over key presses. No eval: every operation is done here by hand.
 */
export type Op = '+' | '-' | '*' | '/';
export type CalcKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | Op | '=' | 'C' | '±' | '%' | 'Backspace';

export interface CalcState {
  /** What the display shows: a number as typed or formatted, or 'Error'. */
  display: string;
  /** The left-hand operand, while an operation is pending. */
  acc: number | null;
  op: Op | null;
  /** The next digit starts a new number instead of extending the display. */
  fresh: boolean;
  /** A right-hand operand has been entered since the operation was chosen. */
  typed: boolean;
  /** The last operation and operand, so pressing = again repeats it. */
  repeat: { op: Op; operand: number } | null;
}

export const ERROR = 'Error';
/** Most digits that can be typed into one number. */
export const MAX_DIGITS = 12;
const PRECISION = 12;

export const INITIAL: CalcState = { display: '0', acc: null, op: null, fresh: true, typed: false, repeat: null };

const KEYS: readonly string[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '+', '-', '*', '/', '=', 'C', '±', '%', 'Backspace'];
export const isCalcKey = (key: unknown): key is CalcKey => typeof key === 'string' && KEYS.includes(key);
const isOp = (key: string): key is Op => key === '+' || key === '-' || key === '*' || key === '/';

/** Rounds to 12 significant digits; very large or small numbers use exponent notation. Non-finite numbers are 'Error'. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return ERROR;
  const rounded = Number(n.toPrecision(PRECISION));
  if (rounded === 0) return '0';
  const abs = Math.abs(rounded);
  if (abs >= 1e12 || abs < 1e-9) return rounded.toExponential();
  return String(rounded);
}

export function apply(a: number, op: Op, b: number): number {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? NaN : a / b;
  }
}

const value = (s: CalcState) => (s.display === ERROR ? 0 : Number(s.display));
const digitCount = (display: string) => display.replace(/[-.]/g, '').length;

/** Shows a result; anything that is not a finite number becomes the Error state. */
function result(n: number, rest: Partial<CalcState> = {}): CalcState {
  const display = formatNumber(n);
  if (display === ERROR) return { ...INITIAL, display: ERROR };
  return { ...INITIAL, ...rest, display, fresh: true };
}

/** The calculator after one key press. Unknown keys leave it unchanged. */
export function press(state: CalcState, key: unknown): CalcState {
  if (!isCalcKey(key)) return state;
  if (key === 'C') return INITIAL;

  const error = state.display === ERROR;
  if (error) {
    // After an error only a new number (or C, above) does anything.
    if (key === 'Backspace') return INITIAL;
    if (key !== '.' && !/^\d$/.test(key)) return state;
    state = INITIAL;
  }

  if (/^\d$/.test(key)) {
    const base = state.op === null && state.fresh ? { ...state, repeat: null } : state;
    if (state.fresh) return { ...base, display: key, fresh: false, typed: true };
    if (state.display === '0') return { ...state, display: key, typed: true };
    if (state.display === '-0') return { ...state, display: `-${key}`, typed: true };
    if (digitCount(state.display) >= MAX_DIGITS) return state;
    return { ...state, display: state.display + key, typed: true };
  }

  if (key === '.') {
    if (state.fresh) return { ...state, display: '0.', fresh: false, typed: true, repeat: state.op === null ? null : state.repeat };
    if (state.display.includes('.') || digitCount(state.display) >= MAX_DIGITS) return state;
    return { ...state, display: `${state.display}.`, typed: true };
  }

  if (isOp(key)) {
    if (state.op !== null && state.acc !== null && state.typed) {
      const r = result(apply(state.acc, state.op, value(state)));
      if (r.display === ERROR) return r;
      return { ...r, acc: Number(r.display), op: key };
    }
    return { ...state, acc: state.op !== null && state.acc !== null ? state.acc : value(state), op: key, fresh: true, typed: false, repeat: null };
  }

  if (key === '=') {
    if (state.op !== null && state.acc !== null) {
      const operand = state.typed ? value(state) : state.acc;
      return result(apply(state.acc, state.op, operand), { repeat: { op: state.op, operand } });
    }
    if (state.repeat) return result(apply(value(state), state.repeat.op, state.repeat.operand), { repeat: state.repeat });
    return { ...result(value(state)), repeat: null };
  }

  if (key === '±') {
    if (Number(state.display) === 0 && !state.display.includes('.')) return state;
    const display = state.display.startsWith('-') ? state.display.slice(1) : `-${state.display}`;
    return { ...state, display, typed: true };
  }

  if (key === '%') {
    const current = value(state);
    // As on a desk calculator: "50 + 10 %" adds 10% of 50.
    const n = state.acc !== null && (state.op === '+' || state.op === '-') ? (state.acc * current) / 100 : current / 100;
    const r = result(n);
    if (r.display === ERROR) return r;
    return { ...state, display: r.display, fresh: true, typed: true };
  }

  // Backspace: only a number being typed can be edited.
  if (state.fresh) return state;
  const display = state.display.slice(0, -1);
  return { ...state, display: display === '' || display === '-' ? '0' : display };
}

/** The key a keyboard key stands for, if any. */
export function keyFromKeyboard(key: string): CalcKey | null {
  if (/^\d$/.test(key)) return key as CalcKey;
  switch (key) {
    case '+': case '-': case '*': case '/': case '.': case '%': return key;
    case ',': return '.';
    case 'x': case 'X': return '*';
    case 'Enter': case '=': return '=';
    case 'Escape': case 'c': case 'C': return 'C';
    case 'Backspace': case 'Delete': return 'Backspace';
    default: return null;
  }
}
