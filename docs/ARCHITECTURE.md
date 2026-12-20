# Architecture

SEVEN OS is a single-page React app with no backend. This document describes how the code is organised (Phase 1, plus the Phase 2 filesystem, the Phase 3 apps, the Phase 4 advanced desktop, the Phase 5 creative apps and the Phase 6 themes, pets and wallpaper, offline support, and the portfolio release on this branch) and how it is expected to grow.

## Layout of the source

| Folder | Contents |
| --- | --- |
| `src/core/` | OS services with no UI: app registry, window manager (with snapping and desktops), settings, persistence, the virtual filesystem and Undo, the clipboard, notifications, backup and restore, sound. |
| `src/shell/` | The desktop UI: menu bar, desktop and icons (with the time-of-day wallpaper), desktop pets (`Pets/`), windows, context menu, the alert dialog, notifications, shell actions (`actions.ts`) and the Edit menu (`editActions.ts`). Shell components import their own CSS files (for example `Window/snap.css`, `Notifications/notifications.css`). |
| `src/apps/` | One folder per app: component, manifest, pure logic, tests and the app's own CSS file. `src/apps/index.ts` lists every app. |
| `src/components/ui/` | Shared controls (`Button`, `Checkbox`, `Radio`), `MenuList` and the pixel-art `Icon` set. |
| `src/themes/` | `system7-classic/theme.css` (the default custom properties, shared styles, and the Finder, Control Panels and About styles) and the desktop patterns; one `theme.css` each for `seven-2000`, `aero`, `modern` and `future`, which override custom properties; `themes.test.ts`. |
| `src/hooks/` | Shared React hooks (`useViewport`, `useFileUrl`, `useReducedMotion`, `useLongPress`). |
| `src/pwa/` | Offline support: `sw.template.js` (the service worker), `precache.ts` (build-time helpers used by `vite.config.ts`) and `register.ts`; `hosting.ts` (build-time base path and `<meta>` policy). |
| `src/portfolio/` | The owner's portfolio: `manifest.ts`, `profile.ts` and `profile.json`, `seed.ts`, `open.ts`, `ExternalLink.tsx`. Not part of core: it uses core services, and `App` and the Welcome and Tour apps use it (see [Portfolio](#portfolio)). |

`src/main.tsx` loads the font and every theme's CSS, calls `registerApps()`, then renders `App`. In production builds it then registers the service worker. `App` loads settings and the filesystem, then calls `startPortfolio()`; it sets `data-theme` on the `<html>` element and shows the start-up screen, the desktop or the shut-down screen depending on the desktop phase.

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
- `hasUnsavedChanges(data)` (optional): true when closing the window would lose work (see [Unsaved changes](#unsaved-changes))
- `restoreData(data)` (optional): the window data to use when the window is reopened on the next visit, or `null` to leave it closed; defaults to the data as it was (see [Open windows between visits](#open-windows-between-visits)). Paint and Photo Editor use it to start clean, since their pixels live outside window data.

### Window manager

`src/core/windows/windowStore.ts` is a Zustand store that knows nothing about specific apps. It looks up the manifest only to read window sizes and `singleInstance`.

Actions: `open(appId, data?)`, `close`, `closeAll`, `focus`, `move`, `resize`, `toggleZoom`, `setData`, `fitAll`, `snap`, `switchDesktop`, `moveToDesktop`.

- `open` returns the new window id, the existing id for a single-instance app, or `null` for an unknown app. New windows cascade from the top left.
- Stacking order is a `z` number per window. `focus` gives the window the next `z`. `selectActiveWindow` returns the window with the highest `z` on the current desktop.
- **Desktops**: there are four (`desktops.ts`: `DESKTOP_COUNT`, `validDesktop`, `nextDesktop`). Each window has a `desktop` number, set to the store's `currentDesktop` when it opens; the desktop shows only the current desktop's windows, while desktop icons are shared. `switchDesktop(n)` re-clamps the windows of the desktop it shows, since the screen may have changed size. `moveToDesktop(id, n)` sends a window to another desktop without following it. Desktop numbers are validated: anything but an integer from 1 to 4 means desktop 1. Opening a single-instance app that is open on another desktop switches to that desktop. `closeAll` (Restart, Shut Down, Restore) closes windows on every desktop and returns to desktop 1, and `unsavedWindows` covers every desktop.
- **Snapping** (`snap.ts`, pure): while a window is dragged by its title bar, `snapRect` lines its edges up with the screen edges (the top one just below the menu bar) and with the edges of other windows on the same desktop that are beside it, when within 8px (`SNAP_DISTANCE`). Releasing with the pointer within 4px (`HALF_SNAP_ZONE`) of the left or right screen edge fills that half (`halfSideAt`, `halfRect`, the store's `snap`); a 1px dotted outline (`src/shell/Window/snap.css`) shows where while dragging. Only resizable windows half-snap, and their minimum size still applies. Every result goes through `clampRect`. Special > Snap Window Left and Snap Window Right do the same from the keyboard.
- `toggleZoom` stores the previous rectangle in `unzoomed` and restores it on the next toggle. Resizing clears it.
- `fitAll` re-clamps every window; the desktop calls it when the browser viewport changes size.
- Each window has a `data` object that holds the app's per-window state (Finder keeps `folderId`, `view`, `selected`, `renaming` and `title` there). `setData` merges a patch into it.

`src/core/windows/geometry.ts` has the pure function `clampRect`, used for every open, move, resize and zoom. It keeps the title bar below the menu bar and at least 40 pixels of the window on screen (all of it, for a window narrower than that on a tiny screen), and keeps the size between the minimum and the viewport.

### Open windows between visits

SEVEN OS reopens as it was left: the same windows, with their data, places, sizes, zoom, stacking order and desktops, and the same current desktop.

- `src/core/windows/session.ts` is pure. `serializeSession` writes the windows (app id, rect, `z`, `desktop`, `unzoomed`, `data`) and `currentDesktop` as one JSON string, leaving out windows whose data isn't JSON or is over 1 MB (`MAX_WINDOW_DATA`), keeping at most 40 (`MAX_SESSION_WINDOWS`, front ones first) and 4 MB in all (`MAX_SESSION_LENGTH`). `parseSession` treats what it reads as untrusted: it refuses anything but a string of that size with `version: 1`, reads at most 40 entries, drops windows with an unknown app, non-finite numbers, or data that isn't a plain object or is too big, checks desktops with `validDesktop`, drops `__proto__` keys, and renumbers `z` from 1 keeping the order.
- The window store's `restore(session)` reopens them in front of any open windows with new ids. Minimum sizes and `resizable` come from the app's current manifest (a window that can't be resized gets its manifest size), every rect (and `unzoomed`) goes through `clampRect` for the current screen, single-instance apps stay single, and the manifest's `restoreData` may change or drop the data.
- `src/core/windows/sessionPersistence.ts` (`restoreSession`) reads the kv key `windowSession`, restores, and only then starts saving: 400 ms after the last change to the windows or the current desktop (`SAVE_DELAY`), and at once on `pagehide` or when the page is hidden. So the empty start-up desktop never overwrites a saved session. If the session can't be read, nothing is saved for that visit; a failed write is logged once and SEVEN OS carries on (the settings store already reports storage problems).
- `App` calls it after settings and the filesystem load and before `startPortfolio`, so a restored Welcome window is only focused on a first visit. Restart, Shut Down and Restore close every window, so the next visit starts with an empty desktop. Unsaved text comes back with its window, still marked unsaved, and the browser still asks before the tab closes.

### Settings and persistence

- `src/core/persistence/storageStore.ts` asks the browser to keep SEVEN OS's data (`requestKeep`, called once by `App` after start-up and by Control Panels > Storage > Keep Files) and reads the space used (`navigator.storage.estimate`, checked: finite, not negative, capped at the quota). A missing or failing API reads as unsupported or unknown, never as an error.
- `src/core/persistence/db.ts` opens one Dexie database named `seven-os`. Version 1 has a key-value table, `kv`, read and written through `readValue` and `writeValue`. Besides settings, `kv` holds the portfolio's two flags, `portfolioSeeded` (the manifest version copied) and `welcomeShown`, and the open windows, `windowSession` (see [Open windows between visits](#open-windows-between-visits)). Version 2 adds the filesystem tables `nodes` (item records, indexed by `id` and `parentId`) and `contents` (file bytes by `id`), which only the filesystem store and Restore use.
- `src/core/settings/settings.ts` defines `Settings` (theme, desktop pattern, menu blinks, sound on or off, desktop icon positions, icon size, the menu bar clock's format, seconds and visibility, and whether desktop pets and the time-of-day wallpaper are on) and `validateSettings`. The theme must be one of `THEME_IDS`, or it falls back to `system7-classic`. Stored data is treated as untrusted: each field is checked and anything invalid falls back to its default.
- `src/core/settings/settingsStore.ts` loads settings at start-up and validates them again on every `update` before saving. If IndexedDB is unavailable (private browsing, blocked storage, full disk) or a write fails, `storage` becomes `'unavailable'`, settings stay in memory for the session, and Control Panels shows a note saying changes will not be kept.

### Sound

`src/core/sound.ts` generates a short square-wave beep with the Web Audio API. It plays when an alert is shown and respects the sound setting. There are no audio files.

### Filesystem

The virtual filesystem lives in `src/core/filesystem/` and never refers to files on the host computer.

- **Tree** (`tree.ts`): pure data and functions. An `FsNode` has `id`, `parentId`, `name`, `kind` (`folder` or `file`), `format` (files only), `size`, `created`, `modified` and, for items in the Trash, `trashedFrom`. The tree is a map of nodes keyed by id. Two fixed folders have no parent: `ROOT` (`'root'`, shown as Seven HD) and `TRASH` (`'trash'`). Other ids are `crypto.randomUUID()` values.
- **Names**: `checkName` trims a name and rejects empty names, names over 255 characters, `/`, `.` and `..`, and control characters (through `isValidName`). Names are unique within a folder, ignoring case; new folders and imported files get a numbered name ("untitled folder 2", or "notes 2.txt" with the number before an extension of up to 9 characters) instead of clashing, while Rename and Move refuse a clash.
- **Plans**: each operation is a pure `plan…` function (`planCreateFolder`, `planAddFile`, `planWriteFile`, `planRename`, `planMove`, `planTrash`, `planRestore`, `planEmptyTrash`) that checks the tree and returns a `Change` (`put` nodes and `remove` ids), or throws an `FsError` whose message is written for the user. `applyChange` applies a change to a tree. Seven HD and the Trash can't be renamed, moved or trashed; nothing can be created in the Trash; a folder can't move into itself; moving onto the Trash is the same as Move to Trash. `planCreateFolder` takes an optional name, which must be free; `planMove` takes an optional new name, applied in the same step (not allowed when moving into the Trash); `planWriteFile` refuses folders and items in the Trash.
- **Trash and Put Away**: Move to Trash records the old folder in `trashedFrom` and renames the item if the Trash already has that name. Put Away returns it there, or to Seven HD if that folder is gone or is itself in the Trash. Empty Trash removes everything inside the Trash, records and bytes.
- **Store** (`fsStore.ts`): the Zustand store `useFsStore` holds `tree` and `status` (`loading`, `ok`, `unavailable`). Every change is planned against the latest tree and written in one Dexie transaction over `nodes` and `contents`; the in-memory tree is updated only after the write succeeds, so a failed write changes nothing and the user sees "The disk couldn't be updated, so nothing was changed." Changes are serialized with `exclusive()`, so each one is planned after the previous one has finished. Store actions: `createFolder(parentId, name?)`, `rename`, `move(id, toId, newName?)`, `trash`, `restore`, `emptyTrash`, `addFile`, `writeFile(id, bytes)`, `readFile`, `readAllContents`.
- **Writes and revisions**: `writeFile` replaces a file's bytes (up to 5 MB), detects its format again and updates its size and modification date. The store also keeps `revisions`, in memory only: a number per file id that is bumped on every `writeFile` and, for every file, on a Restore. Renames and moves don't change it. Viewers use it to know when to reload a file's bytes.
- **Loading**: stored records are checked by `validateTree`, which rejects the whole list on any bad field, duplicate id, missing parent, cycle or name clash. An empty database is seeded with Seven HD (System Folder, Documents with `Welcome.txt`) and an empty Trash.
- **In-memory fallback**: if IndexedDB is unavailable or the stored records fail validation, `status` becomes `unavailable`, a fresh seeded tree is used, file bytes are kept in a memory map, and Finder shows "Changes won't be saved". Stored data is left untouched, and changes (including a Restore) last only until the tab closes.
- **Contents** (`content.ts`): records and bytes are kept in separate tables so listings stay small. `detectFormat` decides a file's `format` (`text`, `png`, `jpeg`, `gif`, `webp`, `mp3`, `wav`, `ogg`, `flac`, `mp4` or `binary`) from its bytes only, never its name. Valid UTF-8 with no NUL bytes is `text` even if it starts like an image or sound signature, so a text file can't be passed off as media. MP4 video is an `ftyp` box at byte 4 with a video brand (`isom`, `mp42`, `avc1` and others); audio-only (M4A) and still-image (HEIC, AVIF) brands are left out. `IMAGE_FORMATS`, `AUDIO_FORMATS` and `VIDEO_FORMATS` list the media formats, `FORMAT_LABELS` names each format and `FORMAT_MIME` gives the MIME type used for blob URLs. `readFile(id)` returns a file's bytes and fails if they are missing or their length doesn't match the record. Imports are limited to 5 MB per file (`MAX_IMPORT_BYTES`).
- **Image sizes** (`imageInfo.ts`): `readImageSize(bytes, format)` reads the width and height from a PNG, GIF, WebP or JPEG header without decoding, and returns `null` for anything that doesn't parse. `imageSizeProblem` turns that into a message for the user when an image is damaged or bigger than 4096 × 4096 (`MAX_IMAGE_SIDE`, `MAX_IMAGE_PIXELS`). Image Viewer, Photo Editor and Paint call it before any image is decoded.
- **Host files** (`hostFiles.ts`): the only places SEVEN OS touches the host computer, and only on a user action. `pickFiles` opens the browser's file picker; `downloadBytes` saves bytes as a download, always as `application/octet-stream`.
- **Paths** (`path.ts`): `parsePath` and `isValidName` define virtual paths (absolute, `/`-separated, no `.` or `..`, no control characters, names up to 255 characters, depth up to 64). The store addresses items by id; `isValidName` is used for names.
- **Typed paths** (`resolve.ts`): `resolvePath(tree, cwdId, input)` turns a path typed in the Terminal into an id. `/` is Seven HD; relative paths start at the current folder; `.` and `..` are allowed and `..` stops at Seven HD; every other segment goes through `isValidName`; matching is exact first, then ignoring case. Input is limited to 1024 characters and 64 parts and may not contain control characters. The Trash and anything in it are never found. `pathOf(tree, id)` gives the path back (`null` for missing or trashed items) and `splitParent` splits a path into its folder and last name for `mkdir` and `mv`.

### Backup and restore

`src/core/backup.ts` writes a backup as one JSON object: `format: 'seven-os-backup'`, `version: 1`, `created`, `settings`, `items` (every node) and `contents` (file bytes in base64, keyed by id). `parseBackup` checks everything before any change: the format and version, the items through `validateTree`, every file's contents (present, valid base64, the recorded size), no contents without a file, and the settings through `validateSettings` (invalid settings fall back to defaults rather than rejecting the backup). Restore reads files up to 200 MB (`MAX_BACKUP_BYTES`), asks for confirmation, closes all windows, then `replaceEverything` replaces `nodes`, `contents` and the settings in one transaction.

## Apps

| App | Folder | Opens | Notes |
| --- | --- | --- | --- |
| Finder | `Finder/` | folders | Browses and changes the filesystem (Phase 2). |
| Control Panels, About | `ControlPanels/`, `About/` | | Phase 1; Control Panels gained icon size and clock options in Phase 4. |
| Text Editor | `TextEditor/` | `txt` | `textEditor.ts`: `editorState`, `readText`, `saveDocument`, `confirmRevert`. |
| Calculator | `Calculator/` | | `calculator.ts`: a pure reducer over key presses, no `eval`. Single instance. |
| Image Viewer | `ImageViewer/` | `png`, `jpg`, `jpeg`, `gif`, `webp` | `viewerState.ts`: window data and `fileProblem`. View > Actual Size or Fit in Window. Refuses images over 4096 × 4096 (`checkImageSize`). File > Edit in Photo Editor. |
| Terminal | `Terminal/` | | `commands.ts`: tokenizer, allowlist and commands. |
| Music Player | `MusicPlayer/` | `mp3`, `wav`, `ogg`, `flac` | `playerState.ts`: window data, time formatting, clamping. One file per window; no playlist. |
| Video Player | `VideoPlayer/` | `mp4` | Plays one `VIDEO_FORMATS` file per window in a `<video>` with the browser's controls, through `useFileUrl`. Reuses Image Viewer's `readFileId` and `fileProblem`. |
| Welcome | `Welcome/` | | The owner's profile, project cards, links, Take the Tour and Restore Portfolio, from `src/portfolio/`. Single instance; a desktop icon. See [Portfolio](#portfolio). |
| Tour | `Tour/` | | A guided tour of the portfolio in six steps, opening and closing real windows. Single instance; a desktop icon. See [Portfolio](#portfolio). |
| Find | `Find/` | | File > Find… (⌥G). Single instance. `search.ts`: pure `searchTree` (see [Search](#search)). |
| Keyboard Shortcuts | `Shortcuts/` | | Single instance. `shortcutList.ts` builds the list from `buildMenus` and each app's `menus`. |
| Code Editor | `CodeEditor/` | `js`, `mjs`, `cjs`, `jsx`, `ts`, `tsx`, `json`, `css`, `html`, `htm`, `xml`, `svg`, `py`, `md`, `sh`, `yml`, `yaml` | `languages.ts`, `tokenize.ts`, `codeEditor.ts`. See [Code Editor](#code-editor). |
| Photo Editor | `PhotoEditor/` | | Opens images from its own File > Open Photo… or Image Viewer. `adjust.ts`, `session.ts`, `photoState.ts`. See [Photo Editor](#photo-editor). |
| Paint | `Paint/` | | Opens images from its own File > Open Picture…. `paintCore.ts`, `paintDocs.ts`, `paintFile.ts`, `paintState.ts`. See [Paint](#paint). |

Each app keeps its pure logic in a plain module next to the component, so it is unit tested without the DOM, and imports its own CSS file (for example `textEditor.css`) from the component.

### How files open

Opening a folder that already has a Finder window brings that window to the front, switching to its desktop if needed, rather than opening a second one.

1. Finder's `openItem` calls `registry.forFile(name)`, which picks an app by the file name's extension. If none matches, Finder shows an alert.
2. The app's window opens with `{ fileId }` in its data.
3. The app checks `fileId` and the node's detected `format`, because the extension proves nothing. Text Editor and Code Editor accept only `text` and decode strictly as UTF-8; Image Viewer, Music Player and Video Player accept only `IMAGE_FORMATS`, `AUDIO_FORMATS` and `VIDEO_FORMATS`. Anything else shows a message, for example `"x.png" isn't an image this application can open.`
4. Text is read with `readFile`. Images, sounds and videos go through `useFileUrl`.

Paint and Photo Editor declare no `fileTypes`: Image Viewer claims image extensions, and an extension can belong to only one app. They list image files outside the Trash in their own File > Open choosers, and Image Viewer's File > Edit in Photo Editor opens the shown image there.

The title of a file's window follows the file's name, so a rename in Finder shows at once.

### useFileUrl and blob URLs

`useFileUrl(fileId, formats, { check? })` (`src/hooks/useFileUrl.ts`) loads a file as a `blob:` URL for `<img>`, `<audio>` or `<video>`:

- Only files whose detected format is in `formats` are loaded. The blob's MIME type comes from `FORMAT_MIME` for that format, never from the name.
- `check`, if given, sees the bytes before a URL exists and can refuse the file with a message. Image Viewer passes `checkImageSize`, so an image over 4096 × 4096 or with a damaged header is never decoded.
- The URL is keyed by file id and revision, so a rename or move doesn't reload the file, but `writeFile` or a Restore does.
- The URL is revoked when the key changes or the component unmounts. Music Player and Video Player also pause their `<audio>` or `<video>` when the window closes or the file changes.
- It returns `loading`, `ready` (with `url`, `name`, `format`) or `error` with a message for the user. An image that fails to decode shows "This image is damaged."; a sound that fails shows "This sound can't be played."

Paint and Photo Editor are the exception: they need pixels, not an `<img>` on screen, so `decode` in `paintFile.ts` and `decodeImage` in `PhotoEditor/session.ts` make their own blob URL (MIME type from `FORMAT_MIME`), decode it into an `<img>`, draw it on a canvas, read the pixels and revoke the URL in a `finally`, after the header has passed `imageSizeProblem`. They check the decoded size again.

### Text Editor

The text lives in window data (`fileId`, `text`, `dirty`, `title`) until File > Save (⌥S). Save calls `writeFile` for an existing file, or `addFile` in Documents (Seven HD if there is no Documents folder) as "untitled.txt", "untitled 2.txt" and so on, for a new document. Save refuses text over 5 MB, a file that no longer exists, a file that isn't a text document and a file in the Trash, and keeps the text in the window. It marks the window clean only if the text didn't change while saving. Revert to Saved… asks, then reads the file again. The text is shown in a `<textarea>`, never as HTML. There is no Save As and no choice of folder.

### Code Editor

Code Editor shares Text Editor's state, reading, saving and Revert to Saved (`editorState`, `saveDocument`, `confirmRevert` in `TextEditor/textEditor.ts`); window data adds `language` and `wrap`. A new document is JavaScript and is saved in Documents as "untitled." plus the language's extension. The language comes from View or the file's extension (`languageForName`); it only chooses the highlighting. Code is never run, rendered or interpreted:

- `tokenize.ts` is a small pure tokenizer per language that returns plain `{ type, text }` tokens. The component renders them as React text in `<span>`s inside an `aria-hidden` `<pre>`; there is no `innerHTML`. HTML and SVG appear as their source text.
- Editing happens in a transparent `<textarea>` laid over the `<pre>`, so typing, selection, the Edit menu and screen readers work as in any text field.
- Only the first 200 KB (`HIGHLIGHT_LIMIT`) is highlighted; the rest is shown as plain text.
- Tab indents (two spaces, or every selected line) and Enter keeps the line's indent. Shift-Tab moves focus back; Escape, then Tab, moves focus on, so the keyboard is never trapped.
- Export… downloads the text as shown, unsaved changes included, through `downloadBytes`.

### Photo Editor

Pixels are too big for window data, so each window's session (base pixels, the shown preview, Undo history) lives in `usePhotoStore` in `session.ts`, keyed by window id and dropped when the window closes. Window data holds only small, validated values (`fileId`, `title`, `dirty`, `canUndo`, `brightness`, `contrast`, `scale`, `choosing`).

- Loading checks the node's format, reads the bytes, runs `imageSizeProblem`, then decodes (see above).
- Adjustments are pure functions on RGBA pixels in `adjust.ts`: tone (brightness and contrast, -100 to 100), Grayscale, Invert, Threshold, rotate, flip, and `crop` (no UI yet). `applyChunked` runs them a few rows at a time and can be cancelled, so the page stays responsive. Slider previews wait 150 ms and a newer change cancels the old one. Jobs for one window run in order.
- Undo Adjustment (⌥U) first resets the sliders, then steps back through up to 10 earlier versions (256 MB at most).
- Save writes PNG and JPEG back to the file (JPEG at quality 0.92). GIF and WebP are saved as a new PNG, "… edited.png", next to the original (or in Documents if that folder is in the Trash), and the window switches to it. Export… downloads the same bytes.

### Paint

Paint draws one-bit pictures up to 1024 × 1024. `paintCore.ts` is pure: a `Bitmap` of 0 and 1 bytes, pencil, brush, eraser, line, rectangle, oval, flood fill, selection moves, and `rgbaToBitmap` (a 4x4 ordered dither) and `bitmapToRgba`. Fill patterns are solid black plus the desktop patterns (`paintPatterns.ts`).

- Each window's picture and Undo stack (8 steps) live in `paintDocs.ts`, keyed by window id and dropped when the window closes; window data holds the tool, pattern, brush, zoom, selection, size, open panel, `fileId`, `title`, `dirty` and `canUndo`, all checked by `paintState`.
- Open Picture… lists image files outside the Trash. The header must pass `imageSizeProblem` and be no bigger than 1024 × 1024 before decoding. A PNG is saved back in place; any other format becomes a new picture.
- Save encodes PNG through a canvas and writes it with `writeFile`, or with `addFile` to Documents as "untitled.png" for a new picture. Export… downloads the PNG.

### Unsaved changes

An app reports unsaved work through `hasUnsavedChanges(data)` in its manifest (Text Editor, Code Editor and Paint: `data.dirty === true`; Photo Editor: `photoState(data).dirty`). The shell uses it in `src/shell/actions.ts`:

- `requestClose(id)`, used by the close box and File > Close Window, closes at once if nothing is unsaved, and otherwise asks `Close "…" without saving?` with Cancel (default) and Don't Save.
- `unsavedWindows()` lists windows with unsaved work. Restart… and Shut Down then say how many documents will lose changes and make Cancel the default button; Shut Down asks only in that case.

`useWindowStore.close` itself never asks; it is for code that has already decided. While any window has unsaved work, `App.tsx` also asks the browser to warn before the tab closes or reloads.

### Search

`src/apps/Find/search.ts` is pure: `searchTree(tree, query, read, options)` walks Seven HD (and the Trash only when "Include the Trash" is ticked), matching names case-insensitively and, for files whose detected format is `text`, their contents decoded strictly as UTF-8. Binary files and invalid UTF-8 are skipped. It reads at most 20 MB of text and returns at most 200 results, and says when either cap was hit. It pauses every 50 items so the page stays responsive, and stops when its `AbortSignal` fires; Find debounces typing by 250 ms and cancels the previous search on every new query, option or change on disk. Snippets are plain strings; the match is shown in a `<b>` element built from text nodes. Opening a result uses Finder's `openItem`; Show in Finder opens the containing folder with the item selected.

### Notifications

`src/core/notifications/notificationStore.ts` holds in-app notices: `notify({ message, detail? })`. Text is flattened to one line and capped (120 and 240 characters), at most three are kept (the oldest goes first), and each leaves after 5 seconds unless paused. `src/shell/Notifications/Notifications.tsx` shows them top right under the menu bar in a `role="status"` live region; hovering or focusing a notice pauses its timer, and each has a dismiss button. They are used for Back Up…, Empty Trash, Import… and saves in Text Editor, Code Editor, Paint and Photo Editor. The browser Notification API is never used and no permission is ever requested; a test scans the source for it.

### Clipboard and Undo

`src/core/clipboard/clipboardStore.ts` is the SEVEN OS clipboard: `null`, `{ kind: 'text', text }` (up to 1 MB of UTF-8; larger text is refused with an alert, not cut short) or `{ kind: 'items', ids, mode: 'copy' | 'cut' }` (well-formed, distinct ids only, at most 1000). It is in memory only and never stored. `copyTextToSystem(text)` also writes copied or cut text to the computer's clipboard with `navigator.clipboard.writeText`; it is only called from a menu choice or shortcut, and failures are ignored. SEVEN OS never reads the system clipboard, so there is no permission prompt; the browser's own Ctrl/Cmd+C, X, V and Z still work in text fields.

`src/shell/editActions.ts` builds the Edit menu (`editMenu(active)`) for the current focus:

- **Text field** (an `input` of a text type or a `textarea`, not read-only, in the active window). Choosing from a menu moves focus into the menu bar, so the last focused field is remembered until focus goes anywhere else. Cut and Copy take the selection (not from password fields), Paste inserts clipboard text, Clear deletes the selection. Changes use `setRangeText` plus a bubbling `input` event, so React's `onChange` sees them like typing; `maxLength` is respected. Undo is disabled ("Can't Undo") and left to the browser. Finder's rename field closes when it loses focus, so there the Edit menu can't be used with the mouse (its shortcuts are also not passed on while renaming).
- **Finder window.** Copy and Cut put the selected item on the clipboard as items. Paste into the window's folder moves cut items (a name clash shows the usual alert, and the clipboard is then emptied) or copies copied items with `useFsStore.copy(id, toParentId)`. That runs the pure `planCopy` (folders copied with everything in them, new ids, a numbered name such as "notes 2.txt" if taken; Seven HD, the Trash, pasting into the Trash and copying a folder into itself are refused) and writes the new items and their copied bytes in one transaction. Clear stays disabled. Window data and clipboard ids are untrusted, so every id is checked against the tree before use.

`src/core/filesystem/undoStore.ts` keeps the last 20 Finder changes made in this session as inverse steps (`rename`, `move` back with the old name, or `trash` for something the change made). Finder records them through `undoable.rename`, `move` (drag and drop, including onto the Trash), `trash`, `restore` (Put Away) and `createFolder`; Paste records its own entry. The menu shows "Undo Rename", "Undo Move to Trash" and so on, or "Can't Undo". Undo of New Folder or a pasted copy moves the new item to the Trash rather than deleting it. Each step records what the item should look like now; if it is gone or has changed since (for example through the Terminal), Undo shows an alert and drops the entry. Steps run only through the filesystem's own validated plans (`planRename`, `planMove`, `planTrash`). Empty Trash and Restore… clear the stack (Restore… clears the clipboard too). The Terminal's changes are not undoable.

### Terminal

The Terminal never runs anything on the host and never evaluates input:

- `tokenize` splits input into words with its own rules: spaces separate words, `'…'` and `"…"` quote, `\` escapes the next character. Unquoted `*`, `?`, `[`, `]`, `|`, `&`, `;`, `<`, `>`, `$` and backticks are refused (quoted, they are ordinary characters in a name), so there are no globs, pipes, redirection, variables or substitution, by design. Control characters and input over 1024 characters are refused.
- The first word must be one of the commands in `COMMANDS`: `help`, `ls [-l]`, `cd`, `pwd`, `cat`, `mkdir`, `rm`, `mv`, `echo`, `clear`. Anything else is "isn't a command".
- Paths go through `resolve.ts` (above). The Trash can't be reached.
- Commands act only through the filesystem store actions passed in (`createFolder`, `rename`, `move`, `trash`, `readFile`), so every change goes through the same plans and checks as Finder. `rm` always moves to the Trash; nothing is deleted for good. `cat` shows text files only, up to 64 KB of characters.
- Errors come back as output lines; nothing is thrown. The current folder is kept in window data (`cwd`); the output (last 500 lines) and command history (last 100, Up and Down arrows) are kept in the component's memory and are gone when the window closes.

## Communication between parts

There is no global event bus. Parts communicate through Zustand stores (window, settings, filesystem, desktop, alert, notifications, clipboard, undo), which are typed and easy to test. Shell code calls store actions directly; apps receive their window data and `setData` through `AppContext`, and may read other stores when they need to (About reads the window count and storage status; Finder reads the filesystem store). An event bus should be added only when a real cross-app need appears that stores do not cover.

## Shell

- **Menu bar** (`src/shell/MenuBar/`): `buildMenus` produces the SEVEN, File, Edit, View and Special menus from the active window and desktop selection. An app's `menus(ctx)` result is appended to File and replaces View. Items not yet implemented are shown disabled. Shortcuts are Option (Alt) plus a letter (the letters in use are listed in [DEVELOPMENT.md](DEVELOPMENT.md#add-menu-items)), matched by `findShortcut` on the physical key (`KeyA` to `KeyZ`, so digits can't be shortcuts), so they do not clash with the browser's Ctrl and Cmd shortcuts. In a text field, an Option key that types a character other than its plain letter (as on a Mac, or a dead key for accents) runs only the active app's own shortcuts (`typesCharacter`, `appMenusOf`): Option still types special characters, while Text Editor's Save ⌥S still works. App letters are app-local: they work only while that app's window is active, so two apps may share a letter (Text Editor, Code Editor, Paint and Photo Editor all use ⌥S; Code Editor's Export… and Finder's both use ⌥E), but no app may reuse a shell File or Edit letter. No shortcut runs while an alert is open. The right side shows the current desktop ("Desktop 2", a polite live region), the clock and the active application. The clock follows the `showClock`, `clockFormat` and `showSeconds` settings through `formatClock` (`clock.ts`), a fixed "3:07 PM" or "15:07" format in local time, not the locale's; with seconds it ticks every second, otherwise every 15 seconds. The Edit menu is rebuilt when a shortcut is pressed (`withCurrentEdit`), because focus, selection and the clipboard change without a re-render; its shortcuts are shell shortcuts, so they stand aside in a text field where Option types a character. The Special menu's window and desktop items are built in `desktopMenu.ts`.
- **Desktop** (`src/shell/Desktop/`): the fixed desktop items (Seven HD, Control Panels, About SEVEN OS, Welcome, Tour, Trash), grid snapping and saved icon positions, the desktop pattern or time-of-day wallpaper, and the desktop pets (see [Motion](#motion-pets-and-wallpaper)). Items with a `dropFolderId` (Seven HD and Trash) accept dragged items and move them into that folder.
- **Window** (`src/shell/Window/Window.tsx`): title bar, close and zoom boxes, dragging and resizing. It renders the app's component inside. The close box goes through `requestClose`.
- **Dialogs** (store and `showAlert` in `src/core/dialogs/alertStore.ts`, drawn by `src/shell/Dialogs/AlertDialog.tsx`): one modal alert at a time through `showAlert`. The alert's message is its accessible name and its detail the accessible description. Escape presses a button labelled Cancel; with no Cancel button a one-button alert is dismissed, and otherwise Escape does nothing, so it can never choose a destructive button. `attempt(action)` runs an action and shows any failure as an alert: an `FsError` message as written, anything else as "Something went wrong, so nothing was changed."
- **Actions** (`src/shell/actions.ts`): open app, open selected icon, clean up desktop, restart, shut down, `requestClose` and `unsavedWindows`, Empty Trash… (with confirmation), Back Up… and Restore… (with confirmation).
- **Menus and context menu**: `MenuList` (`src/components/ui/`) blinks a chosen item the number of times set in Control Panels, then runs it; closing the menu mid-blink cancels it. The context menu (`src/shell/ContextMenu/`) is placed at the pointer, moved up to fit the screen but never above the menu bar.
- **Touch** (`src/hooks/useLongPress.ts`, `src/shell/touch.css`): for touch and pen pointers, a tap opens a desktop icon or Finder item (a mouse still double-clicks), and a long press (500 ms, within 10 px) shows the desktop's or an icon's context menu; in Finder it only selects, for Edit > Cut and Paste. `claimTapOpen` stops the second tap of a double tap opening again, and `claimContextMenu` ignores the browser's own contextmenu after a long press. Everything that changes size is inside `@media (pointer: coarse)`: taller menu rows and title bars, 44 px icons, and invisible `.s7-hit` spans that enlarge the menu titles and window boxes. The menu bar stays 20 px. The context menu allows for 36 px rows on coarse pointers.
- **Drag and drop** (`src/core/filesystem/fileDrag.ts`): `dragItemProps` and `dropIntoProps` move items between folders using a private drag type, so drops from outside the browser are ignored.

## Theme architecture

The theme is selected by the `data-theme` attribute on `<html>`, which `App` sets from the `theme` setting, so a change applies at once with no reload. The setting has already been through `validateSettings`, so only an id from `THEME_IDS` ever reaches the attribute. Themes: `system7-classic` (System 7 Classic, the default), `seven-2000` (SEVEN OS 2000), `aero` (Aero), `modern` (Modern) and `future` (Future); `THEME_LABELS` holds the names shown in Control Panels.

- `src/themes/system7-classic/theme.css` holds every shared component rule. Its custom properties are declared under `:root, [data-theme='system7-classic']`, so they are also the defaults before `data-theme` is set. Besides colour, font, text sizes and bar heights there are semantic tokens the rules use instead of raw black and white: lines (`--s7-line`, `--s7-control-line`), focus and selection (`--s7-focus`, `--s7-accent`, `--s7-hilite`, `--s7-hilite-ink`), icons (`--s7-icon-ink`, `--s7-icon-paper`), the screen, menu bar and menus, the desktop (`--s7-desktop`, `--s7-desktop-lift`, label colours), windows and title bars (background, line, radius, shadow, stripes, title font and alignment), and controls (heights, radii, button background and default ring). `--s7-black` is the ink and `--s7-white` the paper, whatever colour a theme gives them.
- Each other theme is one file, `src/themes/<id>/theme.css`, imported by `main.tsx`. It overrides custom properties under `[data-theme='<id>']`, and may add a few rules, every one scoped with that selector. `themes.test.ts` checks this, and that no stylesheet loads anything from elsewhere.
- `--s7-menubar-h` stays 20px in every theme, because `MENU_BAR_HEIGHT` in `src/core/windows/geometry.ts` (used by `clampRect`, the context menu and the pets) assumes it.
- In the non-classic themes the one-bit desktop pattern (or the wallpaper) is recoloured rather than hidden: the desktop's background is multiplied onto `--s7-desktop`, and a `.s7-desktop::before` layer of `--s7-desktop-lift` with `mix-blend-mode: lighten` turns the black pixels into that colour.

Desktop patterns are 14 8x8 one-bit bitmaps in `patterns.ts`, drawn as SVG data URLs. The icon size setting picks 32px or 16px icons for the desktop and Finder's icon view; desktop icon grid spacing comes from `ICON_METRICS` in `src/shell/Desktop/desktopItems.ts`, so dragging, snapping and Clean Up follow the chosen size. See [DEVELOPMENT.md](DEVELOPMENT.md#add-a-theme) for how to add a theme.

## Motion: pets and wallpaper

`useReducedMotion` (`src/hooks/useReducedMotion.ts`) follows `prefers-reduced-motion: reduce` live; a browser without `matchMedia` counts as reduced. Both moving extras are off by default, are turned on in Control Panels > Desktop extras, and keep still under reduced motion.

- **Desktop pets** (`src/shell/Pets/`): `petLogic.ts` is pure (no DOM, no timers, randomness passed in): `initialPet`, `stepPet` (walks along the bottom of the desktop, turns at the edges, sits and sleeps; bad input gives a sensible pet, and one step is at most 100 ms so a slow frame can't make it jump) and `sittingPet`. `sprites.ts` holds the original 16x16 one-bit cat frames, drawn at 2x as SVG paths in fixed black and white so it shows on any desktop. `DesktopPets` is rendered inside the desktop after the icons and below the windows, is `aria-hidden` and has `pointer-events: none`. Its `requestAnimationFrame` loop pauses while the tab is hidden and stops when the setting is turned off; with reduced motion there is no loop and the pet sits still.
- **Time-of-day wallpaper** (`src/shell/Desktop/wallpaper.ts`): pure functions. The phases are fixed times, so no location is needed: night before 05:00, dawn 05:00 to 07:00, day 07:00 to 18:00, dusk 18:00 to 20:00, then night. `wallpaperFor(date)` gives the scene for a minute (an invalid date gives noon); `wallpaperCss` draws it as a one-bit SVG `data:` URL, with sky bands and hills shaded by an 8x8 Bayer ordered dither, built only from numbers. `Desktop.tsx` uses it in place of the pattern while the setting is on, redrawing once a minute on a timer that is cleared when the setting goes off or the desktop unmounts. A 2-second fade between minutes is added only when motion is allowed.

The font is Pixelify Sans (SIL Open Font License), bundled through @fontsource. Vite's `assetsInlineLimit` is `0` so fonts are emitted as files rather than `data:` URLs, which keeps the Content-Security-Policy's `font-src 'self'` working.

## App boundaries

- An app lives in `src/apps/<Name>/` and is described by its manifest.
- An app keeps per-window state in its window `data`, not in module-level variables. The exception is pixel data: Paint (`paintDocs.ts`) and Photo Editor (`usePhotoStore`) keep pictures and Undo history in a store keyed by window id, dropped when the window closes, because window data is for small, validated values.
- An app adds menu items only through `menus(ctx)`, and only to File and View.
- Layers: `src/core/` never imports the shell or apps, and apps never import `src/shell/` (Keyboard Shortcuts is the one exception, since it lists the shell's menus). Apps reach OS services through core: `core/dialogs` (`showAlert`, `attempt`), `core/windows`, `core/filesystem` (including `fileDrag.ts`), `core/notifications`. ESLint's `no-restricted-imports` enforces this in `eslint.config.js`. Plain helper functions called from menus have no `AppContext`, so apps use these core stores directly rather than services passed through the context.
- The window manager and shell must not contain app-specific logic, with these current exceptions in the shell: File > New Finder Window and the desktop items open Finder, File > Find… opens Find, and the Edit menu (`editActions.ts`) knows Finder's window data (`folderId`, `selected`) to cut, copy and paste items.
- Some apps use another app's or the shell's code: Video Player reuses Image Viewer's `viewerState.ts`, Welcome and Tour use `src/portfolio/`, Find opens results with Finder's `openItem`, Keyboard Shortcuts builds its list from the shell's `buildMenus` and `appMenusOf`, Code Editor reuses Text Editor's `textEditor.ts`, and Image Viewer opens Photo Editor by id.
- Known coupling: the shell now depends on the filesystem store for Special > Empty Trash…, Back Up… and Restore…, the Seven HD and Trash drop targets, and drag and drop in Finder windows. This is OS-level, not app-specific, but it means shell changes can affect the filesystem.
- Apps run in the same JavaScript context as the OS. The registry is an organisational boundary, not a security sandbox (see [SECURITY.md](../SECURITY.md)).

## Offline support (PWA)

`public/manifest.webmanifest` makes SEVEN OS installable; `index.html` links it and sets `theme-color`. Its PNG icons in `public/icons/` are rendered from the original `favicon.svg`.

The service worker is generated at build time. The `serviceWorker()` plugin in `vite.config.ts` runs in `closeBundle`: it lists every file in `dist/` except `sw.js`, source maps, `_headers`, `_redirects`, dotfiles and `portfolio/files/` (`precacheList`, prefixed with the base path, which also drops any name that isn't a plain relative path), takes a version from a SHA-256 of their names and bytes (`buildVersion`), and fills both into `src/pwa/sw.template.js` as JSON (`workerSource`), writing `dist/sw.js`.

The worker:

- On install, caches every listed file in a cache named `seven-os-<version>`, then takes over at once (`skipWaiting`).
- On activate, deletes older `seven-os-*` caches and claims open pages.
- Handles only `GET` requests to its own origin. Page loads go to the network first and fall back to the cached page (the base path, first in the list) when offline. Listed build files come from the cache, falling back to the network. Anything else is left to the browser and never cached.
- Makes no requests of its own beyond fetching the build's files.

An update reaches people on their next online visit: the page comes from the network, and because a new build has a new version, the new worker installs and replaces the old cache. A tab left open keeps running the old version until it is reloaded; there is no "update available" message.

`main.tsx` calls `registerServiceWorker` (`src/pwa/register.ts`), which registers `<base>sw.js` with the base path as its scope, only when `import.meta.env.PROD` is true, so `vite dev` never registers it. Registration failure is ignored, since everything still works online. Cache Storage holds only app files; user files stay in IndexedDB. Portfolio files are left out of the cache because they are copied into each visitor's filesystem; only `portfolio/manifest.json` and the Welcome photo are cached.

## Portfolio

`src/portfolio/` puts the owner's portfolio into each visitor's SEVEN OS. It is not part of core: it imports core services (the filesystem store, windows, notifications, `kv`) and is used by `App` and the Welcome app.

- **Content** comes from `tools/import-portfolio.mjs`, run by hand on a clone of the owner's JaimiePort repository. It writes `public/portfolio/manifest.json`, the files it lists under `public/portfolio/files/`, `public/portfolio/photo.jpg`, and `src/portfolio/profile.json`. It reads JaimiePort's `content.js` in an empty `node:vm` context and keeps only plain data, keeps only https: and mailto: links, and refuses files over 5 MB, images over 4096 × 4096 and a portfolio over 12 MB.
- **Manifest** (`manifest.ts`): `parseManifest` checks the fetched list like any untrusted input: a hex `version`, at most 500 items, paths of 1 to 8 names that pass `isValidName` and need no trimming, unique names per folder ignoring case, each item's folder listed before it, `src` a plain lowercase relative path, `format` one of `text`, `png`, `jpeg`, `mp4` with a matching extension, each file at most 5 MB and 40 MB in all. It throws `ManifestError` (an `FsError`).
- **Profile** (`profile.ts`): `parseProfile` checks the bundled `profile.json`: strings are capped, the photo is a plain relative path, and links go through `safeUrl`, which allows only https: (no user name or password) and plain mailto: addresses.
- **Seeding** (`seed.ts`): `startPortfolio()` runs once per page load after the filesystem has loaded, and never throws. It fetches `portfolio/manifest.json` under the base path (same origin, no redirects). Any answer but 200, or no network, means there is no portfolio and nothing happens. With a manifest, Welcome opens unless `welcomeShown` is set in `kv`, and if `portfolioSeeded` doesn't match the manifest's version and Seven HD has no Portfolio folder, `seedPortfolio` fetches every file, checks its size, detected format and (for images) header size, then adds the whole "Portfolio" folder in one `fsStore.batch(plans, contents)` call, so either all of it appears or nothing does. An existing Portfolio folder is never overwritten; if it came from an older version the visitor is told. The flags are written only when the filesystem is stored (`status: 'ok'`). `restorePortfolio` (Welcome's Restore Portfolio) adds a fresh copy beside any other, named "Portfolio 2" and so on, and opens it.
- **Projects** (`profile.json` `projects`, featured first): name, folder, a blurb of at most 200 characters, meta, and the file names of its cover picture and video. `parseProfile` treats them as untrusted: names must pass `isValidName`, text is capped and at most 12 are kept.
- **Opening items** (`open.ts`): `openPortfolioItem(path)` finds a node inside the visitor's Portfolio folder by names, ignoring case, and opens it (folders in Finder, files with `registry.forFile`), bringing forward a window that already shows it; if it is missing it says so with `notify()` and suggests Restore Portfolio. `openPortfolioItems` opens several side by side (`tilePositions`) and returns only the windows it opened; `openProject` opens a project's Read Me, cover and video.
- **Tour** (`src/apps/Tour/`): the steps come from `tourSteps(PROFILE)`. Window data holds the step, whether the window has been moved to the bottom right, and the windows the step opened as `{ id, ref }` (the file or folder shown), all checked by `tourState`. A step closes only the last step's windows that still exist, still show that item and have no unsaved changes, then brings the Tour back to the front with Next focused (again once its Read Mes have loaded, since Text Editor takes the focus). `restoreData` forgets the opened windows, whose ids change on the next visit.
- **Welcome** renders links as `<a target="_blank" rel="noopener noreferrer">` (`ExternalLink`, also used by the Tour), only after `safeUrl`. "Simple view" links to the JaimiePort site (https://jaimiese.github.io/JaimiePort/), and posters and papers are PDFs linked there.

`fsStore.batch` takes optional `contents`, file bytes for files the plans add, keyed by id; each must match a planned file's size, and they are written in the same transaction.

## Hosting

The build is a static site in `dist/`, hosted on GitHub Pages at https://jaimiese.github.io/Jaimie7OS/.

- **Base path.** `vite.config.ts` sets Vite's `base` from `SEVEN_BASE`, else `/Jaimie7OS/` with `--mode pages` (`npm run build:pages`), else `/`. `sitePath` (`src/pwa/hosting.ts`) accepts only `/` or `/name/…/` made of plain segments, so a typo fails the build. The app uses `import.meta.env.BASE_URL` for the worker, the portfolio and the Welcome photo. `public/manifest.webmanifest` uses relative `start_url`, `scope` and icon paths and no `id`, so one file works at any base path.
- **Content-Security-Policy.** `public/_headers` is the one source of the policy. `headerPolicy` reads its `/*` Content-Security-Policy; `vite preview` sends it as a header, so end-to-end tests run under it. GitHub Pages can't send headers, so the `metaCsp()` plugin adds `metaPolicy(csp)` to the built `index.html` as a `<meta http-equiv>` tag right after `<meta charset>`. `metaPolicy` drops `frame-ancestors`, `report-uri`, `report-to` and `sandbox` (which `<meta>` can't carry), adds nothing, and refuses unexpected characters. `index.html` also has `<meta name="referrer" content="no-referrer">`. `vite dev` sends no policy.
- **Other headers.** `_headers` also sends `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, `Cross-Origin-Opener-Policy`, `Cache-Control: no-cache` for `/sw.js` and the manifest's content type. GitHub Pages sends none of them (see [SECURITY.md](../SECURITY.md)). The policy allows `blob:` in `img-src` and `media-src` for Image Viewer, Music Player and Video Player, and for Paint and Photo Editor decoding images.
- **Shared origin.** The site shares the origin `https://jaimiese.github.io` with the owner's JaimiePort site. IndexedDB, Cache Storage and storage quota are per origin, not per path, so both sites' scripts can reach the same storage. The worker's scope is `/Jaimie7OS/`, and it deletes only its own `seven-os-*` caches.
- **Deploying.** `.github/workflows/pages.yml` runs on a push to `main` or by hand, with `contents: read`, `pages: write` and `id-token: write`: `npm ci`, typecheck, lint, unit tests, `npm run build:pages`, then GitHub's `upload-pages-artifact` and `deploy-pages`. It uses no secrets and doesn't run the e2e suite.
- **Cloudflare (unused).** `wrangler.jsonc` describes the earlier private Cloudflare Worker deployment. It is unused unless deployed again.
