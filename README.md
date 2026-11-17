# Global Quran in VR (WebXR prototype)

The Global Quran reader as **floating text in the room**: the verse and its translation hang in the air, the Mushaf tajweed colours stay, and the recitation plays with
rings of light that follow the voice. It is a plain web page (three.js, no build step), so it runs in a browser right now, in a headset emulator, and in the
**Meta Quest Browser** (mixed reality: the words float in your real room).

Same data and fonts as the website: the **Madani mushaf** (Quran.com page glyph font, with the tajweed colour version) and its glyph data from `cdn.globalquran.com`, translations from `api.globalquran.com`, recitation from `audio.globalquran.com`. The Arabic font menu also offers Amiri Quran (`?font=amiri`).

<p align="center"><img src="docs/screenshots/book-night.jpg" alt="The book card at night: Ayat al-Kursi in mushaf script with tajweed colours, transliteration and the translation, inside the golden frame, with the control strip below" width="880"></p>

<table>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/book-day.jpg" alt="Book card, day theme"><br><sub><b>Book card · day</b> · the reader's own page, in the room</sub></td>
<td width="50%" align="center"><img src="docs/screenshots/floating.jpg" alt="Floating words with nothing behind them"><br><sub><b>Floating words</b> · nothing behind the verse (the strip has seven buttons, Share is the curved arrow)</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/support.jpg" alt="Settings, Support tab: a heart, Support the Quran Project, four optional amounts, then the verse about giving"><br><sub><b>Settings › Support</b> · what we ask first, then the verse (2:261)</sub></td>
<td width="50%" align="center"><img src="docs/screenshots/share.jpg" alt="The Share card: the verse, a QR code and the globalquran.com link"><br><sub><b>Share</b> · scan the code with a phone, or copy the link</sub></td>
</tr>
<tr>
<td colspan="2" align="center"><img src="docs/screenshots/tucked.jpg" alt="The control strip tucked away after a few seconds, leaving a small chevron" width="640"><br><sub><b>Controls tuck away</b> · after 6 s idle the strip fades and a small chevron stays; tap it to bring the strip back</sub></td>
</tr>
</table>

## Run it

```bash
make start          # http://localhost:8791
```

1. **In a browser (no headset):** open it, drag to look around, click the floating controls under the verse (or use the bar at the top). The background is plain dark here; in a headset see "Background" below.
2. **Headset emulator:** install the *Immersive Web Emulator* browser extension (Meta), open the page, and the **Start in your room** card appears. The emulator simulates a Quest and its controllers on your computer.
3. **Meta Quest:** WebXR needs https (or localhost). Either put the folder on any https host, or with the headset on USB use `adb reverse tcp:8791 tcp:8791` and open `http://localhost:8791` in the Quest Browser. Then **Enter mixed reality**.

URL options: `?s=2&a=255` (surah and verse), `?t=en.sahih` (translation id, `none` for Arabic only), `?view=book`, `?tl=1` (transliteration), `?rec=ar.alafasy|off`, `?trrec=auto|en.walk|off`, `?font=amiri`, `?glow=0..100`, `?shade=0..1`, `?dim=0..0.8`. Testing only: `?autohide=0` (the strip never tucks), `?settings=1&tab=read|text|audio|look|support`, `?share=1` (opens the Share card), `?iap=demo` (pretends a store so the Support amounts can be tried; nothing is charged), `?bg=passthrough`.

## Background

There is no background menu; it follows the view, and it is the same for both: **nothing around the words or the book card** (the card is only the card, and outside it you see what you are looking at). In a mixed-reality (AR) session that is your own room through the headset; in a closed VR headset or in the browser it is plain dark.

## The control strip, the book card and the settings

The strip you look down at has seven buttons: **previous, play, next, what a tap does (a pointing hand with ripples; its small badge shows the result: a chevron = next verse, play/pause mark = plays or pauses), floating words / book card, share (the curved arrow), settings** (the cog).

- **Floating words** (default): the verse floats with nothing behind it (no backdrop in VR, your own room in mixed reality): the reference between two gold rules, the Arabic, the translation in a book serif, and the verse settling in part by part. Glow and shade behind the words keep it readable.
- **Book card** (`?view=book`): the reader's own page, drawn the same way: the paper with its spine shade and grain, the whole **golden frame** (the eight slices in `img/frame_*@4x.webp`, cut exactly as `app.css` cuts them; no ribbon), the **calligraphic surah title** between gold rules with diamond ends (the `SurahNames` font), the reference, the Arabic, transliteration and the translation in the book serif with the translator's name beneath. **Inside the frame it animates exactly like the reader's Listen view** (its default *Ripples* look): the breathing halo, the surah's name in calligraphy, rings of light spreading out, a lobed ring that follows the recitation's waveform, and drifting motes; slow when idle, fuller while it plays. Around the book: the reader's page background (a soft gradient with the faint lattice of overlapping circles) and a glow under the book. **Theme: Day or Night** (settings, `?theme=night`).
- **A new verse arrives the way it does in the reader's Listen**: the old one fades out (about a third of a second), then each Arabic word rises a little and comes out of a blur, one after another (45 ms apart), and the translation follows. It uses the reader's own timing and easing (a quick start and a long soft settle), and the whole verse also settles in a little low and small, and lifts away the same way. It is one small shader with a map of when each word starts, so nothing is re-uploaded per frame (floating words and the book card both). On the book card the animated page behind also reacts to a new verse: the light swells and a ring of light goes out.
- **Progress bar**: while audio plays a thin gold bar at the bottom (under the last line on the floating words, inside the frame on the book card) fills from the right (the Arabic is read right to left), over the whole queue (Arabic, then the translation voice). It shows on the floating words and, inside the golden frame, on the book card.
- **The reference is always written `AL-BAQARA · 2:240`**, between gold rules under the surah's calligraphic name, in gold, the same two lines on the floating words and on the book card (a deeper gold on the day page).
- **What shows**: Arabic text, transliteration and the translation can each be turned off, but one must show. If you close settings with all three off, the Arabic text comes back on by itself; if any other one is on, the Arabic stays off.
- **Defaults**: Arabic text, transliteration and the English (Saheeh International) translation are on, the Arabic reciter is Alafasy, and the translation voice is **Auto**, which follows the translation's language (English: Ibrahim Walk; choose Urdu and the Urdu voice is used). Tajweed's full colour key (all seventeen rules, as in the reader) is in Settings, Text, Colour key; there is no small key under the verse any more.
- **Settings** (the cog, or `?settings=1`): a panel floats to the right of the verse (in the browser the view turns to it). Pinch or click. Five tabs (Reading, Text, Audio, Display, Offline), one kind of choice each: **Reading** (go to a surah or verse, and what a tap on the verse does), **Text** (show Arabic text and/or transliteration, the translation or none, the Arabic font, tajweed colours), **Audio** (Arabic reciter, translation voice) **Display** (floating words / book card; on the book card day or night, on floating words the glow and the shade; the room dim in mixed reality; when the controls show, look down or always, and whether they tuck away when idle) and **Offline** (see below). Support is hidden. Lists (surahs, translations, reciters…) open as a page of their own with a Back button. Previous / play / next stay on the strip.
- The web page's top bar has the same choices for testing in a browser; it is hidden once a headset session starts.

## Controls that tuck away

The control strip hides itself **6 seconds after your last touch on it** and leaves a small chevron where it was (Settings › Display › Auto-hide, on by default; `?autohide=0` for testing). A tap on the chevron, a press on any strip button, a squeeze, a long press or a key brings it back, and so does looking down again in the "Look down" mode. A plain tap on the verse does not (that tap turns the verse). Settings and Share keep the strip up while they are open.

## Share

The **curved arrow** on the strip (and the Share button in the browser bar) opens a card beside the verse: the reference and the translation, a **QR code** to point a phone at, the link `globalquran.com/2:255`, and **Copy link** (and **Share…** where the browser has a share sheet). The link is the web reader's own verse link with the translation, `https://globalquran.com/2:255?t=en.sahih&m=both`, so it opens the same verse on the website with its link preview. A headset cannot send a message, so the code is the way out of VR.

## Saved settings and Offline mode (added 17 Nov 2026)

- **Saved settings**: your choices (translation, Arabic/transliteration, font, tajweed, reciter, translation voice, view, theme, glow, shade, dim, controls, auto-hide, what a tap does) are kept in the headset's browser storage (`localStorage`, key `gq.settings.v1`) and used next time. The place you were reading is not saved, and a link with `?s=&a=` opens where it says. URL options override the saved ones for that launch.
- **Offline mode** (Settings › Offline, as in the Vision Pro app): save **this surah** or **the whole Qur'an** on the headset, **with the chosen voices** or text only. The size is shown first (worked out from a few real files; it also warns when it is close to the free space, and that the whole Qur'an is best on Wi-Fi). Saving shows progress, can be **paused and resumed** (files already saved are skipped, so it carries on from where it stopped; it also pauses by itself with no connection) or stopped. "Saved on this headset" lists what is there and removes one surah or everything (the second needs a second tap).
- How it works: `offline.js` fetches exactly what the reader asks for (glyph data, the text and translation, the Mushaf page fonts, and the Arabic and translation recitations) into the Cache Storage bucket `gqvr-offline`, which the service worker never deletes. `gfetch` (used for the data, the fonts and the two lists) reads the saved copy first, then the network; `audioSrc` plays a saved recitation from the headset. Nothing is sent anywhere. The whole Qur'an with both voices is roughly 1.7 GB.

## Support (optional contributions): currently hidden

**Not shown in the app at the moment.** The code is kept behind `SUPPORT_ON = false` in `vr.js` (no Support tab, and no call to the store). It may come back later, perhaps as a Pro option. What follows describes how it works when switched on.

The last tab in Settings. It asks first (a heart, **Support the Quran Project**, "Our Quran experience is completely free, and we hope to keep it that way. If you find it beneficial, you can optionally support its ongoing development and improvement."), then **$2.99 · $9.99 · $24.99 · $49.99**, then a verse about giving (2:261) below. Nothing is unlocked by giving; all features stay free.

Payment is **Meta's own in-app purchase**: Meta Horizon takes the payment from the person's Meta account, shows the price for their country, and pays us; no payment form, card number or third-party service is in the app. In code it is the browser's Digital Goods API (`getDigitalGoodsService("https://quest.meta.com/billing")`, a `PaymentRequest` with the SKU, then `consume`), which Meta supports for WebXR apps installed from the Horizon Store. The four items are consumable add-ons with the SKUs `support_299`, `support_999`, `support_2499`, `support_4999` (created in the Meta Developer Dashboard › Add-ons, and the "In-app purchases" feature requested in Data Use Checkup). Outside the store (a browser, the emulator, a sideloaded build) there is no service, so the amounts show greyed with a note; `?iap=demo` fakes one for trying the screen.


## Turning verses and playing audio

**A tap (a click, or a pinch) on the verse goes to the next verse.** Previous is on the strip, a hand flick, the controller or the arrow keys. **Play and pause are on the strip** (the play button); nothing plays until you press it. The button next to it (book / headphones) can make a tap play and pause instead (`?mode=listen`, the HUD "Mode" menu).

- **Hands (no controllers, e.g. Meta VR Glasses):** pinch a button on the strip or the verse (a pinch on the verse = next). **Flick a raised hand sideways: right = next verse, left = previous.** It needs a quick stroke of 12 cm or more at about 1.2 m/s, with the hand in front of you and not pinching; then it waits 0.8 s so the swing back does not turn the verse again. The numbers are in `FLICK` in `vr.js` and want tuning on a real headset.
- **Audio by gesture:** **pinch and hold for about 0.6 s** (on anything) turns the recitation on or off; the play button on the strip does the same (and so does a plain tap in the tap-plays mode). A short toast says "Recitation on / off".
- Controller buttons (any mode): **A / X** next, **B / Y** previous, a flick of the thumbstick right = next, left = previous (the same as the hand flick); the trigger is a tap, and holding it is the audio toggle. Arrow keys in the browser.

The control strip (and the tajweed colour key under it) shows when you look down in a headset; HUD "Controls: Always" (`?ctl=always`) keeps it in view. In the browser it is always visible. The tajweed colour key no longer sits under the verse.

The words can be made easier to read in any room with **Shade behind words**, **Glow on the words** (a warm halo around the letters, `?glow=0..100`, default 30) and **Dim the room**. The same sliders are in the in-headset settings panel (floating words only) as well as on the web page.

## In the headset

- The verse is placed where you are looking when the session starts, about 2.4 m away at eye level; **squeeze** (grip) to bring it back in front of you.
- **Look down** and the controls appear under the verse (previous, play / pause, next, what a tap does, floating words / book card, settings). Point and pinch or press the trigger. A pinch on the verse goes to the next verse.
- The app is about your own room: it starts in mixed reality, so you see your real surroundings with the words floating in them. There are no virtual backdrops (ripples, night sky, aurora, virtual rooms, plain-dark closed VR and the Enter VR button were removed on 13 Nov 2026).
- **Launch:** the app starts the room session by itself. If the headset wants a tap first, a big **Start in your room** card is shown, and it comes back when you leave the session, so the app is never a blank page.
- Text is drawn with a soft dark outline so it stays readable over a bright wall. The browser cannot see the camera feed, so it cannot adapt to the room.

## How it works

- `vr.js` lays each verse out as ordinary HTML in the page, draws it onto a canvas through an SVG `foreignObject` (the fonts are embedded there), and hangs the canvas as a texture on a plane.
  Mushaf: one glyph per word, each in its own page's font (`v4` colour font for tajweed, `v2` plain), exactly as the reader does it; the colour font's baked-in black is flipped for light text. Amiri Quran uses the API's tajweed markup (`[h:1[ٱ]`) as coloured spans.
- The room view draws nothing behind the words (passthrough shows your room). The frame loop catches errors so one failure cannot freeze the headset, and a lost graphics context is restored.
- Audio: `https://audio.globalquran.com/ar.alafasy/mp3/128kbs/{globalAyah}.mp3`, advancing verse by verse.

## Known limits (this is a prototype)

- Only tested in a desktop browser. The headset session code (placement, controllers, hand pinch, mixed reality) follows the WebXR / three.js API but has **not been run on a Quest or in the emulator yet**.
- Rendering text through SVG `foreignObject` works in Chromium (Quest Browser, Chrome, Edge); Safari (Vision Pro) may refuse to draw it to a canvas. A glyph-atlas text path would be the fix.
- No word-by-word, no saved place, no bookmarks.
- Meta Store: a WebXR app does not have to be in the store (anyone can open the link). A store listing needs a signed package (Meta's PWA tooling), a developer account, and passing Meta's review.

## Credits

three.js (MIT, `vendor/`); the Amiri Quran font, the `SurahNames` font, the golden frame pictures (`img/`) and `data/surahs.json` copied from the Global Quran reader; 360° room photographs from Poly Haven (CC0, https://polyhaven.com).

## Publishing to the Meta Horizon Store (WebXR PWA)

The app is a PWA (`manifest.webmanifest`, `sw.js`, icons in `img/icons/`, copied from the Global Quran reader). Meta takes a WebXR PWA as a signed Android package (a Trusted Web Activity) made with Meta's Bubblewrap fork.

1. **Host it** on a public HTTPS origin (the same static files; no build step). That origin must also serve `/.well-known/assetlinks.json`.
2. **Dashboard**: the app is created in the Meta Developer Dashboard (Quest Anywhere VR, platform Meta Horizon Store). Note its Application ID.
3. **Package**: `npm i -g @meta-quest/bubblewrap-cli`, then `bubblewrap init --manifest=https://<origin>/manifest.webmanifest --metaquest` (immersive mode; choose a package name once and keep it), set `targetSdk = 32` in the generated Gradle project, `bubblewrap build`. Needs a JDK and the Android SDK.
4. **Signing key**: Bubblewrap creates a keystore on `init`. Keep it and its passwords safe and out of git (a lost key means no updates). Put the key's SHA-256 fingerprint in `/.well-known/assetlinks.json`.
5. **Test** by sideloading the APK to a Quest with `adb install`.
6. **Upload** the APK under Distribution > Builds, then complete the store listing, content rating, data-use checkup and privacy policy, and submit for review.

### Where it stands (8 Nov 2026)
- **Hosted** at https://quest.globalquran.com (Cloudflare Pages project `gq-quest-vr`, set up with Terraform in the private `microservices/terraform`, service `gq-static-site`; a terraform apply re-uploads the files when any change).
- **Package** `com.globalquran.vr`, Meta Dashboard Application ID `1483610931493249`, immersive mode, minSdk 23, targetSdk 32. Settings are in `android/twa-manifest.json`; the project and APK are generated, not committed.
- **Signing key** lives outside the repo in `~/.gq-signing/quest-vr/` (keystore + `passwords.env`). **Back it up**: losing it means no more updates. Its SHA-256 fingerprint is in `.well-known/assetlinks.json`.
- **Rebuild** (needs bubblewrap installed, JDK 17 and Android build-tools 34.0.0): `cd android && set -a && . ~/.gq-signing/quest-vr/passwords.env && set +a && bubblewrap update && bubblewrap build --skipPwaValidation`. Raise `appVersionCode` in `twa-manifest.json` for every upload.
- Privacy policy page: `privacy.html` (live at https://quest.globalquran.com/privacy; Pages serves it without the .html).

### Store art (`store-art/`)
Made 9 Nov 2026 for the Meta Dashboard Assets step (24-bit PNGs): `cover-landscape-2560x1440.png` (also the "universal basic asset": Meta crops square and portrait from it, so the title sits in the centre), `hero-3000x900.png`, `icon-512x512.png` (the brand icon, cropped square and opaque; it still has the old glossy highlight), and real screenshots `screenshot-N-2560x1440.png` (number 3 first showed a yellow back-alley courtyard; on 17 Nov 2026 it was replaced because that looked disrespectful behind the Qur'an, the courtyard photos were deleted, and the new 3 is the book card in a clean hall with Settings › Offline open) captured from the app itself in headless Chrome (`?s=..&a=..&bg=photo:..`, control panel hidden; the room backgrounds are the CC0 360° photos in `rooms/`). The cover and hero come from `store-art/src/cover.html`.
