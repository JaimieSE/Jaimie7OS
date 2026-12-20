import { useEffect, useReducer, useRef } from 'react';
import type { AppContext } from '../../core/applications/types';
import { selectActiveWindow, useWindowStore } from '../../core/windows/windowStore';
import { useAlertStore } from '../../shell/Dialogs/alertStore';
import { INITIAL, keyFromKeyboard, press, type CalcKey } from './calculator';
import './calculator.css';

/** The keypad, row by row: [key, label shown, accessible name]. */
const KEYPAD: [CalcKey, string, string][] = [
  ['C', 'C', 'clear'], ['±', '±', 'plus or minus'], ['%', '%', 'percent'], ['/', '÷', 'divide'],
  ['7', '7', '7'], ['8', '8', '8'], ['9', '9', '9'], ['*', '×', 'times'],
  ['4', '4', '4'], ['5', '5', '5'], ['6', '6', '6'], ['-', '−', 'minus'],
  ['1', '1', '1'], ['2', '2', '2'], ['3', '3', '3'], ['+', '+', 'plus'],
  ['0', '0', '0'], ['.', '.', 'decimal point'], ['=', '=', 'equals'],
];

const isEditable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || el.closest('input, textarea, select, [role="menu"]') !== null);

export function Calculator({ windowId }: AppContext) {
  const [state, dispatch] = useReducer(press, INITIAL);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => ref.current?.focus(), []);

  // Typing works whenever this window is the active one, unless focus is in a text field or a menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || useAlertStore.getState().alert) return;
      if (selectActiveWindow(useWindowStore.getState())?.id !== windowId || isEditable(e.target)) return;
      // Enter on a focused button presses that button, as usual.
      if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) return;
      const key = keyFromKeyboard(e.key);
      if (!key) return;
      e.preventDefault();
      dispatch(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [windowId]);

  return (
    <div ref={ref} className="s7-calc" tabIndex={-1}>
      <output className="s7-calc__display" aria-live="polite" aria-label="Display">
        {state.display}
      </output>
      <div className="s7-calc__keys">
        {KEYPAD.map(([key, label, name]) => (
          <button
            key={key}
            type="button"
            className={`s7-calc__key${key === '0' ? ' s7-calc__key--wide' : ''}`}
            aria-label={name}
            onClick={() => dispatch(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
