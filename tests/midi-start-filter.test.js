import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suppressMidiStart } from '../src/strudel/midi-start-filter.js';

function fakeWebMidi() {
  const listeners = new Map();
  const output = {
    sendStart: () => 'started',
    sendStop: () => 'stopped',
    playNote: () => 'note',
  };
  return {
    outputs: [output],
    addListener: (event, fn) => listeners.set(event, fn),
    listeners,
    output,
  };
}

test('suppressMidiStart turns sendStart into a no-op on current outputs', () => {
  const webMidi = fakeWebMidi();
  suppressMidiStart(webMidi);

  assert.equal(webMidi.output.sendStart(), webMidi.output);
  assert.equal(webMidi.output.sendStop(), 'stopped');
  assert.equal(webMidi.output.playNote(), 'note');
});

test('suppressMidiStart also patches outputs connected later', () => {
  const webMidi = fakeWebMidi();
  suppressMidiStart(webMidi);

  const late = { sendStart: () => 'started' };
  webMidi.outputs.push(late);
  webMidi.listeners.get('connected')();

  assert.equal(late.sendStart(), late);
});

test('suppressMidiStart is idempotent and tolerates missing WebMidi', () => {
  const webMidi = fakeWebMidi();
  suppressMidiStart(webMidi);
  const patched = webMidi.output.sendStart;
  suppressMidiStart(webMidi);
  assert.equal(webMidi.output.sendStart, patched);

  assert.doesNotThrow(() => suppressMidiStart(null));
});
