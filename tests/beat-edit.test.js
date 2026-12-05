import test from 'node:test';
import assert from 'node:assert/strict';
import { FM1808_NOTES } from '../src/strudel/drum-map.js';
import { DRUM_MACHINES_MAP, PRESETS } from '../src/strudel/presets.js';
import {
  BANK_OPTIONS,
  BEAT_OPTIONS,
  bankSampleSpec,
  displayBankName,
  editableTokens,
  nextTokenValue,
  setEditableToken,
} from '../src/strudel/quick-edit.js';

const beats = '$: s("bd*4,[~ sd]*2,hh*8,oh*2").bank("FM1_808")';

test('the FM-1 bank is labelled TRK1 but stays FM1_808 in code', () => {
  assert.equal(displayBankName('FM1_808'), 'FM1_TRK1');
  assert.equal(displayBankName('RolandTR808'), 'RolandTR808');
  assert.ok(BANK_OPTIONS.includes('FM1_808'));
  assert.equal(nextTokenValue(editableTokens(beats).at(-1)), 'RolandTR808');
  assert.match(setEditableToken(beats, 5, 'FM1_808'), /\.bank\("FM1_808"\)/);
});

test('editableTokens lists drum names, rests and the bank in code order', () => {
  const tokens = editableTokens(beats);
  assert.deepEqual(tokens.map((token) => token.kind),
    ['beat', 'beat', 'beat', 'beat', 'beat', 'bank']);
  assert.deepEqual(tokens.map((token) => token.token),
    ['bd', '~', 'sd', 'hh', 'oh', 'FM1_808']);
  const code = `setcps(0.6)\n${beats}`;
  const found = editableTokens(code);
  assert.equal(found[0].start, code.indexOf('bd'));
  assert.equal(found[1].start, code.indexOf('~'));
  assert.equal(found[5].start, code.indexOf('FM1_808'));
});

test('editableTokens covers every s() line and both names in a bank pattern', () => {
  const code = [
    '$: s("bd sd").bank("FM1_808")',
    '$: s("~ ~ ~ ~ lt mt ht sd").bank("<RolandTR808 RolandTR909>").slow(2)',
  ].join('\n');
  const tokens = editableTokens(code);
  assert.equal(tokens.length, 13);
  assert.deepEqual(tokens.slice(-2).map((token) => token.token),
    ['RolandTR808', 'RolandTR909']);
  assert.ok(tokens.slice(-2).every((token) => token.kind === 'bank'));
});

test('editableTokens mixes notes, beats and banks in one list', () => {
  const code = 'note("c4 e4").midi()\n$: s("bd ~").bank("<RolandTR808 RolandTR909>")';
  assert.deepEqual(editableTokens(code).map((token) => token.kind),
    ['note', 'note', 'beat', 'beat', 'bank', 'bank']);
});

test('editableTokens recognises drum aliases and keeps their suffix', () => {
  const token = editableTokens('s("ch:0*2")')[0];
  assert.equal(token.token, 'ch');
  assert.equal(token.suffix, ':0*2');
  assert.equal(nextTokenValue(token), 'sh'); // aliases are part of the cycle now
});

test('BEAT_OPTIONS includes every FM-1 drum name and wraps through the rest', () => {
  for (const name of Object.keys(FM1808_NOTES)) {
    assert.ok(BEAT_OPTIONS.includes(name), `${name} is missing from the beat cycle`);
  }
  assert.equal(BEAT_OPTIONS.at(-1), '~');
  assert.equal(nextTokenValue({ kind: 'beat', token: BEAT_OPTIONS.at(-2), value: BEAT_OPTIONS.at(-2) }), '~');
});

test('the default kit preset cycles and edits its misc beat', () => {
  const code = PRESETS.find((preset) => preset.id === 'samples-808').code;
  const tokens = editableTokens(code);
  const index = tokens.findIndex((token) => token.token === 'misc');
  assert.equal(tokens[index].kind, 'beat');
  assert.equal(nextTokenValue(tokens[index]), '~');
  assert.equal(setEditableToken(code, index, nextTokenValue(tokens[index])),
    code.replace('misc', '~'));
});

test('setEditableToken changes one beat and preserves its rhythm suffix', () => {
  assert.equal(setEditableToken(beats, 0, 'sd'),
    '$: s("sd*4,[~ sd]*2,hh*8,oh*2").bank("FM1_808")');
  const rest = editableTokens(beats)[1];
  assert.equal(nextTokenValue(rest), 'bd'); // rest wraps back to the first beat
  assert.equal(setEditableToken(beats, 1, 'bd'),
    '$: s("bd*4,[bd sd]*2,hh*8,oh*2").bank("FM1_808")');
});

test('BEAT_OPTIONS cycles through rests and wraps', () => {
  assert.equal(BEAT_OPTIONS.at(-1), '~');
  const last = { kind: 'beat', token: '~', value: '~' };
  assert.equal(nextTokenValue(last), BEAT_OPTIONS[0]);
  const first = { kind: 'beat', token: 'bd', value: 'bd' };
  assert.equal(nextTokenValue(first), 'sd');
});

test('setEditableToken cycles a bank name and a name inside a bank pattern', () => {
  const code = '$: s("bd sd").bank("FM1_808")';
  const bank = editableTokens(code)[2];
  assert.equal(nextTokenValue(bank), 'RolandTR808');
  assert.equal(setEditableToken(code, 2, 'RolandTR808'),
    '$: s("bd sd").bank("RolandTR808")');
  const patterned = 's("bd sd").bank("<RolandTR808 RolandTR909>")';
  assert.equal(setEditableToken(patterned, 2, 'FM1_808'),
    's("bd sd").bank("<FM1_808 RolandTR909>")');
  assert.equal(nextTokenValue({ kind: 'bank', token: 'RolandTR909', value: 'RolandTR909' }),
    BANK_OPTIONS[0]);
});

test('setEditableToken still cycles notes and keeps their style', () => {
  const code = 'note("48 52")';
  const tokens = editableTokens(code);
  assert.equal(tokens[0].kind, 'note');
  assert.equal(tokens[0].value, 48);
  assert.equal(nextTokenValue(tokens[0]), 49);
  assert.equal(setEditableToken(code, 0, 49), 'note("49 52")');
  const named = 'note("<c4 e4>")';
  assert.equal(setEditableToken(named, 0, nextTokenValue(editableTokens(named)[0])),
    'note("<cs4 e4>")');
});

test('edits leave other lines untouched', () => {
  const code = [
    'setcps(0.6)',
    '$: s("bd sd").bank("FM1_808")',
    '$: ccv(sine.slow(4)).ccn(74).midi()',
  ].join('\n');
  const next = setEditableToken(code, 0, 'hh');
  assert.match(next, /setcps\(0\.6\)/);
  assert.match(next, /\.bank\("FM1_808"\)/);
  assert.match(next, /ccv\(sine\.slow\(4\)\)\.ccn\(74\)\.midi\(\)/);
});

test('bankSampleSpec maps sample banks to the drum machine map', () => {
  assert.equal(bankSampleSpec('FM1_808'), null);
  assert.equal(bankSampleSpec('RolandTR808'), DRUM_MACHINES_MAP);
  assert.equal(bankSampleSpec('RolandTR909'), DRUM_MACHINES_MAP);
  assert.equal(bankSampleSpec('unknown'), null);
});
