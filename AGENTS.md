# MemeCam — Development Guidelines

## Project Overview

A Chrome extension (Manifest V3) that replaces the webcam feed with a meme
during a video call, like a soundboard for pictures. The one idea that shapes
the code: `getUserMedia` is patched inside the call page and the camera is
routed through a stand-in track whose frames can be swapped, so the call never
sees a track change.

- **V1 (in progress)** — still images on Google Meet, nine shortcut slots,
  popup soundboard, local library. Built, tested automatically, and verified
  on a real Google Meet call with the Meet checklist (owner with a second
  participant, 2026-12-02). Being prepared for the Chrome Web Store.
- **V2 (later)** — animated sources (GIF, short video), more call sites.
- **V3 (not planned)** — anything needing a network or an account.

Anything not in the current phase is deferred; park it in the backlog section
of `docs/PROGRESS.md`.

Key docs:

- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — phases and
  scope cuts. Plays the role of `docs/PLAN.md` here; the name comes from the
  original brief.
- `docs/PROGRESS.md` — done / in progress / next / backlog. **Local only:**
  gitignored, never committed (owner, 2026-12-02).
- [`docs/TECHNICAL_DECISIONS.md`](docs/TECHNICAL_DECISIONS.md) — numbered
  decision records (TD-nnn) and open risks. Replaces `docs/adr/` here, for the
  same reason. A structural decision gets a TD entry before it lands.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — contexts, pipeline, flows,
  code map.
- [`docs/CREDITS.md`](docs/CREDITS.md) — source and licence of every picture
  that ships in the package.
- [`docs/MEET_CHECKLIST.md`](docs/MEET_CHECKLIST.md) — the manual test on a
  real Google Meet call, run before each release.
- [`PRIVACY.md`](PRIVACY.md) — the privacy policy linked from the store
  listing, in English and Portuguese.

## Tech Stack

- Node ≥ 22.12 · TypeScript 6.0 · Vite 8 · React 19 · Vitest 5 · Playwright 1.65 · npm
- **TypeScript 6.0, not 7** — _why:_ `typescript-eslint` 8 requires `<6.1`.
- **No zod** — _why:_ there is no environment to read; storage and messages
  are validated by hand-written guards with unit tests.
- **No CRXJS** — _why:_ its content-script loader uses dynamic `import()`,
  which is asynchronous and blocked by the host page's CSP in the MAIN world.
- **No `@vitejs/plugin-react`, no CSS framework, no state library, no
  `fake-indexeddb`** — _why:_ no dev server to hot-reload, one small
  stylesheet, state lives in `chrome.storage`, and IndexedDB is exercised by
  the end-to-end tests in a real browser.

## Key Commands

- `npm run ci` — typecheck, lint, unit tests, build. Green before every commit.
- `npm run test:e2e` — builds, then runs Playwright against `dist/`. First time:
  `npx playwright install chromium --no-shell`.
- `npm run dev` — rebuild on change (reload the extension and the call tab).
- `npm run icons` — regenerate `public/icons/` from `assets/icon.svg`.
- `npm run package` — build, then zip `dist/` into `memecam-<version>.zip`.
- Releases: raise `version` in `public/manifest.json`, push a `vX.Y.Z` tag;
  `.github/workflows/release.yml` checks it and attaches the zip to a GitHub
  release. Uploading to the Chrome Web Store stays manual (TD-021).

## Conventions

The universal rules (`~/.claude/CLAUDE.md`) and the TypeScript canon
(`~/.claude/rules/typescript.md`) apply. Only project-specific rules follow.

### Architecture (project-specific)

- **Four execution contexts, four entry points:** `src/page/main.ts` (MAIN
  world), `src/content/main.ts` (ISOLATED world), `src/background/service-worker.ts`,
  `src/ui/main.tsx`. Know which one a file runs in before editing it.
- **`src/page/` runs inside a third-party page.** No `chrome.*` (lint-enforced),
  no `eval`, no `innerHTML`, no workers, no network: the host's CSP applies.
  It must stay one synchronous classic script so the `getUserMedia` patch is in
  place at `document_start`.
- **A meme is inserted at both stages** (TD-015, TD-017): always on the
  camera stand-in, so the user's own tile shows it, and again on the relay of
  the track the page sends when the page processes the camera itself, so
  others get the whole meme. A preview `<video>` playing the sent track, or a
  `clone()` of it, is pointed at the relay only while a meme is up (TD-016,
  TD-018); never modify the page's `MediaStream` objects.
- **Fail open, always.** Any error in the page script must leave the user with
  a working camera. Never let an exception escape into the call page.
- **Nothing in the frame path may depend on a timer or
  `requestAnimationFrame`** (TD-004); both stop in background tabs.
- **The service worker holds no state.** Chrome stops it whenever it is idle.
- **Site knowledge lives in three URL-pattern lists** — the manifest's
  `content_scripts` and `host_permissions`, and `CALL_URL_PATTERNS`. Never read
  Google Meet's DOM or internals.
- **Everything crossing a boundary is validated** with the parsers in
  `src/protocol/` and `src/domain/state.ts`: storage, runtime messages, and
  above all `window.postMessage`, which the host page can forge.
- `public/icons/*.png` are generated; edit `assets/icon.svg` and run
  `npm run icons`.

### Domain rules

- A meme can only be on air while a camera track is live. A request with the
  camera off is ignored, never queued.
- A shortcut slot holds one meme; assigning an occupied slot takes it from its
  owner. A new meme takes the first free slot.
- Keyboard commands are declared statically in the manifest (`restore-camera`,
  `meme-slot-1…9`); a unit test keeps manifest and code in step. Chrome allows
  at most four default keys.
- The persisted state carries a `version`. Changing its shape means bumping
  `STATE_VERSION` and adding an upgrade step; released steps are never edited.
- Import writes bytes before metadata; delete removes metadata before bytes.
- A fresh install comes with three examples, added once and without a slot;
  uploading one's own stays the way memes are added (owner, 2026-12-02,
  TD-019). Only CC0 or public-domain pictures ship, each credited in
  `docs/CREDITS.md`.

## Security (project-specific)

- Permissions are `storage` plus `https://meet.google.com/*`. Adding a
  permission or a host is a scope change: ask first.
- No network requests, no analytics, no remote code. User media never leaves
  the device except as the user's own video in the call.
- A change to what is stored, what leaves the device or which permissions are
  held updates `PRIVACY.md` in the same change — _why:_ the Chrome Web Store
  requires the published policy to match what the extension does.

## i18n (project-specific)

- Strings live in `public/_locales/{pt_BR,en}/messages.json` and are read
  through `t()` in `src/ui/i18n.ts` (typed keys). `default_locale` is `en`,
  not the house default `pt_BR` — _why:_ the release is public, and a browser
  in neither language falls back to the default one (owner, 2026-12-02,
  TD-020).
- End-to-end tests resolve text through the extension's own
  `chrome.i18n.getMessage`, because the test browser takes its language from
  the operating system.

## Working in this repo (auto mode)

- Work through the phases of `docs/IMPLEMENTATION_PLAN.md` in order; each phase
  ends with a green `npm run ci`, a passing `npm run test:e2e` and at least one
  commit; update `docs/PROGRESS.md` before moving on.
- **Never claim Google Meet compatibility from the automated tests.** They run
  against a local harness page. Only the manual checklist in `docs/MEET_CHECKLIST.md`, run
  by a person on a real call, can establish it.
- Do not log in to Google, create meetings or join calls on the user's behalf.
- Ask before: adding a permission or host pattern, adding a dependency,
  publishing to the Chrome Web Store.

## Open questions (defer, don't relitigate)

- In-page key listener for lower latency — parked until service-worker
  start-up latency is measured on a real call (TD-007, risk R5).
- Fallback pipeline if Chrome drops main-thread `MediaStreamTrackGenerator` —
  design noted in TD-002, not built.
