# Architecture

SEVEN OS is a single-page React app with no backend. This document describes how the Phase 1 code is organised and how it is expected to grow.

## Layout of the source

| Folder | Contents |
| --- | --- |
| `src/core/` | OS services with no UI: app registry, window manager, settings, persistence, filesystem paths, sound. |
| `src/shell/` | The desktop UI: menu bar, desktop and icons, windows, context menu, alert dialogs, and shell actions (`actions.ts`). |
| `src/apps/` | One folder per app. `src/apps/index.ts` lists every app. |
| `src/components/ui/` | Shared controls (`Button`, `Checkbox`, `Radio`), `MenuList` and the pixel-art `Icon` set. |
| `src/themes/system7-classic/` | The only theme: `theme.css` and the desktop patterns. |
| `src/hooks/` | Shared React hooks (`useViewport`). |

`src/main.tsx` loads the font and theme CSS, calls `registerApps()`, then renders `App`. `App` loads settings, sets `data-theme` on the `<html>` element and shows the start-up screen, the desktop or the shut-down screen depending on the desktop phase.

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
- `fileTypes` (optional): lowercase extensions the app opens, used from Phase 2
- `menus(ctx)` (optional): items for the File and View menus while one of the app's windows is active

### Window manager

`src/core/windows/windowStore.ts` is a Zustand store that knows nothing about specific apps. It looks up the manifest only to read window sizes and `singleInstance`.

Actions: `open(appId, data?)`, `close`, `closeAll`, `focus`, `move`, `resize`, `toggleZoom`, `setData`, `fitAll`.

- `open` returns the new window id, the existing id for a single-instance app, or `null` for an unknown app. New windows cascade from the top left.
- Stacking order is a `z` number per window. `focus` gives the window the next `z`. `selectActiveWindow` returns the window with the highest `z`.
- `toggleZoom` stores the previous rectangle in `unzoomed` and restores it on the next toggle. Resizing clears it.
- `fitAll` re-clamps every window; the desktop calls it when the browser viewport changes size.
- Each window has a `data` object that holds the app's per-window state (Finder keeps `path` and `view` there). `setData` merges a patch into it.

`src/core/windows/geometry.ts` has the pure function `clampRect`, used for every open, move, resize and zoom. It keeps the title bar below the menu bar and at least 40 pixels of the window on screen, and keeps the size between the minimum and the viewport.

### Settings and persistence

- `src/core/persistence/db.ts` opens one Dexie database named `seven-os` with a single key-value table, `kv`. `readValue` and `writeValue` are the only access functions.
- `src/core/settings/settings.ts` defines `Settings` (theme, desktop pattern, menu blinks, sound on or off, desktop icon positions) and `validateSettings`. Stored data is treated as untrusted: each field is checked and anything invalid falls back to its default.
- `src/core/settings/settingsStore.ts` loads settings at start-up and validates them again on every `update` before saving. If IndexedDB is unavailable (private browsing, blocked storage, full disk) or a write fails, `storage` becomes `'unavailable'`, settings stay in memory for the session, and Control Panels shows a note saying changes will not be kept.

### Sound

`src/core/sound.ts` generates a short square-wave beep with the Web Audio API. It plays when an alert is shown and respects the sound setting. There are no audio files.

### Filesystem paths

`src/core/filesystem/path.ts` defines virtual paths: absolute, `/`-separated, no `.` or `..` segments, no control characters, names up to 255 characters, depth up to 64. `parsePath` returns `null` for anything invalid. These paths never refer to files on the host computer.

## Communication between parts

Phase 1 has no global event bus. Parts communicate through Zustand stores (window, settings, desktop, alert), which are typed and easy to test. Shell code calls store actions directly; apps receive their window data and `setData` through `AppContext`, and may read other stores when they need to (About reads the window count and storage status). An event bus should be added only when a real cross-app need appears that stores do not cover.

## Shell

- **Menu bar** (`src/shell/MenuBar/`): `buildMenus` produces the SEVEN, File, Edit, View and Special menus from the active window and desktop selection. An app's `menus(ctx)` result is appended to File and replaces View. Items not yet implemented are shown disabled. Shortcuts are Option (Alt) plus a letter, matched by `findShortcut`, so they do not clash with the browser's Ctrl and Cmd shortcuts.
- **Desktop** (`src/shell/Desktop/`): the fixed desktop items (Seven HD, Control Panels, About SEVEN OS, Trash), grid snapping and saved icon positions.
- **Window** (`src/shell/Window/Window.tsx`): title bar, close and zoom boxes, dragging and resizing. It renders the app's component inside.
- **Dialogs** (`src/shell/Dialogs/`): one modal alert at a time through `showAlert`.
- **Actions** (`src/shell/actions.ts`): open app, open selected icon, clean up desktop, restart, shut down.

## Theme architecture

The theme is selected by the `data-theme` attribute on `<html>`. `src/themes/system7-classic/theme.css` defines colours, font, text sizes and bar heights as CSS custom properties under `[data-theme='system7-classic']`; the component rules use those properties. Desktop patterns are 8x8 one-bit bitmaps in `patterns.ts`, drawn as SVG data URLs.

Only `system7-classic` exists. `validateSettings` always returns it, whatever is stored. Future themes are listed in [ROADMAP.md](ROADMAP.md) (Phase 6); see [DEVELOPMENT.md](DEVELOPMENT.md#add-a-future-theme) for how one would be added.

The font is Pixelify Sans (SIL Open Font License), bundled through @fontsource. Vite's `assetsInlineLimit` is `0` so fonts are emitted as files rather than `data:` URLs, which keeps the Content-Security-Policy's `font-src 'self'` working.

## App boundaries

- An app lives in `src/apps/<Name>/` and is described by its manifest.
- An app keeps per-window state in its window `data`, not in module-level variables.
- An app adds menu items only through `menus(ctx)`, and only to File and View.
- The window manager and shell must not contain app-specific logic, with two current exceptions in the shell: File > New Finder Window and the desktop items, both of which open Finder.
- Apps run in the same JavaScript context as the OS. The registry is an organisational boundary, not a security sandbox (see [SECURITY.md](../SECURITY.md)).

## Filesystem roadmap

In Phase 1, Finder reads a fixed, read-only tree in `src/apps/Finder/sampleData.ts`. Nothing is written.

Phase 2 replaces the sample data with a filesystem stored in IndexedDB:

- Files and folders stored in the `seven-os` database, through a filesystem service in `src/core/filesystem/`.
- Every path validated with `parsePath` and every name with `isValidName` before use.
- Create, delete, rename and move, Trash, file associations through manifest `fileTypes`, import, export, backup and restore.
- Imported files treated as untrusted data and shown as text, never executed.

See [ROADMAP.md](ROADMAP.md) for acceptance criteria.

## Hosting

The build is a static site in `dist/`. `public/_headers` sets the Content-Security-Policy and other security headers for Cloudflare Pages. `vite preview` sends the same Content-Security-Policy (read from `_headers` in `vite.config.ts`), so end-to-end tests run under it. `vite dev` does not send it.
