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
- PWA and offline support are still pending (see below).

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
- PWA and offline support are still pending (see below).

## Phase 4: advanced desktop

Scope: keyboard shortcuts across apps, window snapping, multiple desktops, search across the filesystem, notifications, clipboard (Edit menu Cut, Copy, Paste, Undo), further customisation (icon sizes, menu bar options, more patterns).

Acceptance criteria:

- Shortcuts stay on Option plus a letter, have no conflicts, and are listed in a help window.
- Snapping and desktop switching never place a window where its title bar cannot be reached.
- Search runs locally and covers file names and plain-text contents.
- Notifications are in-app only; no browser notification permission is requested without a user action.
- Clipboard works between SEVEN OS apps; use of the system clipboard needs a user gesture and is text-only.
- All new settings are validated like the existing ones.

## Phase 5: creative apps

Scope: paint (one-bit, in the spirit of MacPaint), code editor with syntax highlighting, photo editor with basic adjustments.

Acceptance criteria:

- Files are saved to and opened from the virtual filesystem.
- The code editor highlights code without executing it and without `innerHTML`.
- Large images are size-checked before decoding; the UI stays responsive.
- Export to the host computer works through the Phase 2 export path.

## Phase 6: experimental

Scope:

- Themes: SEVEN OS 2000, Aero, Modern, Future, each selectable in Control Panels alongside System 7 classic.
- Desktop pets.
- Dynamic wallpaper.

Acceptance criteria:

- Themes switch through `data-theme` and CSS custom properties without reloading, and use only original or properly licensed fonts and artwork.
- Theme choice is validated like other settings and falls back to System 7 classic.
- Pets and wallpaper can be turned off and respect `prefers-reduced-motion`.

## Cross-cutting items

### Deployment to Cloudflare Pages (after Phase 1, before Phase 2 is released)

- Static build from `dist/` with `public/_headers` applied.
- Acceptance: the deployed site returns the CSP and other headers from `_headers`, loads with no CSP violations in the console, and makes no requests to other origins.
- Deployment, publishing or making the repository public needs the owner's approval.

### PWA and offline support (pending; Phase 2 or later)

- Web app manifest and a service worker that caches the built assets so SEVEN OS starts offline.
- Acceptance: after one visit, the desktop loads with the network disabled; updates are picked up on the next visit; the service worker caches only same-origin build assets and makes no other requests; CSP remains strict.
