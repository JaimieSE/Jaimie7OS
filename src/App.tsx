import { useEffect } from 'react';
import { useFsStore } from './core/filesystem/fsStore';
import { useStorageStore } from './core/persistence/storageStore';
import { useSettingsStore } from './core/settings/settingsStore';
import { restoreSession } from './core/windows/sessionPersistence';
import { Icon } from './components/ui/icons';
import { Button } from './components/ui/controls';
import { ContextMenu } from './shell/ContextMenu/ContextMenu';
import { Desktop } from './shell/Desktop/Desktop';
import { useDesktopStore } from './shell/Desktop/desktopStore';
import { AlertDialog } from './shell/Dialogs/AlertDialog';
import { Notifications } from './shell/Notifications/Notifications';
import { unsavedWindows } from './shell/actions';
import { MenuBar } from './shell/MenuBar/MenuBar';
import { startPortfolio } from './portfolio/seed';

export function App() {
  const theme = useSettingsStore((s) => s.settings.theme);
  const { phase, setPhase } = useDesktopStore();

  useEffect(() => {
    Promise.all([useSettingsStore.getState().load(), useFsStore.getState().load()])
      // Reopens the windows left open last time, before Welcome may open (core/windows/sessionPersistence.ts).
      .finally(restoreSession)
      .finally(() => {
        setPhase('running');
        // Ask once per start for the browser to keep files even when the disk fills up.
        void useStorageStore.getState().requestKeep();
        // Copies the portfolio into Seven HD and opens Welcome on a first visit (src/portfolio/).
        void startPortfolio();
      });
  }, [setPhase]);

  // Warn before the tab closes or reloads while a document has unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (unsavedWindows().length) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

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
      <Notifications />
      <AlertDialog />
    </>
  );
}
