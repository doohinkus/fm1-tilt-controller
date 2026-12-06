import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addNote,
  addPattern,
  bumpBpm,
  noteLabel,
  patternNotes,
  readBpm,
  readFirstNote,
  setDensity,
  setPatternNote,
  shiftAllNotes,
  shiftFirstNote,
} from '../src/strudel/quick-edit.js';

test('readBpm converts setcps and defaults to 120', () => {
  assert.equal(readBpm('setcps(0.75)\n$: note("c4")'), 90);
  assert.equal(readBpm('note("48")'), 120);
});

test('bumpBpm rewrites setcps in place by one BPM', () => {
  assert.equal(bumpBpm('setcps(0.75)\n$: note("c4")', 1), 'setcps(0.7583)\n$: note("c4")');
  assert.equal(bumpBpm('setcps(1)', -1), 'setcps(0.9917)');
});

test('bumpBpm inserts setcps when the code has none', () => {
  assert.equal(bumpBpm('note("48 52")', 1), 'setcps(1.0083)\nnote("48 52")');
});

test('bumpBpm steps one BPM at a time without drifting', () => {
  let code = 'setcps(1)';
  for (let i = 0; i < 10; i += 1) code = bumpBpm(code, 1);
  assert.equal(readBpm(code), 130);
  for (let i = 0; i < 10; i += 1) code = bumpBpm(code, -1);
  assert.equal(readBpm(code), 120);
});

test('bumpBpm clamps to a sane range', () => {
  assert.equal(readBpm(bumpBpm('setcps(0.5)', -1000)), 40);
  assert.equal(readBpm(bumpBpm('setcps(2)', 1000)), 240);
});

test('shiftFirstNote moves only the first note and keeps numeric style', () => {
  assert.equal(shiftFirstNote('note("48 52 55 59")', 1), 'note("49 52 55 59")');
  assert.equal(shiftFirstNote('note("<c4 e4 g4>")', -1), 'note("<b3 e4 g4>")');
});

test('shiftFirstNote keeps rhythm suffixes', () => {
  assert.equal(shiftFirstNote('note("bb4*2 c5")', 12), 'note("as5*2 c5")');
});

test('shiftAllNotes transposes the whole pattern but leaves other lines alone', () => {
  const code = 'setcps(0.75)\n$: note("<c4 e4 g4 b4>").midichan(1).midi()';
  const next = shiftAllNotes(code, 12);
  assert.match(next, /note\("<c5 e5 g5 b5>"/);
  assert.match(next, /setcps\(0\.75\)/);
  assert.match(next, /\.midichan\(1\)\.midi\(\)/);
});

test('shiftAllNotes preserves brackets, rests and repeats', () => {
  assert.equal(
    shiftAllNotes('note("c5 [eb5 g5] bb4*2 ~")', -12),
    'note("c4 [ds4 g4] as3*2 ~")',
  );
});

test('readFirstNote reports the first playable note', () => {
  assert.equal(readFirstNote('note("48 52")'), 'c3');
  assert.equal(readFirstNote('note("~ <c4 e4>")'), 'c4');
  assert.equal(readFirstNote('$: n("0 1").sound("casio")'), 'c-1');
  assert.equal(readFirstNote('setcps(1)'), null);
});

test('addNote appends a fifth above the last note', () => {
  assert.equal(addNote('note("48 52")'), 'note("48 52 59")');
  assert.equal(addNote('note("<c4 e4>")'), 'note("<c4 e4 b4>")');
});

test('addPattern duplicates the first line an octave higher', () => {
  const code = '$: note("c4 e4").midi()';
  assert.equal(addPattern(code), '$: note("c4 e4").midi()\n$: note("c5 e5").midi()');
});

test('patternNotes lists every note in the first pattern', () => {
  const notes = patternNotes('note("48 52 55 59").midi()');
  assert.deepEqual(notes.map((note) => note.midi), [48, 52, 55, 59]);
  const code = 'note("48 52 55 59").midi()';
  assert.equal(notes[0].start, code.indexOf('48'));
  assert.equal(notes[1].start, code.indexOf('52'));
  assert.equal(notes[1].token, '52');
  assert.equal(patternNotes('setcps(1)').length, 0);
});

test('setPatternNote replaces one note and keeps the others and the suffix', () => {
  assert.equal(setPatternNote('note("48 52 55 59")', 1, 53), 'note("48 53 55 59")');
  assert.equal(setPatternNote('note("<c4 e4 g4>").midi()', 2, 72), 'note("<c4 e4 c5>").midi()');
  assert.equal(setPatternNote('note("bb4*2 c5")', 0, 70), 'note("as4*2 c5")');
  assert.equal(setPatternNote('note("48 52")', 9, 60), 'note("48 52")');
});

test('noteLabel formats a MIDI note for display', () => {
  assert.equal(noteLabel(60), 'C4');
  assert.equal(noteLabel(48), 'C3');
});

test('setDensity at 50 leaves the pattern unchanged', () => {
  const code = 'note("c4 e4 g4 b4")';
  assert.equal(setDensity(code, 50), code);
});

test('setDensity adds random drops as it moves toward sparser', () => {
  const sparse = setDensity('note("c4 e4 g4 b4 c5 e5 g5 b5 c6 e6 g6 b6")', 0);
  assert.match(sparse, /note\("c4\? e4\? g4\? b4\? c5\? e5\? g5\? b5\? c6\? e6\? g6\? b6\?"/);
  const half = setDensity('note("c4 e4 g4 b4")', 25);
  assert.equal((half.match(/\?/g) || []).length, 2);
});

test('setDensity clears existing drops when moving toward fuller', () => {
  assert.equal(setDensity('note("c4? e4? g4")', 100), 'note("c4 e4 g4")');
});

test('transforms leave code without a note pattern untouched', () => {
  const code = '$: ccv(sine.slow(4)).ccn(74).midi()';
  for (const transform of [shiftFirstNote, addNote, addPattern, setDensity]) {
    assert.equal(transform(code, 1), code);
  }
});
