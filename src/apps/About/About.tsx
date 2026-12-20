import { useSettingsStore } from '../../core/settings/settingsStore';
import { useWindowStore } from '../../core/windows/windowStore';
import { Icon } from '../../components/ui/icons';

export function About() {
  const windowCount = useWindowStore((s) => s.windows.length);
  const storage = useSettingsStore((s) => s.storage);
  return (
    <div className="s7-about">
      <div className="s7-about__mark"><Icon name="seven" size={64} /></div>
      <div>
        <h3 className="s7-about__name">SEVEN OS</h3>
        <p>Version 0.1.0</p>
        <p>A desktop in the spirit of 1991, running in your browser. Everything you do stays in this browser.</p>
        <dl className="s7-about__facts">
          <dt>Open windows</dt><dd>{windowCount}</dd>
          <dt>Settings stored</dt><dd>{storage === 'unavailable' ? 'Not saved (storage blocked)' : 'In this browser'}</dd>
        </dl>
        <p className="s7-about__legal">SEVEN OS is an independent project. It is not affiliated with Apple.</p>
      </div>
    </div>
  );
}
