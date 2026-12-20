import type { ClockFormat } from '../../core/settings/settings';

const pad = (n: number) => String(n).padStart(2, '0');

/** Menu bar time: "3:07 PM" or "15:07", with ":09" seconds when asked. Uses the local time zone. */
export function formatClock(d: Date, format: ClockFormat, seconds: boolean): string {
  const h = d.getHours();
  const tail = `${pad(d.getMinutes())}${seconds ? `:${pad(d.getSeconds())}` : ''}`;
  if (format === '24h') return `${pad(h)}:${tail}`;
  return `${h % 12 || 12}:${tail} ${h < 12 ? 'AM' : 'PM'}`;
}
