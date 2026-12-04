# Chrome Web Store listing

What goes into each tab of the Developer Dashboard, so every submission starts
from the last one. Keep it in step with [`PRIVACY.md`](../PRIVACY.md), the
manifest and the locale files: the store rejects a listing whose disclosures
disagree with the policy or the code.

Rules read on 2026-12-03 from the
[program policies](https://developer.chrome.com/docs/webstore/program-policies/policies),
the [User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
[Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use),
the [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
and [store listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)
guides, and the
[2026 policy update](https://developer.chrome.com/blog/cws-policy-updates-2026)
(enforced since 1 August 2026).

## Package

- Upload `memecam-<version>.zip` from the GitHub release the tag produced.
- The name and the short summary come from the package, per language:
  `extensionName` and `extensionDescription` in `public/_locales/*/messages.json`.
  Change them there, not in the dashboard.

## Store listing tab

### Description, English

```text
MemeCam swaps your webcam for a picture of your choice during a Google Meet call, with one key press. A soundboard, but for pictures.

The other participants see the picture as your video and install nothing. Your microphone keeps working, the call is not interrupted, and your camera comes back by itself after 3, 5 or 10 seconds, or when you press the key that brings it back.

How it works
- Add images on MemeCam's library page: drop them in or choose files. They are scaled to fit 1280×720.
- Each image you add takes a free shortcut, 1 to 9. Shortcuts 1 to 3 come with keys, Alt+Shift+1 to Alt+Shift+3 (⌥⇧1 to ⌥⇧3 on macOS), and Alt+Shift+0 brings your camera back. Set or change keys at chrome://extensions/shortcuts.
- Or click the MemeCam icon during a call and pick a picture.
- Three example pictures come with it, to try straight away: a llama, Rodin's The Thinker and Munch's The Scream, all CC0 or public domain.
- With a Meet background or blur on, the others still see the whole picture.

Good to know
- Your own preview in Meet is mirrored, so text in a picture reads backwards to you. Everyone else sees it the right way round.
- MemeCam works on Google Meet (meet.google.com) only. Reload any Meet tab that was open before you installed it.

Privacy
Your images and settings stay in this browser. MemeCam has no server, no account and no analytics, and makes no network requests. While your camera is on in a Meet tab, up to 12 of your images are prepared inside that tab so they appear at once; code running on the Meet page, including other extensions you allow there, can read them. Full policy: https://github.com/romulostorel/memecam/blob/main/PRIVACY.md

MemeCam is open source: https://github.com/romulostorel/memecam
MemeCam is not affiliated with or endorsed by Google. Google Meet is a trademark of Google LLC.
```

### Description, Português (Brasil)

```text
O MemeCam troca a sua câmera por uma imagem escolhida por você durante uma chamada do Google Meet, com uma tecla. Uma mesa de efeitos sonoros, só que de imagens.

Os outros participantes veem a imagem como o seu vídeo e não precisam instalar nada. O microfone continua funcionando, a chamada não é interrompida e a câmera volta sozinha depois de 3, 5 ou 10 segundos, ou quando você aperta a tecla que a traz de volta.

Como funciona
- Adicione imagens na página da biblioteca do MemeCam: solte os arquivos nela ou escolha-os. Elas são redimensionadas para caber em 1280×720.
- Cada imagem adicionada ganha um atalho livre, de 1 a 9. Os atalhos 1 a 3 já vêm com teclas, Alt+Shift+1 a Alt+Shift+3 (⌥⇧1 a ⌥⇧3 no macOS), e Alt+Shift+0 traz a câmera de volta. Defina ou troque as teclas em chrome://extensions/shortcuts.
- Ou, durante a chamada, clique no ícone do MemeCam e escolha uma imagem.
- Três imagens de exemplo vêm junto, para testar na hora: uma lhama, O Pensador de Rodin e O Grito de Munch, todas CC0 ou em domínio público.
- Com um plano de fundo ou desfoque do Meet ligado, os outros continuam vendo a imagem inteira.

Bom saber
- A sua própria prévia no Meet aparece espelhada, então o texto de uma imagem fica invertido para você. Os outros participantes a veem do lado certo.
- O MemeCam funciona só no Google Meet (meet.google.com). Recarregue as abas do Meet que já estavam abertas antes da instalação.

Privacidade
As suas imagens e configurações ficam neste navegador. O MemeCam não tem servidor, conta nem estatísticas de uso, e não faz nenhuma requisição de rede. Enquanto a câmera está ligada numa aba do Meet, até 12 das suas imagens são preparadas dentro dela para aparecer na hora; o código que roda na página do Meet, inclusive o de outras extensões que você permite ali, consegue lê-las. Política completa: https://github.com/romulostorel/memecam/blob/main/PRIVACY.md#política-de-privacidade-do-memecam

O código do MemeCam é aberto: https://github.com/romulostorel/memecam
O MemeCam não tem vínculo com o Google nem é endossado por ele. Google Meet é uma marca da Google LLC.
```

The claims about Meet (others see the picture, no interruption, backgrounds)
rest on [`MEET_CHECKLIST.md`](MEET_CHECKLIST.md), run on a real call; they
hold for a version only once the checklist has passed on it.

### Other fields

| Field              | Value                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Category           | Communication, the category the store's best-practices guide gives for video-conferencing tools. Alternative: Just for Fun. Check the exact labels in the dashboard's list. |
| Language           | English, with the Portuguese (Brasil) description added as a second language.                                                                                               |
| Store icon         | `public/icons/icon-128.png` (128×128).                                                                                                                                      |
| Screenshots        | 1 to 5, each 1280×800 or 640×400. They can differ per language.                                                                                                             |
| Small promo tile   | 440×280, PNG or JPEG. Cannot be localised.                                                                                                                                  |
| Marquee promo tile | 1400×560, optional. Cannot be localised.                                                                                                                                    |
| Official URL       | None. It only offers sites verified as yours in Search Console.                                                                                                             |
| Homepage URL       | <https://github.com/romulostorel/memecam>                                                                                                                                   |
| Support URL        | <https://github.com/romulostorel/memecam/issues>                                                                                                                            |
| Mature content     | Off.                                                                                                                                                                        |

## Privacy practices tab

### Single purpose

```text
MemeCam replaces the user's camera video with a picture they choose during a Google Meet call, when they press a shortcut key or click the picture in the extension's popup, and brings the camera back afterwards. Everything else in it serves that purpose: a library page where the user adds and names pictures and assigns their shortcuts, and a setting for how long a picture stays on screen.
```

### Permission justifications

`storage`:

```text
Keeps the user's meme list (each picture's name, shortcut, date added and dimensions), their settings (MemeCam on or off, how long a picture stays on screen) and how many times each picture has been shown, which decides which pictures are prepared first during a call. Everything stays in the browser on the user's device; nothing is sent anywhere.
```

Host permission, `https://meet.google.com/*`:

```text
MemeCam works on Google Meet only. Its two content scripts run on meet.google.com: one, in the page from document_start, routes the camera video through a stand-in track so a chosen picture can replace it without interrupting the call; the other passes the user's commands and the pictures needed from the extension to that page. The service worker uses the same access to find open Meet tabs and deliver a key press to them. MemeCam does not read the meeting's messages, participants or other page content, makes no network requests, and runs on no other site.
```

### Remote code

**No, I am not using remote code.** Every script ships in the package
(`page.js`, `content.js`, `service-worker.js` and the UI bundles). There is no
`eval`, no script loaded from a URL and no network request.

### Data usage

The FAQ (entry 3) requires disclosure even when data is only processed or
stored on the device, so the form describes what MemeCam handles, not only what
reaches its developer. Ticking a box costs only how the listing reads; a form
that the policy or the code contradicts can be rejected.

| What MemeCam handles                    | Where it goes                                                                                                 | Checkbox                                                                              | Tick |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---- |
| Camera video during a call              | Processed in memory in the Meet tab; while a picture is up, the call gets the picture instead                 | Personal communications [VERIFICAR — confirmar com referência]                        | Yes  |
| Images the user adds                    | Extension storage on the device; up to 12 prepared inside the Meet tab while the camera is on, readable there | Website content (text, images, sounds, videos) [VERIFICAR — confirmar com referência] | Yes  |
| Names, shortcuts, settings, show counts | Extension storage on the device                                                                               | None fits: the counts are of MemeCam's own keys and buttons, not of browsing          | No   |

Leave every other category unticked (owner, 2026-12-03). The checkbox labels
are not in the published guides, only in the form; confirm them there.

Tick all three certifications, which `PRIVACY.md` states: no sale or transfer
to third parties outside the approved uses, no use unrelated to the single
purpose, no use for creditworthiness or lending
[VERIFICAR — confirmar com referência: exact wording in the form].

### Privacy policy URL

<https://github.com/romulostorel/memecam/blob/main/PRIVACY.md>

It carries the Limited Use statement the policy asks of every extension that
handles user data, on a page one click from the listing.

## Account tab

Owner only: a verified contact email, and the trader or non-trader declaration
(a legal statement about whether MemeCam is offered as a business).

## Test instructions for the reviewer

```text
No account, server or configuration is needed for MemeCam itself; a Google account is needed for Meet.

1. Install MemeCam and pin it to the toolbar. Reload any Meet tab opened before the install.
2. Open https://meet.google.com, start an instant meeting and turn the camera on. The MemeCam popup says it is showing your camera.
3. In the popup, click the "Thinking…" example. Your video becomes that picture and the camera comes back after 5 seconds (the default; 3, 10 seconds or Manual can be chosen in the popup).
4. Keys: click "Manage library", give an example shortcut 1, then press Alt+Shift+1 (⌥⇧1 on macOS) in the call. Alt+Shift+0 brings the camera back.
5. To see what the other participants see, join the same meeting from a second browser profile or device. Meet mirrors your own preview, so text reads backwards there only.
```

## Consent inside the extension

The Disclosure Requirements policy says a product that handles **any** user
data must, before installation, prominently disclose what it handles and how,
and obtain the user's affirmative consent. FAQ entry 10 adds that the
disclosure and consent must happen in the extension's own interface, before
the data is handled, and that the store description does not satisfy it. No
exception is written for data that never leaves the device.

How MemeCam meets it (owner, 2026-12-03): the library page's drop zone, the
only place images are added, says where they are kept and that some are
prepared inside the Meet tab, readable there (`importDisclosure`). Dropping or
choosing a file is the consenting action. The camera is handled only when the
user turns it on in a call and presses a key or clicks a picture, which is the
function the listing describes.

If a reviewer reads the policy more strictly, the fallback is a first-run
notice with an explicit button.

## When something changes

- A change to what is stored, what leaves the device or which permissions are
  held updates `PRIVACY.md` (with a new effective date), the privacy tab above
  and the listing text in the same change.
- A version that handles data differently after installation must also tell
  existing users prominently (Disclosure Requirements, item 3).
