# Security

## Security model

SEVEN OS is a static web app. It has no backend, no accounts and makes no network calls of its own. All code runs in the browser tab, and all data is stored in that browser's IndexedDB. The main risks are therefore injection through data the app reads (stored data now, imported files later) and accidental use of unsafe browser APIs in our own code.

## Trust boundaries

| Source | Trust | Handling |
| --- | --- | --- |
| Application code, including every registered app | Trusted (reviewed and built into the bundle) | Apps are added at build time only; there is no runtime plugin loading. |
| Data read from IndexedDB | Untrusted | Another tab, an older version or a person with developer tools may have written it. It is validated on every load. |
| Window `data` passed to apps | Untrusted values | Apps check types before use (for example Finder runs `parsePath` on `data.path`). |
| Imported files (Phase 2) | Untrusted | Will be size-limited, stored as data, shown as text or images, never executed or rendered as HTML. |
| Terminal input (Phase 3) | Untrusted | Will be parsed by our own code against a command allowlist, acting only on the virtual filesystem. No `eval`, no shell, no network, no host files. |

## Protections in place

- **Content-Security-Policy and headers.** `public/_headers` sets, for every path:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=()`
  - `Strict-Transport-Security: max-age=31536000`
  - `Cross-Origin-Opener-Policy: same-origin`
- **Same CSP in tests.** `vite.config.ts` reads the CSP from `public/_headers` and sends it from `vite preview`, which the Playwright tests run against.
- **Self-hosted assets.** The font is bundled and `assetsInlineLimit` is `0`, so fonts load from the same origin rather than as `data:` URLs.
- **Lint bans.** ESLint fails on `dangerouslySetInnerHTML`, any use of `innerHTML`, `eval` and `new Function`.
- **Text-only rendering.** User-visible strings are rendered as React text nodes.
- **Validated settings.** `validateSettings` checks every field (allowed values, integer ranges, finite and bounded coordinates, id format) on load and on every update; invalid fields fall back to defaults.
- **Validated app manifests.** The registry rejects malformed ids, duplicate ids and window sizes below the minimum.
- **Path validation.** `parsePath` and `isValidName` reject relative paths, `.` and `..` segments, control characters, names over 255 characters and depth over 64.
- **Storage failure handling.** If IndexedDB is unavailable, settings stay in memory and the user is told.

## Known limitations

- **The app registry is not a sandbox.** Every app runs in the same JavaScript context with full access to the page, the stores and IndexedDB. Only add apps whose code has been reviewed.
- **IndexedDB is not encrypted.** Anyone with access to the browser profile can read SEVEN OS data.
- **The CSP applies only where it is sent.** Cloudflare Pages sends it through `_headers`, and `vite preview` sends the CSP (but not the other headers). `npm run dev` sends no CSP. Other hosts must be configured to send the same headers.
- **No inline styles or scripts are allowed.** React sets window positions through the DOM style API, which `style-src 'self'` permits; a `<style>` tag or `style="…"` markup injected by an attacker would be blocked. The Playwright suite fails on any CSP violation.
- **`img-src` allows `data:`.** Desktop patterns are generated SVG `data:` URLs.
- **No automated dependency audit** is configured yet. Run `npm audit` before releases.

## Reporting a vulnerability

Please report security problems privately to the repository owner through GitHub's private vulnerability reporting ("Report a vulnerability" on the repository's Security tab) once the repository is public. Do not open a public issue for a security problem.

Include what you found, how to reproduce it and what impact you expect. There is no bug bounty.
