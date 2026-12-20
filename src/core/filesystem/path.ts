/**
 * Paths in the SEVEN OS virtual filesystem. They never touch the host computer's files.
 * Absolute, '/'-separated, no '.' or '..' segments, no control characters.
 */
const MAX_NAME = 255;
const MAX_DEPTH = 64;

export function isValidName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= MAX_NAME &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(name)
  );
}

/** Splits a path into validated segments. Returns null for anything invalid, including '..'. */
export function parsePath(path: unknown): string[] | null {
  if (typeof path !== 'string' || !path.startsWith('/')) return null;
  const parts = path.split('/').filter((p) => p !== '');
  if (parts.length > MAX_DEPTH || !parts.every(isValidName)) return null;
  return parts;
}

export const joinPath = (parts: string[]) => '/' + parts.join('/');
