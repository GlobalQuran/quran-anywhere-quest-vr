# Global Quran in VR (Meta Quest)

**The Quran floating in your own room.** Each verse hangs in the air in the Mushaf lettering with its translation, and rings of light follow the reciter's voice. Put on your headset and listen, verse by verse.

<p align="center">
  <a href="https://quest.globalquran.com"><b>Open quest.globalquran.com</b></a> in your Quest Browser · free, nothing to install<br>
  <sub>Coming soon to the Meta Horizon Store</sub>
</p>

<p align="center"><img src="docs/screenshots/book-night.jpg" alt="The book card at night: Ayat al-Kursi in the Mushaf script with tajweed colours, transliteration and the translation inside the golden frame" width="880"></p>

<table>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/book-day.jpg" alt="Book card, day"><br><sub><b>Book card</b> · day</sub></td>
<td width="50%" align="center"><img src="docs/screenshots/floating.jpg" alt="Floating words with nothing behind them"><br><sub><b>Floating words</b> · just the verse, in your room</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/share.jpg" alt="Share card with a QR code"><br><sub><b>Share</b> · scan the code with your phone</sub></td>
<td align="center"><img src="docs/screenshots/tucked.jpg" alt="The control strip tucked away"><br><sub><b>Controls tuck away</b> · tap the chevron to bring them back</sub></td>
</tr>
</table>

## What you get

- 🏠 Mixed reality: the words float in your real room
- 📖 Mushaf lettering with tajweed colours, transliteration and a translation
- 🎧 Arabic recitation plus an optional translation voice
- ✋ Pinch the verse for the next one, or flick your hand left and right
- 📥 **Offline**: save a surah or the whole Quran on the headset
- 🔗 Share a verse with a QR code
- 🆓 Free. No accounts, ads or tracking.

## Get started

1. Put on your Quest and open the **Browser**.
2. Go to **quest.globalquran.com**. It opens in your room by itself; if it asks, tap **Start in your room**.
3. Look down to find the controls. Pinch the verse to go to the next one, and press play to listen.

**Controls:** pinch the verse for the next verse · flick a hand right or left for next or previous · pinch and hold to turn the recitation on or off · squeeze to bring the verse back in front of you · with controllers, **A/X** next and **B/Y** previous.

---

## For developers

A plain web page (three.js, no build step).

```bash
make start     # http://localhost:8791
```

- **In a browser:** drag to look around and click the controls.
- **Headset emulator:** install Meta's *Immersive Web Emulator* extension and open the page.
- **On a Quest:** WebXR needs https or localhost. With the headset on USB: `adb reverse tcp:8791 tcp:8791`, then open `http://localhost:8791` in the Quest Browser.

**URL options:** `?s=2&a=255` (surah and verse), `?t=en.sahih` (translation, `none` for Arabic only), `?view=book`, `?tl=1` (transliteration), `?rec=ar.alafasy|off`, `?trrec=auto|en.walk|off`, `?font=amiri`, `?glow=0..100`, `?shade=0..1`, `?dim=0..0.8`. For testing: `?autohide=0`, `?settings=1&tab=read|text|audio|look`, `?share=1`, `?bg=passthrough`.

**How it works:**
- `vr.js` lays each verse out as HTML, draws it to a canvas through an SVG `foreignObject`, and shows the canvas as a texture in the scene.
- The Mushaf uses one glyph per word in each page's own font, exactly like the web reader.
- `offline.js` saves what the reader needs into Cache Storage for offline use.
- Your settings are kept in the headset's browser storage.

**Store build:**
- The Meta Horizon Store build is a signed Android package (a Trusted Web Activity) made with Meta's Bubblewrap. Its settings are in `android/twa-manifest.json`.
- The signing key is kept outside this repo.

Text, fonts and audio come from the [Global Quran API](https://docs.globalquran.com) and CDN. The API key in the code only identifies the app; it isn't a secret.

## Part of Quran Anywhere

The Global Quran reader on every screen: [web](https://github.com/GlobalQuran/quran-anywhere) · [phones, tablets and computers](https://github.com/GlobalQuran/quran-anywhere-app) · [Apple TV](https://github.com/GlobalQuran/quran-anywhere-apple-tv) · [Android TV](https://github.com/GlobalQuran/quran-anywhere-android-tv) · [LG TV](https://github.com/GlobalQuran/quran-anywhere-lg-tv) · [Apple Watch and Wear OS](https://github.com/GlobalQuran/quran-anywhere-watch) · [Apple Vision Pro](https://github.com/GlobalQuran/quran-anywhere-vision-pro) · **Meta Quest** · [WordPress](https://github.com/GlobalQuran/quran-anywhere-wordpress)

## License

The code is licensed under [Apache 2.0](LICENSE). The names "Global Quran" and "Quran Anywhere" and their logos are not part of that license, so if you build on this code, please give your app its own name.

The Quran text, translations, recitations and Mushaf fonts (from [Quran.com](https://quran.com)) come from their own sources and keep their own terms. Bundled pieces keep their own licenses: three.js and the QR code library (both MIT, see `vendor/`), and the 360° room photos in `rooms/` (CC0, from [Poly Haven](https://polyhaven.com)).
