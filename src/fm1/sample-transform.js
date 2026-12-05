// Offline, pure transforms for WAVs staged into the FM-1 sampler bank.
// The bank stores fixed 32 kHz mono PCM with no rate/direction metadata, so
// reverse and speed have to be baked into the samples before SEA5 encoding.
const RATE = 32000;

/** Return a reversed copy. The decoded buffer is never mutated. */
export function reversePcm(pcm) {
  const out = new Int16Array(pcm.length);
  for (let i = 0, j = pcm.length - 1; i < pcm.length; i += 1, j -= 1) out[i] = pcm[j];
  return out;
}

/**
 * Resample with linear interpolation. factor > 1 is faster/shorter, factor < 1
 * is slower/longer; pitch changes with speed, like tape. Linear interpolation
 * is fine for mild slowdowns but strong speed-ups can alias — a polyphase
 * resampler would be the upgrade if that ever matters.
 */
export function speedPcm(pcm, factor) {
  const rate = Number(factor);
  if (!Number.isFinite(rate) || rate < 0.25 || rate > 4) {
    throw Error('Speed must be a number between 0.25 and 4');
  }
  const n = pcm.length === 0 ? 0 : Math.max(1, Math.round(pcm.length / rate));
  const out = new Int16Array(n);
  for (let i = 0; i < n; i += 1) {
    const at = i * rate;
    const left = Math.min(pcm.length - 1, Math.floor(at));
    const right = Math.min(pcm.length - 1, left + 1);
    const mix = at - Math.floor(at);
    const value = pcm[left] + (pcm[right] - pcm[left]) * mix;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(value)));
  }
  return out;
}

/** Apply reverse first, then speed. Same shape as decodeWav's result. */
export function transformPcm(pcm, { reverse = false, speed = 1 } = {}) {
  const worked = reverse ? reversePcm(pcm) : pcm;
  const shaped = speedPcm(worked, speed);
  return { pcm: shaped, frames: shaped.length, duration: shaped.length / RATE };
}
