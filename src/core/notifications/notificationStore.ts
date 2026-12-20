import { create } from 'zustand';

/**
 * In-app notifications: short messages shown in the corner for a few seconds.
 * App-agnostic and in-app only. This never uses the browser's Notification API.
 */
export const MAX_SHOWN = 3;
export const MAX_MESSAGE = 120;
export const MAX_DETAIL = 240;
export const NOTICE_MS = 5000;

export interface Notice { id: number; message: string; detail?: string }

interface NotificationStore {
  notices: Notice[];
  nextId: number;
  notify: (notice: { message: string; detail?: string }) => number | null;
  dismiss: (id: number) => void;
  /** Stops the auto-dismiss timer while the pointer or focus is on a notice. */
  pause: (id: number) => void;
  /** Starts the timer again, from the full time. */
  resume: (id: number) => void;
  clear: () => void;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]+/g;

/** Plain one-line text, capped. Non-strings become ''. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const flat = value.replace(CONTROL, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

const timers = new Map<number, ReturnType<typeof setTimeout>>();
const stopTimer = (id: number) => {
  clearTimeout(timers.get(id));
  timers.delete(id);
};

export const useNotificationStore = create<NotificationStore>()((set, get) => {
  const startTimer = (id: number) => {
    stopTimer(id);
    timers.set(id, setTimeout(() => get().dismiss(id), NOTICE_MS));
  };
  return {
    notices: [],
    nextId: 1,
    notify({ message, detail }) {
      const text = cleanText(message, MAX_MESSAGE);
      if (!text) return null;
      const more = cleanText(detail, MAX_DETAIL);
      const id = get().nextId;
      const notices = [...get().notices, { id, message: text, ...(more ? { detail: more } : {}) }];
      const dropped = notices.slice(0, Math.max(0, notices.length - MAX_SHOWN));
      dropped.forEach((n) => stopTimer(n.id));
      set({ notices: notices.slice(-MAX_SHOWN), nextId: id + 1 });
      startTimer(id);
      return id;
    },
    dismiss(id) {
      stopTimer(id);
      set((s) => ({ notices: s.notices.filter((n) => n.id !== id) }));
    },
    pause: (id) => stopTimer(id),
    resume(id) {
      if (get().notices.some((n) => n.id === id)) startTimer(id);
    },
    clear() {
      for (const id of [...timers.keys()]) stopTimer(id);
      set({ notices: [] });
    },
  };
});

/** Shows a short in-app notification, for example notify({ message: 'Backup saved.' }). */
export const notify = (notice: { message: string; detail?: string }) => useNotificationStore.getState().notify(notice);
