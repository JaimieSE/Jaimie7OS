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
  - `windows/windowStore.ts`: open, close, closeAll, focus, move, resize, toggleZoom, setData, fitAll. `windows/geometry.ts`: `clampRect`.
  - `settings/settings.ts` (`validateSettings`), `settings/settingsStore.ts` (load, update, `storage` status).
  - `persistence/db.ts`: Dexie database `seven-os` (version 2): `kv` (`readValue` / `writeValue`), `nodes`, `contents`.
  - `filesystem/`: `tree.ts` (pure plans, `validateTree`), `fsStore.ts` (`useFsStore`), `content.ts` (`detectFormat`), `hostFiles.ts` (`pickFiles`, `downloadBytes`), `path.ts` (`parsePath`, `isValidName`).
  - `backup.ts`: Back Up and Restore (`parseBackup`, `restoreBackup`).
  - `sound.ts`: generated alert beep.
- `src/shell/`: MenuBar (`menus.ts` builds menus, `findShortcut`), Desktop, Window, ContextMenu, Dialogs (`showAlert`, `attempt`), `actions.ts`, `fileDrag.ts`.
- `src/apps/<Name>/`: component + `manifest.ts`; listed in `APPS` in `src/apps/index.ts`.
- `src/components/ui/`: `Button`, `Checkbox`, `Radio`, `MenuList`, `Icon`.
- `src/themes/system7-classic/`: `theme.css`, `patterns.ts`.
- Communication is through typed Zustand stores. No event bus.

## System 7 design conventions

- One-bit black and white. Use the theme's custom properties (`--s7-black`, `--s7-white`, `--s7-disabled`, ...), never ad-hoc colours.
- 1px black borders, square windows with striped active title bars, close box left, zoom box right, grow box bottom right.
- Pixelify Sans only. Hard 1px drop shadows and dither patterns are fine; no soft gradients, blurred shadows, colour, rounded cards or SaaS styling.
- Icons: 16x16 strings in `icons.tsx` (`#` black, `.` white, space transparent), drawn originally. No Apple assets, names or logos; the disk is "Seven HD".
- CSS classes use the `s7-` prefix with BEM-style `__element` and `--modifier`.
- Copy is short and plain, in the System 7 voice. Menu items that open a dialog end with an ellipsis.

## App conventions

- Manifest fields: `id` (`^[a-z][a-z0-9-]{0,39}$`, unique), `name`, `version`, `icon`, `description`, `component`, `window` (`width`, `height`, `minWidth`, `minHeight`, `resizable?`), plus optional `singleInstance`, `title(data)`, `fileTypes`, `menus(ctx)`.
- The component receives `AppContext`: `windowId`, `data`, `setData`.
- Keep per-window state in `data` via `setData`. Values in `data` are `unknown`: check types before use.
- Menu items only through `menus(ctx)`: `File` items are appended, `View` items replace the defaults.
- Shortcuts are `'⌥' + uppercase letter` (Option/Alt). N, O, W, Z, X, C, V are taken, and F, R, T, Y, I, E by Finder.
- Use `showAlert` for messages; it plays the beep and respects the sound setting.
- No app-specific logic in `src/core/`.

## Window conventions

- Open windows only with `useWindowStore.getState().open(appId, data)`; it returns `null` for unknown apps.
- Every rectangle change goes through the store, which applies `clampRect` (title bar below the menu bar, at least 40px on screen, size within min and viewport).
- The active window is the one with the highest `z` (`selectActiveWindow`).
- Single-instance apps focus their existing window instead of opening another.

## Filesystem interfaces

- Phase 2 is the current phase. The filesystem is in IndexedDB; Finder's sample data is gone.
- Add an operation as a pure `plan…` function in `tree.ts` (returns a `Change` or throws `FsError`) plus a `useFsStore` method that commits it; test both.
- Each change is one transaction, serialized with `exclusive()`; `tree` updates only after the write succeeds. With `status: 'unavailable'` it works in memory and leaves stored data alone.
- Items are addressed by id. Names go through `checkName` (unique per folder, ignoring case). Paths, where used, go through `parsePath`.
- Apps open files by declaring `fileTypes`; they get `{ fileId }` in window data and read bytes with `readFile(id)`. Treat bytes as untrusted.
- Host files are touched only through `pickFiles` and `downloadBytes`, on a user action.

## Testing

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`, `npm run build` must all pass before a commit.
- Unit tests next to the code; jsdom with `fake-indexeddb` (`src/test-setup.ts`).
- e2e tests in `tests/e2e/`, run against `vite preview` with the production CSP at 1280x800.
- New app: registration test, component test, e2e test that opens it.
- New validator: tests for malformed, hostile and boundary input.
- Query by role and accessible name.

## Privacy

- Local-first: data only in IndexedDB database `seven-os`.
- No analytics, telemetry, accounts, backend, cloud sync, CDNs or third-party requests.
- No encryption is provided; do not claim it.
- Update `PRIVACY.md` when a new kind of data is stored.

## Security

- Treat IndexedDB contents, window `data`, imported files and terminal input as untrusted. Validate on load and before write; fall back to defaults.
- Render as text. `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` are lint errors; do not disable the rules.
- Do not weaken the CSP in `public/_headers`. Keep fonts and assets same-origin (`assetsInlineLimit: 0`).
- Apps are not sandboxed; review any app code as if it were core code.
- Handle IndexedDB failure by working in memory and telling the user.

## Code quality

- TypeScript strict with `noUncheckedIndexedAccess`; no `any`, no non-null assertions without a reason.
- Small, pure, testable functions; typed Zustand stores for state.
- Native, accessible elements; keyboard support for every action.
- Smallest change that solves the task; no speculative abstractions.
- Update `docs/` alongside behaviour or architecture changes.
- Never deploy, publish, change repository visibility or push without the owner's approval.
