# Handoff — FM1 Strudel Controller, 30 Nov 2026

## Goal

A phone-only, battery-powered setup: Strudel runs on the phone, sends MIDI to the M-VAVE FM-1 over BLE,
and the gyroscope switches Strudel patterns. Additionally, Strudel sample sounds (e.g. `casio`, `jazz`)
should be loadable into the FM-1's sampler slots without a cable.

## Where we are

### Device / transport (verified by the user)

- FM-1 is on **FM1 community / open firmware** with BLE enabled. Port name in MIDIWeb Browser:
  **`FM1 Community_BLE Bluetooth`**.
- BLE chain: **MidiWrench connects to FM-1 BLE → MIDIWeb Browser sees the BLE Web MIDI port**.
  MidiWrench must stay connected while playing/transferring.
- Normal MIDI notes over BLE work from our app.
- **SysEx over BLE works.** The official workbench at `https://open.m-vave.com/fm1-workbench` connected
  over the BLE port and successfully ran **Read device sample bank** (progress bar completed).
- **Our app's full BLE sample write is verified on the real device (30 Nov).** Read bank → backup →
  encode `casio/high.wav` into a slot → **Write to FM-1** completed, the SDK read-back check passed, and the
  sample is audible on the FM-1 with the **SAMPLER** engine selected on a track. Transport and notes work.

### Two different pages — do not mix them up

1. **`https://192.168.1.224:5173/strudel.html`** — our app. It has **cards, no tabs**. Sections in order:
   Connection → Pattern → Import a pattern → Samples (phone audio) → **Load sounds to FM-1 (BLE)** →
   Gyro → MIDI monitor. The sample loader is that card; scroll down to it.
2. **`https://open.m-vave.com/fm1-workbench`** — M-VAVE's official workbench. *This* one has four tabs
   (Play & edit / Projects & sounds / Device update / Help). Its UI defaults to Chinese; switch
   **Language → English** at top right.

Repeated confusion earlier came from telling the user to look for workbench tabs on our URL — wrong.
Don't repeat it. If a page looks stale, use a cache-busting query, e.g. `?v=3`.

### Dev server

- `npm run dev:strudel` → Vite on HTTPS (self-signed via `@vitejs/plugin-basic-ssl`).
- Phone: `https://192.168.1.224:5173/strudel.html` (accept the certificate warning).
- Vite's SPA fallback serves `index.html` for missing paths; that's why attempts to serve `workbench.html`
  showed our controller. **No `workbench.html` exists in the repo** — not needed now.

## Implemented

- **Strudel engine** (`src/strudel/engine.js`) built from individual `@strudel/core`, `webaudio`,
  `transpiler`, `mini`, `tonal`, `midi` packages. `@strudel/web` is deliberately unused: it inlines a
  second core with a different clock and made `.midi()` schedule notes in the past.
- **Presets** (`src/strudel/presets.js`): workshop `note("48 52 55 59").midi()`, pulse, rain, drift with
  CC74 sweep, drums on ch10, and the `casio`/`jazz` pattern-effects preset (phone audio).
- **Samples card**: Strudel `samples()` with GitHub / `strudel.json` / shabda spec loading.
- **Gyro func switching**: `TiltSource.onEvent` → `evaluate(next preset)` via `src/strudel/main.js`.
- **Diagnostics**: Test note, Test all channels, MIDI byte monitor, Web MIDI status line.
- **BLE sample loader** (`Load sounds to FM-1 (BLE)` card):
  - SDK reused from M-VAVE `fm1_open` V13: `public/fm1/WebUpdate.js`, `public/fm1/simulator.js`,
    `src/fm1/samples-core.js`, plus `src/fm1/bank.js` and `src/fm1/encode.js`.
  - Connect requests Web MIDI with `sysex: true`.
  - Flow: Read FM-1 sample bank → download `.fm1s` backup → resolve sound name from `strudel.json`
    (or paste raw WAV URL) → trim → SEA5-encode into one slot → write full bank with read-back check.
  - A write replaces all 8 slots. Backup first; keep devices powered and MidiWrench connected.

## Verification already done

- `npm test`: 31/31 pass. `npm run build`: succeeds (only Vite chunk-size notices).
- In Chromium: SDK globals load without errors; SEA5 encoder turns 3200 frames into 2280 valid bytes;
  Dirt-Samples `strudel.json` resolves `casio` to 3 WAV URLs; fetch + 32 kHz mono decode works;
  bank pack/read round-trips with 8 slots.
- User verified in real browser: BLE notes play, official workbench reads the sample bank over BLE.
- **On-device end-to-end (30 Nov):** write from our BLE card succeeded, read-back matched, and `casio` was
  heard on the FM-1 with SAMPLER selected. One WAV was written into one slot, so only one pad triggers it.

### Sampler pad-note map (confirmed usable)

Source: [M-VAVE FM1 Community MIDI map](https://midi.guide/d/m-vave/fm1-community/) — published for FM1 Open
**V14+**; our SDK is V13, so if a note doesn't trigger on your firmware, sweep notes or check the version in
the official workbench. Notes respond on the input channel of the track set to the SAMPLER engine; channel
10 below assumes track 8 (changeable on **SEQ 8/8 → TRACK ROLE**).

| Slot | Note (ch 10) | Alias |
| --- | --- | --- |
| 1 | 36 | 35 |
| 2 | 38 | — |
| 3 | 37 | — |
| 4 | 41 | 43 |
| 5 | 47 | 45 |
| 6 | 48 | — |
| 7 | 42 | — |
| 8 | 46 | — |

One slot holds one sample. Dirt-Samples `casio` has three files (`high.wav`, `low.wav`, `noise.wav`), so
encode each into a different slot and press **Write to FM-1** once to stage all of them.

## Not yet verified / open

1. **Find WAVs is fragile on WebKit** — a malformed map URL (missing `https://`, stray backticks,
   whitespace) throws `Lookup failed: The string did not match the expected pattern.` with no clue which
   call failed. Workaround: paste a raw WAV URL into `…or paste a raw WAV URL` — that path works. Needs
   input validation and contextual error messages.
2. **Usability of the BLE card** — Encode is disabled until a bank read succeeds, with no explanation;
   pasting a URL changes nothing visibly; no "unsaved slots" indicator; multiple slots must be staged
   manually; pad-note map is not surfaced in the UI. See "Suggested next session" below.
3. **Bluetooth A2DP GRAB capture** (the "ideal" wireless path): phone plays Strudel samples over BT audio
   to the FM-1 while BLE MIDI stays connected; on the FM-1, SAMPLER track → hold EDIT+REC → K1 = BT AUDIO
   → PLAY starts, PLAY again stops/saves to first free pad. Needs testing; recording start/stop is manual
   on the device.
4. Playwright's browser cannot drive FM-1 audio/MIDI reliably — always test sound in a real browser.
5. Licensing: vendored FM1 SDK code is GPLv3 with linking exception; combined app is AGPL-3.0 when
   distributed. Notices are in the source headers and README.

## Suggested next session

Implementation is done; the remaining work is usability:

1. Harden `soundUrls()` / the Find WAVs handler (input validation, `res.text()` + `JSON.parse` with
   status/content-type context, wrapped URL and filename decoding) and add mocked-fetch tests.
2. Make the BLE card show its state (disconnected → connected → bank loaded → slots staged → written),
   explain why buttons are disabled, mark staged slots, and label write progress phases.
3. Add per-slot trigger buttons that send the pad note from the table above on ch10, plus a hint that the
   SAMPLER engine must be selected on the target track.
4. Re-run `npm test` and `npm run build`, then verify any UI change on the phone before relying on it.
