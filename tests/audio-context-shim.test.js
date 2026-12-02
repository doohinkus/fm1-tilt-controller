import { test } from 'node:test';
import assert from 'node:assert/strict';

class FakeAudioContext {
  constructor() {
    this.state = 'suspended';
    this.resumeCalls = 0;
  }

  resume() {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  addEventListener() {}
}

test('the shim gives all AudioContext users one shared, resumed context', async () => {
  const original = globalThis.AudioContext;
  try {
    globalThis.AudioContext = FakeAudioContext;
    const mod = await import(`../src/strudel/audio-context-shim.js?test=${Date.now()}`);

    const first = new globalThis.AudioContext();
    const second = new globalThis.AudioContext();

    assert.equal(second, first);
    assert.deepEqual(mod.trackedAudioContexts(), [first]);
    assert.ok(first.resumeCalls >= 1);
  } finally {
    globalThis.AudioContext = original;
  }
});
