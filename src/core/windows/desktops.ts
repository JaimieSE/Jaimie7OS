/** How many desktops there are. Windows live on one of them; desktop icons are shared. */
export const DESKTOP_COUNT = 4;
export const DESKTOPS: readonly number[] = Array.from({ length: DESKTOP_COUNT }, (_, i) => i + 1);

/** A desktop number from anywhere untrusted: an integer from 1 to DESKTOP_COUNT, otherwise 1. */
export function validDesktop(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= DESKTOP_COUNT ? value : 1;
}

/** The desktop after `n`, wrapping from the last back to the first. */
export const nextDesktop = (n: number) => (validDesktop(n) % DESKTOP_COUNT) + 1;
