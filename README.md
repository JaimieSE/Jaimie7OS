# Jaimie Ngu: portfolio in SEVEN OS

**I wire robots together, then make them think.**

I'm an Engineering Product Development student at SUTD, specialising in Robotics with a Minor in AI. I build robots end to end: the wiring and firmware, the navigation and mapping, and the tools that show what the robot is thinking.

This repository is my portfolio, built as a small desktop operating system in the style of a 1990s Macintosh.

**Open it: https://jaimiese.github.io/Jaimie7OS/**

![The Welcome window in SEVEN OS](docs/images/welcome.png)

## How to look around

1. Open the site. The **Welcome** window appears with a short intro and a card for each project.
2. Press **Take the Tour**. Six steps open my work for you, one window at a time, starting with the Lite3 robot and its video.
3. Or explore on your own: double-click **Seven HD**, then **Portfolio**, to find every Read Me, picture and video.

It also works on phones and tablets: tap to open, long press for a menu.

![The tour showing the Lite3 Read Me and video](docs/images/tour.png)

## Projects

| Project | Where | What |
| --- | --- | --- |
| Lite3 Autonomous Rescue Robot | SUTD Legged Robot Challenge 2026 | A quadruped that explores an earthquake-damaged arena on its own: mapping, crossing rubble, climbing stairs and reporting survivors and hazards. |
| DalLegs | SUTD Engineering Design Innovation | A wall-cleaning robot for hard-to-reach areas of HDB flats. |
| The Hive | SUTD 3D Project, with ST Engineering | A prototype self-deploying solar farm that uses a swarm system to power remote areas. |
| Colonoscopy Antenna Design | Electromagnetism & Applications | A miniaturised double helical antenna that fits inside a swallowable pill. |
| Induction Motor Speed Control | Chang Gung University, Taiwan | A hand-built inverter board that lets a Raspberry Pi control an induction motor's speed. |
| PDFbot | Personal project | Ask questions about your PDFs in the browser and get answers from the matching passages. |

The full write-ups, pictures and posters are inside the site.

## Get in touch

- LinkedIn: https://www.linkedin.com/in/jaimie-ngu
- GitHub: https://github.com/JaimieSE
- A plain web page version of this portfolio: https://jaimiese.github.io/JaimiePort/

I graduate in May 2027 and I'm looking for full-time roles in robotics, automation and product engineering.

## About the site

SEVEN OS is a desktop that runs entirely in your browser. I built it with AI coding assistants (Claude Code), steering the design, the rules and the reviews.

- **A real desktop:** windows you can drag, resize, zoom and snap; four desktops; a Finder with folders, Trash, undo, cut, copy and paste.
- **Apps:** Text Editor, Code Editor, Paint, Photo Editor, Image Viewer, Music Player, Video Player, Calculator, Terminal and Find.
- **It remembers you:** the windows you leave open come back on your next visit, on the same desktops.
- **Private by design:** no accounts, analytics or backend. Anything you change stays in your own browser, and the site only talks to itself.
- **Works offline** after one visit, and can be installed as an app.
- **Five themes** in Control Panels, from one-bit black and white to modern, plus an optional desktop cat.

## For developers

Built with React 19, TypeScript (strict), Vite, Zustand, Dexie (IndexedDB), Vitest, React Testing Library, Playwright and ESLint. The font is Pixelify Sans (SIL Open Font License).

```sh
npm install         # install dependencies
npm run dev         # development server
npm run build       # type-check and build to dist/
npm run build:pages # build for GitHub Pages (served under /Jaimie7OS/)
npm run preview     # serve the build with the production Content-Security-Policy
npm test            # unit and component tests
npm run e2e         # end-to-end tests (first time: npx playwright install chromium)
npm run lint        # ESLint
npm run typecheck   # TypeScript, no output
```

Every push to `main` deploys to GitHub Pages (`.github/workflows/pages.yml`). To update the portfolio content, run `node tools/import-portfolio.mjs <path-to-JaimiePort-clone>` and commit `public/portfolio/` and `src/portfolio/profile.json` ([details](docs/DEVELOPMENT.md#update-the-portfolio)).

More detail:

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
