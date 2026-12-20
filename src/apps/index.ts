import { registry } from '../core/applications/registry';
import { aboutManifest } from './About/manifest';
import { controlPanelsManifest } from './ControlPanels/manifest';
import { finderManifest } from './Finder/manifest';
import { textEditorManifest } from './TextEditor/manifest';
import { calculatorManifest } from './Calculator/manifest';
import { imageViewerManifest } from './ImageViewer/manifest';
import { terminalManifest } from './Terminal/manifest';
import { musicPlayerManifest } from './MusicPlayer/manifest';
import { findManifest } from './Find/manifest';
import { shortcutsManifest } from './Shortcuts/manifest';
import { codeEditorManifest } from './CodeEditor/manifest';
import { photoEditorManifest } from './PhotoEditor/manifest';
import { paintManifest } from './Paint/manifest';
import { videoPlayerManifest } from './VideoPlayer/manifest';
import { welcomeManifest } from './Welcome/manifest';
import { tourManifest } from './Tour/manifest';

/** Every app in SEVEN OS. To add one, import its manifest and add it here (docs/DEVELOPMENT.md). */
export const APPS = [
  finderManifest,
  controlPanelsManifest,
  aboutManifest,
  textEditorManifest,
  calculatorManifest,
  imageViewerManifest,
  terminalManifest,
  musicPlayerManifest,
  findManifest,
  shortcutsManifest,
  codeEditorManifest,
  photoEditorManifest,
  paintManifest,
  videoPlayerManifest,
  welcomeManifest,
  tourManifest,
];

export function registerApps() {
  for (const app of APPS) if (!registry.get(app.id)) registry.register(app);
}
