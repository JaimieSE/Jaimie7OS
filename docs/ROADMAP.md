# Roadmap

Each phase lists its scope and the acceptance criteria that must hold before it is called done. Every phase also requires typecheck, lint, unit tests, end-to-end tests and build to pass, and no new network calls, analytics or telemetry.

## Phase 1: desktop foundation (v0.1.0, done)

Scope: menu bar, desktop icons, window manager, Finder with sample data, Control Panels, About, settings persistence, System 7 classic theme, security headers.

Acceptance criteria:

- Windows open, close, focus, move, resize and zoom, and cannot be lost off screen, including after the browser window shrinks.
- Apps are registered from typed manifests; invalid or duplicate manifests are rejected.
- Finder browses the read-only sample tree in icon and list view; invalid paths show a "can't be found" message.
- Settings (pattern, menu blinking, sound, icon positions) survive a reload, are validated on load and on update, and the app still works when IndexedDB is blocked, with a visible note.
- Menu shortcuts use Option plus a letter.
- The Content-Security-Policy in `public/_headers` is applied by `vite preview` and the app runs under it.
- No Apple fonts, icons or artwork.

## Phase 2: virtual filesystem (implemented on this branch, not yet released)

Scope (all implemented):

- Filesystem stored in IndexedDB (the `seven-os` database, tables `nodes` and `contents`), replacing Finder's sample data.
- Create, delete, rename and move files and folders.
- Finder integration: New Folder, rename in place, drag to move, live updates across Finder windows.
- Trash: move to Trash, Put Away, Empty Trash with confirmation.
- File associations through manifest `fileTypes`.
- Import files from the host computer and export them.
- Backup and restore of all SEVEN OS data as one file.

Acceptance criteria:

- Every name passes `checkName` / `isValidName`; `/`, `.`, `..`, control characters, empty and over-long names are rejected with a clear message. Items are addressed by id, not path.
- Data survives reload; a failed write leaves the filesystem consistent.
- Deleting goes to Trash; nothing is removed for good until Empty Trash is confirmed.
- Imported files are size-limited, stored as data and displayed as text or images only, never executed or rendered as HTML.
- A backup can be restored into a fresh browser profile and produces the same tree. Restore validates the file and rejects malformed input without changing existing data.
- Opening a file launches the app registered for its extension, or shows an alert if none is.

Not done in Phase 2:

- No multi-tab sync. Each tab keeps its own copy of the tree and plans changes against it, so two open tabs can overwrite or hide each other's changes until reload. A change planned against a stale tree (for example two items given the same name, or an item put into a folder the other tab deleted) can leave stored data that fails its checks on the next load, which then starts in memory.
- No viewers or editors. These arrived in Phase 3.
- PWA and offline support came later (see Cross-cutting items below).

## Phase 3: apps (implemented on this branch, not yet released)

Scope (all implemented):

- Text Editor for plain text (`.txt`) files: open, edit, Save (⌥S), Revert to Saved…, new documents.
- Calculator: keypad and keyboard, a pure reducer with no `eval`.
- Image Viewer for PNG, JPEG, GIF and WebP files, at actual size or fitted to the window.
- Terminal with an allowlist of commands (`help`, `ls`, `cd`, `pwd`, `cat`, `mkdir`, `rm`, `mv`, `echo`, `clear`) that act only on the virtual filesystem.
- Music Player for MP3, WAV, Ogg and FLAC files.
- Supporting changes: `writeFile` and in-memory file revisions, audio format detection, `useFileUrl`, the unsaved-changes contract (`hasUnsavedChanges`, `requestClose`, warnings on Restart and Shut Down), typed paths (`resolve.ts`), Escape pressing only Cancel in alerts, and Option shortcuts that leave special characters alone in text fields.

Acceptance criteria (met):

- Each app is a manifest plus component, registered in `src/apps/index.ts`, with unit, component and end-to-end tests.
- Text Editor opens, edits and saves `.txt` files, warns on closing with unsaved changes, and renders content as text in a `<textarea>`.
- Terminal parses input itself; unknown commands are refused; there is no `eval`, no shell, no network access and no access to host files. Paths are resolved by `resolve.ts`, with every name checked by `isValidName`, and changes go through the filesystem store's plans. `rm` moves to the Trash.
- Image Viewer and Music Player load only files from the virtual filesystem whose detected format they support, through object URLs that are revoked when the window closes or the file changes. The CSP adds only `blob:` to `img-src` and a new `media-src 'self' blob:`; the change has been reviewed (see [SECURITY.md](../SECURITY.md)).

Not done in Phase 3:

- No Save As and no choice of folder. New Text Editor documents are saved to Documents (or Seven HD if Documents is gone) as "untitled.txt", "untitled 2.txt" and so on; rename or move them in Finder.
- The same file can be open in two Text Editor windows; each saves its own text and the last save wins.
- Terminal has no pipes, globbing, redirection, variables or command chaining, by design, and no tab completion. Its output and history last only while its window is open.
- Music Player plays one file per window; there is no playlist.
- Image Viewer has no zoom beyond Actual Size and Fit in Window.
- The multi-tab caveat from Phase 2 still applies: two tabs can overwrite each other's files.
- PWA and offline support came later (see Cross-cutting items below).

## Phase 4: advanced desktop (implemented on this branch, not yet released)

Scope (all implemented):

- Edit menu: Undo ⌥Z, Cut ⌥X, Copy ⌥C, Paste ⌥V and Clear, acting on the focused text field or on Finder items. An in-memory SEVEN OS clipboard (`src/core/clipboard/`); Finder Copy and Paste duplicate items (`planCopy`, `useFsStore.copy`), Cut and Paste move them.
- Undo for Finder changes (`src/core/filesystem/undoStore.ts`): Rename, Move, Move to Trash, Put Away, New Folder and Paste, up to 20 steps per session.
- Window snapping (`src/core/windows/snap.ts`): edges snap to the screen and to neighbouring windows while dragging; dragging to the left or right edge, or Special > Snap Window Left / Right, fills that half.
- Four desktops (`desktops.ts`, `currentDesktop` and each window's `desktop` in the window store): Special > Desktop 1 to 4 and Move Window to Desktop, with the current desktop shown in the menu bar.
- Find (File > Find…, ⌥G): searches names and the contents of text documents, optionally including the Trash.
- In-app notifications (`notify()`) for Back Up…, Empty Trash, Import… and Text Editor saves.
- A Keyboard Shortcuts window that lists every shortcut, generated from the menus.
- Customisation in Control Panels: icon size (large or small, for the desktop and Finder's icon view), menu bar clock (show or hide, 12- or 24-hour, seconds), and 14 desktop patterns.

Acceptance criteria (met):

- Shortcuts stay on Option plus a letter, have no conflicts, and are listed in a help window: `src/shell/MenuBar/shortcuts.test.ts` builds the menus with every app active and fails on a clash, a shortcut that isn't ⌥ plus a capital letter, one its key can't reach, a shortcut missing from the Keyboard Shortcuts list, or an app reusing a letter that works everywhere. The Keyboard Shortcuts window (SEVEN menu) is built from the same menus.
- Snapping and desktop switching never place a window where its title bar cannot be reached: every snapped rectangle goes through `clampRect`, and switching to a desktop or moving a window to one re-clamps its windows. Unit tests in `snap.test.ts` and `windowStore.test.ts`, and `tests/e2e/desktops.spec.ts`, check this.
- Search runs locally and covers file names and plain-text contents: `searchTree` reads only through the filesystem store, matches names and the contents of files detected as text (strict UTF-8), and is capped at 20 MB of text and 200 results.
- Notifications are in-app only: `notify()` shows a notice in the page. The browser Notification API is never used and no permission is requested; a component test scans the source for it and an e2e test checks no permission is granted.
- Clipboard works between SEVEN OS apps (text copied in one window pastes into any text field in another). The system clipboard is only written, as text, with `navigator.clipboard.writeText`, from a menu choice or shortcut; it is never read, so there is no permission prompt.
- All new settings (`iconSize`, `clockFormat`, `showSeconds`, `showClock`, the new patterns) are checked by `validateSettings` and fall back to defaults, like the existing ones; window `desktop` numbers are checked by `validDesktop`.

Not done in Phase 4:

- Undo covers only Finder changes. Typing is undone with the browser's own Undo (Ctrl+Z or Cmd+Z); the Edit menu shows "Can't Undo" in a text field. Terminal changes aren't undoable, and Undo is in memory only. There is no Redo.
- The Edit menu's shortcuts don't run in a text field when Option types a character there (as on a Mac, or a dead key); the Edit menu itself still works.
- Finder's inline rename field can't use the Edit menu with the mouse, because opening a menu ends the rename, and shortcuts aren't passed on while renaming.
- Finder has a single selection, so Cut, Copy and Paste act on one item at a time. Clear is always disabled in Finder.
- "Move Window to Desktop" always goes to the next desktop (wrapping from 4 to 1); there is no choice of desktop, and desktops have no shortcuts (digits can't be shortcuts). The current desktop isn't kept across a reload, as windows aren't.
- Only left and right halves snap; there are no quarters or top-half snapping.
- Icon positions aren't converted between icon sizes; switching size keeps the saved positions, clamped to the screen. Clean Up Desktop lays them out again.
- The menu bar clock uses a fixed format ("3:07 PM" or "15:07"), not the locale's.
- Find searches only text documents' contents, not other formats, and stops at 20 MB of text and 200 results. Its tree helpers (`isInside` and friends, used across Finder and the Edit menu too) assume the tree has no cycles; `validateTree` guarantees that for everything loaded or restored, and Find's own walk also skips repeats.
- Notifications are in memory only; there is no notification history.
- The multi-tab caveat from Phase 2 still applies.
- PWA and offline support came later (see Cross-cutting items below).

## Phase 5: creative apps (implemented on this branch, not yet released)

Scope (all implemented):

- Paint: one-bit pictures up to 1024 × 1024, in the spirit of the classic paint programs. Select, Pencil, Eraser, Brush (round or square, three sizes), Paint Bucket, Line, Rectangle and Oval (outlined or filled), with the desktop patterns as fill patterns. File > New Picture…, Open Picture…, Save (⌥S, as PNG), Export…, Undo Paint (⌥U, 8 steps), Invert Selection and Clear Selection; View > Actual, Double or Quadruple Size.
- Photo Editor: PNG, JPEG, GIF and WebP photos up to 4096 × 4096. Brightness and contrast sliders, Invert, Grayscale, Threshold, Rotate Left and Right, Flip Horizontal and Vertical. File > Open Photo…, Save (⌥S), Export…, Undo Adjustment (⌥U, 10 steps within 256 MB); View > Fit in Window or Actual Size. Image Viewer's File > Edit in Photo Editor opens the shown image.
- Code Editor: highlighting for JavaScript, TypeScript, JSON, CSS, HTML, XML (and SVG), Python, Markdown, shell scripts and YAML, chosen from the file name or View; line numbers, auto-indent, Tab to indent, Wrap Lines. File > New Code Document, Save (⌥S), Revert to Saved…, Export… (⌥E). Reading and saving are shared with Text Editor.
- Supporting changes: image sizes read from file headers before decoding (`src/core/filesystem/imageInfo.ts`), an optional `check` for `useFileUrl`, Image Viewer refusing images over 4096 × 4096, and new icons.

Acceptance criteria (met):

- Files are saved to and opened from the virtual filesystem: Paint saves PNG through `writeFile` or `addFile`; Photo Editor writes PNG and JPEG back and saves GIF and WebP as a new "… edited.png" next to the original; Code Editor saves through Text Editor's `saveDocument`. Each app warns before closing with unsaved changes.
- The code editor highlights code without executing it and without `innerHTML`: the tokenizer returns plain tokens, rendered as React text in `<span>`s. HTML and SVG are shown as text, never rendered.
- Large images are size-checked before decoding: `imageSizeProblem` reads the width and height from the header and refuses anything over 4096 × 4096 or damaged, in Image Viewer, Photo Editor and Paint (which also refuses anything over 1024 × 1024). Photo adjustments run in chunks (`applyChunked`) and slider previews are debounced and cancellable, so the UI stays responsive.
- Export to the host computer works through the Phase 2 export path: each app's Export… uses `downloadBytes` (`application/octet-stream`).

Not done in Phase 5:

- Photo Editor has a pure crop function (`crop`, `clampCrop` in `adjust.ts`) but no way to drag out a crop rectangle, so there is no Crop command yet.
- Paint and Photo Editor have their own Undo (File > Undo Paint and Undo Adjustment, ⌥U), held in memory per window. The shell's Edit > Undo doesn't reach them, and there is no Redo.
- Paint and Photo Editor don't declare `fileTypes`, because Image Viewer opens images from Finder. Open a picture from their own File > Open choosers (which list image files outside the Trash), or use Image Viewer's Edit in Photo Editor.
- Paint is one-bit only: colour and grey images are dithered to black and white when opened. It saves only PNG; opening another format makes a new picture saved to Documents. There is no text tool, no resize and no Save As.
- Photo Editor's Save keeps the file's format (JPEG at quality 0.92); there is no choice of format or folder.
- Code Editor highlights the first 200 KB of a document and shows the rest as plain text. Highlighting is a hint from a simple tokenizer, not a parser; there is no find and replace, no folding and no checking. `.txt` files still open in Text Editor.
- The multi-tab caveat from Phase 2 still applies.
- PWA and offline support came later (see Cross-cutting items below).

## Phase 6: experimental (implemented on this branch, not yet released)

Scope (all implemented):

- Themes: SEVEN OS 2000, Aero, Modern and Future, chosen in Control Panels > Theme alongside System 7 Classic. Each is one stylesheet, `src/themes/<id>/theme.css`, that overrides the shared custom properties under `[data-theme='<id>']`, plus a few rules scoped the same way.
- Desktop pets: one original one-bit cat that walks along the bottom of the desktop, sits and sleeps (Control Panels > Desktop extras > Desktop pets, off by default).
- Dynamic wallpaper: a one-bit dithered scene of sky, sun or moon and hills that follows the time of day (Control Panels > Desktop extras > Wallpaper changes with the time of day, off by default).
- Supporting changes: semantic custom properties in the classic `theme.css` (`--s7-line`, `--s7-hilite`, `--s7-window-bg` and others) so every theme can restyle the shared rules; `useReducedMotion` (`src/hooks/useReducedMotion.ts`); Control Panels' window is 680 pixels high.
- Fixes from review: a menu closed mid-blink no longer runs its item later (`MenuList.tsx` clears the blink timer); opening a folder that is already open brings its Finder window to the front, switching desktop if needed (`openItem` in `finderActions.ts`); a long context menu starts below the menu bar instead of off the top of the screen (`ContextMenu.tsx`).

Acceptance criteria (met):

- Themes switch through `data-theme` and CSS custom properties without reloading: `App` sets `data-theme` on `<html>` from the theme setting, and `ControlPanels.test.tsx` and `tests/e2e/themes.spec.ts` switch through every theme with the Control Panels window still open, then reload and find the choice kept. Themes use only bundled Pixelify Sans or the system font stack (`system-ui`), and no images or fonts from elsewhere: `src/themes/themes.test.ts` checks that each theme has a stylesheet imported by `main.tsx`, that each non-classic theme styles only `[data-theme='<id>']`, and that no stylesheet uses `@import`, a non-`data:` `url()` or a remote address.
- Theme choice is validated like other settings and falls back to System 7 Classic: `validateSettings` accepts only an id in `THEME_IDS`; `settings.test.ts` and an e2e test check that an unknown stored theme starts System 7 Classic.
- Pets and wallpaper can be turned off and respect `prefers-reduced-motion`: both are Control Panels checkboxes, off by default. Turning the pet off removes it and stops its animation loop; with reduced motion it sits still with no loop at all. Turning the wallpaper off restores the pattern at once and stops its timer; it fades between minutes only when motion is allowed. Unit, component and e2e tests (`petLogic.test.ts`, `DesktopPets.test.tsx`, `wallpaper.test.ts`, `Desktop.test.tsx`, `pets.spec.ts`, `wallpaper.spec.ts`) check each of these.

Not done in Phase 6:

- The wallpaper follows fixed times, not real sunrise and sunset: night until 05:00, dawn until 07:00, day until 18:00, dusk until 20:00. No location is used.
- There is one pet, a cat, and nothing else to choose. It walks only along the bottom of the desktop and doesn't react to the pointer or to windows.
- Themes change colours, frames, controls and fonts, not icons: the pixel art is the same in every theme (Future only recolours it). Desktop patterns and the wallpaper stay one-bit art, recoloured by blend modes in the non-classic themes.
- Themes keep the 20-pixel menu bar (`--s7-menubar-h`), because window geometry (`MENU_BAR_HEIGHT`) depends on it.
- System 7 Classic's disabled grey (`#808080` on white) is 3.95:1, below the 4.5:1 AA level for text; it is kept for the classic look. The other themes' disabled text meets 4.5:1.
- The multi-tab caveat from Phase 2 still applies.
- PWA and offline support came later (see Cross-cutting items below).

There is no Phase 7. PWA and offline support are implemented on this branch. SEVEN OS is now the owner's public portfolio, hosted on GitHub Pages (see Cross-cutting items below).

## Cross-cutting items

### Public portfolio on GitHub Pages (implemented on this branch)

- SEVEN OS is public, at https://jaimiese.github.io/Jaimie7OS/. It replaces the private Cloudflare deployment below.
- `.github/workflows/pages.yml` runs on every push to `main` (and by hand): `npm ci`, typecheck, lint, unit tests, `npm run build:pages`, then deploys `dist/` with GitHub's own Pages actions. It needs Settings > Pages > Source set to "GitHub Actions". The e2e suite is not run there; run `npm run e2e`, and once with `E2E_BASE=/Jaimie7OS/`, before pushing to `main`.
- The site lives under `/Jaimie7OS/`. `vite.config.ts` takes the base path from `SEVEN_BASE`, else `/Jaimie7OS/` for `--mode pages`, else `/`, and checks it with `sitePath` (`src/pwa/hosting.ts`). The manifest uses relative paths, and the service worker is registered at the base path and scoped to it.
- Pages can't send `public/_headers`, so every build carries the same Content-Security-Policy in a `<meta>` tag (without `frame-ancestors`, which `<meta>` can't carry) and a `no-referrer` meta tag. The other headers aren't sent on Pages (see [SECURITY.md](../SECURITY.md)).
- Acceptance: `tests/e2e/pages.spec.ts` checks the meta policy, that it alone blocks inline script, the manifest and worker scope under the base path, and starting offline there.
- Deploying, publishing or changing the repository's visibility still needs the owner's approval; pushing to `main` deploys.

### Portfolio content (implemented on this branch)

- `tools/import-portfolio.mjs` builds `public/portfolio/` (a manifest, the files it lists and a photo) and `src/portfolio/profile.json` from a clone of the owner's JaimiePort repository.
- On a first visit, `src/portfolio/seed.ts` copies the files into a "Portfolio" folder in Seven HD, checked and written as one change, and opens the Welcome app. Welcome shows the owner's profile, a card for each project and links, and has Take the Tour and Restore Portfolio, which adds a fresh copy.
- The Tour app walks a visitor through the work in six steps, opening real windows (the featured project's Read Me and video, another project, About Me, Skills and Experience, the Portfolio folder) and closing each step's windows on the next.
- Acceptance: `tests/e2e/portfolio.spec.ts` checks the first visit, the folder's contents opening in their apps, that the next visit opens neither Welcome nor a second copy, Restore Portfolio, and Welcome on a phone-sized screen; links are shown but never fetched. `tests/e2e/tour.spec.ts` steps through the Tour and opens a project card.

Not done:

- A new portfolio version never replaces a visitor's existing Portfolio folder; they are told and can choose Restore Portfolio.
- Posters and papers (PDFs) are links to the JaimiePort site, since SEVEN OS has no PDF viewer.

### Video Player (implemented on this branch)

- Plays MP4 files from Seven HD with the browser's own controls. `detectFormat` recognises MP4 video by its `ftyp` box and brand (`mp4`); audio-only M4A and HEIC or AVIF images are not MP4 video.
- Not done: no other video formats, no playlist. Whether a file plays depends on the browser's codecs.

### Touch screens (implemented on this branch)

- On phones and tablets a tap opens desktop icons and Finder items, and a long press shows the desktop's or an icon's context menu (`src/hooks/useLongPress.ts`). In Finder a long press only selects, so items are moved with Edit > Cut and Edit > Paste.
- `src/shell/touch.css` makes hit areas larger only under `@media (pointer: coarse)`; the menu bar stays 20 pixels, with larger invisible hit areas. Nothing changes with a mouse.
- Acceptance: `tests/e2e/touch.spec.ts` runs on an emulated Pixel 7 in Chromium. Not tested on Safari or other WebKit browsers.
- Not done: dragging items is built for a mouse; with a finger, move items with Edit > Cut and Paste.

### Deployment to Cloudflare (historical, superseded)

- This was the owner's private instance: a Cloudflare Worker with static assets (`wrangler.jsonc`, deploy command `npx wrangler deploy`) behind Cloudflare Access. The owner no longer uses it, and the site is now public on GitHub Pages, so the earlier rule that SEVEN OS is for the owner's use only, with Access as the only gate, no longer applies.
- `wrangler.jsonc` is still in the repository but unused unless someone deploys it again. Hosts that apply `public/_headers` (Cloudflare Workers static assets or Pages) would also send the headers GitHub Pages can't.
- The manifest link still has `crossorigin="use-credentials"`, from the Access login; on GitHub Pages it is harmless.

### PWA and offline support (implemented on this branch, not yet released)

Scope (all implemented):

- Web app manifest (`public/manifest.webmanifest`) with icons rendered from the original `favicon.svg` (`public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`), linked from `index.html` with a `theme-color`.
- A service worker built from `src/pwa/sw.template.js` into `dist/sw.js` at build time, listing every file of the build. It is registered only in production builds (`src/pwa/register.ts`, called from `main.tsx`).

Acceptance criteria (met):

- After one visit, the desktop loads with the network disabled: `tests/e2e/offline.spec.ts` reloads offline and finds the desktop, the menu bar and the bundled font.
- Updates are picked up on the next visit: pages are fetched network first, and a new build has a new cache version, so its worker installs and replaces the old cache. The e2e test changes the served page, sees it on reload, then still starts offline.
- The service worker caches only same-origin build files and makes no other requests: it handles only `GET` requests to its own origin, and the e2e test checks that the one `seven-os-…` cache holds only same-origin URLs and no `sw.js`, source maps or `_headers`. `precache.test.ts` checks the file list drops unsafe names, and that the template has no other addresses, `importScripts` or `eval`.
- CSP remains strict: unchanged. `default-src 'self'` already covers the worker and the manifest.

Not done:

- No in-app "update available" message. A tab left open keeps running the old version until it is reloaded.
- The install prompt is the browser's own; SEVEN OS adds no install button.
- `npm run dev` doesn't register the worker, so offline behaviour can only be tried on a production build.
