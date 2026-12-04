// Built-in pattern presets. These stay read-only; edits become separate user
// presets stored by src/strudel/user-presets.js.

// Strudel's default sample maps. This engine is built from individual packages,
// so it does not inherit the REPL's prebake; presets that use s()/banks load them.
export const DIRT_SAMPLES_MAP = 'https://cdn.jsdelivr.net/gh/tidalcycles/Dirt-Samples@master/strudel.json';
export const DRUM_MACHINES_MAP = 'https://cdn.jsdelivr.net/gh/felixroos/dough-samples@main/tidal-drum-machines.json';

export const PRESETS = [
  {
    id: 'workshop',
    label: 'Workshop · note("48 52 55 59")',
    code: 'note("48 52 55 59").midi()',
  },
  {
    id: 'pulse',
    label: 'Pulse · quarter notes',
    code: [
      'setcps(0.75)',
      '$: note("<c4 e4 g4 b4>").midichan(1).midi()',
    ].join('\n'),
  },
  {
    id: 'rain',
    label: 'Rain · sixteenths',
    code: [
      'setcps(0.75)',
      '$: note("c5 [eb5 g5] bb4*2").fast(2).midichan(1).midi()',
    ].join('\n'),
  },
  {
    id: 'drift',
    label: 'Drift · filter sweep',
    code: [
      'setcps(0.6)',
      '$: note("<c3 g3 bb3 d4>/2").midichan(1).midi()',
      '$: ccv(sine.slow(4).segment(16)).ccn(74).midichan(1).midi()',
    ].join('\n'),
  },
  {
    id: 'drums',
    label: 'Drums · track 4, ch 10',
    code: [
      'setcps(0.75)',
      '$: note("<36 42 38 42>").midichan(10).midi()',
    ].join('\n'),
  },
  {
    id: 'pattern-effects',
    label: 'Pattern effects · casio + jazz',
    requiresSamples: 'github:tidalcycles/Dirt-Samples',
    code: [
      '$: n("0 1 [4 3] 2 0 2 [~ 3] 4").sound("casio").pan(0)',
      '$: n("0 1 [4 3] 2 0 2 [~ 3] 4").sound("jazz").pan(1).rev()',
    ].join('\n'),
  },
  {
    id: '808-four',
    label: '808 · four on the floor',
    code: [
      '// FM-1 808 kit: set a track to 808 and this page Ch to it (10 = track 8).',
      '// bd=36 sd=38 hh=42 oh=46 — full map in README.',
      'setcps(0.6)',
      '$: s("bd*4,[~ sd]*2,hh*8,oh*2").bank("FM1_808")',
    ].join('\n'),
  },
  {
    id: '808-boombap',
    label: '808 · boom bap',
    code: [
      '// Syncopated kick and snare on the FM-1 808 kit. Ch must match its track.',
      'setcps(0.5)',
      '$: s("bd ~ ~ bd ~ ~ sd ~ bd ~ ~ ~ sd ~ bd ~,hh*16").bank("FM1_808")',
    ].join('\n'),
  },
  {
    id: '808-trap',
    label: '808 · trap + tom fill',
    code: [
      '// Sixteenth hats with a tom fill every other cycle (FM-1 808 kit).',
      'setcps(0.45)',
      '$: s("bd*2,[~ sd],hh*16").bank("FM1_808")',
      '$: s("~ ~ ~ ~ ~ ~ ~ ~ lt mt ht sd").bank("FM1_808").slow(2)',
    ].join('\n'),
  },
  {
    id: 'samples-808',
    label: 'Samples · 808 default kit',
    requiresSamples: [DIRT_SAMPLES_MAP],
    code: [
      '// Strudel default samples: sound comes from the phone, not the FM-1.',
      'setcps(0.5)',
      '$: s("bd sd [~ bd] sd,hh*16, misc")',
    ].join('\n'),
  },
  {
    id: 'samples-banks',
    label: 'Samples · 808 bank switch',
    requiresSamples: [DRUM_MACHINES_MAP],
    code: [
      '// Sound Banks: swap drum machines each cycle (phone audio).',
      '// .bank("FM1_808") sends the same names to the FM-1 808 kit instead.',
      'setcps(0.5)',
      '$: s("bd sd [~ bd] sd,hh*16").bank("<RolandTR808 RolandTR909>")',
    ].join('\n'),
  },
];

/**
 * Accept raw Strudel code or a long strudel.cc URL (code percent-encoded in the path).
 * Short #hash links are database-backed and cannot be decoded locally.
 */
const SHORT_LINK = /^[A-Za-z0-9_-]{6,}$/;
const SHORT_LINK_ERROR =
  'Short strudel.cc links cannot be decoded. Copy the long URL from the address bar.';

export function codeFromInput(input) {
  const text = String(input ?? '').trim();
  if (!text) throw new Error('Paste Strudel code or a long strudel.cc link.');
  if (!/^https?:\/\//i.test(text)) return text;
  const url = new URL(text);
  if (SHORT_LINK.test(url.search.slice(1)) || SHORT_LINK.test(url.hash.slice(1))) {
    throw new Error(SHORT_LINK_ERROR);
  }
  const path = url.pathname.slice(1);
  if (!path || path === 'index.html') throw new Error(SHORT_LINK_ERROR);
  const code = decodeURIComponent(path);
  if (SHORT_LINK.test(code)) throw new Error(SHORT_LINK_ERROR);
  return code;
}
