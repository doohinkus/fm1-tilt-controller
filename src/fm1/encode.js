// WAV decode + SEA5 encoding, adapted from fm1_open sdk/Samples.js.
// Requires the global FM1Web (public/fm1/WebUpdate.js) and FM1_SIMULATOR
// (public/fm1/simulator.js) to be loaded first.
const RATE = 32000;

function moduleBytes() {
  return globalThis.FM1Web.assetBytes(
    globalThis.FM1_SIMULATOR, 2097152, 'SEA5 encoder asset is missing or invalid',
  );
}

function encoderWorker() {
  onmessage = ({ data: m }) => {
    try {
      const c = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), {}).exports;
      c._initialize();
      const at = c.sim_sample_alloc(m.pcm.length);
      if (!at) throw Error('Audio too long or out of memory');
      new Int16Array(c.memory.buffer, at, m.pcm.length).set(m.pcm);
      const p = c.sim_sample_encode(), n = c.sim_sample_bytes();
      if (!p || !n) throw Error('SEA5 encoding failed');
      const data = new Uint8Array(c.memory.buffer, p, n).slice();
      postMessage({ data }, [data.buffer]);
    } catch (e) {
      postMessage({ error: e.message });
    }
  };
}

export async function encode(pcm) {
  const wasm = await moduleBytes();
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([`(${encoderWorker.toString()})()`], { type: 'text/javascript' }));
    let worker;
    try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
    const timer = setTimeout(() => done('Encoding timed out'), 120000);
    function done(error, data) {
      clearTimeout(timer);
      worker?.terminate();
      if (error) reject(Error(error));
      else resolve(data);
    }
    worker.onmessage = (e) => done(e.data.error, e.data.data);
    worker.onerror = () => done('Encoder worker failed');
    try { worker.postMessage({ wasm, pcm }, [wasm.buffer, pcm.buffer]); }
    catch (e) { done(e.message); }
  });
}

/** Decode a WAV and mix it down to the FM-1's 32 kHz mono PCM, optionally trimmed. */
export async function decodeWav(arrayBuffer, start = 0, end = null) {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  let decoded;
  try { decoded = await ctx.decodeAudioData(arrayBuffer.slice(0)); }
  catch { throw Error('Could not decode WAV — use PCM or 32-bit float WAV'); }
  const first = Math.round(start * RATE);
  const last = end == null ? decoded.length : Math.min(decoded.length, Math.round(end * RATE));
  const n = last - first;
  if (n <= 0) throw Error('Invalid trim range');
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, ch) => decoded.getChannelData(ch));
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i += 1) {
    let value = 0;
    for (const channel of channels) value += channel[first + i] / channels.length;
    if (!Number.isFinite(value)) throw Error('WAV contains invalid audio values');
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(value * 32768)));
  }
  return { pcm, frames: n, duration: decoded.duration };
}
