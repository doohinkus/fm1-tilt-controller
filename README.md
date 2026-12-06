# FM1 GRAIN Tilt Controller

A zero-dependency web app that turns a phone into a MIDI control surface for an M-VAVE FM-1 running **SLOOP 2.6 / Felucca** (`FELUCCA 2.6 BETA`, identity `FM-1_926`). It drives the **GRAIN** engine through MIDI LEARN and maps device tilt onto gestures, macros and A/B scenes so sound changes are dramatic rather than subtle. The FM-1 is the only sound source; the phone sends notes, CCs and pitch bend only.

See [PLAN.md](./PLAN.md) for the implementation plan and constraints.

## Run locally

Web MIDI and motion sensors need a secure context; `localhost` counts.

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

The direct controller needs no install. `npm test` runs the pure mapping tests with Node's built-in test runner.

## Live site

Both pages are published over HTTPS at <https://doohinkus.github.io/fm1-tilt-controller/> — the direct
controller at the root and Strudel mode at `/strudel.html`. Every push to `main` runs the tests and
`npm run build` via `.github/workflows/deploy-pages.yml`, then publishes `dist/` to GitHub Pages.

## Strudel mode — M0 spike

`strudel.html` is a separate, additive page where Strudel is the pattern engine and the phone only supplies
connection + gestures. It is not yet the main app; the direct controller above is untouched.

```sh
npm install
npm run dev:strudel
# open http://localhost:5173/strudel.html
```

On a phone, serve it over HTTPS (or tunnel localhost) — Web MIDI and motion sensors need a secure context.
Use **MIDIWeb Browser** on iPhone/iPad and Chrome on Android.

Tabs: **Connect** (MIDI setup and tests), **Play** (current pattern and Presets), **Edit** (pattern code and
quick edits), **Update Samples** (phone-audio samples and the FM-1 sample bank), **Misc** (tilt controls and
MIDI monitor). The connection pill and the Play/Stop bar stay visible on every tab.

1. **Connect MIDI** — this requests Web MIDI inside a tap, so Strudel's later `enable()` is already allowed.
2. Pick the FM-1 output (`FM1 Community_BLE Bluetooth` for BLE, or `Felucca` for USB) and the channel used by presets that omit `.midichan()`, then **Play**. The app prefers the BLE port automatically when both are listed.
3. Preset buttons, Prev/Next and **Enable Tilt** all call Strudel's `evaluate(code, true)`, which is the same
   live-code swap the Strudel REPL's *update* button performs: the scheduler keeps running across the change.
4. **Import a pattern** accepts raw Strudel code or the *long* URL from strudel.cc's address bar. Short `#hash`
   share links are database-backed and cannot be decoded locally.
5. On the **Edit** tab, **Edit code** and tap **Apply** to hear it without saving. **Save copy**, next to the
   Apply button, stores your own copy (built-in presets stay read-only); a confirmation explains that it lives
   in this browser and offers **Done** or **Open Play**. Saved presets appear as dashed buttons on the Play tab,
   survive reloads via `localStorage`, and can be backed up with **Download JSON**
   (`fm1-strudel-presets.json`).
6. **Notes & beats** quick edits: `‹`/`›` walk every editable token in code order — notes and `~` rests in
   all `note()`/`n()` lines, drum names/rests in `s()` lines, `.sound()` sample names and each name in
   `.bank()`. The smart **Select** button relabels itself `Select Note` / `Select Rest` / `Select Beat` /
   `Select Sound` / `Select Bank` and cycles the highlighted token, replaying the pattern; **Restore** puts
   back the value the preset loaded with. A rest cycles through the distinct values in its pattern;
   sound names cycle through the preset's names (plus any typed into the editor), so editing one still
   cycles back. Beat options are the FM-1 808 names and their
   aliases (e.g. `misc`, `perc`, `ch`) plus `~`;
   bank options are `FM1_TRK1` (display name for the code token `FM1_808`), `RolandTR808` and `RolandTR909`,
   and cycling to a sample bank loads its pack automatically.
7. **Play** replays whatever is in the editor, so Stop → Play and Apply → Play keep unsaved edits. Choosing
   another preset (or a tilt trigger) loads that preset's code; use **Save copy** to keep an edit.

`src/strudel/engine.js` builds the REPL from the individual `@strudel/core`, `@strudel/webaudio`,
`@strudel/transpiler`, `@strudel/mini` and `@strudel/midi` packages. `@strudel/web` is deliberately **not**
used: it inlines its own copy of core, which gives MIDI a different clock and schedules notes in the past.
`engine.js` wraps `Pattern.prototype.midi` so bare `.midi()` in imported code reaches the selected output.

Build both pages with `npm run build` (output in `dist/`). Note: bundling Strudel means this project is
licensed AGPL-3.0 when distributed.

### Samples and wav files

`src/strudel/engine.js` registers `samples()` from `@strudel/webaudio`. The **Samples** card accepts any spec
Strudel supports:

- `github:user/repo` — loads that repo's `strudel.json` (e.g. `github:tidalcycles/Dirt-Samples`).
- a direct `https://.../strudel.json` URL, whose `_base` points at the wav files.
- an explicit map in preset code, e.g. `samples({ casio: 'casio/high.wav' }, 'github:tidalcycles/Dirt-Samples')`.
- `shabda:...` for hosted libraries.

Sample files are fetched lazily on first play and need CORS permission (GitHub raw and most CDNs allow it).
The **Pattern effects · casio + jazz** preset loads Dirt-Samples automatically and plays on the phone's own
audio output; use it alongside or instead of a `.midi()` preset depending on whether you want FM-1 sound.

### 808 kits (FM-1 and Strudel samples)

An FM-1 track set to the **808 engine** does not respond to melodic notes like `c4` or `48 52 55 59`.
It listens for a fixed drum map on its input channel (channel 10 addresses track 8 by default; any track
set to 808 responds on its own input channel, which the page's **Ch** selector sets). That is why normal
Strudel note presets are silent with track 1 set to an 808 engine.

The built-in `TRK1 · ...` presets use Strudel's Sound Bank syntax with one reserved bank name — shown as
`FM1_TRK1` in the UI, written `FM1_808` in code:

```
// Set FM-1 track 1's engine and this page's Ch to 1.
$: s("bd sd [~ bd] sd,hh*16").bank("FM1_808")
```

The `TRK1` bank keeps `s()` mini-notation identical to Strudel's own examples — `bd`, `sd`, `hh`, `[~ bd]`,
`hh*16` all work — but sends the mapped MIDI notes to the FM-1 instead of loading samples. No other bank
name is affected: `.bank("RolandTR808")` and `.bank("<RolandTR808 RolandTR909>")` still play Strudel's
samples on the phone, which is what the `Samples · ... (phone)` presets demonstrate. Those two presets
fetch Strudel's default maps (Dirt-Samples and dough-samples' `tidal-drum-machines.json`) on first
play, since this engine is built from individual packages and does not inherit the REPL's prebake.

The mapping (community firmware V14+, [midi.guide](https://midi.guide/d/m-vave/fm1-community/)):

| Strudel name | FM-1 sound | Note | Strudel name | FM-1 sound | Note |
| --- | --- | --- | --- | --- | --- |
| `bd` | Kick / BD | 36 (35) | `lt` | Low tom | 41 (43) |
| `rim`, `rs` | Rim / RS | 37 | `mt` | Mid tom | 45 (47) |
| `sd` | Snare / SD | 38 (40) | `ht` | High tom | 48 (50) |
| `cp` | Clap / CP | 39 | `hh`, `ch` | Closed hat / CH | 42 (44) |
| `cb` | Cowbell / CB | 56 | `oh` | Open hat / OH | 46 |
| `cr`, `cy`, `rd` | Cymbal / CY | 49 (51) | | | |

`sh` → 42, `tb` → 37, `perc` → 39, `fx` → 49 and `misc` → 56 are approximations for names the 808 kit
has no exact match for. Sample variants like `hh:0` are accepted and ignored. The map is published for
FM1 Open V14+; the vendored SDK is V13, so if a note doesn't fire, sweep notes or check the version in
M-VAVE's workbench.

### Loading samples onto the FM-1 over BLE

The **Load sounds to FM-1 (BLE)** card writes directly into the FM-1 community firmware's 8-slot sampler
bank over the BLE Web MIDI port (SysEx works there — verified end to end on the device, 30 Nov 2026).

1. Connect MIDI with SysEx while MidiWrench is connected to FM-1 BLE.
2. **Read FM-1 sample bank**, then **Back up .fm1s** immediately. A write replaces all 8 slots. The
   **Encode into slot** button stays disabled until a bank has been read in this page session — a reload
   resets that state, so read again.
3. Paste a `strudel.json` URL and a sound name (e.g. `casio`), press **Find WAVs**, pick a file — or paste a raw
   WAV URL — set slot, name and trim range, choose **Reverse** and **Speed** if wanted, then **Encode into slot**.
   Nothing is written yet. GitHub's **Raw** button gives a `github.com/.../raw/...` link; its redirect has no CORS
   header, so it is rewritten to `raw.githubusercontent.com/...` before downloading. On iOS, **Find WAVs** can
   report `Lookup failed: The string did not match the expected pattern.` if the map URL is malformed (missing
   `https://`, stray quotes/backticks, whitespace); paste the raw WAV URL instead.
4. **Write to FM-1** sends the full bank and reads it back before reporting success. Keep both devices powered
   and MidiWrench connected throughout. You can stage several slots with repeated encodes and write once.

**Tape transforms (Reverse / Speed).** **Reverse** plays the sample backwards. **Speed** accepts 0.25–4
(default 1): `0.5` is half speed, `2` is double. Both are applied when you press **Encode into slot**; the hint
under the fields shows the active settings and the free time in the target slot, and the exact duration is
checked before encoding. Speed changes pitch with speed, like tape — there is no pitch-independent time
stretch. The bank stores fixed 32 kHz mono PCM with no per-slot rate or direction, so these are offline
transforms: re-encode and re-write to change them. Strong speed-ups can alias because resampling is linear.
There is no live/realtime reverse or speed control over MIDI — that would need firmware support.

One slot holds one sample. To hear a written sample, set a track on the FM-1 to **SAMPLER** (track 8 listens
on **channel 10** by default) and send that slot's pad note. The community-firmware pad map is:

| Slot | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Note (ch 10) | 36 | 38 | 37 | 41 | 47 | 48 | 42 | 46 |

Aliases: slot 1 also responds to 35, slot 4 to 43, slot 5 to 45. The map is published for FM1 Open V14+;
if a note doesn't fire on your firmware, check the version in the workbench or sweep notes. The channels can
be changed on **SEQ 8/8 → TRACK ROLE**. From our app, trigger a pad with the **Import a pattern** box, e.g.:

```
setcps(1)
$: note("36 36 36 36").midichan(10).midi()
```

The SDK pieces (`public/fm1/WebUpdate.js`, `public/fm1/simulator.js`, `src/fm1/samples-core.js`, `src/fm1/encode.js`)
come from M-VAVE's `fm1_open` V13 workbench: APP code is GPLv3 with the SDK linking exception. Notices are
retained; combined with Strudel the app must be AGPL-3.0 when distributed.

### M0 verification status

- **Real device, real browser:** in Chrome on the Mac with an FM-1 (`FM-1_926`, port `Felucca`) attached, the
  strudel.cc workshop line `note("48 52 55 59").midi()` sounds. Pattern swaps, a ch10 drum pattern and the
  CC sweep also ran there (those early presets have since been removed).
- Headless Chromium with a stubbed Web MIDI output verifies the bytes: `90 3c 72` (note-on),
  `80 3c 40` (note-off), `99 26 ...` on ch10 and `b0 4a ...` for CC74. Live `evaluate()` swaps presets while
  the scheduler keeps running.
- `@strudel/midi` normally sends `fa` (MIDI Start) on the first event of a `.midi()` pattern, which makes the
  FM-1 start its saved pattern. `src/strudel/midi-start-filter.js` drops only that message; notes, CCs and the
  device's own PLAY button are unaffected.
- The MIDI monitor prefixes lines with `+Nms` from the last Play press and logs one
  `diag lead=…ms ctx=… midi=…` line per evaluation, for diagnosing start-up lag.
- Signal-driven CCs need `.segment(n)`; a bare continuous `sine` has no onsets and emits nothing.
- **Playwright's browser cannot drive FM-1 audio/MIDI reliably** — it enumerates the port and shows outgoing
  bytes, but neither this page nor strudel.cc produces sound there. Always check device sound in a real browser.
- `Test note`, `Test all channels` and the MIDI monitor are diagnostics for isolating transport problems.
- **iPhone/MIDIWeb Browser verified by the user:** BLE notes play on the FM-1 through MidiWrench, and the
  official workbench can read the device sample bank over the BLE port — so SysEx-over-BLE works.
- The SEA5 encoder, WAV lookup from `strudel.json`, PCM conversion and bank pack/read round-trip are verified
  in Chromium. **On-device write verified by the user (30 Nov):** our BLE card wrote a full bank, the SDK
  read-back matched, and `casio` played on the FM-1 with SAMPLER selected. Only the one encoded slot sounds;
  encode each additional WAV into its own slot to fill more pads.

## Connect

- **Desktop:** Chrome/Edge over USB MIDI, on `localhost` or HTTPS.
- **iPhone/iPad:** open in **MIDIWeb Browser** (App Store `id6757226617`) over HTTPS. Two routes work:
  - **BLE (preferred):** flash the FM1 community firmware with BLE enabled, run **MidiWrench**, connect it to the FM-1 BLE, then keep MidiWrench connected. MIDIWeb Browser then lists **`FM1 Community_BLE Bluetooth`** as a Web MIDI output. Verified by the user: notes send from the phone.
  - **USB (fallback):** USB-C cable/adapter, port **`Felucca`** on SLOOP 2.6 / Felucca firmware.

Both routes are plain Web MIDI outputs, so no custom Web Bluetooth code is needed. MidiWrench must stay connected for the BLE route.

## FM-1 setup

1. SLOOP 2.6 is already installed. If you switch firmware, back up first — firmwares keep their work in the same flash in different formats.
2. Select a synth track: **ALGORITHM** → track 1 (blue).
3. Pick the GRAIN engine. Note that tapping **SAVE** on TRACKS opens the SONG screen (KNOB 1 = song step, KNOB 2 = section A–D); from there press **HOME**, tap a page button such as **EDIT**, then tap **SAVE** to reach the SAVE pages. Turn **SELECT** until the title reads **PRESETS**; **KNOB 2** cycles engines — stop at **GRAIN**, and **KNOB 1** picks a sound. GRAIN factory sounds include `LOFI CLOUD`, `VIBE HAZE`, `STR CLOUD`, `SHIMMER`, `DRONE`, `PNO FREEZE`, `HORN CLOUD` and `FLUTE DUST`.
4. **Confirm with EDIT:** tap EDIT once — **GRAN** (`SRC`, `POS`, `SIZE`, `DENS` on KNOB 1–4); tap EDIT again — **SPRY** (`PTCH`, `SPRD`, `RAND`, `TONE`).
5. Map the eight knobs to CCs on the FM-1:
   - hold **GLO + F#3** until the screen says `LEARN: TURN A KNOB`;
   - turn a GRAIN knob (GRAN or SPRY page);
   - tap **Send CC** next to the matching parameter here (defaults: SRC 20, POS 21, SIZE 22, DENS 23, PTCH 24, SPRD 25, RAND 26, TONE 27);
   - repeat for the other knobs, then **GLO + F#3** again to finish.
   
   Learned CCs work on any MIDI channel, survive power-off and projects, and are limited to 16. CCs 0, 1, 6, 11, 32, 38, 64, 96–101 and 120–127 cannot be learned. Home → System → MIDI Learn Clear forgets them all.
6. `GLO > MIDI 2 > BEND` sets the pitch-bend range (1–12 semitones, default 2).

Track channels default to 1, 2, 3 for the synth tracks and 10 for the drum track.

## Controls

- **Track** selects the FM-1 input channel; the keyboard sends note on/off on that channel with octave shifts. Each held note keeps its original channel.
- **XY pad** sends the selected X/Y gestures (single CCs or multi-CC macros); it is locked while tilt runs.
- **Tilt** uses `deviceorientation` with a calibrated baseline, dead zone, smoothing and a selectable range/curve per axis (exponential, log or S-curve make small moves cover the full 0–127 range).
- **Grain engine** card holds the learned CC numbers and a **Send CC** button per parameter for the LEARN procedure.
- **Scenes A/B** send contrasting grain states instantly. A tilt threshold crossing or a shake can flip the active scene automatically.
- **Pitch bend** is available as an axis gesture; the app sends 8192 (centre) on disable.
- **Panic** sends all-notes-off, all-sound-off and reset controllers. Cleanup on page/tab hide or disconnect releases held notes and returns tilt-driven CCs to neutral.

Useful SLOOP CCs: 5 glide, 7 level, 10 pan, 71 resonance, 72/73/75 release/attack/decay, 74 filter (64 = off), 91/93/94 reverb/chorus/delay sends, 64 sustain, pitch bend.

## Verification status

- `npm test`: 26/26 passing; headless-browser smoke check emitted the expected CC bytes.
- Device identity read over USB: `FELUCCA 2.6 BETA`, engine list includes **GRAIN**.
- Still outstanding: on-device MIDI LEARN of the eight knobs, tilt/scene/bend behaviour on real hardware.
- BLE is verified with the community firmware + MidiWrench bridge and needs no code changes beyond port selection.
