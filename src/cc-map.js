// SLOOP 2.6 / Felucca (FM-1) MIDI map. Channel numbers are 1-based (Web MIDI uses 0-based on the wire).
// SLOOP has three synth tracks (channels 1-3 by default) and a drum track (channel 10).

export const TRACKS = [
  { id: 1, channel: 1, label: 'Track 1 · ch 1 (synth)' },
  { id: 2, channel: 2, label: 'Track 2 · ch 2 (synth)' },
  { id: 3, channel: 3, label: 'Track 3 · ch 3 (synth)' },
  { id: 4, channel: 10, label: 'Track 4 · ch 10 (drums)' },
];

export const CC = {
  GLIDE: 5,
  LEVEL: 7,
  PAN: 10,
  RESONANCE: 71,
  RELEASE: 72,
  ATTACK: 73,
  FILTER: 74,
  DECAY: 75,
  REVERB: 91,
  CHORUS: 93,
  DELAY: 94,
  SUSTAIN: 64,
  ALL_SOUND_OFF: 120,
  RESET_CONTROLLERS: 121,
  ALL_NOTES_OFF: 123,
};

// SLOOP refuses to learn these CCs (GUIDE.md, "MIDI LEARN").
export const RESERVED_CC = new Set([
  0, 1, 6, 11, 32, 38, 64,
  96, 97, 98, 99, 100, 101,
  120, 121, 122, 123, 124, 125, 126, 127,
]);

export function isValidLearnCC(cc) {
  const value = Number(cc);
  return Number.isInteger(value) && value >= 0 && value <= 127 && !RESERVED_CC.has(value);
}

// The GRAIN engine's eight knobs, in panel order. CCs 20-27 are free of the
// reserved set and clear of GLO > MIDI 3 > KNOBS = PANEL (CC 1-8 or 70-77).
// Learn each one on the FM-1: GLO + F#3, turn the knob, send the CC from here.
export const GRAIN_PARAMS = [
  { id: 'SRC', label: 'SRC', cc: 20, neutral: 0, min: 0, max: 11, steps: 12 },
  { id: 'POS', label: 'POS', cc: 21, neutral: 64 },
  { id: 'SIZE', label: 'SIZE', cc: 22, neutral: 64 },
  { id: 'DENS', label: 'DENS', cc: 23, neutral: 80 },
  { id: 'PTCH', label: 'PTCH', cc: 24, neutral: 64 },
  { id: 'SPRD', label: 'SPRD', cc: 25, neutral: 32 },
  { id: 'RAND', label: 'RAND', cc: 26, neutral: 32 },
  { id: 'TONE', label: 'TONE', cc: 27, neutral: 64 },
];

export const GRAIN_PARAM_BY_ID = Object.fromEntries(GRAIN_PARAMS.map((p) => [p.id, p]));

const ccTarget = (cc, label, neutral = 64, extra = {}) => ({ cc, label, neutral, ...extra });

// A gesture is either a list of CC targets (a macro can drive several at once)
// or kind 'bend' for 14-bit pitch bend.
export const GESTURES = [
  { id: 'pan', label: 'Pan · CC10', targets: [ccTarget(CC.PAN, 'PAN', 64)] },
  { id: 'level', label: 'Level · CC7', targets: [ccTarget(CC.LEVEL, 'LEVEL', 100)] },
  { id: 'filter', label: 'Filter · CC74', targets: [ccTarget(CC.FILTER, 'FILTER', 64)] },
  { id: 'resonance', label: 'Resonance · CC71', targets: [ccTarget(CC.RESONANCE, 'RES', 0)] },
  { id: 'attack', label: 'Attack · CC73', targets: [ccTarget(CC.ATTACK, 'ATK', 20)] },
  { id: 'decay', label: 'Decay · CC75', targets: [ccTarget(CC.DECAY, 'DEC', 70)] },
  { id: 'release', label: 'Release · CC72', targets: [ccTarget(CC.RELEASE, 'REL', 60)] },
  { id: 'reverb', label: 'Reverb send · CC91', targets: [ccTarget(CC.REVERB, 'REV', 0)] },
  { id: 'chorus', label: 'Chorus send · CC93', targets: [ccTarget(CC.CHORUS, 'CHO', 0)] },
  { id: 'delay', label: 'Delay send · CC94', targets: [ccTarget(CC.DELAY, 'DLY', 0)] },
  { id: 'glide', label: 'Glide · CC5', targets: [ccTarget(CC.GLIDE, 'GLIDE', 0)] },
  ...GRAIN_PARAMS.map((p) => ({
    id: `grain-${p.id}`,
    label: `Grain ${p.label}`,
    targets: [{ param: p.id }],
  })),
  {
    id: 'texture-sweep',
    label: 'Texture sweep · DENS+SIZE+POS+SPRD',
    targets: [{ param: 'DENS' }, { param: 'SIZE' }, { param: 'POS' }, { param: 'SPRD' }],
  },
  {
    id: 'space-sweep',
    label: 'Space sweep · FILTER+REVERB+DELAY',
    targets: [
      ccTarget(CC.FILTER, 'FILTER', 64),
      ccTarget(CC.REVERB, 'REV', 0),
      ccTarget(CC.DELAY, 'DLY', 0),
    ],
  },
  {
    id: 'pitch-drift',
    label: 'Pitch drift · PTCH+RAND',
    targets: [{ param: 'PTCH' }, { param: 'RAND' }],
  },
  { id: 'bend', label: 'Pitch bend', kind: 'bend', targets: [] },
];

export function gestureById(id) {
  return GESTURES.find((g) => g.id === id) || GESTURES[0];
}

// Two contrasting grain states for A/B and threshold/shake flips.
export const DEFAULT_SCENES = {
  A: { SRC: 0, POS: 24, SIZE: 45, DENS: 118, PTCH: 64, SPRD: 110, RAND: 25, TONE: 96 },
  B: { SRC: 0, POS: 110, SIZE: 110, DENS: 28, PTCH: 80, SPRD: 22, RAND: 112, TONE: 32 },
};

export function trackById(id) {
  return TRACKS.find((t) => t.id === Number(id)) || TRACKS[0];
}

export function clamp7(value) {
  return Math.max(0, Math.min(127, Math.round(Number(value) || 0)));
}

export function clamp14(value) {
  return Math.max(0, Math.min(16383, Math.round(Number(value) || 0)));
}

export function smooth(previous, input, alpha = 0.15) {
  const a = Math.max(0, Math.min(1, alpha));
  return previous + a * (input - previous);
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

/** Curve applied to the normalized 0..1 position of a gesture. */
export function applyCurve(t, curve = 'linear') {
  const x = Math.max(0, Math.min(1, Number(t) || 0));
  switch (curve) {
    case 'exp': return x * x;
    case 'log': return Math.sqrt(x);
    case 'smooth': return x * x * (3 - 2 * x);
    default: return x;
  }
}

/**
 * Normalized 0..1 position for a calibrated tilt delta in degrees.
 * Returns null inside the dead zone (the caller then uses its neutral value).
 */
export function tiltNorm(delta, options = {}) {
  const {
    deadZone = 3, range = 45, invert = false, unipolar = false, curve = 'linear',
  } = options;
  const d = invert ? -Number(delta) : Number(delta);
  if (!Number.isFinite(d) || Math.abs(d) <= deadZone) return null;
  if (unipolar) {
    if (d < 0) return 0;
    return applyCurve(Math.min(1, d / range), curve);
  }
  const limited = Math.max(-range, Math.min(range, d));
  return applyCurve((limited + range) / (2 * range), curve);
}

/** Map a calibrated tilt delta in degrees to a 7-bit CC value. */
export function tiltToCC(delta, options = {}) {
  const { neutral = 64, min = 0, max = 127, steps = 0 } = options;
  const t = tiltNorm(delta, options);
  if (t === null) return clamp7(neutral);
  const quantized = steps > 1 ? Math.round(t * (steps - 1)) / (steps - 1) : t;
  return clamp7(min + quantized * (max - min));
}

/** Map a calibrated tilt delta to a 14-bit pitch-bend value (8192 = centre). */
export function tiltToBend(delta, options = {}) {
  const t = tiltNorm(delta, options);
  return clamp14((t === null ? 0.5 : t) * 16383);
}

/**
 * Resolve a gesture to concrete MIDI values.
 * ccForParam maps a grain parameter id to the CC learned on the FM-1.
 */
export function mapGesture(gesture, delta, options = {}) {
  const {
    ccForParam = (id) => GRAIN_PARAM_BY_ID[id]?.cc ?? 0,
    range = 15, curve = 'linear', invert = false, deadZone = 3,
  } = options;
  const mapping = { range, curve, invert, deadZone };

  if (gesture.kind === 'bend') {
    return { cc: [], bend: tiltToBend(delta, mapping), label: gesture.label };
  }

  const cc = gesture.targets.map((target) => {
    const param = target.param ? GRAIN_PARAM_BY_ID[target.param] : null;
    const value = tiltToCC(delta, {
      ...mapping,
      neutral: target.neutral ?? param?.neutral ?? 64,
      min: target.min ?? param?.min ?? 0,
      max: target.max ?? param?.max ?? 127,
      unipolar: target.unipolar ?? param?.unipolar ?? false,
      steps: target.steps ?? param?.steps ?? 0,
      curve: target.curve ?? param?.curve ?? curve,
    });
    return {
      controller: param ? ccForParam(target.param) : target.cc,
      label: param?.label ?? target.label ?? String(target.cc),
      value,
      param: target.param,
    };
  });
  return { cc, bend: null, label: gesture.label };
}
