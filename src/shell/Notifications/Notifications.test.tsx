import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NOTICE_MS, notify, useNotificationStore } from '../../core/notifications/notificationStore';
import { Notifications } from './Notifications';

const region = () => screen.getByRole('status', { name: 'Notifications' });

beforeEach(() => {
  vi.useFakeTimers();
  useNotificationStore.getState().clear();
});
afterEach(() => vi.useRealTimers());

describe('Notifications', () => {
  it('is a polite live region that is there before anything is shown', () => {
    render(<Notifications />);
    expect(region()).toHaveAttribute('aria-live', 'polite');
    expect(region()).toBeEmptyDOMElement();
  });

  it('shows a notice as plain text and dismisses it with its button', () => {
    render(<Notifications />);
    act(() => void notify({ message: 'Backup saved.', detail: '<img src=x onerror=alert(1)>' }));
    expect(within(region()).getByText('Backup saved.')).toBeInTheDocument();
    expect(within(region()).getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss: Backup saved.' }));
    expect(region()).toBeEmptyDOMElement();
  });

  it('shows at most three', () => {
    render(<Notifications />);
    act(() => ['a', 'b', 'c', 'd'].forEach((message) => notify({ message })));
    expect(within(region()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Dismiss: b', 'Dismiss: c', 'Dismiss: d']);
  });

  it('goes away by itself, but not while hovered or focused', () => {
    render(<Notifications />);
    act(() => void notify({ message: 'Saved.' }));
    const button = screen.getByRole('button', { name: 'Dismiss: Saved.' });
    fireEvent.pointerEnter(button.parentElement!);
    act(() => vi.advanceTimersByTime(NOTICE_MS * 2));
    expect(within(region()).getByText('Saved.')).toBeInTheDocument();
    fireEvent.pointerLeave(button.parentElement!);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(NOTICE_MS * 2));
    expect(within(region()).getByText('Saved.')).toBeInTheDocument();
    act(() => button.blur());
    act(() => vi.advanceTimersByTime(NOTICE_MS));
    expect(region()).toBeEmptyDOMElement();
  });
});

describe('no browser notifications', () => {
  it('no source file uses the Notification API or asks for permission', () => {
    const sources = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const self = '/src/shell/Notifications/Notifications.test.tsx';
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    for (const [file, text] of Object.entries(sources)) {
      if (file === self || file.endsWith('notificationStore.test.ts')) continue;
      expect(text, file).not.toMatch(/\bNotification\s*[.(]|new\s+Notification\b|requestPermission|showNotification|PushManager/);
    }
  });
});
