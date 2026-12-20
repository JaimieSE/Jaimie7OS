# Development guide

How to make common changes to SEVEN OS. Read [ARCHITECTURE.md](ARCHITECTURE.md) first.

## Setup and checks

```sh
npm install
npm run dev        # development server with hot reload
npm run typecheck  # tsc -b
npm run lint       # eslint .
npm test           # vitest run (unit and component tests)
npm run e2e        # Playwright; builds and serves on port 4173 first
npm run build      # tsc -b && vite build
npm run build:pages # the same with --mode pages, served under /Jaimie7OS/
```

Run typecheck, lint, test, e2e and build before every commit. If Playwright has no browser installed, run `npx playwright install chromium`.

To run several e2e runs at once from one checkout, give each its own port and build folder, for example `E2E_PORT=4174 E2E_OUT_DIR=dist-e2e-2 npm run e2e`. `E2E_PORT` defaults to 4173; without `E2E_OUT_DIR` the build goes to `dist/`.

To test the GitHub Pages sub-path, run `E2E_BASE=/Jaimie7OS/ npm run e2e`. Playwright passes it to the build and preview as `SEVEN_BASE`, and `boot()` in `tests/e2e/fixtures.ts` opens `BASE`. Run it before pushing to `main`, since the Pages workflow doesn't run e2e.

## Add an app

1. Create a folder, for example `src/apps/NotePad/`.
2. Write the component. It receives `AppContext`: `windowId`, `data` (this window's state) and `setData` (merges a patch into it).

   ```tsx
   // src/apps/NotePad/NotePad.tsx
   import type { AppContext } from '../../core/applications/types';

   export function NotePad({ data, setData }: AppContext) {
     const text = typeof data.text === 'string' ? data.text : '';
     return <textarea value={text} onChange={(e) => setData({ text: e.target.value })} aria-label="Note" />;
   }
   ```

   Treat `data` as `unknown` values and check types before use, as above and as Finder does in `finderState` (a non-string `folderId` falls back to Seven HD, a `selected` id outside the folder is ignored).

3. Write the manifest. It must satisfy `AppManifest` in `src/core/applications/types.ts`.

   ```ts
   // src/apps/NotePad/manifest.ts
   import type { AppManifest } from '../../core/applications/types';
   import { NotePad } from './NotePad';

   export const notePadManifest: AppManifest = {
     id: 'note-pad',                 // lowercase letters, digits and hyphens; must be unique
     name: 'Note Pad',
     version: '0.1.0',
     icon: 'document',               // an IconName from src/components/ui/icons.tsx
     description: 'Jot down a short note.',
     component: NotePad,
     window: { width: 320, height: 240, minWidth: 200, minHeight: 120 }, // resizable defaults to true
     // Optional:
     // singleInstance: true,
     // title: (data) => (typeof data.name === 'string' ? data.name : 'Note Pad'),
     // fileTypes: ['txt'],
     // menus: (ctx) => ({ File: [...], View: [...] }),
     // hasUnsavedChanges: (data) => data.dirty === true,
   };
   ```

   The default `width` and `height` must not be smaller than `minWidth` and `minHeight`, or registration throws.

4. Register it by importing the manifest in `src/apps/index.ts` and adding it to `APPS`:

   ```ts
   import { notePadManifest } from './NotePad/manifest';
   export const APPS = [finderManifest, controlPanelsManifest, aboutManifest, notePadManifest];
   ```

   It then appears in the SEVEN menu (every app except About is listed there) and can be opened with `useWindowStore.getState().open('note-pad')`.

5. Put the app's styles in its own CSS file, for example `src/apps/NotePad/notePad.css`, imported by the component (`import './notePad.css';`). Use the theme's custom properties and an `s7-` class prefix (`s7-notepad__text`). `theme.css` is for shared styles (it still holds the older Finder, Control Panels and About styles); don't add new app styles there.
6. Add tests (see below).

To put an app on the desktop, add an entry to `DESKTOP_ITEMS` in `src/shell/Desktop/desktopItems.ts`.

## Open files in an app

1. List the lowercase extensions the app opens in its manifest, for example `fileTypes: ['txt']`. When the user opens a file in Finder, `registry.forFile(name)` picks the first registered app whose `fileTypes` contains the file's extension. If none does, Finder shows an alert. These are already claimed: `txt` (Text Editor); `png`, `jpg`, `jpeg`, `gif`, `webp` (Image Viewer); `mp3`, `wav`, `ogg`, `flac` (Music Player); `mp4` (Video Player); `js`, `mjs`, `cjs`, `jsx`, `ts`, `tsx`, `json`, `css`, `html`, `htm`, `xml`, `svg`, `py`, `md`, `sh`, `yml`, `yaml` (Code Editor). An app that works on a claimed type without owning it gives itself a File > Open chooser instead, as Paint and Photo Editor do for images.
2. The app's window opens with `{ fileId }` in its `data`. Check it before use (Image Viewer's `readFileId` accepts only a UUID).
3. Check the node's `format`, detected from content. The extension proves nothing: a `.png` may hold text. Show a short message if the format isn't one the app opens (see `fileProblem` in `src/apps/ImageViewer/viewerState.ts`).
4. Read the contents:
   - Text: `useFsStore.getState().readFile(id)`, then decode strictly with `new TextDecoder('utf-8', { fatal: true })` and render as text (see `readText` in `src/apps/TextEditor/textEditor.ts`). `readFile` throws an `FsError` if the file is gone or its bytes are missing or damaged; show its message or wrap the call in `attempt()`.
   - Images, sounds and videos: `useFileUrl(fileId, IMAGE_FORMATS)`, `useFileUrl(fileId, AUDIO_FORMATS)` or `useFileUrl(fileId, VIDEO_FORMATS)` from `src/hooks/useFileUrl.ts`. It gives a `blob:` URL with the MIME type of the detected format, reloads when the file is rewritten (not on a rename) and revokes the URL on change and unmount. For images, pass `{ check: checkImageSize }` (from `src/apps/ImageViewer/ImageViewer.tsx`, built on `imageSizeProblem` in `src/core/filesystem/imageInfo.ts`) so an image over 4096 × 4096 or with a damaged header is refused before it is decoded. Don't call `URL.createObjectURL` yourself.
   - The one exception is decoding an image into canvas pixels, which `useFileUrl` can't do: Paint (`decode` in `paintFile.ts`) and Photo Editor (`decodeImage` in `session.ts`) run `imageSizeProblem` on the bytes first, make a blob URL with the MIME type from `FORMAT_MIME`, decode it into an `<img>`, draw it on a canvas, check the decoded size again and revoke the URL in a `finally`. Copy that pattern if you need pixels; never use such a URL as a link or document.
5. Follow the file's name in the window title (`useFsStore` selector on the node), so renames show at once.
6. To save, use `useFsStore.getState().writeFile(id, bytes)` for an existing file or `addFile(folderId, name, bytes)` for a new one, through `attempt()`. Both re-detect the format; `writeFile` refuses files in the Trash and anything over 5 MB.

```ts
const fileId = typeof data.fileId === 'string' ? data.fileId : null;
const node = fileId ? useFsStore.getState().tree[fileId] : undefined;
if (node?.kind === 'file' && node.format === 'text') {
  void attempt(async () => {
    const bytes = await useFsStore.getState().readFile(node.id);
    setText(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  });
}
```

## Unsaved changes

If closing a window can lose work, add `hasUnsavedChanges(data)` to the manifest and keep the flag in window data (Text Editor uses `dirty`). The close box and File > Close Window then go through `requestClose`, which asks first, Restart… and Shut Down warn, and the browser asks before the tab closes or reloads. Don't close such windows with `useWindowStore.getState().close` from your own code unless the user has already chosen to.

Open windows, with their `data`, are saved and reopened on the next visit (`core/windows/session.ts`). Keep window data small and JSON (no class instances, typed arrays or functions); a window whose data is over 1 MB isn't kept. Read it back as untrusted, as always. If part of a window's state lives outside `data` (Paint's pixels, say), add `restoreData(data)` to the manifest to return data that makes sense without it, or `null` to leave the window closed.

## Add menu items

Apps add menu items through `menus(ctx)` in the manifest. It is called while one of the app's windows is active and returns items for `File` and/or `View`:

- `File` items are added below the standard File items, after a separator.
- `View` items replace the default (disabled) View items.

```ts
menus: ({ data, setData }) => ({
  View: [
    { label: 'by Icon', checked: data.view !== 'list', action: () => setData({ view: 'icon' }) },
    { label: 'by Name', checked: data.view === 'list', action: () => setData({ view: 'list' }) },
  ],
}),
```

A `MenuItem` is `'separator'` or `{ label, shortcut?, disabled?, checked?, action? }`.

Shortcuts are Option (Alt) plus a letter, written as `'⌥'` followed by the uppercase letter, for example `shortcut: '⌥S'`. Do not use Ctrl or Cmd shortcuts; browsers reserve many of them. Only letters work: the shell matches the physical keys A to Z, so digits and other keys can't be shortcuts. These letters are taken:

- Shell File menu: New Finder Window ⌥N, Open ⌥O, Close Window ⌥W, Find… ⌥G.
- Edit menu: Undo ⌥Z, Cut ⌥X, Copy ⌥C, Paste ⌥V (Clear has no shortcut).
- Finder: New Folder ⌥F, Rename ⌥R, Move to Trash ⌥T, Put Away ⌥Y, Import… ⌥I, Export… ⌥E.
- Text Editor and Code Editor: Save ⌥S. Code Editor: Export… ⌥E.
- Paint and Photo Editor: Save ⌥S, Undo Paint / Undo Adjustment ⌥U.
- Special menu: Snap Window Left and Right, Move Window to Desktop and Desktop 1 to 4 have no shortcut.

App letters are app-local: they only work while that app's window is active. So apps may share a letter with each other (⌥S in four apps; ⌥E in Finder and Code Editor), but an app may not reuse a letter that works everywhere (the shell's File and Edit letters), and its own letters must not clash with each other. Don't rely on this list alone: run `src/shell/MenuBar/shortcuts.test.ts`, which is the real check. It builds the menus with every app active and fails on a clash, a shortcut that isn't ⌥ plus a capital letter, or one its key can't reach; if an app's menus change with its state, add representative window data there and to `SAMPLE_DATA` in `src/apps/Shortcuts/shortcutList.ts`, which the Keyboard Shortcuts window lists from. Open Item has no shortcut; Return opens the selected item. Only enabled items respond to their shortcut. While focus is in a text field and Option types a special character (as on a Mac), only the active app's own shortcuts run, so an app's shortcuts take that letter away from typing in its own fields.

System menus themselves are built in `src/shell/MenuBar/menus.ts`. Features that are planned but not built are shown as disabled items.

## Finder changes, the clipboard and Undo

- Make Finder changes through `undoable` in `src/core/filesystem/undoStore.ts` (`rename`, `move`, `trash`, `restore`, `createFolder`), not the filesystem store directly, so Edit > Undo can reverse them. A new kind of change needs an `UndoStep` that runs only through the filesystem's own `plan…` functions and records what the item should look like afterwards (`expectName`, `expectParent`), so `stepProblem` can refuse an undo that no longer fits.
- The Edit menu is built in `src/shell/editActions.ts`. It works on any text field (`input` of a text type or `textarea`) in the active window without app code, so an app gets Cut, Copy and Paste by using native fields.
- The SEVEN OS clipboard (`useClipboardStore`) is in memory only. Write to the system clipboard only through `copyTextToSystem`, only while handling a user action (a menu choice or shortcut), and only text. Never read the system clipboard.
- Clipboard item ids and window data are untrusted: check every id against the tree before use, as `pasteItems` does.

## Windows, snapping and desktops

- Each `WindowState` has a `desktop` (1 to 4). `open` puts new windows on `currentDesktop`; only that desktop's windows are rendered, and `selectActiveWindow` looks only at them. Check numbers from anywhere untrusted with `validDesktop`.
- Change window rectangles only through store actions (`move`, `resize`, `snap`, `switchDesktop`, `moveToDesktop`), which all go through `clampRect`. Snapping logic is pure in `src/core/windows/snap.ts`.
- `closeAll` closes windows on every desktop; `unsavedWindows` checks every desktop.

## Alerts

Use `showAlert({ message, detail, buttons })` from `src/core/dialogs/alertStore.ts`. Keep the message short; put consequences in `detail`, which is read out as the alert's description. Escape presses the button labelled exactly "Cancel"; a one-button alert is dismissed; otherwise Escape does nothing. So give every alert that confirms something destructive a "Cancel" button, and make Cancel the default (`isDefault: true`) when the other choice loses work.

For news that needs no answer ("Backup saved."), use `notify({ message, detail? })` from `src/core/notifications/notificationStore.ts` instead. It shows a small notice top right that leaves after about 5 seconds; text is flattened to one line and capped. Never use the browser's Notification API or ask for notification permission; `src/shell/Notifications/Notifications.test.tsx` fails if any source file does.

## Add UI components

- Shared controls go in `src/components/ui/`. Keep them small, typed and app-agnostic. Existing ones: `Button` (with `isDefault`), `Checkbox`, `Radio`, `MenuList`, `Icon`.
- Use native elements (`button`, `input`, `label`, `fieldset`) so keyboard use and screen readers work. Add `aria-label` where there is no visible text.
- Render user and stored content as text. `dangerouslySetInnerHTML`, `innerHTML`, `eval` and `new Function` are banned by ESLint.
- New icons go in the `ICONS` table in `src/components/ui/icons.tsx` as 16 rows of 16 characters: `#` black, `.` white, space transparent. Draw them yourself; do not copy Apple artwork.
- Style with the theme's custom properties, not hard-coded colours. Prefer the semantic ones (`--s7-line` for borders, `--s7-hilite` and `--s7-hilite-ink` for selection, `--s7-focus`, `--s7-window-bg`) over `--s7-black` and `--s7-white`, so every theme can restyle the component. Shared component styles go in `theme.css`; app-only styles go in the app's own CSS file, and a new shell component imports its own CSS file too (for example `src/shell/Notifications/notifications.css`).

## Extend OS services

- Core services live in `src/core/` and must not import from `src/apps/` or React components (types excepted).
- Expose state and actions through a Zustand store with a typed interface. There is no event bus; add one only when a cross-app need appears that stores cannot meet, and document it in ARCHITECTURE.md.
- Put pure logic (geometry, validation, parsing) in plain functions so it can be unit tested without the DOM.
- Anything read from IndexedDB is untrusted. Validate it on load and before every write, as `validateSettings` does, and fall back to safe defaults.
- Storage can fail at any time. Keep working in memory and tell the user, as the settings store does with `storage: 'unavailable'`.
- To store new data, add a key through `readValue` and `writeValue` in `src/core/persistence/db.ts`. If a new table is needed, add a new `db.version(n)` with an upgrade path; never change an existing version.
- Validate every virtual path with `parsePath` and every name with `isValidName` from `src/core/filesystem/path.ts` (filesystem names go through `checkName` in `tree.ts`, which uses it).

## Add a filesystem operation

1. Write a pure plan function in `src/core/filesystem/tree.ts`, next to `planRename` and the others. It takes the tree, the ids and arguments, and `now`, checks everything (ids exist, folders are folders, names through `checkName`, no clash, Seven HD and the Trash protected) and returns a `Change`, or throws an `FsError` with a short message for the user.
2. Add a store method in `src/core/filesystem/fsStore.ts` that runs the plan through `run(...)`, or `exclusive(...)` plus `commit(...)` if it needs a new id or file bytes. Never update `tree` directly: `commit` writes the change in one transaction first and then shows it, and also handles the in-memory mode.
3. Call it from the UI through `attempt(() => useFsStore.getState().yourMethod(...))` so failures appear as alerts.
4. Add unit tests for the plan function (including missing ids, Seven HD and the Trash, name clashes, malformed and boundary input) and a store test with `fake-indexeddb` showing that a failed write leaves the tree unchanged.
5. If you add a field to `FsNode`, update `validateNode` in `tree.ts` so stored data and backups are checked, and consider whether the backup format version must change.

## Add a theme

1. Create `src/themes/<theme-id>/theme.css`. Override the custom properties declared in `src/themes/system7-classic/theme.css` under `[data-theme='<theme-id>']` (copy the token block as a starting point and change what you need). Shared component rules use only those properties, so most of a theme is tokens.
2. Scope every rule in the file with `[data-theme='<theme-id>']`, including any extra rules for a few components. Never change the shared rules for one theme.
3. Keep `--s7-menubar-h` at 20px: `MENU_BAR_HEIGHT` in `src/core/windows/geometry.ts` depends on it.
4. Add the id to `ThemeId`, `THEME_IDS` and `THEME_LABELS` in `src/core/settings/settings.ts`. `validateSettings` then accepts it, and Control Panels lists it in the Theme radio group with its label.
5. Import the file in `src/main.tsx`: `import './themes/<theme-id>/theme.css';`.
6. Use only bundled Pixelify Sans or a system font stack (`system-ui, sans-serif`, `ui-monospace, monospace`), and no images or fonts from elsewhere: no `@import`, no `url()` other than `data:`. Draw any artwork yourself. Text and controls must meet WCAG AA contrast (4.5:1 for text, including disabled text); note the ratio next to the colour.
7. Run `src/themes/themes.test.ts`. It fails if a theme has no stylesheet, `main.tsx` doesn't import it, a rule in a non-classic theme isn't scoped to that theme, or any stylesheet loads something from elsewhere. Check the theme by eye in Control Panels, including Finder, alerts, menus and the desktop pattern.

System 7 Classic stays one-bit black and white with Pixelify Sans; the other themes are original styles of their own and may use colour, gradients and soft shadows.

## Motion

Anything that animates (a loop, a transition, a timer that changes what is shown) must:

- Respect `prefers-reduced-motion`: read `useReducedMotion()` from `src/hooks/useReducedMotion.ts` and keep still when it is true, with no animation loop at all. For CSS transitions, also put them inside `@media (prefers-reduced-motion: no-preference)`.
- Be something the user can turn off, through a setting validated in `validateSettings`, and off by default if it is decorative.
- Stop its loop or timer when turned off or unmounted, and pause `requestAnimationFrame` loops while the tab is hidden.
- Stay out of the way: decorative layers are `aria-hidden` and `pointer-events: none`.
- Keep its logic pure and testable, with time and randomness passed in, as `petLogic.ts` and `wallpaper.ts` do.

## Offline support

The service worker is written in `src/pwa/sw.template.js` and built by the `serviceWorker()` plugin in `vite.config.ts`, which writes `dist/sw.js` with this build's file list and version (see [ARCHITECTURE.md](ARCHITECTURE.md#offline-support-pwa)). Every file in `dist/` is cached except `sw.js`, source maps, `_headers`, `_redirects`, dotfiles and `portfolio/files/` (copied into each visitor's filesystem instead), so a new file in `public/` or a new asset is picked up with no change to the worker.

- The worker only runs in production builds. To try it, run `npm run build && npm run preview` and open the preview address; `npm run dev` never registers it.
- When debugging, clear it in the browser's developer tools (Application > Service workers > Unregister, then Storage > Clear site data, or tick "Update on reload" and "Bypass for network"). Clearing site data also deletes the SEVEN OS disk in IndexedDB, so back up first if it matters.
- The template is plain JavaScript checked with ESLint's service worker globals. `vite.config.ts` imports `precache.ts` with its `.ts` extension (`allowImportingTsExtensions` in `tsconfig.json`).
- Never add runtime caching of other origins, caching of anything but build files, or any request of the worker's own. User data stays in IndexedDB, never in Cache Storage.
- Tests: `src/pwa/precache.test.ts` and `register.test.ts` for the helpers and the template's rules, and `tests/e2e/offline.spec.ts` for starting offline, the cache contents, the manifest and updates.

## Hosting

The site is built for GitHub Pages and served under `/Jaimie7OS/` (see [ARCHITECTURE.md](ARCHITECTURE.md#hosting)).

- Never hard-code `/` for a same-origin URL. Use `import.meta.env.BASE_URL` (as `register.ts` and `src/portfolio/` do) or a relative path (as `manifest.webmanifest` does). Vite rewrites asset paths in `index.html` and CSS itself.
- `public/_headers` is the one place for the Content-Security-Policy; the build copies it into a `<meta>` tag. A directive `<meta>` can't carry (`frame-ancestors`, `report-uri`, `report-to`, `sandbox`) is sent only by hosts that apply `_headers`. CLAUDE.md's rule on the CSP still applies.
- Pushing to `main` deploys (`.github/workflows/pages.yml`). It needs the owner's approval.

## Update the portfolio

The portfolio's words and files come from the owner's JaimiePort repository.

1. Clone or update JaimiePort, then run `node tools/import-portfolio.mjs <path-to-JaimiePort-clone>`. It rewrites `public/portfolio/` and `src/portfolio/profile.json`, including `projects`: one card per JaimiePort project, the `featured` one first, with `name`, `folder` (its folder in Portfolio/Projects), `blurb` (the description, cut to 200 characters), `meta`, `cover` (its first picture's file name) and `video` (or `''`). Welcome's project cards and the Tour use them, and stops with a message if anything is out of bounds (a file over 5 MB, an image over 4096 × 4096, over 12 MB in all, or a link that isn't https: or mailto:). Running it twice changes nothing.
2. Check the diff, run the checks, and commit `public/portfolio/` and `src/portfolio/profile.json`.
3. The manifest's `version` changes with the content. Visitors who already have a Portfolio folder keep it and are told a newer one exists; Restore Portfolio gets it.

To try a first visit again, clear the site's data in the browser, or delete `portfolioSeeded` and `welcomeShown` from the `kv` table and the Portfolio folder. A site without `portfolio/manifest.json` simply has no portfolio and no Welcome window opening by itself.

## Add a video

- Video Player opens `.mp4` files whose bytes are MP4 video (`detectFormat` checks the `ftyp` box and brand). Keep each file under 5 MB (`MAX_IMPORT_BYTES`). Use H.264 or another codec the target browsers play; whether it plays is up to the browser.
- To add one to your own disk, use File > Import… in Finder.
- To ship one in the portfolio, it has to come through `tools/import-portfolio.mjs`. Today it copies only the Lite3 project's hero video from JaimiePort; another video needs a change there, then step 1 of [Update the portfolio](#update-the-portfolio). Videos count towards the 12 MB limit.
- e2e tests use a tiny VP9-in-MP4 file (`tests/e2e/video-player.spec.ts`), because Playwright's Chromium has no H.264.

## Touch screens

- Taps and long presses come from `useLongPress` (`src/hooks/useLongPress.ts`): call `down`, `move` and `up` from the pointer handlers, use `fired()` to stop a long press's tap from also opening, `claimContextMenu()` in a contextmenu handler, and `claimTapOpen(key)` before opening on a tap. Mouse behaviour stays as it was.
- Put any size change for touch in `src/shell/touch.css` inside `@media (pointer: coarse)`. Keep the menu bar at 20 px; enlarge hit areas with a `.s7-hit` span instead.
- Test on `tests/e2e/touch.spec.ts` (an emulated Pixel 7 in Chromium). WebKit is not tested.

## Tests

- Unit and component tests sit next to the code as `*.test.ts` or `*.test.tsx` under `src/`. They run in jsdom with `fake-indexeddb` available; the setup file is `src/test-setup.ts`.
- Test pure functions directly (`geometry`, `snap`, `path`, `resolve`, `settings`, `clock`, the filesystem `plan…` functions including `planCopy`, `validateTree`, `detectFormat`, `parseBackup`, `imageInfo`, `petLogic`, `wallpaper`, `precache`, `hosting`, `useLongPress`, and `parseManifest`, `parseProfile`, `safeUrl`, `findPortfolioItem` and `tilePositions` in `src/portfolio/`, `tourState` and `tourSteps` in the Tour, and app modules such as `calculator.ts`, `commands.ts`, `textEditor.ts`, `search.ts`, `tokenize.ts`, `codeEditor.ts`, `adjust.ts`, `paintCore.ts` and `paintState.ts`) and stores through their actions (`windowStore`, `settingsStore`, `useFsStore`, `useClipboardStore`, `useUndoStore`, `useNotificationStore`, `registry`).
- Component tests use React Testing Library. Query by role and accessible name rather than class names.
- End-to-end tests go in `tests/e2e/` and run against a production build served by `vite preview` with the production Content-Security-Policy, at 1280x800. The `test` fixture answers `portfolio/manifest.json` with an empty 204, so tests start from a plain desktop with no Portfolio folder or Welcome window; `test.use({ portfolio: true })` turns the portfolio on (`portfolio.spec.ts`, `tour.spec.ts`). `pages.spec.ts` checks hosting under a base path, and `touch.spec.ts` touch screens.
- Every new app needs at least: a manifest registration test, a component test for its main interaction, and an end-to-end test that opens it from the menu bar or desktop.
- Every new validator needs tests for malformed, hostile and boundary input.
