import { create } from 'zustand';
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
