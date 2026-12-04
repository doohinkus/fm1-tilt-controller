import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drumToNote,
  FM1808_NOTES,
  FM808_BANK,
  isFm808Bank,
  toFm1808Event,
} from '../src/strudel/drum-map.js';

test('maps the core 808 kit names to the FM-1 drum notes', () => {
  assert.equal(drumToNote('bd'), 36);
  assert.equal(drumToNote('rim'), 37);
  assert.equal(drumToNote('sd'), 38);
  assert.equal(drumToNote('cp'), 39);
  assert.equal(drumToNote('lt'), 41);
  assert.equal(drumToNote('hh'), 42);
  assert.equal(drumToNote('mt'), 45);
  assert.equal(drumToNote('oh'), 46);
  assert.equal(drumToNote('ht'), 48);
  assert.equal(drumToNote('cr'), 49);
  assert.equal(drumToNote('cb'), 56);
});

test('accepts alternative abbreviations and case', () => {
  assert.equal(drumToNote('BD'), 36);
  assert.equal(drumToNote('rs'), 37);
  assert.equal(drumToNote('ch'), 42);
  assert.equal(drumToNote('cy'), 49);
  assert.equal(drumToNote('rd'), 49);
});

test('ignores sample variant suffixes', () => {
  assert.equal(drumToNote('hh:0'), 42);
  assert.equal(drumToNote('bd:3'), 36);
  assert.equal(drumToNote('RolandTR808_hh'), null);
});

test('approximates non-808 percussion names', () => {
  assert.equal(drumToNote('sh'), 42);
  assert.equal(drumToNote('tb'), 37);
  assert.equal(drumToNote('perc'), 39);
  assert.equal(drumToNote('fx'), 49);
  assert.equal(drumToNote('misc'), 56);
});

test('rests, unknowns and missing values are silent', () => {
  assert.equal(drumToNote('~'), null);
  assert.equal(drumToNote('-'), null);
  assert.equal(drumToNote('casio'), null);
  assert.equal(drumToNote(''), null);
  assert.equal(drumToNote(36), null);
  assert.equal(drumToNote(null), null);
  assert.equal(drumToNote(['hh', 'oh']), 42);
});

test('the map is frozen so presets cannot rewrite it', () => {
  assert.ok(Object.isFrozen(FM1808_NOTES));
});

test('an event keeps its rhythm but becomes a silent MIDI note', () => {
  const event = toFm1808Event({ s: 'hh:0', n: 0, gain: 0.5, duration: 0.25 });
  assert.equal(event.note, 42);
  assert.equal(event.s, '~'); // superdough returns early for '~'
  assert.equal(event.bank, undefined);
  assert.equal(event.n, 0);
  assert.equal(event.gain, 0.5);
  assert.equal(event.duration, 0.25);
});

test('unknown sounds produce a silent event with no note', () => {
  const event = toFm1808Event({ s: 'casio' });
  assert.equal(event.note, undefined);
  assert.equal(event.s, '~');
  assert.equal(event.bank, undefined);
});

test('a bare string event is handled too', () => {
  assert.equal(toFm1808Event('bd').note, 36);
});

// The transpiler rewrites .bank("FM1_808") into .bank(m('FM1_808')).
const miniBank = (...values) => ({
  queryArc: () => values.map((value) => ({ value })),
});

test('recognises the FM bank as a string or a mini pattern', () => {
  assert.equal(isFm808Bank('FM1_808'), true);
  assert.equal(isFm808Bank(miniBank('FM1_808')), true);
  assert.equal(isFm808Bank(FM808_BANK), true);
});

test('other banks and patterned banks pass through', () => {
  assert.equal(isFm808Bank('RolandTR808'), false);
  assert.equal(isFm808Bank(miniBank('RolandTR808')), false);
  assert.equal(isFm808Bank(miniBank('RolandTR808', 'RolandTR909')), false);
  assert.equal(isFm808Bank(null), false);
  assert.equal(isFm808Bank({}), false);
});
