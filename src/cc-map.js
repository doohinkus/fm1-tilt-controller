// FM1 Open V14 MIDI map. Channel numbers are 1-based (Web MIDI uses 0-based on the wire).

export const TRACKS = [
  { id: 1, channel: 1, label: 'Track 1 · ch 1' },
  { id: 2, channel: 2, label: 'Track 2 · ch 2' },
  { id: 3, channel: 3, label: 'Track 3 · ch 3' },
  { id: 4, channel: 4, label: 'Track 4 · ch 4' },
  { id: 5, channel: 5, label: 'Track 5 · ch 5' },
  { id: 6, channel: 6, label: 'Track 6 · ch 6' },
  { id: 7, channel: 7, label: 'Track 7 · ch 7' },
  { id: 8, channel: 10, label: 'Track 8 · ch 10 (drums/sampler)' },
];

export const CC = {
  VIBRATO: 1,
  BREATH: 2,
  SLIDE: 5,
  VOLUME: 7,
  PAN: 10,
  EXPRESSION: 11,
  RESONANCE: 71,
  RELEASE: 72,
  CUTOFF: 74,
  DECAY: 75,
  REVERB_SEND: 91,
  ALL_SOUND_OFF: 120,
  RESET_CONTROLLERS: 121,
  ALL_NOTES_OFF: 123,
};

// Targets offered for tilt and the XY pad. "unipolar" means negative tilt
// stays at the minimum rather than sweeping below the neutral value.
export const TILT_TARGETS = [
  { id: 'pan', label: 'Pan · CC10', cc: CC.PAN, neutral: 64, unipolar: false, saved: false },
  { id: 'expression', label: 'Expression · CC11', cc: CC.EXPRESSION, neutral: 127, unipolar: false, saved: false },
  { id: 'reverb', label: 'Reverb send · CC91', cc: CC.REVERB_SEND, neutral: 0, unipolar: true, saved: true },
  { id: 'vibrato', label: 'Vibrato / LFO depth · CC1', cc: CC.VIBRATO, neutral: 0, unipolar: true, saved: false },
  { id: 'cutoff', label: 'Cutoff / brightness · CC74', cc: CC.CUTOFF, neutral: 64, unipolar: false, saved: false },
  { id: 'resonance', label: '303 resonance · CC71', cc: CC.RESONANCE, neutral: 0, unipolar: true, saved: false },
  { id: 'decay', label: 'Decay · CC75', cc: CC.DECAY, neutral: 64, unipolar: false, saved: false },
  { id: 'release', label: 'Release · CC72', cc: CC.RELEASE, neutral: 64, unipolar: false, saved: false },
];

export const DRUM_NOTES = [
  { note: 36, label: 'Kick' }, { note: 38, label: 'Snare' },
  { note: 42, label: 'Hat' }, { note: 46, label: 'Open hat' },
];

export function trackById(id) {
  return TRACKS.find((t) => t.id === Number(id)) || TRACKS[0];
}

export function targetById(id) {
  return TILT_TARGETS.find((t) => t.id === id) || TILT_TARGETS[0];
}

export function clamp7(value) {
  return Math.max(0, Math.min(127, Math.round(Number(value) || 0)));
}

// Smoothing helper: one-pole low-pass, alpha in (0, 1].
export function smooth(previous, input, alpha = 0.15) {
  const a = Math.max(0, Math.min(1, alpha));
  return previous + a * (input - previous);
}

/**
 * Map a calibrated tilt delta in degrees to a 7-bit CC value.
 * neutral is the value sent inside the dead zone (and at delta 0).
 */
export function tiltToCC(delta, options = {}) {
  const {
    neutral = 64, min = 0, max = 127, deadZone = 3,
    range = 45, invert = false, unipolar = false,
  } = options;
  const d = invert ? -Number(delta) : Number(delta);
  if (!Number.isFinite(d) || Math.abs(d) <= deadZone) return clamp7(neutral);
  if (unipolar) {
    if (d < 0) return clamp7(min);
    const t = Math.min(1, d / range);
    return clamp7(min + t * (max - min));
  }
  const limited = Math.max(-range, Math.min(range, d));
  const t = (limited + range) / (2 * range);
  return clamp7(min + t * (max - min));
}

/** Screen-orientation compensation for deviceorientation angles. */
export function orient(gamma, beta, angle = 0) {
  let x = gamma;
  let y = beta;
  switch (angle) {
    case 90: { const t = x; x = y; y = -t; break; }
    case 180: x = -x; y = -y; break;
    case 270:
    case -90: { const t = x; x = -y; y = t; break; }
    default: break;
  }
  return { x, y };
}
