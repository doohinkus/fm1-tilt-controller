// @strudel/midi bundles its own scheduler helper, which creates a second
// AudioContext with its own currentTime epoch. Strudel's scheduler computes
// targetTime from the main context, so MIDI scheduled on the second context is
// delayed by however far apart the two clocks started. Make every `new
// AudioContext()` return one shared context so both libraries use one clock.
const contexts = new Set();
let shared = null;

export function trackedAudioContexts() {
  return [...contexts];
}

const Native = globalThis.AudioContext;
if (Native && !Native.__fm1Shared) {
  function SharedAudioContext(...args) {
    if (!shared || shared.state === 'closed') {
      shared = new Native(...args);
      contexts.add(shared);
      shared.addEventListener?.('statechange', () => {
        if (shared.state === 'closed') contexts.delete(shared);
      });
    }
    // Called from a tap on Play, so this usually resumes immediately.
    if (shared.state !== 'running') shared.resume().catch(() => {});
    return shared;
  }
  SharedAudioContext.__fm1Shared = true;
  globalThis.AudioContext = SharedAudioContext;
}
