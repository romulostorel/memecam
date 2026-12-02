# MemeCam

A Chrome extension that swaps your webcam feed for a meme during a video call,
with one key press. A soundboard, but for pictures.

Other participants see the meme as your actual video; they install nothing.
Your microphone keeps working, the call is not renegotiated, and after a few
seconds your camera comes back by itself.

## Status

MVP, in its first rounds on real calls.

- **Verified automatically** (Chrome for Testing 159, macOS): the built
  extension, loaded into a real browser, replaces the camera with an image and
  restores it on the same video track. The check is made at the receiving end
  of a real WebRTC connection, not on a local preview.
- **Partly verified on Google Meet:** a first real call (2026-12-01) showed the
  camera interception and the meme working, and exposed that a Meet virtual
  background cut the meme out. That is fixed in the code and reproduced in the
  automated tests, but the fix has not been rerun on Meet. The
  [checklist](#testing-on-a-google-meet-call) below is still to be completed.
- **Scope:** still images on Google Meet. GIF and video playback are not
  built; an animated file contributes its first frame.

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

## Testing on a Google Meet call

Needs two participants: you, and a second device or a friend. A second browser
profile on the same machine works if it uses a different account or joins as a
guest.

Setup: load the extension, add three images, start a meeting at
<https://meet.google.com>, join from the second participant.

| #   | Do                                                            | Expect                                                                                                                                       |
| --- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Join with camera and microphone on                            | Both sides see and hear normally. The popup says it is showing your camera.                                                                  |
| 2   | Press `⌥⇧1` / `Alt+Shift+1`                                   | The **other participant** sees the meme within a blink, with black bars if needed.                                                           |
| 3   | Keep talking while the meme is up                             | The other participant hears you without interruption.                                                                                        |
| 4   | Wait for the chosen duration                                  | Your camera returns for the other participant, with no freeze or reconnect.                                                                  |
| 5   | Set **Manual**, show a meme, press `⌥⇧0`                      | The meme stays until you press the key, then the camera returns.                                                                             |
| 6   | Show shortcut 1, then shortcut 2 right away                   | The second meme replaces the first directly.                                                                                                 |
| 7   | Click a meme in the popup, then **Back to camera**            | Same result as the keys.                                                                                                                     |
| 8   | Turn the camera off in Meet                                   | The camera light goes off. The popup says the camera is off.                                                                                 |
| 9   | Turn the camera back on                                       | Camera returns normally; shortcuts work again.                                                                                               |
| 10  | Change camera in Meet's settings (if you have two)            | Meet lists the real camera names; video continues; shortcuts work.                                                                           |
| 11  | Show a meme with **Manual**, switch to another tab for 30 s   | The other participant keeps seeing the meme; nothing freezes.                                                                                |
| 12  | Turn on a Meet background or blur, then show a meme           | The **other participant** sees the whole meme, not cut out, and so do you on your own tile. After the meme, your background is back on both. |
| 13  | Present your screen                                           | Screen sharing is unaffected.                                                                                                                |
| 14  | Turn MemeCam off in the popup, then camera off and on in Meet | The call works exactly as without the extension; shortcuts do nothing.                                                                       |
| 15  | Leave the call                                                | The camera light goes off.                                                                                                                   |

If a step fails, open DevTools on the Meet tab and look for console lines
starting with `[MemeCam]`, then note the step in
[docs/PROGRESS.md](docs/PROGRESS.md).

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

## Privacy and permissions

- `storage`: settings and the meme list.
- Access to `https://meet.google.com/*`: to run on call pages. No other site.

Images are stored in the browser's local storage for this extension and are
sent only into the call you are in, as your video. There is no server, no
analytics and no network request made by the extension. The full policy is in
[PRIVACY.md](PRIVACY.md).

## How it works

`getUserMedia` is patched inside the call page, and the camera track is routed
through an insertable-streams pipeline whose frames can be replaced on the fly.
When the page applies its own effects, the same replacement happens on the
track it sends, after those effects.

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): contexts, pipeline, flows, code map.
- [docs/TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md): what was chosen, what
  was rejected, what was measured, and the open risks.
- [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) and
  [docs/PROGRESS.md](docs/PROGRESS.md): phases and where they stand.
