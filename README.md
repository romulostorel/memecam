# MemeCam

A Chrome extension that swaps your webcam feed for a meme during a video call,
with one key press. A soundboard, but for pictures.

Other participants see the meme as your actual video; they install nothing.
Your microphone keeps working, the call is not renegotiated, and after a few
seconds your camera comes back by itself.

## Requirements

- Node.js 22.12 or newer
- Google Chrome 111 or newer. Tested on 159 (full suite) and 158 (API
  availability only); older versions are untested.

## Build

```sh
npm install
npm run build        # writes the extension to dist/
```

`npm run dev` rebuilds on every change. After a rebuild, press the reload
button on the extension's card in `chrome://extensions` **and** reload any open
Meet tab.

## Load it into Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `dist/` folder.
4. Pin MemeCam to the toolbar (puzzle-piece icon → pin).

Meet tabs that were already open must be reloaded once.

## Use it

1. Click the MemeCam icon → **Add images**. The library page opens; drop
   images on it or choose files. A fresh install already holds three examples
   to try from the popup (a llama, Rodin's _The Thinker_, Munch's _The
   Scream_); they have no shortcut, and you can delete them. Their sources and
   licences are in [docs/CREDITS.md](docs/CREDITS.md).
2. Each image takes the first free **shortcut** (1–9). Shortcuts 1–3 come with
   keys, the rest are yours to set:

   | Action             | Default key (macOS) | Default key (Windows, Linux) |
   | ------------------ | ------------------- | ---------------------------- |
   | Show shortcut 1–3  | `⌥⇧1` … `⌥⇧3`       | `Alt+Shift+1` … `3`          |
   | Back to the camera | `⌥⇧0`               | `Alt+Shift+0`                |

   Change them, or give keys to shortcuts 4–9, at
   `chrome://extensions/shortcuts` (**Change keys** in the interface).

3. Join a call with your camera on. Press a shortcut, or open the popup and
   click a meme.
4. The camera returns after 3, 5 or 10 seconds, or only when you ask
   (**Manual**), as chosen in the popup.

Two things that look like bugs and are not:

- **Your own preview is mirrored**, so text in a meme reads backwards to you.
  Everyone else sees it the right way round.
- **The switch at the top applies to the next camera start.** Turning MemeCam
  off takes any meme down at once, but a camera that is already on stays
  routed through MemeCam (passing straight through) until you toggle it in the
  call.

With a Meet background or effect on, others see the whole meme, not a cut-out.
Your own tile should show the whole meme too; if it shows the meme cut out
like a person, MemeCam could not find your tile. Each time a meme goes on air
with an effect on, the tab's console logs a `[MemeCam] self-view diagnostic`
line; please send it along with the report.

## Development

| Command             | What it does                                      |
| ------------------- | ------------------------------------------------- |
| `npm run build`     | Build the extension into `dist/`                  |
| `npm run dev`       | Rebuild on change                                 |
| `npm run typecheck` | TypeScript, strict                                |
| `npm run lint`      | ESLint and Prettier check                         |
| `npm run format`    | Prettier write                                    |
| `npm test`          | Unit tests (Vitest)                               |
| `npm run test:e2e`  | Build, then end-to-end tests (Playwright)         |
| `npm run ci`        | Typecheck, lint, unit tests, build                |
| `npm run icons`     | Regenerate `public/icons/` from `assets/icon.svg` |
| `npm run package`   | Build, then zip `dist/` for the Chrome Web Store  |

The end-to-end tests need Playwright's browser once:

```sh
npx playwright install chromium --no-shell
```

They run headless, load `dist/` into Chrome for Testing with a fake camera, and
never touch the network: requests to `meet.google.com` are answered with
`e2e/harness/call.html`.

### What the automated tests do not cover

- Google Meet itself.
- Real microphone capture. Chrome's fake audio device did not deliver a stream
  on the development machine, so the tests supply a synthetic microphone and
  check that MemeCam passes it through untouched.
- Real key presses. The tests fire the browser event a bound key raises.
- Background-tab throttling. The test browser disables it.

These are checked by hand on a real call with
[docs/MEET_CHECKLIST.md](docs/MEET_CHECKLIST.md).

### Continuous integration and releases

Every push to `main` and every pull request runs `npm run ci` and the
end-to-end suite on GitHub Actions.

To release:

1. Raise `version` in `public/manifest.json`; the store only accepts a higher
   version than the one it has.
2. Commit, then tag and push: `git tag v0.2.0 && git push origin main v0.2.0`.
3. The release workflow runs every check on that commit and publishes a GitHub
   release with `memecam-0.2.0.zip`. It fails if the tag and the manifest
   disagree.
4. Upload the zip in the Chrome Web Store Developer Dashboard, fill in its tabs
   from [docs/STORE_LISTING.md](docs/STORE_LISTING.md), and submit it for
   review.

## Privacy and permissions

- `storage`: settings and the meme list.
- Access to `https://meet.google.com/*`: to run on call pages. No other site.

Images are stored in the browser's local storage for this extension. While
your camera is on in a Meet tab, up to 12 of them are prepared inside that tab
so they show at once; the page's own code, and other extensions allowed on
`meet.google.com`, can read them there. There is no server, no analytics and
no network request made by the extension. The full policy is in
[PRIVACY.md](PRIVACY.md).

## How it works

`getUserMedia` is patched inside the call page, and the camera track is routed
through an insertable-streams pipeline whose frames can be replaced on the fly.
When the page applies its own effects, the same replacement happens on the
track it sends, after those effects.

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): contexts, pipeline, flows, code map.
- [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md): what was chosen, what
  was rejected, what was measured, and the open risks.
- [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md): phases and scope
  cuts.
