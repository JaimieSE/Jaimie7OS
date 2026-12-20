/**
 * The only two places SEVEN OS touches the host computer's files, and only when the user asks.
 */

/** Opens the browser's file picker. Resolves with the chosen files, or [] if the user cancels. */
export function pickFiles(options: { multiple?: boolean; accept?: string } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = options.multiple ?? false;
    if (options.accept) input.accept = options.accept;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

/** Saves bytes to the host computer as a download. Always sent as plain bytes so the browser never renders them. */
export function downloadBytes(name: string, bytes: Uint8Array<ArrayBuffer> | string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
