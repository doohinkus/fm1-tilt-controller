# FM1 Tilt Controller

A zero-dependency web app that turns an iPhone/iPad into a MIDI-only control surface for an M-VAVE FM-1 running **FM1 Open V14**. The FM-1 is the only sound source; the phone sends notes and CCs over BLE MIDI, and device tilt can drive effects parameters.

See [PLAN.md](./PLAN.md) for the full implementation plan.

## Run locally

Web MIDI and motion sensors need a secure context; `localhost` counts.

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

No `npm install` is needed. `npm test` runs the pure mapping tests with Node's built-in test runner.

## Run on iPhone / iPad

1. Host this directory over **HTTPS** (GitHub Pages, a static host, or an HTTPS tunnel). Plain `http://<lan-ip>` will not work.
2. Open the site in **MIDIWeb Browser** (App Store `id6757226617`). Safari, Chrome on iOS and other WebKit browsers have no Web MIDI.
3. On the FM-1 (running FM1 Open V14), open the **BLUETOOTH** page: set **K1 BLUETOOTH = ON**, **K3 BLE ROLE = DEVICE** (peripheral), and leave **K2 BT AUDIO** off. The status should show `DEVICE` and `MIDI READY` / `WAITING FOR DEVICE`.
4. In the app, tap **Bluetooth MIDI setup** (MIDIWeb 2.0.7+ on iPhone/iPad) and connect the FM-1 in that dialog. Then tap **Connect MIDI**, choose the FM-1 output, and **Enable Tilt**. If you pair after tapping Connect MIDI, tap Connect MIDI again to refresh the output list.

BLE MIDI on FM1 Open V14 accepts one connection at a time.

## Firmware note

`m-vave/fm1_open` is FM1 Open V14, M-VAVE's official open-source firmware — not the factory V15/V16 image. Back up projects and samples before installing it over another firmware; installing overwrites user data.

## Controls

- **Track** selects the FM-1 input channel: tracks 1–7 use MIDI channels 1–7, track 8 uses channel 10 (the drum/sampler track). Change per-track input channels on the FM-1 at SEQ 8/8 if needed.
- **Keyboard** sends note on/off on the selected channel; octave shifts in 12-semitone steps. Each held note keeps its original channel, so changing track mid-note cannot strand it.
- **XY pad** sends CC10 (X) and CC11 (Y) by default; both targets are configurable. It is locked while tilt is running so the two sources do not fight over the same CCs.
- **Tilt** uses `deviceorientation` with a calibrated baseline. X = `gamma`, Y = `beta`, with dead zone, smoothing and throttling. The touch pad becomes available again when tilt is disabled or permission is denied.
- **Panic** sends all-notes-off, all-sound-off and reset controllers on the selected channel.
- **Cleanup** on page hide, tab hide, or BLE disconnect releases held notes and resets CCs; the monitor shows the outgoing CC rate over the last second.

Useful V14 CCs: 7 volume (saved with project), 10 pan (not saved), 11 expression (not saved), 91 reverb send (saved), 1 vibrato / LFO depth / 303 env mod, 71 303 resonance, 74 cutoff/brightness/noise, 75 decay, 72 release. CC1 on the 303 engine edits and saves the patch, so prefer CC10/CC11 for continuous gestures.
