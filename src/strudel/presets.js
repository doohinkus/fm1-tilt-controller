// Pattern presets are plain Strudel code, written on strudel.cc and pasted here.
// No phone-side editing in M0; the import box accepts a long share URL or raw code.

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
