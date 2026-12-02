# BLE sample-loader UX refinement plan

Status: planned, not implemented (30 Nov 2026).

## Why

The BLE sample-write path now works end to end on the real FM-1 (see `HANDOFF.md`), but the flow is
klunky:

- The card never says what state it is in or why buttons are disabled. After a page reload,
  **Encode into slot** is silently disabled until the bank is read again.
- **Find WAVs** on iOS can fail with WebKit's opaque `Lookup failed: The string did not match the
  expected pattern.` when the map URL is malformed. The raw-WAV field works but is not obvious.
- There is no indication of which slots are staged but not written, so staging several samples
  before one write is easy to get wrong.
- Hearing the written sample requires knowing the pad-note map and hand-writing Strudel code into
  the Import box.
- The long write has only an unlabelled progress bar; it is unclear when it is uploading versus
  verifying read-back.

## P0 — Errors and disabled states

Smallest change, highest payoff. Files: `src/fm1/bank.js`, `src/strudel/main.js`, new
`tests/sample-loader.test.js`.

- Harden `soundUrls()`:
  - trim inputs and require `/^https?:\/\//i`, with an explicit "map URL must start with https://"
    error;
  - replace `response.json()` with `response.text()` + `JSON.parse` in a try/catch that reports
    HTTP status, content-type and the first ~80 characters of the body;
  - validate that the parsed map is an object and the named entry is a string or array;
  - wrap each `new URL(path, base)` with the offending path, and the caller's
    `decodeURIComponent(filename)` with the offending filename.
- Mocked-fetch tests: valid `casio` map, missing scheme, HTML body, unknown sound name,
  malformed percent-encoding.
- Derive one state in `main.js` (disconnected → connected → bank loaded → slots staged → written)
  and render a single status line plus a short reason under each disabled button.
- Enable **Encode into slot** when a bank is loaded *and* a WAV URL is present; auto-fill the
  Name field from the WAV filename.

## P1 — Test the sound from the app

Files: `strudel.html`, `src/strudel/main.js`, optionally `src/strudel/presets.js`.

- Add a **▶** button per slot in the slot list that sends that slot's pad note on ch10
  (36, 38, 37, 41, 47, 48, 42, 46 for slots 1–8; this is the confirmed community-firmware map).
- Add a "Test all 8 pads" sweep button.
- Show the pad map in the card and a hint that the target track must have **SAMPLER** selected;
  the channel comes from that track's input (ch10 by default, changeable at SEQ 8/8 → TRACK ROLE).

## P2 — Safety and progress during write

Highest risk: touches the already-verified write path. Files: `src/strudel/main.js`, `strudel.html`.

- Mark staged slots distinctly (e.g. `*` or "staged") and show "N unsaved slot(s)"; clear after a
  successful write.
- If no `.fm1s` backup was downloaded this session, have **Write to FM-1** warn first, but do not
  hard-block — recovery must remain possible.
- Label progress phases: "Uploading bank x%" → "Verifying read-back x%" → "Done", with a warning
  to keep MidiWrench connected and stay on the page.
- Display which port the SDK selected for bank access; it discovers its own FM1 input/output pair
  (`pairs()` in `public/fm1/WebUpdate.js`) which can differ from the notes output.

## P3 — Reduce reload pain

Files: `src/strudel/main.js`, `strudel.html`.

- Persist non-secret UI state (channel, selected slot, last WAV URL, trim values) in `localStorage`.
  The loaded bank cannot survive a reload because it is tied to the live MIDIAccess/SDK objects.
- Add a compact `<details>` "How to" checklist inside the BLE card.

## Order and verification

Implement P0 → P1 → P2 → P3. After each pass run `npm test` and `npm run build`. P2 and any change
to the transfer path must be smoke-tested on the phone: read → back up → stage three slots → one
write → trigger pads. Playwright cannot validate FM-1 audio or MIDI reliably, so all sound checks
stay on the real device.

## Out of scope

Bluetooth A2DP GRAB capture, firmware changes, and a `.fm1s` restore/import UI in our app.
