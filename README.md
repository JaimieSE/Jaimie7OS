# SEVEN OS

SEVEN OS is a desktop environment that runs in a web browser, inspired by the look and feel of Macintosh System 7. It is local-first: everything it stores stays in your browser, and it makes no network calls of its own.

Version 0.1.0 is Phase 1, the desktop foundation.

## Features

Phase 1 includes:

- A black-and-white System 7-style desktop with a menu bar, clock, desktop icons and a Trash.
- Draggable, resizable windows with close and zoom boxes, stacking order and focus.
- Desktop icons that snap to a grid and remember their positions. Special > Clean Up Desktop resets them.
- Finder, browsing a read-only set of sample folders and files in icon or list view.
- Control Panels for the desktop pattern, menu blinking and alert sound.
- About SEVEN OS.
- Restart and Shut Down, alert dialogs and a desktop context menu.
- Keyboard shortcuts using Option (Alt) plus a letter, for example Option+W to close a window.
- Settings saved in IndexedDB. If the browser blocks storage, SEVEN OS keeps working and says so in Control Panels.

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
npm run preview    # serve the built app locally, with the production Content-Security-Policy
npm test           # run unit and component tests (Vitest)
npm run e2e        # build, start a preview server and run Playwright tests
npm run lint       # run ESLint
npm run typecheck  # run the TypeScript compiler without emitting files
```

Before running `npm run e2e` for the first time you may need to install a browser with `npx playwright install chromium`.

## Roadmap

1. Desktop foundation (this release).
2. Virtual filesystem in IndexedDB, Finder file operations, Trash, import, export and backup.
3. Apps: text editor, calculator, image viewer, a terminal limited to the virtual filesystem, music player.
4. Advanced desktop: shortcuts, window snapping, multiple desktops, search, notifications, clipboard.
5. Creative apps: paint, code editor, photo editor.
6. Experimental: further themes, desktop pets, dynamic wallpaper.

Offline support (PWA) and Cloudflare Pages deployment are also planned. See [docs/ROADMAP.md](docs/ROADMAP.md).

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
