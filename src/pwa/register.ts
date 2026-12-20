/**
 * Installs the service worker (production builds only; see main.tsx) so SEVEN OS starts offline after one visit.
 * Failure is not an error for the person: everything still works online, so it is ignored.
 */
export function registerServiceWorker(nav: Pick<Navigator, 'serviceWorker'> | undefined): Promise<boolean> {
  const sw = nav && 'serviceWorker' in nav ? nav.serviceWorker : undefined;
  if (!sw?.register) return Promise.resolve(false);
  return sw.register('/sw.js', { scope: '/' }).then(
    () => true,
    () => false,
  );
}
