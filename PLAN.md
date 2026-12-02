# FM1 Tilt Controller — implementation plan

## 1. Goal and scope

Build a zero-dependency web app that turns a phone into a **MIDI-only control surface** for an M-VAVE FM-1 running **SLOOP 2.6 / Felucca** (`FELUCCA 2.6 BETA`, identity `FM-1_926`). It targets the **GRAIN** engine, uses MIDI LEARN to bind eight grain knobs to CCs, and maps device tilt to gestures, multi-CC macros and A/B scenes so sound changes are unmistakable.

Decisions made:

- **SLOOP 2.6**, not KARMA 3.x: KARMA 3.0 removed the GRAIN engine (commit `69ede59` in `karma-fm1`). SLOOP 2.6 (commit `d30d655`) has both GRAIN and MIDI LEARN.
- **Real granular**, not a note-cloud emulation: the FM-1's GRAIN engine is driven by learned CCs.
- **Phone sends only.** No audio graph, no `getUserMedia`, no AudioWorklet on the phone.
- **Transport:** both USB (`Felucca` port on SLOOP 2.6) and BLE work as ordinary Web MIDI outputs. BLE uses the FM1 community firmware with BLE enabled plus the MidiWrench bridge: connect MidiWrench to FM-1 BLE, keep it connected, and MIDIWeb Browser lists `FM1 Community_BLE Bluetooth`. No custom Web Bluetooth code and no firmware port needed (verified on iPhone).
- Firmware source changes were preserved: builds were made in separate git worktrees (`karma-fm1-stock`, `sloop25-grain`, `sloop26-grain`); the main `karma-fm1` checkout's uncommitted KAOS work was never touched.

## 2. Verified facts this plan relies on

### SLOOP 2.6 / Felucca

- Device identity over USB: `FM-1_926`; editor `INFO` reports version `FELUCCA 2.6 BETA` and engine list `ANALOG, DIGITAL, PHASE, LOFI, SAMPLE, VOICE, TRIO, WHEEL, GRAIN, FM6, PHYS, NOISE`.
- Three synth tracks on channels 1–3 and a drum track on channel 10 by default.
- Standard CCs: 5 glide, 7 level, 10 pan, 71 resonance, 72/73/75 release/attack/decay, 74 filter (64 = off), 91/93/94 reverb/chorus/delay sends, 64 sustain; pitch bend range 1–12 semitones (`GLO > MIDI 2 > BEND`).
- **GRAIN engine**: `SRC`, `POS`, `SIZE`, `DENS` on the GRAN page and `PTCH`, `SPRD`, `RAND`, `TONE` on the SPRY page. These are engine parameters (`P_E0..P_E7`), so MIDI LEARN can bind them.
- **MIDI LEARN**: hold `GLO + F#3`, turn a knob, send a CC, repeat, toggle off. Up to 16 CCs; learned CCs work on any channel and survive power-off. Unlearnable: 0, 1, 6, 11, 32, 38, 64, 96–101, 120–127. The app's grain bank uses CC **20–27**, clear of the reserved set and of `GLO > MIDI 3 > KNOBS = PANEL` (1–8 or 70–77).
- SLOOP/Felucca 2.6 has no Bluetooth MIDI; USB MIDI is class compliant (`Felucca` port). The FM1 community firmware with BLE enabled does expose BLE MIDI, which MIDIWeb Browser sees as a Web MIDI output once MidiWrench is connected to it.

### Browser / platform

- Web MIDI needs a secure context (HTTPS or localhost) and a user gesture. On iOS it is available in MIDIWeb Browser; stock Safari/WebViews are not.
- `DeviceOrientationEvent.requestPermission()` and `DeviceMotionEvent.requestPermission()` (iOS 14.5+) must run inside a real user gesture. The app requests orientation permission on Enable Tilt and tolerates denial of motion permission for shake.

## 3. Architecture

Static ES modules served over HTTPS (or localhost). `MidiOutput` owns Web MIDI; `TiltSource` owns orientation/motion permission, smoothing, throttling and event detection; mapping lives in pure functions in `cc-map.js` so it can be tested with Node.

```
src/
  cc-map.js   SLOOP CC constants, reserved-CC validation, grain params,
              gestures/macros, curves, tilt→CC/bend mapping, scenes
  midi.js     note on/off, CC, program change, pitch bend, panic, message log
  tilt.js     permission, calibration, smoothing, 25 Hz throttle,
              threshold crossings and shake detection
  main.js     state, localStorage, UI wiring, scene sending, cleanup
  styles.css  dark responsive phone layout
tests/
  mapping.test.js  curves, steps, bend, macros, reserved CCs, orientation
  midi.test.js     MIDI byte encoding, panic, disconnect cleanup
  tilt.test.js     listener lifecycle, threshold hysteresis, shake cooldown
```

## 4. Features and milestones

1. **M1 — connection and notes.** Connect, output picker, track selector 1–4, on-screen keyboard with octave, panic and held-note cleanup. Done.
2. **M2 — continuous controls.** XY pad and tilt both drive the selected gesture. Done.
3. **M3 — grain control.** Grain CC bank with validity checking and a Send CC helper for LEARN; eight single-parameter gestures plus `texture-sweep`, `space-sweep` and `pitch-drift` macros. Done (hardware LEARN unverified).
4. **M4 — dramatic gestures.** Per-axis range 5–90° and linear/exponential/log/S curves; A/B scenes; tilt threshold and shake scene flips; pitch-bend axis gesture. Done in app code; hardware pass outstanding.
5. **M5 — firmware.** SLOOP 2.6 (`felucca-2.6.fwsc`, built from `d30d655`) flashed and confirmed running with the GRAIN engine. Done. Earlier KARMA 3.0.3 builds (stock and KAOS-modified) lacked GRAIN.
6. **M6 — hardware verification.** On-device MIDI LEARN of all eight knobs, scenes/gestures/bend, stuck-note cleanup and CC rate. Not started.

Status: M1–M5 done; `npm test` passes 26 tests and a headless-browser smoke check. M6 remains.

## 5. Verification checklist

- Device over USB reports `FELUCCA 2.6 BETA`, identity `FM-1_926`, port `Felucca`; editor `INFO` lists GRAIN. Done.
- Select GRAIN on track 1; confirm EDIT pages `GRAN` / `SPRY`.
- LEARN the eight grain CCs; confirm the monitor shows them and the FM-1 names the parameter.
- Tilt: Enable Tilt in MIDIWeb, calibrate, confirm axes move the expected CCs, threshold and shake flip scenes; disable returns CCs to neutral and bend to 8192.
- Panic/pagehide/disconnect: no stuck notes, CCs reset, output list refreshes.
- Confirm Web MIDI enumeration of the `Felucca` port on iPhone/iPad with a USB-C adapter.

## 6. Risks and out of scope

- SLOOP 2.6 is older than KARMA 3.x and lacks its newer engines and features; this was accepted to get the GRAIN engine and MIDI LEARN.
- USB MIDI on iOS needs a cable/adapter; Web MIDI enumeration of the port must be confirmed on device.
- Scene values change the sound itself, which SLOOP saves with the patch; they are intentional writes, not transient effects.
- Engine parameters set by CC follow the selected track's channel; learned CCs are global across channels.
- M5 (BLE) is closed: BLE is a normal Web MIDI output via community firmware + MidiWrench; the app only needs to prefer that port. MidiWrench must stay connected while playing.
- Out of scope: SysEx patch editing, receiving MIDI from the FM-1, Ableton Link, audio input, phone-side DSP, factory V15/V16 firmware.

## 7. References

- `sloop26-grain/GUIDE.md` — SLOOP CC map, MIDI LEARN, GRAIN engine, USB MIDI.
- `sloop26-grain/web/EDITOR_PROTOCOL.md` — editor `INFO` command used to verify the running firmware.
- `karma-fm1` git history — `d30d655` (SLOOP 2.6), `69ede59` (GRAIN removed), `fa9ce57` (SLOOP 2.5).
- MDN BCD: Web MIDI, DeviceOrientationEvent.requestPermission, DeviceMotionEvent.requestPermission.
