import type { AppManifest } from './types';

const ID_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

export function createRegistry() {
  const apps = new Map<string, AppManifest>();
  return {
    register(manifest: AppManifest) {
      if (!ID_PATTERN.test(manifest.id)) throw new Error(`Invalid app id: ${JSON.stringify(manifest.id)}`);
      if (apps.has(manifest.id)) throw new Error(`App already registered: ${manifest.id}`);
      const { minWidth, minHeight, width, height } = manifest.window;
      if (width < minWidth || height < minHeight) throw new Error(`Window size below minimum: ${manifest.id}`);
      apps.set(manifest.id, manifest);
    },
    /** Returns undefined for unknown ids; never throws. */
    get(id: string): AppManifest | undefined {
      return apps.get(id);
    },
    list(): AppManifest[] {
      return [...apps.values()];
    },
    /** The app registered for a file name's extension, if any (manifest `fileTypes`). */
    forFile(name: string): AppManifest | undefined {
      const dot = name.lastIndexOf('.');
      if (dot <= 0) return undefined;
      const ext = name.slice(dot + 1).toLowerCase();
      return [...apps.values()].find((a) => a.fileTypes?.includes(ext));
    },
  };
}

/** The app registry used by SEVEN OS. Filled at build time in src/apps/index.ts. */
export const registry = createRegistry();
