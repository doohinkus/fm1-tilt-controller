// FM-1 808 engine drum map (community firmware V14+).
// Source: https://midi.guide/d/m-vave/fm1-community/
// Channel 10 addresses track 8 by default; any track set to the 808 engine
// responds on its own input channel, which the page's Ch selector controls.
//
// The keys are Strudel's standard drum abbreviations, so a pattern written for
// Strudel's sample banks can be routed to the FM-1 808 kit just by changing the
// bank name. Names the FM-1 has no exact equivalent for are marked approximate.

export const FM808_BANK = 'FM1_808';

export const FM1808_NOTES = Object.freeze({
  bd: 36, // Kick / BD (alias 35)
  rim: 37, // Rim / RS
  rs: 37,
  sd: 38, // Snare / SD (alias 40)
  cp: 39, // Clap / CP
  lt: 41, // Low tom (alias 43)
  hh: 42, // Closed hat / CH (alias 44)
  ch: 42,
  sh: 42, // shaker -> closed hat (approximate)
  mt: 45, // Mid tom (alias 47)
  oh: 46, // Open hat / OH
  ht: 48, // High tom (alias 50)
  cr: 49, // Cymbal / CY (alias 51)
  cy: 49,
  rd: 49,
  fx: 49, // effects -> cymbal (approximate)
  cb: 56, // Cowbell / CB
  misc: 56, // misc percussion -> cowbell (approximate)
  perc: 39, // percussion -> clap (approximate)
  tb: 37, // tambourine -> rim (approximate)
});

const VARIANT = /:\d+$/;

/**
 * Map a Strudel drum name to an FM-1 808 note number.
 * Handles `hh:0` style variants and returns null for rests / unknown names.
 */
export function drumToNote(name) {
  if (Array.isArray(name)) return drumToNote(name[0]);
  if (typeof name !== 'string') return null;
  const key = name.toLowerCase().replace(VARIANT, '');
  return FM1808_NOTES[key] ?? null;
}

/**
 * Does this .bank() argument name the FM-1 808 kit?
 * The Strudel transpiler wraps string literals in mini patterns, so
 * .bank("FM1_808") arrives here as m('FM1_808') rather than a plain string.
 */
export function isFm808Bank(name) {
  if (typeof name === 'string') return name === FM808_BANK;
  if (!name || typeof name.queryArc !== 'function') return false;
  try {
    const values = name.queryArc(0, 1).map((hap) => hap.value);
    return values.length > 0 && values.every((value) => value === FM808_BANK);
  } catch {
    return false;
  }
}

/**
 * Turn one Strudel sound event into an FM-1 808 MIDI note event.
 * `s: '~'` tells superdough to stay silent, so only the MIDI note sounds.
 */
export function toFm1808Event(value) {
  const event = value && typeof value === 'object' ? value : { s: value };
  const note = drumToNote(event.s);
  return { ...event, s: '~', bank: undefined, note: note ?? undefined };
}
