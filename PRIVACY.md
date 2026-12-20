# Privacy

SEVEN OS is local-first. It runs entirely in your browser and has no server of its own.

## What is stored

SEVEN OS stores data in your browser's IndexedDB, in a database named `seven-os`. In version 0.1.0 that is only your settings:

- desktop pattern
- menu blinking
- whether alert sounds are on
- positions of desktop icons

The Finder files in this version are built-in samples and are not stored. From Phase 2, files you create or import will also be stored in this database.

## What is not collected

- No accounts or sign-in.
- No analytics, telemetry, tracking or cookies.
- No cloud sync. Nothing is sent to the project or anyone else.
- No network requests are made by SEVEN OS itself. The site's Content-Security-Policy limits connections to the site's own origin.

The host that serves the site (for example Cloudflare Pages) may keep standard request logs, such as IP addresses, as any web host does.

## How long data lasts

- Data stays until you or your browser removes it.
- Clearing site data, cookies or browsing history for the site deletes it.
- Browsers may evict IndexedDB data when the device is low on storage, and private or incognito windows discard it when closed.
- If the browser blocks storage, settings are kept only until you close the tab, and Control Panels says so.

Do not rely on SEVEN OS as the only copy of anything important. Export and backup are planned for Phase 2.

## Shared browsers

Data is tied to the browser profile, not to a person. Anyone who uses the same browser profile can see and change it. Use a separate browser profile if you share a computer.

## Encryption

SEVEN OS does not encrypt its stored data. It is protected only by your browser's and operating system's normal protections for site data.

## Changes

This document will be updated when SEVEN OS starts storing new kinds of data.
