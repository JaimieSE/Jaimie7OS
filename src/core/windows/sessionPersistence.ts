import { registry } from '../applications/registry';
import { readValue, writeValue } from '../persistence/db';
import { parseSession, serializeSession } from './session';
import { useWindowStore } from './windowStore';

/** The kv key for the open windows. */
export const SESSION_KEY = 'windowSession';
/** Window changes are saved this long after the last one. */
export const SAVE_DELAY = 400;

const isKnownApp = (id: string) => registry.get(id) !== undefined;

let started: Promise<void> | null = null;
let stop: (() => void) | null = null;

/**
 * Reopens the windows saved on the last visit, then keeps saving them as they change
 * (debounced, and at once when the page is hidden or left). Saving starts only after the
 * saved windows are back, so the empty start-up desktop never overwrites them. If storage
 * can't be read, nothing is saved this visit; if a write fails, SEVEN OS carries on.
 * Runs once per page load and never throws.
 */
export function restoreSession(): Promise<void> {
  started ??= restore();
  return started;
}

async function restore() {
  let saved: unknown;
  try {
    saved = await readValue(SESSION_KEY);
  } catch (err) {
    console.warn('SEVEN OS: open windows could not be read.', err);
    return;
  }
  try {
    const session = parseSession(saved, isKnownApp);
    if (session) useWindowStore.getState().restore(session);
  } catch (err) {
    console.warn('SEVEN OS: open windows could not be reopened.', err);
  }
  startSaving(typeof saved === 'string' ? saved : null);
}

function startSaving(initial: string | null) {
  let last = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;

  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    const { windows, currentDesktop } = useWindowStore.getState();
    const json = serializeSession({ windows, currentDesktop });
    if (json === last) return;
    last = json;
    writeValue(SESSION_KEY, json).catch((err: unknown) => {
      last = null;
      if (!warned) console.warn('SEVEN OS: open windows could not be saved.', err);
      warned = true;
    });
  };
  const flushIfPending = () => {
    if (timer !== undefined) save();
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') flushIfPending();
  };

  const unsubscribe = useWindowStore.subscribe((s, prev) => {
    if (s.windows === prev.windows && s.currentDesktop === prev.currentDesktop) return;
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY);
  });
  window.addEventListener('pagehide', flushIfPending);
  document.addEventListener('visibilitychange', onHidden);

  stop = () => {
    unsubscribe();
    clearTimeout(timer);
    window.removeEventListener('pagehide', flushIfPending);
    document.removeEventListener('visibilitychange', onHidden);
  };
}

/** For tests: stops saving and lets restoreSession run again. */
export function stopSessionSaving() {
  stop?.();
  stop = null;
  started = null;
}
