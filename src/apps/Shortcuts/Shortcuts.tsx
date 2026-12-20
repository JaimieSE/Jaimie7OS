import { useMemo } from 'react';
import { listShortcuts } from './shortcutList';
import './shortcuts.css';

export function Shortcuts() {
  const groups = useMemo(() => listShortcuts(), []);
  return (
    <div className="s7-shortcuts">
      <p className="s7-shortcuts__intro">Hold down Option and press the letter.</p>
      {groups.map((g) => (
        <table key={g.title} className="s7-shortcuts__table">
          <caption>{g.title}</caption>
          <thead>
            <tr><th scope="col">Keys</th><th scope="col">Command</th><th scope="col">Menu</th></tr>
          </thead>
          <tbody>
            {g.entries.map((e) => (
              <tr key={`${e.shortcut} ${e.label}`}>
                <td className="s7-shortcuts__keys">{e.shortcut}</td>
                <td>{e.label}</td>
                <td>{e.menu}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}
