# Security

## Security model

SEVEN OS is a static web app. It has no backend, no accounts and makes no network calls of its own. All code runs in the browser tab, and all data is stored in that browser's IndexedDB. The main risks are therefore injection through data the app reads (stored data, imported files, backups being restored and Terminal input) and accidental use of unsafe browser APIs in our own code.

## Trust boundaries

| Source | Trust | Handling |
| --- | --- | --- |
| Application code, including every registered app | Trusted (reviewed and built into the bundle) | Apps are added at build time only; there is no runtime plugin loading. |
| Data read from IndexedDB | Untrusted | Another tab, an older version or a person with developer tools may have written it. Settings and filesystem records are validated on every load; file bytes are checked against the recorded size when read. |
| Window `data` passed to apps | Untrusted values | Apps check types before use (for example Finder's `finderState` falls back to Seven HD for a bad `folderId`; Image Viewer and Music Player accept only a UUID `fileId`; Text Editor falls back to a new document; Find caps its query at 200 characters; Paint and Photo Editor accept only a UUID `fileId` and check every other field, such as tool, zoom, selection and slider values, through `paintState` and `photoState`; Code Editor accepts only a known language). Window desktop numbers go through `validDesktop`. |
| Imported files | Untrusted | Limited to 5 MB each, names checked, format detected from content, stored as bytes, never executed or rendered as HTML, exported as `application/octet-stream`. Image dimensions are read from the header and checked before decoding. |
| Backup files being restored | Untrusted | Limited to 200 MB; the whole file is validated before anything changes, then applied in one transaction. |
| SEVEN OS clipboard | Untrusted ids, plain text | Text is capped at 1 MB and inserted with `setRangeText` as text. Item ids are re-checked against the tree before Paste; window data `selected` and `folderId` are re-checked before Cut, Copy and Paste. |
| Terminal input | Untrusted | Parsed by our own tokenizer against a command allowlist, acting only on the virtual filesystem (see below). |

## Protections in place

- **Content-Security-Policy and headers.** `public/_headers` sets, for every path:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=()`
  - `Strict-Transport-Security: max-age=31536000`
  - `Cross-Origin-Opener-Policy: same-origin`
- **CSP change in Phase 3 (reviewed).** `img-src` gained `blob:` and a `media-src 'self' blob:` directive was added, so Image Viewer and Music Player can show images and play sounds from the virtual filesystem. Only same-origin blob URLs created by SEVEN OS are involved; no remote images or media are allowed, and `script-src`, `connect-src` and the rest are unchanged. `tests/e2e/security.spec.ts` pins both directives and checks that no other directive allows `blob:`; the end-to-end suite also checks that the media apps run without CSP violations and that no request leaves the app's origin (blob URLs of the same origin aside).
- **Blob URL handling.** `useFileUrl` creates the object URLs for showing images and playing sounds; Paint and Photo Editor also make one each time they decode an image into a canvas, after the size check, and revoke it in a `finally` once the pixels are read. It loads a file only if its detected format is one the app opens (images: PNG, JPEG, GIF, WebP; sounds: MP3, WAV, Ogg, FLAC), sets the blob's MIME type from that format and never from the file name, and revokes the URL when the file changes or the window closes. Valid UTF-8 text is always detected as text, so a text or HTML file can't be served as an image or sound. Blob URLs are used only as `<img>` and `<audio>` sources, never opened as documents.
- **Image size checks.** `readImageSize` (`src/core/filesystem/imageInfo.ts`) reads the width and height from PNG, GIF, WebP and JPEG headers with bounds-checked reads and no decoding; anything that doesn't parse is refused. `imageSizeProblem` refuses images over 4096 × 4096 (16 megapixels), so a small file that claims a huge size can't exhaust memory. Image Viewer runs it through `useFileUrl`'s `check` option, Photo Editor and Paint before decoding (Paint also refuses anything over 1024 × 1024), and both check the decoded size again. Photo adjustments run in cancellable chunks so a large photo doesn't freeze the page, and Photo Editor's Undo history is capped at 10 steps and 256 MB.
- **Code is never executed.** Code Editor shows code as text. Its tokenizer is pure and returns plain tokens that React renders as text in `<span>`s inside an `aria-hidden` `<pre>`, with editing in a `<textarea>`; there is no `innerHTML`, `eval`, `new Function`, iframe or preview. HTML and SVG files are shown as their source, never rendered. Highlighting stops at 200 KB, so a huge file can't stall the tokenizer.
- **Same CSP in tests.** `vite.config.ts` reads the CSP from `public/_headers` and sends it from `vite preview`, which the Playwright tests run against.
- **Self-hosted assets.** The font is bundled and `assetsInlineLimit` is `0`, so fonts load from the same origin rather than as `data:` URLs.
- **Lint bans.** ESLint fails on `dangerouslySetInnerHTML`, any use of `innerHTML`, `eval` and `new Function`.
- **Text-only rendering.** User-visible strings are rendered as React text nodes. Text Editor and Code Editor show documents in a `<textarea>` and Terminal output is shown as text lines; none of them interprets HTML.
- **Validated settings.** `validateSettings` checks every field (allowed values, integer ranges, finite and bounded coordinates, id format, booleans) on load and on every update; invalid fields fall back to defaults.
- **Themes.** The stored theme is checked against the `THEME_IDS` allowlist before `App` writes it to `data-theme` on `<html>`; anything else, including `__proto__` and near-misses, becomes `system7-classic`. Theme stylesheets are bundled CSS that use only custom properties, bundled Pixelify Sans or system fonts, and `data:` images. `src/themes/themes.test.ts` fails if any stylesheet uses `@import`, a `url()` that isn't `data:`, or a remote address.
- **Time-of-day wallpaper.** `wallpaperCss` builds its SVG `data:` URL only from numbers computed from the clock (each checked as finite and clamped) and fixed strings, then URL-encodes it. No user or stored text goes into it, and it is used only as a CSS background image, where scripts in an SVG never run.
- **Desktop pets.** The sprite is fixed pixel art in the bundle, drawn as React SVG paths; the pet is decorative (`aria-hidden`, `pointer-events: none`) and its logic is pure.
- **No CSP change in Phase 6.** Themes, pets and the wallpaper work under the existing policy (the wallpaper uses `img-src data:`, like the desktop patterns), and nothing loads from another origin.
- **Validated app manifests.** The registry rejects malformed ids, duplicate ids and window sizes below the minimum.
- **Path validation.** `parsePath` and `isValidName` reject relative paths, `.` and `..` segments, control characters, names over 255 characters and depth over 64. Terminal paths go through `resolvePath` (`src/core/filesystem/resolve.ts`), which allows relative paths, `.` and `..` but checks every other segment with `isValidName`, never goes above Seven HD, never reaches the Trash, and rejects control characters, paths over 1024 characters and more than 64 parts.
- **Validated filesystem records.** `validateTree` checks every stored record on load (id format, parent, name, kind, format, size, dates, Trash record) and the tree as a whole (Seven HD and Trash present, no duplicate ids, no missing parents, no cycles, no two names in one folder that differ only in case). If anything fails, the stored data is left untouched and SEVEN OS works on a fresh tree in memory.
- **Safe imports.** File > Import… accepts only files the user picks, up to 5 MB each. Names go through `checkName`. The file's format (text, PNG, JPEG, GIF, WebP, MP3, WAV, Ogg, FLAC or other) is detected from its bytes, never its name or the browser's MIME type. Contents are stored as raw bytes in their own table and are never executed or rendered as HTML.
- **Safe exports.** File > Export… and Back Up… download through `downloadBytes`, always as `application/octet-stream`, so the browser never renders the file in the SEVEN OS origin.
- **Validated restore.** `parseBackup` checks the format and version, every item (through `validateTree`), every file's contents (present, valid base64, matching size), that no contents lack a file, and the settings (invalid fields fall back to defaults), before asking for confirmation. Restore then replaces all filesystem data and settings in one IndexedDB transaction, so a failure leaves the old data in place.
- **Atomic changes.** Each filesystem change is written in one transaction and shown only after the write succeeds. Changes run one at a time.
- **Terminal.** Input is limited to 1024 characters and may not contain control characters. Our own tokenizer splits it into words; unquoted shell metacharacters (`*`, `?`, `[`, `]`, `|`, `&`, `;`, `<`, `>`, `$`, backtick) are refused, so there are no globs, pipes, redirection, variables or substitution. The first word must be on the allowlist (`help`, `ls`, `cd`, `pwd`, `cat`, `mkdir`, `rm`, `mv`, `echo`, `clear`). There is no `eval`, no shell, no network access and no access to host files: commands use only the filesystem store's own actions, so every change goes through the same plans and checks as Finder. `rm` only moves items to the Trash and never deletes anything for good. `cat` shows only files detected as text, decoded strictly, up to 64 KB of characters. Output and history are capped (500 lines, 100 commands).
- **Clipboard.** The system clipboard is only written (`navigator.clipboard.writeText`, text only) from a menu choice or shortcut, never read, so no permission is requested. Copying text never uses `execCommand`. Undo steps go through the filesystem's validated plans and are refused if the item has changed since.
- **Copying items.** Finder Copy and Paste go through the pure `planCopy` (new ids, a numbered name if the name is taken, Seven HD and the Trash refused, no copying a folder into itself or pasting into the Trash) and `useFsStore.copy`, which reads each file with `readFile` (so bytes that don't match their record are never copied) and writes everything in one transaction.
- **Find.** Searching reads only through the filesystem store, only files detected as text, decoded strictly as UTF-8, up to 20 MB of text and 200 results, and can be cancelled. Results and snippets are rendered as text.
- **Notifications.** In-app only, rendered as text, flattened to one line and capped in length. The browser Notification API, push and notification permission are never used; a test scans the source for them.
- **Safe saves.** Text Editor, Code Editor, Paint and Photo Editor save through `writeFile` or `addFile`, which re-detect the format, limit files to 5 MB and refuse files in the Trash.
- **Storage failure handling.** If IndexedDB is unavailable, settings and the filesystem stay in memory and the user is told (Control Panels for settings, Finder's "Changes won't be saved" for files).

## Known limitations

- **The app registry is not a sandbox.** Every app runs in the same JavaScript context with full access to the page, the stores and IndexedDB. Only add apps whose code has been reviewed.
- **IndexedDB is not encrypted.** Anyone with access to the browser profile can read SEVEN OS data. Backup files are plain JSON and are not encrypted either.
- **Storage quotas.** Browsers limit how much a site can store and may evict data under storage pressure. A write that hits the quota fails and changes nothing, but there is no warning before the limit is reached.
- **No multi-tab coordination.** Two tabs open at once each work from their own copy of the tree. They can overwrite each other's changes, and a change planned against a stale tree can leave stored data that fails validation on the next load (SEVEN OS then starts in memory and leaves the stored data as it is).
- **Format detection is a hint.** A file detected as an image or sound may still be malformed. Image Viewer, Photo Editor, Paint and Music Player leave decoding to the browser and show a message such as "This image is damaged." or "This sound can't be played." when it fails. Image dimensions are checked from the header first, but the rest of the image is not, and sound files are not size-checked beyond the 5 MB file limit.
- **The CSP applies only where it is sent.** Cloudflare Pages sends it through `_headers`, and `vite preview` sends the CSP (but not the other headers). `npm run dev` sends no CSP. Other hosts must be configured to send the same headers.
- **No inline styles or scripts are allowed.** React sets window positions through the DOM style API, which `style-src 'self'` permits; a `<style>` tag or `style="…"` markup injected by an attacker would be blocked. The Playwright suite fails on any CSP violation.
- **`img-src` allows `data:` and `blob:`; `media-src` allows `blob:`.** Desktop patterns and the time-of-day wallpaper are generated SVG `data:` URLs; blob URLs carry images and sounds from the virtual filesystem, and images being decoded by Paint and Photo Editor.
- **No automated dependency audit** is configured yet. Run `npm audit` before releases.

## Reporting a vulnerability

Please report security problems privately to the repository owner through GitHub's private vulnerability reporting ("Report a vulnerability" on the repository's Security tab) once the repository is public. Do not open a public issue for a security problem.

Include what you found, how to reproduce it and what impact you expect. There is no bug bounty.
