import { useEffect, useRef } from 'react';
import { Button } from '../../components/ui/controls';
import { useAlertStore } from './alertStore';

export function AlertDialog() {
  const { alert, dismiss } = useAlertStore();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (alert) (ref.current?.querySelector<HTMLButtonElement>('.s7-button--default') ?? ref.current?.querySelector('button'))?.focus();
  }, [alert]);

  if (!alert) return null;
  const press = (action?: () => void) => {
    dismiss();
    action?.();
  };

  return (
    <div className="s7-modal-backdrop">
      <div
        ref={ref}
        className="s7-alert"
        role="alertdialog"
        aria-modal="true"
        aria-label={alert.message}
        onKeyDown={(e) => {
          if (e.key === 'Escape') press(alert.buttons.find((b) => !b.isDefault)?.action);
          // Keep focus inside the alert while it is open.
          if (e.key === 'Tab') {
            const buttons = [...(ref.current?.querySelectorAll('button') ?? [])];
            const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
            e.preventDefault();
            buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
          }
        }}
      >
        <div className="s7-alert__icon" aria-hidden="true">!</div>
        <div className="s7-alert__text">
          <p className="s7-alert__message">{alert.message}</p>
          {alert.detail && <p>{alert.detail}</p>}
        </div>
        <div className="s7-alert__buttons">
          {alert.buttons.map((b) => (
            <Button key={b.label} isDefault={b.isDefault} onClick={() => press(b.action)}>
              {b.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
