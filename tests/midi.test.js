import test from 'node:test';
import assert from 'node:assert/strict';
import { MidiOutput, describeMessage } from '../src/midi.js';

function installNavigator(t, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  });
}

function makeHarness(t) {
  const sent = [];
  const requests = [];
  const output = {
    id: 'fm1',
    name: 'FM-1',
    state: 'connected',
    send: (bytes) => sent.push(Array.from(bytes)),
  };
  const access = {
    inputs: new Map(),
    outputs: new Map([[output.id, output]]),
    onstatechange: null,
  };
  installNavigator(t, {
    requestMIDIAccess: async (options) => {
      requests.push(options);
      return access;
    },
  });
  return { access, output, sent, requests };
}

async function connectedMidi(t) {
  const harness = makeHarness(t);
  const midi = new MidiOutput();
  assert.equal(midi.supported, true);
  await midi.connect();
  assert.equal(midi.select('fm1'), true);
  return { midi, ...harness };
}

test('connect requests Web MIDI without SysEx and finds outputs', async (t) => {
  const { midi, requests } = await connectedMidi(t);
  assert.deepEqual(requests, [{ sysex: false }]);
  assert.equal(midi.outputs().length, 1);
  assert.equal(midi.connected, true);
});

test('missing Web MIDI is reported clearly', async (t) => {
  installNavigator(t, {});
  const midi = new MidiOutput();
  assert.equal(midi.supported, false);
  await assert.rejects(() => midi.connect(), /Web MIDI is not available/);
});

test('notes encode 1-based channels, including the drum channel 10', async (t) => {
  const { midi, sent } = await connectedMidi(t);
  midi.noteOn(1, 60);
  midi.noteOff(1, 60);
  midi.noteOn(10, 36, 127);
  assert.deepEqual(sent, [
    [0x90, 60, 100],
    [0x80, 60, 0],
    [0x99, 36, 127],
  ]);
});

test('CCs, program changes and pitch bend encode the selected channel', async (t) => {
  const { midi, sent } = await connectedMidi(t);
  midi.cc(1, 10, 64);
  midi.cc(10, 91, 12);
  midi.programChange(10, 5);
  midi.pitchBend(1, 128);
  assert.deepEqual(sent, [
    [0xb0, 10, 64],
    [0xb9, 91, 12],
    [0xc9, 5],
    [0xe0, 0, 1],
  ]);
});

test('releaseAll sends note-offs on the channels notes started on', async (t) => {
  const { midi, sent } = await connectedMidi(t);
  midi.noteOn(1, 60);
  midi.noteOn(10, 36);
  midi.releaseAll();
  assert.deepEqual(sent.slice(2), [
    [0x80, 60, 0],
    [0x89, 36, 0],
  ]);
  assert.equal(midi.activeNotes.size, 0);
});

test('panic sends all-notes-off, all-sound-off and reset controllers', async (t) => {
  const { midi, sent } = await connectedMidi(t);
  midi.noteOn(1, 60);
  midi.panic(1, 1);
  assert.deepEqual(sent, [
    [0x90, 60, 100],
    [0xb0, 123, 0],
    [0xb0, 120, 0],
    [0xb0, 121, 0],
    [0x80, 60, 0],
  ]);
  assert.equal(midi.activeNotes.size, 0);
});

test('losing the output clears active notes without sending to it', async (t) => {
  const { midi, access, output, sent } = await connectedMidi(t);
  midi.noteOn(1, 60);
  output.state = 'disconnected';
  access.onstatechange();
  assert.equal(midi.connected, false);
  assert.equal(midi.activeNotes.size, 0);
  assert.equal(sent.length, 1);
});

test('describeMessage formats outgoing and incoming messages', () => {
  assert.equal(describeMessage([0x90, 60, 100]), 'ch1 note 60 on 100');
  assert.equal(describeMessage([0x80, 60, 0]), 'ch1 note 60 off');
  assert.equal(describeMessage([0xb9, 10, 64]), 'ch10 CC10 = 64');
  assert.equal(describeMessage([0xc0, 5]), 'ch1 program 5');
  assert.equal(describeMessage([0xe0, 0, 1]), 'ch1 bend 128');
  assert.equal(describeMessage([0xf8]), 'clock/realtime');
  assert.equal(describeMessage([]), '');
});
