# Google Meet checklist

The automated tests run against a local page, not Google Meet. This checklist,
run by a person on a real call, is what establishes that MemeCam works on Meet.
Run it before each release.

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
starting with `[MemeCam]`, then note the step in the local `docs/PROGRESS.md`.
