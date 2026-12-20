# Architecture

SEVEN OS is a single-page React app with no backend. This document describes how the code is organised (Phase 1, plus the Phase 2 filesystem on this branch) and how it is expected to grow.

## Layout of the source

| Folder | Contents |
| --- | --- |
| `src/core/` | OS services with no UI: app registry, window manager, settings, persistence, the virtual filesystem, backup and restore, sound. |
| `src/shell/` | The desktop UI: menu bar, desktop and icons, windows, context menu, alert dialogs, shell actions (`actions.ts`) and item drag and drop (`fileDrag.ts`). |
| `src/apps/` | One folder per app. `src/apps/index.ts` lists every app. |
| `src/components/ui/` | Shared controls (`Button`, `Checkbox`, `Radio`), `MenuList` and the pixel-art `Icon` set. |
| `src/themes/system7-classic/` | The only theme: `theme.css` and the desktop patterns. |
| `src/hooks/` | Shared React hooks (`useViewport`). |

`src/main.tsx` loads the font and theme CSS, calls `registerApps()`, then renders `App`. `App` loads settings and the filesystem, sets `data-theme` on the `<html>` element and shows the start-up screen, the desktop or the shut-down screen depending on the desktop phase.

## Core services

### App registry

`src/core/applications/registry.ts` holds a registry of `AppManifest` objects (`src/core/applications/types.ts`). Apps are registered at build time: `src/apps/index.ts` imports each manifest into the `APPS` array and `registerApps()` registers them at start-up. There is no runtime install or plugin loading.

`register()` rejects a manifest if:

- its `id` does not match `^[a-z][a-z0-9-]{0,39}$`,
- the id is already registered,
- its default window size is smaller than its minimum size.

`get(id)` returns `undefined` for unknown ids and never throws. `list()` returns every app, in registration order; the SEVEN (system) menu is built from it.

A manifest has:

- `id`, `name`, `version`, `icon` (an `IconName`), `description`
- `component`: a React component that receives an `AppContext` (`windowId`, `data`, `setData`)
- `window`: `width`, `height`, `minWidth`, `minHeight`, and optional `resizable` (default `true`)
- `singleInstance` (optional): launching again focuses the existing window
- `title(data)` (optional): window title derived from the window's data; defaults to `name`
- `fileTypes` (optional): lowercase extensions the app opens. `forFile(name)` returns the first registered app whose `fileTypes` contains the name's extension (case-insensitive), or `undefined`
- `menus(ctx)` (optional): items for the File and View menus while one of the app's windows is active

### Window manager

`src/core/windows/windowStore.ts` is a Zustand store that knows nothing about specific apps. It looks up the manifest only to read window sizes and `singleInstance`.

Actions: `open(appId, data?)`, `close`, `closeAll`, `focus`, `move`, `resize`, `toggleZoom`, `setData`, `fitAll`.

- `open` returns the new window id, the existing id for a single-instance app, or `null` for an unknown app. New windows cascade from the top left.
- Stacking order is a `z` number per window. `focus` gives the window the next `z`. `selectActiveWindow` returns the window with the highest `z`.
- `toggleZoom` stores the previous rectangle in `unzoomed` and restores it on the next toggle. Resizing clears it.
- `fitAll` re-clamps every window; the desktop calls it when the browser viewport changes size.
- Each window has a `data` object that holds the app's per-window state (Finder keeps `folderId`, `view`, `selected`, `renaming` and `title` there). `setData` merges a patch into it.

`src/core/windows/geometry.ts` has the pure function `clampRect`, used for every open, move, resize and zoom. It keeps the title bar below the menu bar and at least 40 pixels of the window on screen, and keeps the size between the minimum and the viewport.

### Settings and persistence

- `src/core/persistence/db.ts` opens one Dexie database named `seven-os`. Version 1 has a key-value table, `kv`, read and written through `readValue` and `writeValue`. Version 2 adds the filesystem tables `nodes` (item records, indexed by `id` and `parentId`) and `contents` (file bytes by `id`), which only the filesystem store and Restore use.
- `src/core/settings/settings.ts` defines `Settings` (theme, desktop pattern, menu blinks, sound on or off, desktop icon positions) and `validateSettings`. Stored data is treated as untrusted: each field is checked and anything invalid falls back to its default.
- `src/core/settings/settingsStore.ts` loads settings at start-up and validates them again on every `update` before saving. If IndexedDB is unavailable (private browsing, blocked storage, full disk) or a write fails, `storage` becomes `'unavailable'`, settings stay in memory for the session, and Control Panels shows a note saying changes will not be kept.

### Sound

`src/core/sound.ts` generates a short square-wave beep with the Web Audio API. It plays when an alert is shown and respects the sound setting. There are no audio files.

### Filesystem

The virtual filesystem lives in `src/core/filesystem/` and never refers to files on the host computer.

- **Tree** (`tree.ts`): pure data and functions. An `FsNode` has `id`, `parentId`, `name`, `kind` (`folder` or `file`), `format` (files only), `size`, `created`, `modified` and, for items in the Trash, `trashedFrom`. The tree is a map of nodes keyed by id. Two fixed folders have no parent: `ROOT` (`'root'`, shown as Seven HD) and `TRASH` (`'trash'`). Other ids are `crypto.randomUUID()` values.
- **Names**: `checkName` trims a name and rejects empty names, names over 255 characters, `/`, `.` and `..`, and control characters (through `isValidName`). Names are unique within a folder, ignoring case; new folders and imported files get a numbered name ("untitled folder 2") instead of clashing, while Rename and Move refuse a clash.
- **Plans**: each operation is a pure `plan…` function (`planCreateFolder`, `planAddFile`, `planRename`, `planMove`, `planTrash`, `planRestore`, `planEmptyTrash`) that checks the tree and returns a `Change` (`put` nodes and `remove` ids), or throws an `FsError` whose message is written for the user. `applyChange` applies a change to a tree. Seven HD and the Trash can't be renamed, moved or trashed; nothing can be created in the Trash; a folder can't move into itself; moving onto the Trash is the same as Move to Trash.
- **Trash and Put Away**: Move to Trash records the old folder in `trashedFrom` and renames the item if the Trash already has that name. Put Away returns it there, or to Seven HD if that folder is gone or is itself in the Trash. Empty Trash removes everything inside the Trash, records and bytes.
- **Store** (`fsStore.ts`): the Zustand store `useFsStore` holds `tree` and `status` (`loading`, `ok`, `unavailable`). Every change is planned against the latest tree and written in one Dexie transaction over `nodes` and `contents`; the in-memory tree is updated only after the write succeeds, so a failed write changes nothing and the user sees "The disk couldn't be updated, so nothing was changed." Changes are serialized with `exclusive()`, so each one is planned after the previous one has finished.
- **Loading**: stored records are checked by `validateTree`, which rejects the whole list on any bad field, duplicate id, missing parent, cycle or name clash. An empty database is seeded with Seven HD (System Folder, Documents with `Welcome.txt`) and an empty Trash.
- **In-memory fallback**: if IndexedDB is unavailable or the stored records fail validation, `status` becomes `unavailable`, a fresh seeded tree is used, file bytes are kept in a memory map, and Finder shows "Changes won't be saved". Stored data is left untouched, and changes (including a Restore) last only until the tab closes.
- **Contents** (`content.ts`): records and bytes are kept in separate tables so listings stay small. `detectFormat` decides a file's `format` (`text`, `png`, `jpeg`, `gif`, `webp` or `binary`) from its bytes only, never its name. `readFile(id)` returns a file's bytes and fails if they are missing or their length doesn't match the record. Imports are limited to 5 MB per file (`MAX_IMPORT_BYTES`).
- **Host files** (`hostFiles.ts`): the only places SEVEN OS touches the host computer, and only on a user action. `pickFiles` opens the browser's file picker; `downloadBytes` saves bytes as a download, always as `application/octet-stream`.
- **Paths** (`path.ts`): `parsePath` and `isValidName` define virtual paths (absolute, `/`-separated, no `.` or `..`, no control characters, names up to 255 characters, depth up to 64). The Phase 2 store addresses items by id; `isValidName` is used for names, and `parsePath` is kept for path input such as the Phase 3 terminal.

### Backup and restore

`src/core/backup.ts` writes a backup as one JSON object: `format: 'seven-os-backup'`, `version: 1`, `created`, `settings`, `items` (every node) and `contents` (file bytes in base64, keyed by id). `parseBackup` checks everything before any change: the format and version, the items through `validateTree`, every file's contents (present, valid base64, the recorded size), no contents without a file, and the settings through `validateSettings` (invalid settings fall back to defaults rather than rejecting the backup). Restore reads files up to 200 MB (`MAX_BACKUP_BYTES`), asks for confirmation, closes all windows, then `replaceEverything` replaces `nodes`, `contents` and the settings in one transaction.

## Communication between parts

There is no global event bus. Parts communicate through Zustand stores (window, settings, filesystem, desktop, alert), which are typed and easy to test. Shell code calls store actions directly; apps receive their window data and `setData` through `AppContext`, and may read other stores when they need to (About reads the window count and storage status; Finder reads the filesystem store). An event bus should be added only when a real cross-app need appears that stores do not cover.

## Shell

- **Menu bar** (`src/shell/MenuBar/`): `buildMenus` produces the SEVEN, File, Edit, View and Special menus from the active window and desktop selection. An app's `menus(ctx)` result is appended to File and replaces View. Items not yet implemented are shown disabled. Shortcuts are Option (Alt) plus a letter, matched by `findShortcut`, so they do not clash with the browser's Ctrl and Cmd shortcuts.
- **Desktop** (`src/shell/Desktop/`): the fixed desktop items (Seven HD, Control Panels, About SEVEN OS, Trash), grid snapping and saved icon positions. Items with a `dropFolderId` (Seven HD and Trash) accept dragged items and move them into that folder.
- **Window** (`src/shell/Window/Window.tsx`): title bar, close and zoom boxes, dragging and resizing. It renders the app's component inside.
- **Dialogs** (`src/shell/Dialogs/`): one modal alert at a time through `showAlert`. `attempt(action)` runs an action and shows any failure as an alert: an `FsError` message as written, anything else as "Something went wrong, so nothing was changed."
- **Actions** (`src/shell/actions.ts`): open app, open selected icon, clean up desktop, restart, shut down, Empty Trash… (with confirmation), Back Up… and Restore… (with confirmation).
- **Drag and drop** (`src/shell/fileDrag.ts`): `dragItemProps` and `dropIntoProps` move items between folders using a private drag type, so drops from outside the browser are ignored.

## Theme architecture

The theme is selected by the `data-theme` attribute on `<html>`. `src/themes/system7-classic/theme.css` defines colours, font, text sizes and bar heights as CSS custom properties under `[data-theme='system7-classic']`; the component rules use those properties. Desktop patterns are 8x8 one-bit bitmaps in `patterns.ts`, drawn as SVG data URLs.

Only `system7-classic` exists. `validateSettings` always returns it, whatever is stored. Future themes are listed in [ROADMAP.md](ROADMAP.md) (Phase 6); see [DEVELOPMENT.md](DEVELOPMENT.md#add-a-future-theme) for how one would be added.

The font is Pixelify Sans (SIL Open Font License), bundled through @fontsource. Vite's `assetsInlineLimit` is `0` so fonts are emitted as files rather than `data:` URLs, which keeps the Content-Security-Policy's `font-src 'self'` working.

## App boundaries

- An app lives in `src/apps/<Name>/` and is described by its manifest.
- An app keeps per-window state in its window `data`, not in module-level variables.
- An app adds menu items only through `menus(ctx)`, and only to File and View.
- The window manager and shell must not contain app-specific logic, with two current exceptions in the shell: File > New Finder Window and the desktop items, both of which open Finder.
- Known coupling: the shell now depends on the filesystem store for Special > Empty Trash…, Back Up… and Restore…, the Seven HD and Trash drop targets, and drag and drop in Finder windows. This is OS-level, not app-specific, but it means shell changes can affect the filesystem.
- Apps run in the same JavaScript context as the OS. The registry is an organisational boundary, not a security sandbox (see [SECURITY.md](../SECURITY.md)).

## Hosting

The build is a static site in `dist/`. `public/_headers` sets the Content-Security-Policy and other security headers for Cloudflare Pages. `vite preview` sends the same Content-Security-Policy (read from `_headers` in `vite.config.ts`), so end-to-end tests run under it. `vite dev` does not send it.
