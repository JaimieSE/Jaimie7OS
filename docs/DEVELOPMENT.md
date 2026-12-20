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
```

Run typecheck, lint, test, e2e and build before every commit. If Playwright has no browser installed, run `npx playwright install chromium`.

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
   };
   ```

   The default `width` and `height` must not be smaller than `minWidth` and `minHeight`, or registration throws.

4. Register it by importing the manifest in `src/apps/index.ts` and adding it to `APPS`:

   ```ts
   import { notePadManifest } from './NotePad/manifest';
   export const APPS = [finderManifest, controlPanelsManifest, aboutManifest, notePadManifest];
   ```

   It then appears in the SEVEN menu (every app except About is listed there) and can be opened with `useWindowStore.getState().open('note-pad')`.

5. Add styles to `src/themes/system7-classic/theme.css` using the existing custom properties and an `s7-` class prefix.
6. Add tests (see below).

To put an app on the desktop, add an entry to `DESKTOP_ITEMS` in `src/shell/Desktop/desktopItems.ts`.

## Open files in an app

1. List the lowercase extensions the app opens in its manifest, for example `fileTypes: ['txt']`. When the user opens a file in Finder, `registry.forFile(name)` picks the first registered app whose `fileTypes` contains the file's extension. If none does, Finder shows an alert.
2. The app's window opens with `{ fileId }` in its `data`. Check it is a string before use.
3. Read the bytes with `useFsStore.getState().readFile(id)`. It throws an `FsError` if the file is gone or its bytes are missing or damaged; wrap calls in `attempt()` from `src/shell/Dialogs/alertStore.ts` or show the message yourself.
4. Treat the bytes as untrusted, whatever the extension says. The node's `format` (detected from content) is a hint; decode strictly (for example `new TextDecoder('utf-8', { fatal: true })`), check sizes before decoding images, and render the result as text.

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

No app registers `fileTypes` yet; the Phase 3 apps will be the first.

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

Shortcuts are Option (Alt) plus a letter, written as `'⌥'` followed by the uppercase letter, for example `shortcut: '⌥S'`. Do not use Ctrl or Cmd shortcuts; browsers reserve many of them. Check that the letter is not already used: N, O, W, Z, X, C and V are taken by the standard menus, and F, R, T, Y, I and E by Finder's File menu (New Folder ⌥F, Rename ⌥R, Move to Trash ⌥T, Put Away ⌥Y, Import… ⌥I, Export… ⌥E). Open Item has no shortcut; Return opens the selected item. Only enabled items respond to their shortcut.

System menus themselves are built in `src/shell/MenuBar/menus.ts`. Features that are planned but not built are shown as disabled items.

## Add UI components

- Shared controls go in `src/components/ui/`. Keep them small, typed and app-agnostic. Existing ones: `Button` (with `isDefault`), `Checkbox`, `Radio`, `MenuList`, `Icon`.
- Use native elements (`button`, `input`, `label`, `fieldset`) so keyboard use and screen readers work. Add `aria-label` where there is no visible text.
- Render user and stored content as text. `dangerouslySetInnerHTML`, `innerHTML`, `eval` and `new Function` are banned by ESLint.
- New icons go in the `ICONS` table in `src/components/ui/icons.tsx` as 16 rows of 16 characters: `#` black, `.` white, space transparent. Draw them yourself; do not copy Apple artwork.
- Style with the theme's custom properties, not hard-coded colours.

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

## Add a future theme

Only `system7-classic` exists. To add another (for example the Phase 6 themes):

1. Create `src/themes/<theme-id>/theme.css` and scope its custom properties under `[data-theme='<theme-id>']`.
2. Add the id to `ThemeId` in `src/core/settings/settings.ts` and update `validateSettings`, which currently always returns `system7-classic`.
3. Import the CSS in `src/main.tsx` and add a theme choice to Control Panels.
4. Component rules in `system7-classic/theme.css` are currently global; move shared rules or scope them per theme so the new theme can change them.
5. Use only original or properly licensed fonts and artwork. Keep `font-src 'self'` working by bundling fonts.

## Tests

- Unit and component tests sit next to the code as `*.test.ts` or `*.test.tsx` under `src/`. They run in jsdom with `fake-indexeddb` available; the setup file is `src/test-setup.ts`.
- Test pure functions directly (`geometry`, `path`, `settings`, the filesystem `plan…` functions, `validateTree`, `detectFormat`, `parseBackup`) and stores through their actions (`windowStore`, `settingsStore`, `useFsStore`, `registry`).
- Component tests use React Testing Library. Query by role and accessible name rather than class names.
- End-to-end tests go in `tests/e2e/` and run against a production build served by `vite preview` with the production Content-Security-Policy, at 1280x800.
- Every new app needs at least: a manifest registration test, a component test for its main interaction, and an end-to-end test that opens it from the menu bar or desktop.
- Every new validator needs tests for malformed, hostile and boundary input.
