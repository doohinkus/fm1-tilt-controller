# FM1 Tilt Controller — implementation plan

## 1. Goal and scope

Build a small web app that turns an iPhone/iPad into a **MIDI-only control surface** for an M-VAVE FM-1 running **FM1 Open V14** (`m-vave/fm1_open`). The phone sends notes and CCs over **BLE MIDI**; the FM-1 is the **only sound source**. A second goal is to map device tilt (gyroscope/orientation) onto FM-1 effects parameters.

Decisions already made:

- Target browser on iOS: **MIDIWeb Browser** (App Store `id6757226617`, iOS 17.6+), which supplies Web MIDI on top of CoreMIDI and can open the Bluetooth MIDI setup dialog. Its release notes specifically mention improved SysEx reliability with M-VAVE FM-1 editors. Stock Safari / Chrome-on-iOS / Firefox-on-iOS cannot do this because WebKit has no Web MIDI.
- Firmware: **FM1 Open V14**, M-VAVE's official open-source firmware — not factory V15/V16. Back up existing projects/samples before switching to it; installing overwrites user data.
- Direction: **phone → FM-1 only**. No audio graph, no `getUserMedia`, no AudioWorklet, no granular DSP on the phone. The GrainBrick repo analysis is background only; it contains a README and closed-source releases, so there is no source to port.
- Inputs: touch keyboard/pads, on-screen XY pad, and device tilt.
- No SysEx needed: `requestMIDIAccess({ sysex: false })`.

## 2. Verified facts this plan relies on

### Browser / platform

- Web MIDI: Chrome 43+, Edge 79+, Firefox 108+ (add-on gated), Chrome Android. Not in Safari / iOS WebViews. Requires a secure context (HTTPS or localhost) and a user gesture.
- iOS motion sensors: `DeviceOrientationEvent.requestPermission()` and `DeviceMotionEvent.requestPermission()` (iOS 14.5+) must be called from a real user gesture; `deviceorientation` / `devicemotion` events exist in WebKit from much earlier. Verify permission works inside MIDIWeb Browser.
- Web Bluetooth can implement BLE MIDI directly in Chromium browsers (service `03B80E5A-EDE8-4B33-A751-6CE34EC4C700`, characteristic `7772E5DB-3868-4112-A1A9-F2669D106BF3`), but is unavailable in Safari/iOS. It is a desktop/Android escape hatch, not the iOS path.
- macOS Safari can gain Web MIDI from the free "Web MIDI for Safari" extension (macOS 13.5+, Safari 18.4+); desktop only.

### FM1 Open V14 (from `m-vave/fm1_open` and its published CC map)

- `sdk/include/fm1.h`: BLE MIDI supports Peripheral (phone connects) and Central; power-on default is Peripheral; one BLE MIDI connection. Classic BT audio and BLE MIDI are independent.
- `app/screen.c`: device BLUETOOTH page has K1 Bluetooth on/off, K2 BT audio, K3 BLE role, K4 clock.
- `app/midi_router.c` / README: default MIDI input channels 1–7 → tracks 1–7, channel 10 → track 8; input channel is configurable per track on SEQ 8/8. Notes and CCs go on the **same track channel** — there is no separate "effect channel" as on factory V15/V16.
- Useful CCs (V14):
  - All engines: `7` track volume (saved with project), `10` pan (not saved), `11` expression (not saved), `91` reverb send (saved with project), `120` / `121` / `123` panic/reset.
  - FM: `1` vibrato, `2` breath amplitude, `4` foot amplitude, `64` sustain.
  - 303: `1` env mod (edits/saves patch), `5` slide, `71` resonance, `74` cutoff, `75` decay, `64` sustain.
  - PSG: `1` LFO depth, `72` release, `74` noise, `64` sustain.
  - Pluck: `1` LFO depth, `72` release, `74` brightness, `75` decay, `64` sustain.
  - 808 / Sampler: `1` LFO depth.
  - Track 8 drum pad notes: 36 kick, 38 snare, 42 closed hat, 46 open hat, etc.; sampler pads 36/38/37/41/47.

## 3. Architecture

Zero-dependency static ES-module app, served over HTTPS (or localhost for development). One `MidiOutput` wrapper owns `MIDIAccess`; one `TiltSource` owns sensor permission and produces normalized axis values; UI modules call both through small interfaces so the app also runs in desktop Chrome with pointer input when no sensors exist.

Planned files:

```
fm1-tilt-controller/
  README.md          # run locally, open in MIDIWeb, FM-1 setup
  PLAN.md            # this plan
  index.html         # UI shell
  .gitignore
  src/
    main.js          # wiring, status, localStorage persistence
    midi.js          # MidiOutput: connect, outputs, note on/off, CC, panic
    tilt.js          # TiltSource: permission, smoothing, calibration, mapping
    cc-map.js        # V14 channel/CC constants and defaults
    styles.css
  tests/
    mapping.test.js  # node --test: clamp/smooth/map math
```

## 4. Features and milestones

1. **M1 — connection and notes.** Connect button (`requestMIDIAccess`), output picker, status display, track selector 1–8 → channel 1–7/10, on-screen keyboard with octave/scale and note on/off (including note-off on pointer cancel), all-notes-off.
2. **M2 — XY pad and CCs.** Pointer-driven XY pad mapping X/Y to user-selectable CC/channel with live value readout; send-on-change; CC list from `cc-map.js`.
3. **M3 — tilt.** "Enable Tilt" button calling `requestPermission()` from the tap; baseline calibration; `gamma` (left/right) and `beta` (fore/aft); ±3° dead zone; one-pole smoothing (~0.15); 0–127 clamp; 20–30 Hz throttle; per-axis enable/invert/range/target CC; optional shake → CC1. Defaults: X → CC10 pan, Y → CC91 reverb or CC11 expression. Touch XY pad remains the fallback when permission is denied or sensors are absent.
4. **M4 — polish.** `localStorage` persistence of mappings/track/octave, on-screen MIDI monitor, preset buttons, latency/CC-rate indicator, responsive layout for phone, and a desktop Chrome path with no sensor permission.
5. **M5 — hardware verification.** Real FM-1 + iPhone + MIDIWeb test pass (checklist below), then any fixes.

Status: M1–M4 are implemented, including the CC-rate readout. Held notes are released on their original channels on panic, BLE disconnect, page hide and tab hide, followed by CC123/120/121; tilt targets return to neutral on page/tab hide. The touch pad is locked while tilt is active so it cannot overwrite tilt CCs. The optional shake → CC1 gesture from M3 remains deferred. M5 still requires physical hardware.

## 5. Verification checklist

- Put FM1 Open V14 on the FM-1 after backing up; enable Bluetooth + BLE MIDI on its BLUETOOTH page, leave role Peripheral.
- In MIDIWeb Browser: pair FM-1, open the app over HTTPS, confirm the output appears in `midiAccess.outputs`.
- Send notes on channel 1 (track 1) and CC10/CC91; confirm audible response. Send on channel 10 (track 8) and confirm drum/sampler pads.
- Tap "Enable Tilt" inside MIDIWeb; confirm permission is granted and `deviceorientation` events arrive; confirm values change smoothly and stop cleanly on disable.
- Verify no stuck notes/CCs after page hide, BLE disconnect, or reload; send CC123 / all-notes-off on cleanup.
- Check that BLE accepts the CC rate the app generates (20–30 Hz); reduce if messages are dropped.

## 6. Risks and out of scope

- iOS motion permission inside a third-party WKWebView browser is not guaranteed by web standards — test early; the touch pad is the fallback.
- BLE MIDI is one connection on FM1 Open V14; only one phone at a time.
- Tilt values are orientation-relative and need recalibration when the phone is held differently; screen-orientation changes must be handled.
- CC91 and CC7 are saved with the project on V14; automated tilt will change saved state. Prefer CC10/CC11/CC1 for continuous performance gestures.
- Not in scope: SysEx/patch editing, receiving MIDI from the FM-1, Ableton LINK, firmware work, granular synthesis, audio input.

## 7. References

- https://github.com/ETRNLIAM/GrainBrick (originating idea; README-only repo, closed-source releases)
- https://github.com/m-vave/fm1_open (FM1 Open V14 source, MIDI router and BLE API)
- https://midi.guide/d/m-vave/fm1-community (V14 CC and drum map)
- https://apps.apple.com/us/app/midiweb-browser/id6757226617 (iOS Web MIDI browser)
- MDN BCD: Web MIDI, AudioWorklet, DeviceOrientationEvent.requestPermission, Web Bluetooth
