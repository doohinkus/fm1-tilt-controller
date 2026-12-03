// Pure transforms behind the phone-friendly Quick edits controls. They only
// touch the first note("...") / n("...") pattern, leaving setcps, effects,
// channels and any other lines alone so the rest of the Strudel code survives.

const PATTERN_RE = /\b(?:note|n)\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*\)/;
const TOKEN_RE = /([a-gA-G][#bB]?-?\d+|\d+)((?:\*[\d./]+|\/[\d.]+|[!?][\d.]*)*)/g;
const CPS_RE = /\bsetcps\(\s*([0-9]*\.?[0-9]+)\s*\)/;
const SEMITONES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const NAMES = ['c', 'cs', 'd', 'ds', 'e', 'f', 'fs', 'g', 'gs', 'a', 'as', 'b'];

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

/** Move setcps(...) by +/- BPM, snapping to 5, clamped to 40-240. */
export function bumpBpm(code, delta) {
  const text = String(code ?? '');
  const bpm = clamp(Math.round((readBpm(text) + delta) / 5) * 5, 40, 240);
  const cps = Math.round((bpm / 120) * 100) / 100;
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
