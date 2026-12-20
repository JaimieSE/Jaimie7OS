import { useEffect } from 'react';
import { useFsStore } from './core/filesystem/fsStore';
import { useSettingsStore } from './core/settings/settingsStore';
import { Icon } from './components/ui/icons';
import { Button } from './components/ui/controls';
import { ContextMenu } from './shell/ContextMenu/ContextMenu';
import { Desktop } from './shell/Desktop/Desktop';
import { useDesktopStore } from './shell/Desktop/desktopStore';
import { AlertDialog } from './shell/Dialogs/AlertDialog';
import { MenuBar } from './shell/MenuBar/MenuBar';

export function App() {
  const theme = useSettingsStore((s) => s.settings.theme);
  const { phase, setPhase } = useDesktopStore();

  useEffect(() => {
    Promise.all([useSettingsStore.getState().load(), useFsStore.getState().load()]).finally(() => setPhase('running'));
  }, [setPhase]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  if (phase === 'starting') {
    return (
      <div className="s7-screen" role="status">
        <div className="s7-splash"><Icon name="seven" size={48} /><p>Welcome to SEVEN OS</p></div>
      </div>
    );
  }
  if (phase === 'shut-down') {
    return (
      <div className="s7-screen">
        <div className="s7-splash" role="status">
          <p>It's now safe to close this tab.</p>
          <Button isDefault onClick={() => setPhase('running')}>Restart</Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <MenuBar />
      <Desktop />
      <ContextMenu />
      <AlertDialog />
    </>
  );
}
