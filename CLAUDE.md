# SEVEN OS: instructions for contributors and AI assistants

SEVEN OS is a Macintosh System 7-inspired, local-first desktop that runs in the browser. Stack: React 19, TypeScript (strict), Vite, Zustand, Dexie/IndexedDB, Vitest + React Testing Library, Playwright, ESLint. Detail lives in `docs/`; read the relevant file before changing an area.

- Architecture: `docs/ARCHITECTURE.md`
- How to add apps, menus, components, services, themes, tests: `docs/DEVELOPMENT.md`
- Phases and acceptance criteria: `docs/ROADMAP.md`
- `SECURITY.md`, `PRIVACY.md`

## Architecture principles

- `src/core/` holds OS services with no app-specific code and never imports the shell or apps. `src/shell/` is the desktop UI. Apps use core services (`core/dialogs` for `showAlert`/`attempt`, `core/windows`, `core/filesystem`) and never import `src/shell/`, except Keyboard Shortcuts, which lists the shell's menus; ESLint enforces both. Each app lives in `src/apps/<Name>/` with a component and a typed `AppManifest`, and is registered by adding it to `APPS` in `src/apps/index.ts`. No runtime plugin loading.
- The window manager (`core/windows/windowStore.ts`) is app-agnostic. Per-window app state goes in the window's `data`. Window rectangles always go through `clampRect`.
- Apps add menu items only through `manifest.menus(ctx)` (File and View).
- Communication is through typed Zustand stores. There is no event bus; do not add one without a concrete cross-app need.
- Theme is `data-theme` on `<html>` plus CSS custom properties. Themes: `system7-classic` (default and fallback), `seven-2000`, `aero`, `modern`, `future`. Each non-classic theme is one `src/themes/<id>/theme.css` that overrides tokens, with every rule scoped to `[data-theme='<id>']`; ids live in `THEME_IDS` in `core/settings/settings.ts`. `--s7-menubar-h` stays 20px (`MENU_BAR_HEIGHT`).
- Anything animated respects `prefers-reduced-motion` through `useReducedMotion` (no loop when it is on) and can be turned off in settings. Desktop pets and the time-of-day wallpaper are off by default.
- Keep pure logic in plain functions so it is unit-testable.
- Stay inside the current roadmap phase. Show planned features as disabled menu items rather than half-building them.
- Each app and each new shell component imports its own CSS file (`src/apps/<Name>/<name>.css`, `src/shell/<Part>/<part>.css`); `theme.css` is for custom properties and shared styles.
- An app that can lose work implements `hasUnsavedChanges(data)` in its manifest; closing goes through `requestClose` in `src/shell/actions.ts`.

## Filesystem and apps

- Phases 2 to 6 are implemented on this branch; Phase 6 (experimental: themes, desktop pets, time-of-day wallpaper) is done. There is no Phase 7. PWA and offline support are done; the only remaining item in `docs/ROADMAP.md` is Cloudflare Pages deployment, which needs the owner's approval.
- `core/filesystem/tree.ts` holds pure `plan…` functions that return a `Change` or throw an `FsError` (a message for the user). `fsStore.ts` writes each change in one transaction, serialized with `exclusive()`, and updates `tree` only after the write succeeds. Never set `tree` directly.
- Items are addressed by id (`ROOT`, `TRASH`, or a UUID). Names go through `checkName`; they are unique per folder, ignoring case.
- File bytes are untrusted: format is detected from content, imports are limited to 5 MB, downloads are `application/octet-stream`. Apps open files through manifest `fileTypes`, get `{ fileId }`, check the node's detected `format`, then read text with `readFile` or load images and sounds with `useFileUrl` (blob URLs, revoked for you). Save with `writeFile` / `addFile`.
- Check image dimensions from the header before decoding: `imageSizeProblem` (`core/filesystem/imageInfo.ts`, max 4096×4096), passed to `useFileUrl` as `{ check }`. Only Paint and Photo Editor make their own blob URL, to decode into a canvas; they size-check first and revoke it in a `finally`.
- Code Editor never runs, renders or interprets code; highlighting is React text in `<span>`s. HTML and SVG are shown as text.
- Terminal paths go through `resolve.ts`; Terminal input is parsed by its own tokenizer against an allowlist, and `rm` only moves to the Trash.
- Finder changes go through `undoable` (`core/filesystem/undoStore.ts`) so Edit > Undo can reverse them.
- `WindowState` has a `desktop` (1 to 4); new windows open on `currentDesktop`. Check untrusted numbers with `validDesktop`.
- Offline support lives in `src/pwa/`; the build writes `dist/sw.js`, registered only in production builds. The worker caches only same-origin build files. Don't add other caching, other origins or requests of its own.
- Use `notify()` (`core/notifications`) for in-app messages that need no answer; never the browser Notification API.
- The clipboard (`core/clipboard`) is in memory. The system clipboard is only written, as text, through `copyTextToSystem`, on a user gesture; never read it.

## Design rules

- System 7 Classic looks like System 7: one-bit black and white, 1px borders, pixel icons, square-cornered windows with striped title bars, rounded screen corners. No soft gradients, blurred shadows, colour, rounded cards or modern SaaS styling there (hard 1px drop shadows and dither patterns are fine).
- The other themes are original styles. They use only bundled Pixelify Sans or system font stacks, no remote fonts or images, and meet WCAG AA contrast. Pets and the wallpaper stay original one-bit pixel art.
- In every theme: no Apple fonts, icons, artwork, logos or names. The disk is "Seven HD". Icons are original 16x16 pixel art in `src/components/ui/icons.tsx`. System 7 Classic's font is Pixelify Sans via @fontsource.
- Copy is short, plain and in the System 7 voice ("This folder can't be found.").
- Keyboard shortcuts are Option (Alt) + letter, never Ctrl/Cmd; digits can't be shortcuts. Shell letters work everywhere: N, O, W, G (File), Z, X, C, V (Edit). App letters only work in that app, so apps may share one but never a shell letter: F, R, T, Y, I, E (Finder), S (Text Editor, Code Editor, Paint, Photo Editor), E (Code Editor Export), U (Paint and Photo Editor Undo). `src/shell/MenuBar/shortcuts.test.ts` checks for clashes.
- In alerts, Escape presses only a button labelled "Cancel" (or dismisses a one-button alert). Give every destructive confirmation a Cancel button.
- Use native elements and accessible names; everything must work from the keyboard.

## Testing requirements

- Unit tests next to the code (`*.test.ts(x)` under `src/`); end-to-end tests in `tests/e2e/`.
- New core logic: unit tests including malformed and boundary input.
- New app: registration test, component test of its main interaction, e2e test that opens it.
- Bug fix: a test that fails without the fix.
- Query by role and accessible name in component and e2e tests.

## Security and privacy expectations

- No analytics, telemetry, accounts, backend, third-party requests or CDNs.
- Treat everything read from IndexedDB, window `data`, imported files and Terminal input as untrusted. Validate on load and before write; fall back to defaults.
- Render content as text. Never use `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` (lint enforces this).
- Validate every virtual path with `parsePath` (or `resolvePath` for typed relative paths) and every name with `checkName` / `isValidName`. Stored filesystem records and backups go through `validateTree`.
- Do not weaken the CSP in `public/_headers`. Any change needs a stated reason and review (Phase 3 added only `blob:` for `img-src` and `media-src`).
- Handle storage failure: keep working in memory and tell the user.
- Do not claim encryption or features that do not exist.
- Never commit secrets, personal data or local paths.

## Workflow

1. Read the relevant code and docs before editing.
2. Make the smallest change that fully solves the task.
3. Before committing, run and pass: `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`, `npm run build`.
4. Update `docs/` when behaviour, architecture or the roadmap changes.
5. Do not deploy, publish, change repository visibility, or push to shared branches without the owner's explicit approval.
