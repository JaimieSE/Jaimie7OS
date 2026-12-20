import { useNotificationStore } from '../../core/notifications/notificationStore';
import './notifications.css';

/**
 * In-app notifications, top right under the menu bar. They leave by themselves after a few seconds,
 * but wait while the pointer is over one or it has focus. Text is shown as text only.
 */
export function Notifications() {
  const notices = useNotificationStore((s) => s.notices);
  const { dismiss, pause, resume } = useNotificationStore.getState();
  return (
    <div className="s7-notifications" role="status" aria-live="polite" aria-label="Notifications">
      {notices.map((n) => (
        <div
          key={n.id}
          className="s7-notification"
          onPointerEnter={() => pause(n.id)}
          onPointerLeave={() => resume(n.id)}
          onFocus={() => pause(n.id)}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && resume(n.id)}
        >
          <div className="s7-notification__text">
            <p className="s7-notification__message">{n.message}</p>
            {n.detail && <p className="s7-notification__detail">{n.detail}</p>}
          </div>
          <button type="button" className="s7-notification__close" aria-label={`Dismiss: ${n.message}`} onClick={() => dismiss(n.id)} />
        </div>
      ))}
    </div>
  );
}
