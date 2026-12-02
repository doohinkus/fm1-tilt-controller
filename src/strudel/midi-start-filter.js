// @strudel/midi calls sendStart() on the first event of every .midi() pattern.
// The FM-1 treats that MIDI Start (0xFA) as "start my saved pattern", which is
// not what we want when the web page is the sequencer. Neutralize sendStart on
// the outputs Strudel uses; every other message is left alone, so the device's
// own PLAY button still starts saved patterns manually.
const PATCHED = Symbol('fm1StartSuppressed');

export function suppressMidiStart(WebMidi) {
  if (!WebMidi) return;

  const patch = () => {
    for (const output of WebMidi.outputs || []) {
      if (output[PATCHED] || typeof output.sendStart !== 'function') continue;
      output[PATCHED] = true;
      output.sendStart = () => output; // keep webmidi's chainable return
    }
  };

  patch();
  // BLE ports (and reconnected ports) can appear after Web MIDI is enabled.
  WebMidi.addListener?.('enabled', patch);
  WebMidi.addListener?.('connected', patch);
}
