import { useSettingsStore } from './settings/settingsStore';

let ctx: AudioContext | undefined;

/** A short square-wave alert beep, generated locally. Respects the sound setting. */
export function beep() {
  if (!useSettingsStore.getState().settings.soundEnabled || typeof AudioContext === 'undefined') return;
  ctx ??= new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = 880;
  gain.gain.value = 0.05;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.12);
}
