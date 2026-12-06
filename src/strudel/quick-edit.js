// Pure transforms behind the phone-friendly Quick edits controls. The token
// picker walks every note()/n() and s() pattern, plus .sound() and .bank()
// names; bulk note transforms still touch only the first note()/n() pattern.
// Everything else survives untouched.
import { FM808_BANK, FM1808_NOTES } from './drum-map.js';
import { DRUM_MACHINES_MAP } from './presets.js';

const PATTERN_RE = /\b(?:note|n)\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*\)/;
const PATTERN_ALL_RE = new RegExp(PATTERN_RE.source, 'g');
const TOKEN_RE = /([a-gA-G][#bB]?-?\d+|\d+)((?:\*[\d./]+|\/[\d.]+|[!?][\d.]*)*)/g;
const REST_RE = /~/g;
const SOUND_RE = /\bs\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*\)/g;
const DOT_SOUND_RE = /\.sound\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*\)/g;
const SOUND_NAME_RE = /^[A-Za-z0-9_.:-]+$/;
const BANK_RE = /\.bank\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*\)/g;
const DRUM_TOKEN_RE = /(~|[a-zA-Z]+)((?::\d+|\*[\d./]+|\/[\d.]+|[!?][\d.]*)*)/g;
const BANK_NAME_RE = /[A-Za-z_][A-Za-z0-9_]*/g;
const CPS_RE = /\bsetcps\(\s*([0-9]*\.?[0-9]+)\s*\)/;
const SEMITONES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

// Names from the loaded preset stay in the cycle even after an edit replaces
// one of them, so casio -> jazz -> casio keeps working.
let presetSoundNames = [];

/** Single .sound() names used in code, in order, without duplicates. */
export function soundNames(code) {
  return [...new Set(
    [...String(code ?? '').matchAll(DOT_SOUND_RE)]
      .map((match) => match[2])
      .filter((name) => SOUND_NAME_RE.test(name)),
  )];
}

/** Fix the sound cycle for the preset being loaded. */
export function setSoundOptions(names) {
  presetSoundNames = [...new Set((names || []).filter((name) => SOUND_NAME_RE.test(name)))];
}

/** Keep names typed into the editor alongside the preset's own names. */
export function addSoundOptions(names) {
  setSoundOptions([...presetSoundNames, ...(names || [])]);
}
const NAMES = ['c', 'cs', 'd', 'ds', 'e', 'f', 'fs', 'g', 'gs', 'a', 'as', 'b'];

// FM-1 808 sounds, their aliases, and a rest — every name a drum slot can take.
export const BEAT_OPTIONS = Object.freeze([
  'bd', 'sd', 'cp', 'rim', 'hh', 'oh', 'lt', 'mt', 'ht', 'cr', 'cb',
  // Aliases from FM1808_NOTES sit before the rest so cycling a name like misc
  // steps through the other options instead of jumping back to the first beat.
  'rs', 'ch', 'sh', 'cy', 'rd', 'fx', 'perc', 'tb', 'misc', '~',
]);
const DRUM_NAMES = new Set([...Object.keys(FM1808_NOTES), ...BEAT_OPTIONS]);
const SAMPLE_BANKS = ['RolandTR808', 'RolandTR909'];
export const BANK_OPTIONS = Object.freeze([FM808_BANK, ...SAMPLE_BANKS]);

// The reserved bank is labelled TRK1 in the UI because it plays whatever
// engine is on FM-1 track 1. The code token stays FM808_BANK — no engine changes.
export const displayBankName = (name) => (name === FM808_BANK ? 'FM1_TRK1' : name);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function firstPattern(code) {
  return PATTERN_RE.exec(String(code ?? ''))?.[2] ?? null;
}

function editFirstPattern(code, transform) {
  const text = String(code ?? '');
  const match = PATTERN_RE.exec(text);
  if (!match) return text;
  const next = transform(match[2]);
  if (next === match[2]) return text;
  const start = match.index + match[0].indexOf(match[2]);
  return text.slice(0, start) + next + text.slice(start + match[2].length);
}

function noteToMidi(token) {
  if (/^\d+$/.test(token)) {
    const value = Number(token);
    return value >= 0 && value <= 127 ? value : null;
  }
  const match = /^([a-gA-G])([#bB]?)(-?\d+)$/.exec(token);
  if (!match) return null;
  const [, letter, accidental, octave] = match;
  const semitone = SEMITONES[letter.toLowerCase()]
    + (accidental === '#' ? 1 : accidental ? -1 : 0);
  const value = semitone + (Number(octave) + 1) * 12;
  return value >= 0 && value <= 127 ? value : null;
}

function midiToNote(midi) {
  const value = ((midi % 120) + 120) % 120;
  return `${NAMES[value % 12]}${Math.floor(value / 12) - 1}`;
}

function replaceMidi(note, midi) {
  const value = clamp(midi, 0, 127);
  return /^\d+$/.test(note) ? String(value) : midiToNote(value);
}

/**
 * Values a note pattern can take, with a rest first and last in the cycle.
 * Distinct values are sorted so Select walks 0, 1, 2... rather than code order.
 */
function noteCycle(pattern) {
  const values = [...pattern.matchAll(TOKEN_RE)]
    .map((match) => noteToMidi(match[1]))
    .filter((value) => value !== null);
  return ['~', ...new Set(values.sort((a, b) => a - b))];
}

function shiftFirst(pattern, delta) {
  let done = false;
  return pattern.replace(TOKEN_RE, (full, note, suffix = '') => {
    if (done) return full;
    const midi = noteToMidi(note);
    if (midi === null) return full;
    done = true;
    return replaceMidi(note, midi + delta) + suffix;
  });
}

function shiftAll(pattern, delta) {
  return pattern.replace(TOKEN_RE, (full, note, suffix = '') => {
    const midi = noteToMidi(note);
    return midi === null ? full : replaceMidi(note, midi + delta) + suffix;
  });
}

/** Tempo from setcps(...), in BPM (Strudel's cps is beats per second). */
export function readBpm(code) {
  const match = CPS_RE.exec(String(code ?? ''));
  return match ? Math.round(Number(match[1]) * 120) : 120;
}

/** Move setcps(...) by +/- BPM, clamped to 40-240. Keep 4 decimals so 1 BPM steps stay exact. */
export function bumpBpm(code, delta) {
  const text = String(code ?? '');
  const bpm = clamp(readBpm(text) + delta, 40, 240);
  const cps = Math.round((bpm / 120) * 1e4) / 1e4;
  const line = `setcps(${cps})`;
  return CPS_RE.test(text) ? text.replace(CPS_RE, line) : `${line}\n${text}`;
}

/** First note of the pattern as a readable name, or null if there is none. */
export function readFirstNote(code) {
  const pattern = firstPattern(code);
  if (!pattern) return null;
  for (const match of pattern.matchAll(TOKEN_RE)) {
    const midi = noteToMidi(match[1]);
    if (midi !== null) return midiToNote(midi);
  }
  return null;
}

/** Move the first note up/down by semitones. */
export function shiftFirstNote(code, delta) {
  return editFirstPattern(code, (pattern) => shiftFirst(pattern, delta));
}

/** Move every note in the pattern by semitones (use +/-12 for octave). */
export function shiftAllNotes(code, delta) {
  return editFirstPattern(code, (pattern) => shiftAll(pattern, delta));
}

/** Append a note a perfect fifth above the pattern's last note. */
export function addNote(code) {
  return editFirstPattern(code, (pattern) => {
    const tokens = [...pattern.matchAll(TOKEN_RE)]
      .filter((match) => noteToMidi(match[1]) !== null);
    if (!tokens.length) return pattern;
    const last = tokens[tokens.length - 1];
    const added = replaceMidi(last[1], noteToMidi(last[1]) + 7);
    const close = pattern.lastIndexOf('>');
    if (close >= 0) return `${pattern.slice(0, close)} ${added}${pattern.slice(close)}`;
    return `${pattern.replace(/\s+$/, '')} ${added}`;
  });
}

/** Duplicate the first pattern line an octave higher as a second voice. */
export function addPattern(code) {
  const text = String(code ?? '');
  const lines = text.split('\n');
  const index = lines.findIndex((line) => PATTERN_RE.test(line));
  if (index < 0) return text;
  const match = PATTERN_RE.exec(lines[index]);
  const next = shiftAll(match[2], 12);
  if (next === match[2]) return text;
  lines.splice(index + 1, 0, lines[index].replace(match[2], () => next));
  return lines.join('\n');
}

/** Display name for a MIDI note number, e.g. 60 -> C4. */
export function noteLabel(midi) {
  return midiToNote(midi).toUpperCase();
}

/** Every note in the first pattern, in order, with its position in the full code. */
export function patternNotes(code) {
  const text = String(code ?? '');
  const match = PATTERN_RE.exec(text);
  if (!match) return [];
  const innerOffset = match.index + match[0].indexOf(match[2]);
  const notes = [];
  for (const token of match[2].matchAll(TOKEN_RE)) {
    const midi = noteToMidi(token[1]);
    if (midi !== null) {
      notes.push({
        midi,
        label: midiToNote(midi),
        token: token[1],
        suffix: token[2],
        start: innerOffset + token.index,
        length: token[0].length,
      });
    }
  }
  return notes;
}

/** Replace one note in the first pattern by index, keeping its style and suffix. */
export function setPatternNote(code, index, midi) {
  const text = String(code ?? '');
  const match = PATTERN_RE.exec(text);
  if (!match) return text;
  const target = patternNotes(text)[index];
  if (!target) return text;
  const replacement = replaceMidi(target.token, midi) + target.suffix;
  return text.slice(0, target.start) + replacement + text.slice(target.start + target.length);
}

/**
 * Rhythm density: 50 leaves the pattern as written, below 50 adds Strudel's
 * random-drop "?" to an increasing share of notes, above 50 clears them.
 */
export function setDensity(code, value) {
  const amount = clamp(Number(value) || 0, 0, 100);
  const drop = amount >= 50 ? 0 : (50 - amount) / 50;
  return editFirstPattern(code, (pattern) => {
    let index = 0;
    return pattern.replace(TOKEN_RE, (full, note, suffix = '') => {
      if (noteToMidi(note) === null) return full;
      const clean = suffix.replace(/\?[\d.]*/g, '');
      const mark = drop > 0 && Math.floor((index + 1) * drop) > Math.floor(index * drop);
      index += 1;
      return note + clean + (mark ? '?' : '');
    });
  });
}

function tokenEntry(kind, token, suffix, start, value, extra = {}) {
  return { kind, token, suffix, start, length: token.length + suffix.length, value, ...extra };
}

/**
 * Every editable token in code order: notes and rests from all note()/n()
 * patterns, drum names/rests from all s() patterns, .sound() sample names and
 * each name inside a .bank() argument. Offsets are absolute in the full code so
 * one token can be replaced without touching other lines.
 */
export function editableTokens(code) {
  const text = String(code ?? '');
  const tokens = [];
  for (const match of text.matchAll(PATTERN_ALL_RE)) {
    const pattern = match[2];
    const offset = match.index + match[0].indexOf(pattern);
    const numeric = /\bn\(/.test(match[0]) || !/[a-gA-G]/.test(pattern);
    const hasRest = pattern.includes('~');
    const cycle = hasRest ? noteCycle(pattern) : null;
    for (const hit of pattern.matchAll(TOKEN_RE)) {
      const midi = noteToMidi(hit[1]);
      if (midi === null) continue;
      tokens.push(tokenEntry('note', hit[1], hit[2] || '', offset + hit.index, midi, {
        numeric,
        cycle,
      }));
    }
    for (const hit of pattern.matchAll(REST_RE)) {
      tokens.push(tokenEntry('rest', '~', '', offset + hit.index, '~', { numeric, cycle }));
    }
  }
  for (const match of text.matchAll(SOUND_RE)) {
    const inner = match[2];
    const offset = match.index + match[0].indexOf(inner);
    for (const hit of inner.matchAll(DRUM_TOKEN_RE)) {
      if (!DRUM_NAMES.has(hit[1])) continue;
      tokens.push(tokenEntry('beat', hit[1], hit[2] || '', offset + hit.index, hit[1]));
    }
  }
  const soundOptions = [...new Set([...presetSoundNames, ...soundNames(text)])];
  for (const match of text.matchAll(DOT_SOUND_RE)) {
    const inner = match[2];
    if (!SOUND_NAME_RE.test(inner)) continue;
    tokens.push(tokenEntry('sound', inner, '', match.index + match[0].indexOf(inner), inner, {
      options: soundOptions,
    }));
  }
  for (const match of text.matchAll(BANK_RE)) {
    const inner = match[2];
    const offset = match.index + match[0].indexOf(inner);
    for (const hit of inner.matchAll(BANK_NAME_RE)) {
      tokens.push(tokenEntry('bank', hit[0], '', offset + hit.index, hit[0]));
    }
  }
  return tokens.sort((a, b) => a.start - b.start);
}

/**
 * Next value for a token: next note/rest in a pattern cycle, pitch +1, next
 * drum/rest, next sample name from the code, or next bank name.
 */
export function nextTokenValue(token) {
  if (!token) return null;
  if (token.kind === 'note') {
    if (token.cycle) {
      const at = token.cycle.indexOf(token.value);
      return token.cycle[(at + 1) % token.cycle.length];
    }
    return token.value >= 127 ? 0 : token.value + 1;
  }
  if (token.kind === 'rest' || token.kind === 'sound') {
    const options = token.kind === 'sound' ? token.options : token.cycle;
    if (!options?.length) return token.value;
    const at = options.indexOf(token.value);
    return options[(at + 1) % options.length];
  }
  const options = token.kind === 'bank' ? BANK_OPTIONS : BEAT_OPTIONS;
  const at = options.indexOf(token.token);
  return options[(at + 1) % options.length];
}

function renderTokenValue(token, value) {
  if (value === '~') return '~';
  if (token.kind === 'note') return replaceMidi(token.token, value);
  if (token.kind === 'rest') return token.numeric ? String(value) : midiToNote(value);
  return String(value);
}

/** Replace one editable token by index, keeping its style and rhythm suffix. */
export function setEditableToken(code, index, value) {
  const text = String(code ?? '');
  const token = editableTokens(text)[index];
  if (!token) return text;
  const replacement = renderTokenValue(token, value) + token.suffix;
  return text.slice(0, token.start) + replacement + text.slice(token.start + token.length);
}

/** Sample map a bank needs to make sound, or null for the FM-1 808 kit. */
export function bankSampleSpec(name) {
  return SAMPLE_BANKS.includes(name) ? DRUM_MACHINES_MAP : null;
}
