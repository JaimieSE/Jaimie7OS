# Privacy

SEVEN OS is local-first. It runs entirely in your browser and has no server of its own. It is published at https://jaimiese.github.io/Jaimie7OS/ as its owner's public portfolio.

## What is stored

SEVEN OS stores data in your browser's IndexedDB, in a database named `seven-os`:

- Settings (table `kv`): theme, desktop pattern, menu blinking, whether alert sounds are on, positions of desktop icons, icon size, the menu bar clock's options (shown or hidden, 12- or 24-hour, seconds), and whether desktop pets and the time-of-day wallpaper are on. Two portfolio flags are kept there too: `portfolioSeeded` (which version of the portfolio was copied to your disk) and `welcomeShown` (whether the Welcome window has opened once). The open windows are kept there as `windowSession`, so SEVEN OS reopens as you left it: which apps are open, their places, sizes and desktops, and each window's state, which includes text you typed but didn't save in Text Editor or Code Editor. Closing a window (or Restart or Shut Down) removes it from what is kept.
- Files and folders (table `nodes`): each item's name, kind, size, detected format, the folder it is in, creation and modification dates, and for items in the Trash the folder they came from.
- File contents (table `contents`): the bytes of every file you import or save in Text Editor, Code Editor, Paint or Photo Editor, including files in the Trash until you empty it.

Text Editor, Code Editor, Paint and Photo Editor save documents, pictures and photos as ordinary files in the same `nodes` and `contents` tables; nothing else is added. Text, pictures and photo changes you haven't saved, Paint's and Photo Editor's Undo history, open windows and which desktop they are on, the Terminal's current folder, output and command history, Find's search, notifications, the Edit menu's clipboard and the list of changes Undo can reverse are kept only in memory and are gone when you close the window or the tab. Text you Cut or Copy with the Edit menu is also put on your computer's clipboard, where other programs can read it; SEVEN OS never reads your computer's clipboard.

A fresh disk starts with a System Folder, a Documents folder and a welcome note.

## The portfolio

On your first visit SEVEN OS copies the owner's portfolio (text, pictures and a video, fetched from the same site) into a Portfolio folder on your disk, and opens the Welcome window. This is the owner's own public information, the same as on their JaimiePort site; nothing about you is in it. The copy is yours: whatever you change, move or delete stays in your browser and is never sent anywhere, and Restore Portfolio adds a fresh copy. Welcome's links (to the owner's profiles, email and PDFs on the JaimiePort site) open in a new tab only when you click them; SEVEN OS doesn't load them before then.

The time-of-day wallpaper reads only your computer's clock. It uses fixed times for dawn, day, dusk and night, so it never asks for or uses your location. Where the desktop pet is and what it is doing is kept only in memory.

## Offline cache

After your first visit, the browser's Cache Storage keeps a copy of SEVEN OS's own app files (its page, scripts, styles, font and icons) so it can start without a network. The portfolio's files are not cached there, since they are already on your disk. It holds only those files, never your files, settings or anything you type, which stay in IndexedDB. A new version replaces the cache on your next online visit. Clearing site data for the site removes it.

## Import, export and backup

SEVEN OS reads files from your computer only when you choose File > Import… or Special > Restore… and pick a file. It saves files to your computer only when you choose File > Export… or Special > Back Up…. Nothing is uploaded.

A backup is a plain JSON file containing everything: every file's name and contents, every folder, the Trash and your settings. It is not encrypted. Keep backups private, as you would the files in them.

## What is not collected

- No accounts or sign-in.
- No analytics, telemetry, tracking or cookies.
- No cloud sync. Nothing is sent to the project or anyone else.
- SEVEN OS makes no network requests except to its own site, for its own files and the portfolio. The site's Content-Security-Policy limits connections to the site's own origin.

The host that serves the site, GitHub Pages, may keep standard request logs, such as IP addresses, as any web host does. Sites you open from Welcome's links have their own privacy terms.

The site shares its web origin (`jaimiese.github.io`) with the owner's JaimiePort site, so the browser treats their stored data as one site's: clearing site data for one clears it for both.

## How long data lasts

- Data stays until you or your browser removes it.
- Clearing site data, cookies or browsing history for the site deletes it.
- Browsers may evict IndexedDB data when the device is low on storage, and private or incognito windows discard it when closed. To prevent that, SEVEN OS asks the browser on each start to keep its data (`navigator.storage.persist()`); Chrome and Safari decide silently, Firefox may ask you. Control Panels > Storage shows the answer, a Keep Files button to ask again, and the space used. The space figure is the browser's own estimate, read on your device and never sent anywhere.
- Safari also deletes site data after seven days without a visit, unless SEVEN OS is added to the Home Screen or Dock.
- If the browser blocks storage, settings and files are kept only until you close the tab. Control Panels and Finder say so.
- Moving an item to the Trash keeps it. Special > Empty Trash… deletes it from the database.

Do not rely on SEVEN OS as the only copy of anything important. Use Special > Back Up… to keep a copy on your computer.

## Shared browsers

Data is tied to the browser profile, not to a person. Anyone who uses the same browser profile can see and change it. Use a separate browser profile if you share a computer.

## Encryption

SEVEN OS does not encrypt its stored data or its backup files. It is protected only by your browser's and operating system's normal protections for site data.

## Changes

This document will be updated when SEVEN OS starts storing new kinds of data.
