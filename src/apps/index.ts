import { registry } from '../core/applications/registry';
import { aboutManifest } from './About/manifest';
import { controlPanelsManifest } from './ControlPanels/manifest';
import { finderManifest } from './Finder/manifest';

/** Every app in SEVEN OS. To add one, import its manifest and add it here (docs/DEVELOPMENT.md). */
export const APPS = [finderManifest, controlPanelsManifest, aboutManifest];

export function registerApps() {
  for (const app of APPS) if (!registry.get(app.id)) registry.register(app);
}
