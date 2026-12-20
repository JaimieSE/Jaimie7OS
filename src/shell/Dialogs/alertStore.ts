import { create } from 'zustand';
import { FsError } from '../../core/filesystem/tree';
import { beep } from '../../core/sound';

export interface AlertButton { label: string; action?: () => void; isDefault?: boolean }
export interface Alert { message: string; detail?: string; buttons: AlertButton[] }

interface AlertStore {
  alert: Alert | null;
  show: (alert: Alert) => void;
  dismiss: () => void;
}

/** One modal alert at a time, as in System 7. Showing one plays the alert sound. */
export const useAlertStore = create<AlertStore>()((set) => ({
  alert: null,
  show(alert) {
    beep();
    set({ alert });
  },
  dismiss: () => set({ alert: null }),
}));

export const showAlert = (alert: Alert) => useAlertStore.getState().show(alert);

/** Runs an action and shows any failure as an alert. FsError messages are written for the user; other errors get a generic line. */
export async function attempt<T>(action: () => Promise<T>): Promise<T | undefined> {
  try {
    return await action();
  } catch (err) {
    console.warn('SEVEN OS:', err);
    showAlert({ message: err instanceof FsError ? err.message : 'Something went wrong, so nothing was changed.', buttons: [{ label: 'OK', isDefault: true }] });
    return undefined;
  }
}
