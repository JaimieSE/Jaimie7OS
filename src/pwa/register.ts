/**
 * Installs the service worker (production builds only; see main.tsx) so SEVEN OS starts offline after one visit.
 * The worker sits at the site's base path (`/`, or `/Jaimie7OS/` on GitHub Pages) and controls only that path.
 * Failure is not an error for the person: everything still works online, so it is ignored.
 */
export function registerServiceWorker(nav: Pick<Navigator, 'serviceWorker'> | undefined, base: string = import.meta.env.BASE_URL): Promise<boolean> {
  const sw = nav && 'serviceWorker' in nav ? nav.serviceWorker : undefined;
  if (!sw?.register) return Promise.resolve(false);
  return sw.register(`${base}sw.js`, { scope: base }).then(
    () => true,
    () => false,
  );
}
