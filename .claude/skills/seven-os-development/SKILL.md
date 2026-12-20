---
name: seven-os-development
description: Conventions for working on SEVEN OS, the System 7-inspired browser desktop. Use when adding or changing SEVEN OS apps, the shell (menu bar, desktop, windows), OS services, persistence, themes or tests.
---

# SEVEN OS development

Follow `CLAUDE.md` for the rules. This skill is a working checklist; `docs/` has the detail:
`docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`, `docs/ROADMAP.md`, `SECURITY.md`, `PRIVACY.md`.

## Before you start

- Find the current phase in `docs/ROADMAP.md`. Do not build features from later phases; show them as disabled menu items if they need a placeholder.
- Read the files you will touch and their tests.

## Architecture

- `src/core/`: services with no app-specific code.
  - `applications/registry.ts`, `types.ts`: build-time registry of `AppManifest`s.
  - `windows/windowStore.ts`: open, close, closeAll, focus, move, resize, toggleZoom, setData, fitAll, snap, switchDesktop, moveToDesktop; `currentDesktop`. `windows/geometry.ts`: `clampRect`. `windows/snap.ts`: pure snapping. `windows/desktops.ts`: `validDesktop`, `nextDesktop`.
  - `settings/settings.ts` (`validateSettings`), `settings/settingsStore.ts` (load, update, `storage` status).
  - `persistence/db.ts`: Dexie database `seven-os` (version 2): `kv` (`readValue` / `writeValue`), `nodes`, `contents`.
  - `filesystem/`: `tree.ts` (pure plans, `validateTree`), `fsStore.ts` (`useFsStore`, `writeFile`, `batch(plans, contents?)`, in-memory `revisions`), `content.ts` (`detectFormat`, `IMAGE_FORMATS`, `AUDIO_FORMATS`, `VIDEO_FORMATS`, `FORMAT_MIME`), `hostFiles.ts` (`pickFiles`, `downloadBytes`), `path.ts` (`parsePath`, `isValidName`), `resolve.ts` (Terminal paths), `imageInfo.ts` (`readImageSize`, `imageSizeProblem`: header size check, max 4096×4096).
  - `filesystem/undoStore.ts`: `undoable` Finder actions and the Undo stack.
  - `clipboard/clipboardStore.ts`: in-memory clipboard, `copyTextToSystem`.
  - `notifications/notificationStore.ts`: `notify()`.
  - `backup.ts`: Back Up and Restore (`parseBackup`, `restoreBackup`).
  - `sound.ts`: generated alert beep.
- `src/shell/`: MenuBar (`menus.ts` builds menus, `findShortcut`, `typesCharacter`; `desktopMenu.ts`; `clock.ts`), Desktop (`wallpaper.ts`: pure time-of-day scene as a one-bit SVG data URL), Pets (`petLogic.ts` pure, `sprites.ts`, `DesktopPets`), Window, ContextMenu, Dialogs (`AlertDialog`; the store, `showAlert` and `attempt` are in `core/dialogs/alertStore.ts`), Notifications, `actions.ts` (`requestClose`, `unsavedWindows`), `editActions.ts` (Edit menu). Item drag and drop is `core/filesystem/fileDrag.ts`.
- `src/pwa/`: `sw.template.js` (service worker), `precache.ts` (`precacheList(files, base)`, `buildVersion`, `workerSource`, used by `vite.config.ts` to write `dist/sw.js`), `register.ts` (production builds only, at `BASE_URL`), `hosting.ts` (`sitePath`, `headerPolicy`, `metaPolicy`: build-time base path and `<meta>` CSP).
- `src/portfolio/` (not core; used by `App` and Welcome): `manifest.ts` (`parseManifest`), `profile.ts` (`safeUrl`, `parseProfile`, `PROFILE` from `profile.json`), `seed.ts` (`startPortfolio`, `seedPortfolio`, `restorePortfolio`; `kv` flags `portfolioSeeded`, `welcomeShown`), `open.ts` (`openPortfolioItem`, `openProject`: open items in the Portfolio folder by name), `ExternalLink.tsx`. `profile.json` has `projects` for Welcome's cards and the Tour. Content comes from `node tools/import-portfolio.mjs <path-to-JaimiePort-clone>`; commit `public/portfolio/` and `src/portfolio/profile.json`.
- `src/hooks/`: `useViewport`, `useFileUrl` (blob URLs for images, sounds and videos; optional `{ check }` sees the bytes first), `useReducedMotion`, `useLongPress` (tap to open and long press for touch and pen; `claimTapOpen`, `claimContextMenu`). Touch sizes live in `src/shell/touch.css`, inside `@media (pointer: coarse)`.
- `src/apps/<Name>/`: component, `manifest.ts`, a pure logic module, tests and its own CSS file; listed in `APPS` in `src/apps/index.ts`. Apps: Finder, Control Panels, About, Text Editor, Calculator, Image Viewer, Terminal, Music Player, Find, Keyboard Shortcuts, Code Editor, Photo Editor, Paint, Video Player, Welcome, Tour. Paint and Photo Editor keep pixels and Undo in a store keyed by window id (`paintDocs.ts`, `usePhotoStore`), not in window data.
- `src/components/ui/`: `Button`, `Checkbox`, `Radio`, `MenuList`, `Icon`.
- `src/themes/`: `system7-classic/theme.css` (default tokens under `:root, [data-theme='system7-classic']` and all shared rules), `patterns.ts`; `seven-2000`, `aero`, `modern`, `future` each a `theme.css` of token overrides scoped to `[data-theme='<id>']`; `themes.test.ts`.
- Communication is through typed Zustand stores. No event bus.

## System 7 design conventions

- These apply to System 7 Classic. The other themes are original styles: bundled Pixelify Sans or system font stacks only, no remote fonts or images, WCAG AA contrast.
- One-bit black and white. Use the theme's custom properties, preferring semantic ones (`--s7-line`, `--s7-hilite`, `--s7-hilite-ink`, `--s7-focus`, `--s7-window-bg`, `--s7-disabled`, ...) over `--s7-black` and `--s7-white`; never ad-hoc colours.
- 1px black borders, square windows with striped active title bars, close box left, zoom box right, grow box bottom right.
- Pixelify Sans only. Hard 1px drop shadows and dither patterns are fine; no soft gradients, blurred shadows, colour, rounded cards or SaaS styling.
- Icons: 16x16 strings in `icons.tsx` (`#` black, `.` white, space transparent), drawn originally. No Apple assets, names or logos; the disk is "Seven HD".
- CSS classes use the `s7-` prefix with BEM-style `__element` and `--modifier`. App and shell component styles go in the component's own CSS file, imported by it; `theme.css` is for custom properties and shared styles.
- Copy is short and plain, in the System 7 voice. Menu items that open a dialog end with an ellipsis.

## Themes and motion

- Add a theme: `src/themes/<id>/theme.css` overriding tokens, every rule scoped with `[data-theme='<id>']`; add the id to `ThemeId`, `THEME_IDS` and `THEME_LABELS` in `settings.ts`; import it in `main.tsx`; run `themes.test.ts`. Keep `--s7-menubar-h` at 20px (`MENU_BAR_HEIGHT`).
- `data-theme` is set by `App` from the validated setting; an unknown theme falls back to `system7-classic`.
- Anything animated: check `useReducedMotion()` and keep still (no loop) when it is true, put CSS transitions in `@media (prefers-reduced-motion: no-preference)`, make it a setting that can be turned off, stop timers and loops on unmount, pause rAF while the tab is hidden, and keep decorative layers `aria-hidden` with `pointer-events: none`.

## App conventions

- Manifest fields: `id` (`^[a-z][a-z0-9-]{0,39}$`, unique), `name`, `version`, `icon`, `description`, `component`, `window` (`width`, `height`, `minWidth`, `minHeight`, `resizable?`), plus optional `singleInstance`, `title(data)`, `fileTypes`, `menus(ctx)`, `hasUnsavedChanges(data)`.
- The component receives `AppContext`: `windowId`, `data`, `setData`.
- Keep per-window state in `data` via `setData`. Values in `data` are `unknown`: check types before use.
- Menu items only through `menus(ctx)`: `File` items are appended, `View` items replace the defaults.
- Shortcuts are `'⌥' + uppercase letter` (Option/Alt); digits can't be shortcuts. Shell letters work everywhere: N, O, W, G (File), Z, X, C, V (Edit). App letters work only in that app, so apps may share one but never a shell letter: F, R, T, Y, I, E (Finder), S (Save in Text Editor, Code Editor, Paint, Photo Editor), E (Code Editor Export), U (Undo in Paint and Photo Editor). Run `src/shell/MenuBar/shortcuts.test.ts` for clashes; it is the real check. In a text field, an Option key that types a special character runs only the active app's shortcuts.
- If closing a window can lose work, implement `hasUnsavedChanges(data)`; the close box, Close Window, Restart and Shut Down then ask.
- Use `notify()` for news that needs no answer; never the browser Notification API. Use `showAlert` for messages that need an answer; it plays the beep and respects the sound setting. Escape presses only a button labelled "Cancel" (or dismisses a one-button alert), so give destructive confirmations a Cancel button.
- No app-specific logic in `src/core/`.

## Window conventions

- Open windows only with `useWindowStore.getState().open(appId, data)`; it returns `null` for unknown apps.
- Every rectangle change goes through the store, which applies `clampRect` (title bar below the menu bar, at least 40px on screen, size within min and viewport).
- The active window is the one with the highest `z` (`selectActiveWindow`).
- Single-instance apps focus their existing window instead of opening another (switching to its desktop).
- `WindowState` has a `desktop` (1 to 4); windows open on `currentDesktop` and only that desktop's windows show. Untrusted numbers go through `validDesktop`.

## Filesystem interfaces

- Phases 2 to 6 are implemented on this branch; Phase 6 (experimental: themes, pets, wallpaper) is done. PWA and offline support, the portfolio, Video Player and touch support are done. The site is public on GitHub Pages under `/Jaimie7OS/` (`.github/workflows/pages.yml`, on push to `main`); the Cloudflare deployment (`wrangler.jsonc`) is historical and unused. The filesystem is in IndexedDB.
- Add an operation as a pure `plan…` function in `tree.ts` (returns a `Change` or throws `FsError`) plus a `useFsStore` method that commits it; test both.
- Each change is one transaction, serialized with `exclusive()`; `tree` updates only after the write succeeds. With `status: 'unavailable'` it works in memory and leaves stored data alone.
- Items are addressed by id. Names go through `checkName` (unique per folder, ignoring case). Paths, where used, go through `parsePath`.
- Apps open files by declaring `fileTypes`; they get `{ fileId }` in window data, check the node's detected `format` (never the extension), and read text with `readFile(id)` or images and sounds with `useFileUrl(fileId, formats)`. Save with `writeFile` or `addFile`. Treat bytes as untrusted.
- Claimed extensions: `txt` (Text Editor), images (Image Viewer), sounds (Music Player), `mp4` (Video Player), code and markup such as `js`, `ts`, `json`, `css`, `html`, `svg`, `md`, `py`, `sh`, `yaml` (Code Editor). Paint and Photo Editor have no `fileTypes`; they use their own File > Open choosers.
- Size-check images from the header (`imageSizeProblem`) before decoding.
- Terminal: own tokenizer, command allowlist, paths through `resolvePath`; `rm` moves to the Trash.
- Host files are touched only through `pickFiles` and `downloadBytes`, on a user action.
- Finder changes go through `undoable` so Edit > Undo can reverse them. Copies go through `planCopy` / `useFsStore.copy`.
- The clipboard is in memory; the system clipboard is only written, as text, through `copyTextToSystem` on a user gesture, and never read.

## Testing

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`, `npm run build` must all pass before a commit.
- Unit tests next to the code; jsdom with `fake-indexeddb` (`src/test-setup.ts`).
- e2e tests in `tests/e2e/`, run against `vite preview` with the production CSP at 1280x800. They start without the portfolio unless `test.use({ portfolio: true })`. Run once with `E2E_BASE=/Jaimie7OS/` for the Pages sub-path; CI doesn't run e2e. `touch.spec.ts` uses an emulated Pixel 7 (Chromium only).
- New app: registration test, component test, e2e test that opens it.
- New validator: tests for malformed, hostile and boundary input.
- Query by role and accessible name.

## Privacy

- Local-first: data only in IndexedDB database `seven-os`.
- No analytics, telemetry, accounts, backend, cloud sync, CDNs or third-party requests. Requests go only to the site's own origin (build files, the portfolio). External links (Welcome and Tour only) go through `ExternalLink`/`safeUrl` and open only on click.
- No encryption is provided; do not claim it.
- Update `PRIVACY.md` when a new kind of data is stored.

## Security

- Treat IndexedDB contents, window `data`, imported files and terminal input as untrusted. Validate on load and before write; fall back to defaults.
- Render as text. `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` are lint errors; do not disable the rules.
- Do not weaken the CSP in `public/_headers` (Phase 3 added only `blob:` to `img-src` and `media-src`). Create object URLs only through `useFileUrl`; the one exception is decoding into a canvas (Paint `decode`, Photo Editor `decodeImage`), which size-checks first and revokes the URL in a `finally`. Code Editor never runs or renders code. Keep fonts and assets same-origin (`assetsInlineLimit: 0`); themes load no remote fonts or images.
- Never hard-code `/` for same-origin URLs; use `import.meta.env.BASE_URL` or relative paths. `_headers` is the one CSP source; the build copies it into a `<meta>` tag (GitHub Pages sends no headers).
- Treat the fetched portfolio manifest and files as untrusted (`parseManifest`, size, format and image checks) and add them in one `fsStore.batch`.
- The service worker handles only same-origin `GET`s and caches only build files (not `portfolio/files/`); never add runtime caching of other origins, user data in Cache Storage or requests of its own. Test it with `npm run build && npm run preview`. `/sw.js` is `no-cache` in `_headers`.
- Apps are not sandboxed; review any app code as if it were core code.
- Handle IndexedDB failure by working in memory and telling the user.

## Code quality

- TypeScript strict with `noUncheckedIndexedAccess`; no `any`, no non-null assertions without a reason.
- Small, pure, testable functions; typed Zustand stores for state.
- Native, accessible elements; keyboard support for every action.
- Smallest change that solves the task; no speculative abstractions.
- Update `docs/` alongside behaviour or architecture changes.
- Never deploy, publish, change repository visibility or push without the owner's approval. Pushing to `main` deploys the public site.
