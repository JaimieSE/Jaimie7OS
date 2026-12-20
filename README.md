# SEVEN OS

SEVEN OS is a desktop environment that runs in a web browser, inspired by the look and feel of Macintosh System 7. It is local-first: everything it stores stays in your browser, and it makes no requests to anywhere but its own site (for its own files and the portfolio).

It is also the owner's public portfolio, at https://jaimiese.github.io/Jaimie7OS/. A first visit copies the portfolio (projects, pictures and a video) into a Portfolio folder on the SEVEN OS disk and opens a Welcome window. Whatever a visitor changes stays in their own browser.

The version in `package.json` is still 0.1.0. Phase 1, the desktop foundation, is done. Phase 2 (the virtual filesystem), Phase 3 (the apps), Phase 4 (the advanced desktop), Phase 5 (the creative apps) and Phase 6 (themes, desktop pets and a time-of-day wallpaper) are implemented on this branch, as are offline support and the portfolio release below. They go live when merged to `main`.

## Features

Phase 1 includes:

- A black-and-white System 7-style desktop with a menu bar, clock, desktop icons and a Trash.
- Draggable, resizable windows with close and zoom boxes, stacking order and focus.
- Desktop icons that snap to a grid and remember their positions. Special > Clean Up Desktop resets them.
- Control Panels for the desktop pattern, menu blinking and alert sound.
- About SEVEN OS.
- Restart and Shut Down, alert dialogs and a desktop context menu.
- Keyboard shortcuts using Option (Alt) plus a letter, for example Option+W to close a window.
- Settings saved in IndexedDB. If the browser blocks storage, SEVEN OS keeps working and says so in Control Panels.

Phase 2 adds:

- A virtual filesystem stored in IndexedDB. A fresh disk holds Seven HD with a System Folder, a Documents folder and a welcome note.
- Finder file operations: New Folder, rename in place, drag items onto folders to move them, icon and list views.
- A Trash: Move to Trash, Put Away, and Special > Empty Trash… with confirmation. Items can also be dragged onto the Seven HD and Trash desktop icons.
- File > Import… copies files (up to 5 MB each) from your computer, and File > Export… saves a file back to it.
- Control Panels > Storage shows how much space SEVEN OS uses and whether the browser has agreed to keep its files (SEVEN OS asks at each start; Keep Files asks again).
- Special > Back Up… saves every file, folder and setting as one JSON file; Special > Restore… replaces everything with a backup after checking it.
- Files open in the app registered for their extension, or Finder says no application can open them.

Phase 3 adds five apps, opened from the SEVEN menu. Text Editor, Image Viewer and Music Player also open files from Finder:

- Text Editor: writes and edits plain text (`.txt`) documents. File > Save (Option+S) and Revert to Saved…; new documents are saved to Documents. It asks before closing a window with unsaved changes.
- Calculator: simple arithmetic, from the keypad or the keyboard.
- Image Viewer: shows PNG, JPEG, GIF and WebP images, at actual size or fitted to the window.
- Terminal: a few commands (`ls`, `cd`, `pwd`, `cat`, `mkdir`, `rm`, `mv`, `echo`, `clear`, `help`) on the SEVEN OS files only. `rm` moves items to the Trash.
- Music Player: plays MP3, WAV, Ogg and FLAC files, with play, pause, stop, position and volume.

Restart and Shut Down warn when a document has unsaved changes.

Phase 4 adds:

- An Edit menu: Cut, Copy and Paste (Option+X, C, V) work in text fields and on Finder items, so files and folders can be copied or moved by pasting. Undo (Option+Z) reverses recent Finder changes such as Rename, Move to Trash and Paste.
- Window snapping: window edges line up with the screen and other windows, and dragging to the left or right edge (or Special > Snap Window Left or Right) fills that half of the screen.
- Four desktops, chosen from the Special menu, each with its own windows.
- Open windows come back after a reload or on your next visit, where you left them, on the same desktops and with unsaved text still in them.
- Find (File > Find…, Option+G): finds items by name and text documents by what they say.
- Short notifications in the corner, for example when a backup is saved. They stay inside SEVEN OS; the browser's notifications are never used.
- A Keyboard Shortcuts window, in the SEVEN menu, listing every shortcut.
- More in Control Panels: large or small icons, menu bar clock options (show or hide, 12- or 24-hour, seconds) and 14 desktop patterns.

Phase 5 adds three creative apps:

- Paint: black-and-white pictures up to 1024 × 1024, with pencil, brush, eraser, paint bucket, lines, rectangles, ovals, a selection and the desktop patterns. Saves PNG files; Undo Paint (Option+U).
- Photo Editor: brightness, contrast, grayscale, invert, threshold, rotate and flip for PNG, JPEG, GIF and WebP photos up to 4096 × 4096. Undo Adjustment (Option+U). Image Viewer's File > Edit in Photo Editor opens the image shown.
- Code Editor: edits JavaScript, TypeScript, JSON, CSS, HTML, XML, SVG, Python, Markdown, shell and YAML files with syntax highlighting and line numbers. Code is only shown, never run, and HTML is never rendered.

Each saves into the SEVEN OS disk with File > Save (Option+S) and exports to your computer with File > Export…. Images that are too big are refused before they are loaded.

Phase 6 adds, in Control Panels:

- Themes: System 7 Classic, SEVEN OS 2000, Aero, Modern and Future. The theme changes at once, with no reload. The desktop pattern takes on each theme's colours.
- Desktop pets: a small black-and-white cat that walks along the bottom of the desktop, sits and naps. It never gets in the way of clicks.
- A wallpaper that changes with the time of day: a black-and-white scene with the sun or moon moving across the sky, from your computer's clock.

Pets and the wallpaper are off until you turn them on, and nothing moves if your computer is set to reduce motion.

Offline support: after one visit, SEVEN OS starts without a network, and the browser can install it as an app. A new version arrives on your next online visit. Only SEVEN OS's own files are cached; your files stay in IndexedDB. This works only in a production build (`npm run build && npm run preview`), not with `npm run dev`.

Portfolio release:

- Welcome: who the owner is, a card for each project (opening one opens its Read Me and pictures), links, and posters and papers (on the owner's JaimiePort site). Restore Portfolio adds a fresh copy of the Portfolio folder. It opens by itself on a first visit and from its desktop icon.
- Tour: a guided tour in six steps (Take the Tour in Welcome, or its desktop icon). Each step opens real windows, the featured project's Read Me and video, another project, About Me, Skills and Experience, the Portfolio folder, and closes the last step's.
- Video Player: plays MP4 files with the browser's own controls.
- Touch screens: one tap opens an icon or Finder item, a long press shows the desktop's or an icon's menu, and on phones and tablets the menus, window boxes and icons have larger hit areas. Move Finder items with Edit > Cut and Paste.

There are no accounts, analytics, telemetry or backend.

## Screenshots

Screenshots will be added.

## Tech stack

- React 19 and TypeScript (strict mode)
- Vite
- Zustand for state
- Dexie over IndexedDB for storage
- Vitest and React Testing Library for unit and component tests
- Playwright for end-to-end tests
- ESLint
- Pixelify Sans font (SIL Open Font License), self-hosted through @fontsource

## Getting started

You need Node.js and npm.

```sh
npm install        # install dependencies
npm run dev        # start the development server
npm run build      # type-check and build to dist/
npm run build:pages # the same, for GitHub Pages (served under /Jaimie7OS/)
npm run preview    # serve the built app locally, with the production Content-Security-Policy
npm test           # run unit and component tests (Vitest)
npm run e2e        # build, start a preview server and run Playwright tests
npm run lint       # run ESLint
npm run typecheck  # run the TypeScript compiler without emitting files
```

Before running `npm run e2e` for the first time you may need to install a browser with `npx playwright install chromium`.

## Roadmap

1. Desktop foundation (v0.1.0, done).
2. Virtual filesystem in IndexedDB, Finder file operations, Trash, import, export and backup (implemented on this branch).
3. Apps: text editor, calculator, image viewer, a terminal limited to the virtual filesystem, music player (implemented on this branch).
4. Advanced desktop: shortcuts, window snapping, multiple desktops, search, notifications, clipboard (implemented on this branch).
5. Creative apps: paint, code editor, photo editor (implemented on this branch).
6. Experimental: themes, desktop pets, a time-of-day wallpaper (implemented on this branch).

Offline support (PWA), the portfolio, Video Player and touch support are implemented on this branch.

## Hosting

Every push to `main` builds and deploys the site to GitHub Pages (`.github/workflows/pages.yml`). The earlier private Cloudflare deployment is no longer used; `wrangler.jsonc` stays in the repository unused. See [docs/ROADMAP.md](docs/ROADMAP.md).

To update the portfolio, run `node tools/import-portfolio.mjs <path-to-JaimiePort-clone>` and commit `public/portfolio/` and `src/portfolio/profile.json` (see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#update-the-portfolio)).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development guide](docs/DEVELOPMENT.md)
- [Roadmap](docs/ROADMAP.md)
- [Security](SECURITY.md)
- [Privacy](PRIVACY.md)
- [Instructions for contributors and AI assistants](CLAUDE.md)

## Trademarks

SEVEN OS is an independent project and is not affiliated with Apple. It uses no Apple fonts, icons or artwork. The icons and desktop patterns are original pixel art.

## Licence

No licence has been chosen yet.
