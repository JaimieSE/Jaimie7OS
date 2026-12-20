import { useEffect, useState } from 'react';
import { formatSize } from '../../core/filesystem/content';
import { useStorageStore, type Persistence } from '../../core/persistence/storageStore';
import { THEME_IDS, THEME_LABELS } from '../../core/settings/settings';
import { useSettingsStore } from '../../core/settings/settingsStore';
import { beep } from '../../core/sound';
import { Button, Checkbox, Radio } from '../../components/ui/controls';
import { PATTERN_IDS, PATTERN_LABELS, patternCss } from '../../themes/system7-classic/patterns';

const KEEP_TEXT: Record<Persistence, string> = {
  unknown: 'Checking whether this browser keeps your files…',
  persisted: 'Your files are kept until you delete them.',
  'not-persisted': 'The browser may clear your files if the disk gets full. Back up often.',
  unsupported: "This browser can't promise to keep your files. Back up often.",
};

export function ControlPanels() {
  const { settings, storage, update } = useSettingsStore();
  const { persistence, usage, refresh, requestKeep } = useStorageStore();
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function keepFiles() {
    setRefused((await requestKeep()) !== 'persisted');
  }

  return (
    <div className="s7-panels">
      <fieldset className="s7-group">
        <legend>Theme</legend>
        <div className="s7-row" role="radiogroup" aria-label="Theme">
          {THEME_IDS.map((id) => (
            <Radio key={id} name="theme" label={THEME_LABELS[id]} checked={settings.theme === id} onChange={() => update({ theme: id })} />
          ))}
        </div>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Desktop pattern</legend>
        <div className="s7-patterns" role="radiogroup" aria-label="Desktop pattern">
          {PATTERN_IDS.map((id) => (
            <label key={id} className={`s7-pattern ${settings.desktopPattern === id ? 's7-pattern--chosen' : ''}`}>
              <input type="radio" name="pattern" className="s7-visually-hidden" checked={settings.desktopPattern === id} onChange={() => update({ desktopPattern: id })} />
              <span className="s7-pattern__swatch" style={{ backgroundImage: patternCss(id) }} aria-hidden="true" />
              <span>{PATTERN_LABELS[id]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Desktop extras</legend>
        <div className="s7-row">
          <Checkbox label="Desktop pets" checked={settings.desktopPets} onChange={(e) => update({ desktopPets: e.target.checked })} />
          <Checkbox label="Wallpaper changes with the time of day" checked={settings.dynamicWallpaper} onChange={(e) => update({ dynamicWallpaper: e.target.checked })} />
        </div>
        <p className="s7-panels__note">Nothing moves if your computer is set to reduce motion.</p>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Icon size</legend>
        <div className="s7-row" role="radiogroup" aria-label="Icon size">
          <Radio name="icon-size" label="Large" checked={settings.iconSize === 'large'} onChange={() => update({ iconSize: 'large' })} />
          <Radio name="icon-size" label="Small" checked={settings.iconSize === 'small'} onChange={() => update({ iconSize: 'small' })} />
        </div>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Menu bar clock</legend>
        <div className="s7-row">
          <Checkbox label="Show clock" checked={settings.showClock} onChange={(e) => update({ showClock: e.target.checked })} />
          <Checkbox label="Show seconds" checked={settings.showSeconds} disabled={!settings.showClock} onChange={(e) => update({ showSeconds: e.target.checked })} />
        </div>
        <div className="s7-row" role="radiogroup" aria-label="Clock format">
          <Radio name="clock-format" label="12-hour" checked={settings.clockFormat === '12h'} disabled={!settings.showClock} onChange={() => update({ clockFormat: '12h' })} />
          <Radio name="clock-format" label="24-hour" checked={settings.clockFormat === '24h'} disabled={!settings.showClock} onChange={() => update({ clockFormat: '24h' })} />
        </div>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Menu blinking</legend>
        <div className="s7-row" role="radiogroup" aria-label="Menu blinking">
          {[0, 1, 2, 3].map((n) => (
            <Radio key={n} name="blinks" label={n === 0 ? 'Off' : String(n)} checked={settings.menuBlinks === n} onChange={() => update({ menuBlinks: n })} />
          ))}
        </div>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Sound</legend>
        <div className="s7-row">
          <Checkbox label="Play alert sounds" checked={settings.soundEnabled} onChange={(e) => update({ soundEnabled: e.target.checked })} />
          <Button onClick={beep} disabled={!settings.soundEnabled}>Test sound</Button>
        </div>
      </fieldset>

      <fieldset className="s7-group">
        <legend>Storage</legend>
        <p className="s7-panels__note">
          {usage ? `Using ${formatSize(usage.usage)} of about ${formatSize(usage.quota)} this browser allows.` : "This browser doesn't say how much space is used."}
        </p>
        <p className="s7-panels__note" role="status">
          {KEEP_TEXT[persistence]}
          {refused && persistence === 'not-persisted' ? ' The browser said no. Installing SEVEN OS or using it often can change that.' : ''}
        </p>
        {persistence === 'not-persisted' && (
          <div className="s7-row">
            <Button onClick={() => void keepFiles()}>Keep Files</Button>
          </div>
        )}
      </fieldset>

      <p className="s7-panels__note" role="status">
        {storage === 'unavailable'
          ? "This browser won't let SEVEN OS save settings. Changes last until you close the tab."
          : 'Changes are saved in this browser automatically.'}
      </p>
    </div>
  );
}
