// M0 spike: Strudel patterns to the FM-1 over Web MIDI, with gyro preset switching.
import { MidiOutput } from '../midi.js';
import { TiltSource } from '../tilt.js';
import { init, loadSamples, midiStatus, play, setOutput, stop } from './engine.js';
import { PRESETS, codeFromInput } from './presets.js';
import {
  encodePresetFile,
  isUserPreset,
  makeUserPreset,
  readSavedPresets,
  writeSavedPresets,
} from './user-presets.js';
import '../fm1/samples-core.js';
import {
  connectLibrary,
  readBank,
  packBank,
  writeBank,
  downloadBank,
  soundUrls,
  wavFilename,
  normalizeWavUrl,
  describeWavFetchError,
} from '../fm1/bank.js';
import { encode, decodeWav } from '../fm1/encode.js';
import { transformPcm } from '../fm1/sample-transform.js';
import {
  addNote,
  addPattern,
  bankSampleSpec,
  bumpBpm,
  displayBankName,
  editableTokens,
  nextTokenValue,
  readBpm,
  setDensity,
  setEditableToken,
  setSoundOptions,
  addSoundOptions,
  shiftAllNotes,
  soundNames,
} from './quick-edit.js';

const $ = (id) => document.getElementById(id);
let savedPresets = [];
try {
  savedPresets = readSavedPresets(window.localStorage);
} catch (err) {
  console.warn('Could not load saved Strudel presets:', err);
}
const presets = [...PRESETS, ...savedPresets];
const midi = new MidiOutput();
const tilt = new TiltSource();
let index = 0;
let switching = false;
let connectionState = 'disconnected'; // disconnected | connecting | connected | error
let library = null;
let entries = null;
let bankDirty = false;
let bankWritten = false;
let tokenIndex = 0;
let originalValues = []; // value each editable token had when the pattern was loaded
let playT0 = null; // diagnostic: when the last Play/preset switch began
const TOKEN_LABELS = { note: 'Note', rest: 'Rest', beat: 'Beat', sound: 'Sound', bank: 'Bank' };

const refreshDensityValue = () => { $('strudel-density-value').textContent = $('strudel-density').value; };

const bankStatus = (text) => {
  const el = $('fm1-bank-status');
  el.textContent = text;
  el.classList.toggle('is-loading', /…$/.test(text));
  el.classList.toggle('is-error', /failed/i.test(text));
  el.classList.toggle('is-success', /^(Bank read|Backup downloaded|Found |Slot |Bank written)/.test(text));
};
const bankProgress = (value) => { $('fm1-progress').value = Math.round(value * 100); };

function renderSlots() {
  if (!entries) return;
  $('fm1-slots').textContent = entries.map((slot, i) =>
    `${i + 1}: ${slot.name || 'empty'} (${(slot.frames / 32000).toFixed(2)}s)`).join(' · ');
}

// One derived state drives every button's enabled/disabled state and its reason.
const BANK_PHASES = {
  disconnected: ['Disconnected', 'Connect MIDI with SysEx to begin.'],
  connected: ['Connected', 'SysEx MIDI connected. Read the bank before writing.'],
  loaded: ['Bank loaded', 'Pick a WAV and encode it into a slot.'],
  staged: ['Slots staged', 'Nothing on the FM-1 has changed yet — press Write to FM-1.'],
  written: ['Written', 'Bank written and read back. Retrigger the SAMPLER slot to hear it.'],
};
const BANK_BUTTON_LABELS = {
  'fm1-read-bank': 'Read bank',
  'fm1-backup': 'Back up',
  'fm1-write-bank': 'Write',
  'fm1-load-slot': 'Encode',
};

function bankPhase() {
  if (!midi.connected || !midi.access?.sysexEnabled) return 'disconnected';
  if (!entries) return 'connected';
  if (bankDirty) return 'staged';
  return bankWritten ? 'written' : 'loaded';
}

const wavInput = () => normalizeWavUrl($('fm1-wav-raw').value.trim() || $('fm1-wav-url').value || '');

const formatSpeed = (value) => String(Number(value.toFixed(2)));

function speedFactor() {
  const value = Number($('fm1-speed').value);
  return Number.isFinite(value) && value >= 0.25 && value <= 4 ? value : null;
}

function transformLabel() {
  const tags = [];
  if ($('fm1-reverse').checked) tags.push('reversed');
  const speed = speedFactor();
  if (speed !== null && speed !== 1) tags.push(`x${formatSpeed(speed)}`);
  return tags;
}

function renderTransformInfo() {
  const speed = speedFactor();
  const tags = [];
  if ($('fm1-reverse').checked) tags.push('reversed');
  tags.push(speed === null ? 'invalid speed' : `x${formatSpeed(speed)}`);
  const slot = Number($('fm1-slot').value);
  let free = '';
  if (entries) {
    try {
      const frames = globalThis.FM1Samples.availableFrames(entries, slot);
      free = ` · ${(frames / 32000).toFixed(2)}s free in slot ${slot + 1}`;
    } catch {
      // Slot selector may not be populated yet; the hint updates on change.
    }
  }
  $('fm1-transform-info').textContent = `${tags.join(' · ')}${free} — exact duration is checked when you encode.`;
}

function sampleNameFor(url) {
  return wavFilename(url).replace(/\.[^./]+$/, '').replace(/[^\x20-\x7e]/g, '_').slice(0, 15);
}

function autoFillSampleName() {
  const nameField = $('fm1-sample-name');
  if (nameField.value.trim()) return;
  const url = wavInput();
  if (!url) return;
  try {
    nameField.value = sampleNameFor(url);
  } catch {
    // Malformed filename: leave the Name field empty for the user to fill in.
  }
}

function renderBankUi() {
  const phase = bankPhase();
  const url = wavInput();
  const reasons = {
    'fm1-read-bank': phase === 'disconnected' ? 'Connect MIDI with SysEx first.' : '',
    'fm1-backup': !entries ? 'Read the bank first.' : '',
    'fm1-write-bank': phase === 'disconnected' ? 'Connect MIDI with SysEx first.' : !entries ? 'Read the bank first.' : '',
    'fm1-load-slot': !entries ? 'Read the bank first.' : !url ? 'Choose or paste a WAV URL first.' : '',
  };
  for (const [id, reason] of Object.entries(reasons)) {
    $(id).disabled = Boolean(reason);
    $(id).title = reason || '';
  }
  const [label, description] = BANK_PHASES[phase];
  $('fm1-bank-state').textContent = `State: ${label} — ${description}`;
  const disabled = Object.entries(reasons)
    .filter(([, reason]) => reason)
    .map(([id, reason]) => `${BANK_BUTTON_LABELS[id]}: ${reason}`);
  $('fm1-bank-why').textContent = disabled.length ? `Disabled — ${disabled.join(' · ')}` : '';
  renderTransformInfo();
}

const setError = (text) => {
  const el = $('strudel-error');
  el.textContent = text || '';
  el.classList.toggle('is-error', Boolean(text));
};
const setStatus = (text, state = '') => {
  const el = $('strudel-status');
  el.textContent = text;
  el.classList.toggle('is-loading', state === 'loading');
  el.classList.toggle('is-success', state === 'success');
  el.classList.toggle('is-error', state === 'error');
};
const editorState = (text, state = '') => {
  const el = $('strudel-editor-state');
  el.textContent = text;
  el.classList.toggle('is-loading', state === 'loading');
  el.classList.toggle('is-success', state === 'success');
  el.classList.toggle('is-error', state === 'error');
};

function showSavedDialog(label) {
  const dialog = $('strudel-saved-dialog');
  $('strudel-saved-name').textContent = label;
  if (!dialog.open) dialog.showModal();
}

function emptyMonitorItem() {
  const item = document.createElement('li');
  item.id = 'strudel-monitor-empty';
  item.className = 'monitor-empty';
  item.textContent = 'No MIDI messages yet — press Test note or Play.';
  return item;
}

function renderConnection() {
  const connected = Boolean(midi.connected);
  const pill = $('strudel-conn-pill');
  const labels = {
    connected: 'Connected',
    connecting: 'Connecting…',
    error: 'Error',
    disconnected: 'Not connected',
  };
  pill.textContent = labels[connectionState] || labels.disconnected;
  pill.classList.toggle('connected', connectionState === 'connected');
  pill.classList.toggle('connecting', connectionState === 'connecting');
  pill.classList.toggle('error', connectionState === 'error');
  const connect = $('strudel-connect');
  connect.textContent = connected ? 'Reconnect' : 'Connect MIDI';
  connect.disabled = connectionState === 'connecting';
  connect.classList.toggle('is-loading', connectionState === 'connecting');
  connect.classList.toggle('is-success', connected && connectionState === 'connected');
  connect.classList.toggle('is-error', connectionState === 'error');
  let next;
  if (connectionState === 'connecting') {
    next = 'Requesting MIDI access…';
  } else if (connectionState === 'error') {
    next = 'Connection failed — check the browser or port, then try again.';
  } else if (!midi.supported) {
    next = 'Web MIDI is unavailable here. On iPhone, use MIDIWeb Browser over HTTPS.';
  } else if (!midi.access) {
    next = 'Tap Connect MIDI to allow Web MIDI.';
  } else if (!midi.outputs().length) {
    next = 'No ports found. Start MidiWrench and connect it to the FM-1 BLE.';
  } else if (!connected) {
    next = 'Choose an output above, then tap Connect MIDI.';
  } else {
    next = 'Ready — pick a preset and press Play.';
  }
  $('strudel-connection-next').textContent = next;
  $('strudel-midi-state').textContent = `Web MIDI: ${midiStatus()}`;
}

function setPlaying(playing) {
  const button = $('strudel-play');
  button.classList.toggle('playing', playing);
  if (playing) button.classList.remove('is-error');
  button.textContent = playing ? 'PLAYING' : 'PLAY';
  document.body.classList.toggle('is-playing', playing);
}

function refreshQuickEditLabels() {
  $('strudel-bpm').textContent = `${readBpm($('strudel-code').value)} BPM`;
}

function syncTokenSelection() {
  const count = editableTokens($('strudel-code').value).length;
  tokenIndex = Math.min(tokenIndex, Math.max(0, count - 1));
}

async function ensureBankSamples(value) {
  const spec = bankSampleSpec(value);
  if (!spec) return;
  $('strudel-samples-state').textContent = 'Loading drum machine banks…';
  await loadSamples(spec);
  $('strudel-samples-state').textContent = 'Loaded drum machine banks';
}

function renderTokenPicker() {
  syncTokenSelection();
  renderCodeHighlight();
  const tokens = editableTokens($('strudel-code').value);
  const token = tokens[tokenIndex];
  const label = token ? TOKEN_LABELS[token.kind] : null;
  $('strudel-select-note').textContent = label ? `Select ${label}` : 'Select';
  $('strudel-restore-note').textContent = label ? `Restore ${label}` : 'Restore';
}

// The textarea cannot style part of its text, so a mirrored layer behind it
// paints the selected token while the real, editable textarea stays on top.
function renderCodeHighlight() {
  const code = $('strudel-code').value;
  const layer = $('strudel-code-highlight');
  const tokens = editableTokens(code);
  const target = tokens[Math.min(tokenIndex, tokens.length - 1)];
  if (!target) {
    layer.textContent = code;
    return;
  }
  const mark = document.createElement('mark');
  if (target.kind !== 'note') mark.className = target.kind;
  mark.textContent = code.slice(target.start, target.start + target.length);
  layer.replaceChildren(
    document.createTextNode(code.slice(0, target.start)),
    mark,
    document.createTextNode(code.slice(target.start + target.length)),
  );
}

async function playEditedPattern(next, { beforePlay, message } = {}) {
  setPlaying(true);
  $('strudel-current').textContent = message || 'Playing: edited pattern';
  try {
    if (beforePlay) await beforePlay(next);
    await play(next);
  } catch (err) {
    setPlaying(false);
    $('strudel-current').textContent = 'Edit failed — press Stop.';
    editorState(err.message, 'error');
    setError(err.message);
  }
}

async function quickEdit(transform, { playAfter = true, beforePlay, message } = {}) {
  const code = $('strudel-code').value;
  const next = transform(code);
  if (next === code) return;
  $('strudel-code').value = next;
  refreshQuickEditLabels();
  syncTokenSelection();
  renderTokenPicker();
  editorState('Applied edit.', 'success');
  $('strudel-presets').classList.add('is-dirty');
  setError('');
  if (!playAfter) {
    $('strudel-current').textContent = message || 'Pattern changed — press Play or Apply to hear it.';
    return;
  }
  await playEditedPattern(next, { beforePlay, message });
}

function logMonitor(text) {
  const list = $('strudel-monitor');
  $('strudel-monitor-empty')?.remove();
  const item = document.createElement('li');
  const elapsed = playT0 === null ? '' : `+${Math.round(performance.now() - playT0)}ms `;
  item.textContent = elapsed + text;
  list.prepend(item);
  while (list.children.length > 1000) list.lastElementChild.remove();
}

function logBytes(data) {
  logMonitor(Array.from(data).map((b) => b.toString(16).padStart(2, '0')).join(' '));
}

// Both our direct path and Strudel's WebMidi use the same native MIDIOutput.
function watchOutputs() {
  if (!midi.access) return;
  for (const output of midi.access.outputs.values()) {
    if (output.__fm1Watched) continue;
    const send = output.send.bind(output);
    output.send = (data, ...rest) => {
      if ((data[0] & 0xf0) !== 0xf0) logBytes(data); // don't spam the monitor with SysEx
      return send(data, ...rest);
    };
    output.__fm1Watched = true;
  }
}

function renderOutputs() {
  const select = $('strudel-outputs');
  const chosen = select.value || midi.output?.id || '';
  select.replaceChildren();
  const empty = document.createElement('option');
  empty.value = '';
  empty.textContent = midi.supported ? 'Choose output' : 'Web MIDI unavailable';
  select.append(empty);
  for (const output of midi.outputs()) {
    const option = document.createElement('option');
    option.value = output.id;
    option.textContent = output.name || 'MIDI output';
    select.append(option);
  }
  if (chosen && midi.outputs().some((o) => o.id === chosen)) select.value = chosen;
}

// The BLE route appears as an ordinary Web MIDI output in MIDIWeb Browser
// when MidiWrench is connected. Prefer it over the USB port when both exist.
function preferredOutputId(outputs) {
  const ble = outputs.find((o) => /ble/i.test(o.name || ''));
  const fm1 = outputs.find((o) => /fm-?1|felucca/i.test(o.name || ''));
  return (ble || fm1 || outputs[0])?.id;
}

function applyOutput() {
  setOutput({ port: midi.output?.name || '', channel: Number($('strudel-channel').value) || 1 });
}

function persistPresets() {
  try {
    writeSavedPresets(window.localStorage, presets.filter(isUserPreset));
    $('strudel-current').textContent = 'Saved in this browser.';
    return true;
  } catch (err) {
    setError(`Could not save presets: ${err.message}`);
    return false;
  }
}

function renderPresets() {
  const box = $('strudel-presets');
  box.replaceChildren();
  presets.forEach((preset, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = preset.label;
    button.className = [i === index ? 'active' : '', isUserPreset(preset) ? 'user' : '']
      .filter(Boolean).join(' ');
    button.title = isUserPreset(preset) ? 'Your saved preset' : 'Built-in preset';
    button.addEventListener('click', () => switchTo(i));
    box.append(button);
  });
}

function showPreset(preset) {
  $('strudel-code').value = preset.code;
  setSoundOptions(soundNames(preset.code));
  $('strudel-preset-name').value = isUserPreset(preset)
    ? preset.label
    : `${preset.label} (copy)`;
  $('strudel-delete').disabled = !isUserPreset(preset);
  renderPresets();
  $('strudel-presets').classList.remove('is-dirty');
  refreshQuickEditLabels();
  originalValues = editableTokens(preset.code).map((token) => token.value);
  syncTokenSelection();
  renderTokenPicker();
  $('strudel-density').value = '50';
  refreshDensityValue();
  $('strudel-current').textContent = `Ready: ${preset.label} — press Play.`;
}

function loadPreset(next) {
  const wrapped = ((next % presets.length) + presets.length) % presets.length;
  index = wrapped;
  const preset = presets[wrapped];
  showPreset(preset);
  return preset;
}

// Play evaluates whatever is in the editor, so Stop -> Play and Apply -> Play
// keep unsaved edits. Only choosing a preset (or tilt) loads fresh preset code.
async function playPattern({ code = $('strudel-code').value, label = 'edited pattern', sampleSpec = null } = {}) {
  if (switching) return false;
  switching = true;
  const playButton = $('strudel-play');
  playButton.classList.remove('is-error');
  playButton.classList.add('is-loading');
  try {
    playT0 = performance.now();
    logMonitor(`PLAY ${label}`);
    setError('');
    if (sampleSpec) {
      const maps = Array.isArray(sampleSpec) ? sampleSpec.join(' + ') : sampleSpec;
      const samplesState = $('strudel-samples-state');
      samplesState.textContent = `Loading ${maps}…`;
      samplesState.classList.add('is-loading');
      await loadSamples(sampleSpec);
      samplesState.classList.remove('is-loading');
      samplesState.classList.add('is-success');
      samplesState.textContent = `Loaded ${maps}`;
    }
    await play(code);
    logMonitor('evaluated');
    setPlaying(true);
    $('strudel-midi-state').textContent = `Web MIDI: ${midiStatus()}`;
    $('strudel-current').textContent = `Playing: ${label}`;
    return true;
  } catch (err) {
    playButton.classList.add('is-error');
    $('strudel-samples-state').classList.remove('is-loading');
    setError(err.message);
    throw err;
  } finally {
    playButton.classList.remove('is-loading');
    switching = false;
  }
}

async function switchTo(next) {
  const preset = loadPreset(next);
  try {
    await playPattern({ code: preset.code, label: preset.label, sampleSpec: preset.requiresSamples });
  } catch {
    // playPattern already reported the error on screen.
  }
}

midi.onChange = () => {
  if (connectionState === 'connected' && !midi.connected) connectionState = 'disconnected';
  if (connectionState === 'error' && midi.connected) connectionState = 'connected';
  renderOutputs();
  applyOutput();
  watchOutputs();
  $('strudel-test-note').disabled = !midi.connected;
  $('strudel-test-all').disabled = !midi.connected;
  renderBankUi();
  renderConnection();
  if (connectionState !== 'error' && connectionState !== 'connecting') {
    setStatus(midi.connected
      ? `Connected to ${midi.output.name || 'FM-1'}`
      : midi.access ? 'MIDI access granted; choose an output.' : 'Not connected.');
  }
};

$('strudel-connect').addEventListener('click', async () => {
  connectionState = 'connecting';
  renderConnection();
  setStatus('Requesting MIDI access…', 'loading');
  try {
    const outputs = await midi.connect({ sysex: true });
    watchOutputs();
    renderOutputs();
    if (!midi.connected && outputs.length) midi.select(preferredOutputId(outputs));
    applyOutput();
    connectionState = midi.connected ? 'connected' : 'disconnected';
    renderConnection();
    setStatus(midi.connected
      ? `Connected to ${midi.output.name || 'FM-1'}`
      : 'MIDI access granted; choose an output.', midi.connected ? 'success' : '');
  } catch (err) {
    connectionState = 'error';
    renderConnection();
    setStatus(err.message, 'error');
  }
});
$('strudel-outputs').addEventListener('change', (event) => {
  midi.select(event.target.value);
  applyOutput();
});
$('strudel-channel').addEventListener('change', applyOutput);

$('strudel-test-note').addEventListener('click', () => {
  const ch = Number($('strudel-channel').value) || 1;
  midi.noteOn(ch, 60, 100);
  setTimeout(() => midi.noteOff(ch, 60), 400);
});

$('strudel-test-all').addEventListener('click', () => {
  for (let ch = 1; ch <= 16; ch += 1) {
    setTimeout(() => {
      midi.noteOn(ch, 60, 100);
      setTimeout(() => midi.noteOff(ch, 60), 250);
    }, (ch - 1) * 400);
  }
});

$('strudel-play').addEventListener('click', () => {
  playPattern({ sampleSpec: presets[index].requiresSamples }).catch(() => {});
});
$('strudel-stop').addEventListener('click', () => {
  stop();
  setPlaying(false);
  $('strudel-current').textContent = 'Stopped.';
});
$('strudel-copy-monitor').addEventListener('click', async () => {
  const text = Array.from($('strudel-monitor').children)
    .filter((item) => !item.classList.contains('monitor-empty'))
    .reverse()
    .map((item) => item.textContent)
    .join('\n');
  try {
    await navigator.clipboard.writeText(text);
    setStatus('Monitor copied to clipboard.');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    setStatus(copied ? 'Monitor copied to clipboard.' : 'Copy failed; select the monitor text manually.');
  }
});
$('strudel-prev').addEventListener('click', () => switchTo(index - 1));
$('strudel-next').addEventListener('click', () => switchTo(index + 1));

// Hold-to-repeat: a tap still runs `step` once as before; after HOLD_DELAY_MS the
// step repeats, accelerating down to HOLD_MIN_INTERVAL_MS until release. `onHoldEnd`
// runs once on release so a held edit can replay the final pattern in one go.
const HOLD_DELAY_MS = 500;
const HOLD_FIRST_INTERVAL_MS = 150;
const HOLD_MIN_INTERVAL_MS = 40;
const HOLD_ACCELERATION = 0.85;
let activeHold = null;

function bindHoldRepeat(button, step, onHoldEnd) {
  let timer = null;
  let interval = HOLD_FIRST_INTERVAL_MS;
  let repeated = false;
  let suppressClick = false;
  let codeAtStart = '';

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (repeated) suppressClick = true; // swallow the click that follows a hold
    if (activeHold === cancel) activeHold = null;
  };

  const repeat = () => {
    repeated = true;
    step(true);
    interval = Math.max(HOLD_MIN_INTERVAL_MS, interval * HOLD_ACCELERATION);
    timer = setTimeout(repeat, interval);
  };

  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    activeHold?.();
    cancel();
    interval = HOLD_FIRST_INTERVAL_MS;
    repeated = false;
    suppressClick = false;
    codeAtStart = $('strudel-code').value;
    button.setPointerCapture?.(event.pointerId);
    timer = setTimeout(repeat, HOLD_DELAY_MS);
    activeHold = cancel;
  });

  const release = () => {
    if (timer === null) return;
    const didRepeat = repeated;
    const changed = $('strudel-code').value !== codeAtStart;
    cancel();
    if (didRepeat && changed && onHoldEnd) onHoldEnd();
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', (event) => event.preventDefault());

  button.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    step(false);
  });
}

const bumpTempo = (direction, repeating) => quickEdit((code) => bumpBpm(code, direction), {
  playAfter: !repeating,
});
const replayTempo = () => playEditedPattern($('strudel-code').value, { message: 'Playing: edited tempo' });

bindHoldRepeat($('strudel-bpm-down'), (repeating) => bumpTempo(-1, repeating), replayTempo);
bindHoldRepeat($('strudel-bpm-up'), (repeating) => bumpTempo(1, repeating), replayTempo);
function moveHighlight(direction) {
  const tokens = editableTokens($('strudel-code').value);
  if (!tokens.length) return;
  tokenIndex = (tokenIndex + direction + tokens.length) % tokens.length;
  renderTokenPicker();
}

bindHoldRepeat($('strudel-note-prev'), () => moveHighlight(-1));
bindHoldRepeat($('strudel-note-next'), () => moveHighlight(1));

// One smart button: its label and cycle follow the highlighted token's kind.
function selectedChangeMessage(kind, value) {
  const detail = kind === 'bank' ? ` to ${displayBankName(value)}`
    : kind === 'sound' ? ` to ${value}` : '';
  return `Playing: ${TOKEN_LABELS[kind]} changed${detail}`;
}

const cycleSelected = (repeating) => {
  const tokens = editableTokens($('strudel-code').value);
  if (!tokens.length) return;
  const index = Math.min(tokenIndex, tokens.length - 1);
  const token = tokens[index];
  const next = nextTokenValue(token);
  quickEdit((code) => setEditableToken(code, index, next), {
    playAfter: !repeating,
    // Bank samples are only needed to play, so hold steps skip the load.
    beforePlay: repeating ? undefined : () => ensureBankSamples(next),
    message: selectedChangeMessage(token.kind, next),
  });
};

const replaySelected = () => {
  const code = $('strudel-code').value;
  const tokens = editableTokens(code);
  const index = Math.min(tokenIndex, tokens.length - 1);
  const token = tokens[index];
  playEditedPattern(code, {
    beforePlay: () => ensureBankSamples(token.value),
    message: selectedChangeMessage(token.kind, token.value),
  });
};

bindHoldRepeat($('strudel-select-note'), cycleSelected, replaySelected);

$('strudel-restore-note').addEventListener('click', async () => {
  const tokens = editableTokens($('strudel-code').value);
  const index = Math.min(tokenIndex, tokens.length - 1);
  const token = tokens[index];
  const original = originalValues[index];
  if (!token || original === undefined || token.value === original) return;
  const detail = token.kind === 'bank' ? ` to ${displayBankName(original)}` : '';
  const message = `Playing: ${TOKEN_LABELS[token.kind]} restored${detail}`;

  await quickEdit((code) => setEditableToken(code, index, original), {
    beforePlay: () => ensureBankSamples(original),
    message,
  });
});

$('strudel-code').addEventListener('input', () => {
  // A hand edit becomes the new baseline that Restore returns to.
  addSoundOptions(soundNames($('strudel-code').value));
  originalValues = editableTokens($('strudel-code').value).map((token) => token.value);
  syncTokenSelection();
  renderTokenPicker();
  refreshQuickEditLabels();
});
$('strudel-code').addEventListener('scroll', () => {
  $('strudel-code-highlight').scrollTop = $('strudel-code').scrollTop;
});
window.addEventListener('resize', renderCodeHighlight);
$('strudel-code').addEventListener('input', () => $('strudel-presets').classList.add('is-dirty'));
$('strudel-oct-down').addEventListener('click', () => quickEdit((code) => shiftAllNotes(code, -12)));
$('strudel-oct-up').addEventListener('click', () => quickEdit((code) => shiftAllNotes(code, 12)));
$('strudel-density').addEventListener('change', (event) => {
  refreshDensityValue();
  quickEdit((code) => setDensity(code, Number(event.target.value)));
});
$('strudel-add-note').addEventListener('click', () => quickEdit(addNote));
$('strudel-add-pattern').addEventListener('click', () => quickEdit(addPattern));

$('strudel-edit-toggle').addEventListener('click', () => {
  const code = $('strudel-code');
  const expanded = code.classList.toggle('expanded');
  $('strudel-edit-toggle').textContent = expanded ? 'Done editing' : 'Edit code';
  renderCodeHighlight();
});
$('strudel-import-toggle').addEventListener('click', () => {
  const box = $('strudel-import-box');
  box.hidden = !box.hidden;
  $('strudel-import-toggle').textContent = box.hidden ? 'Import' : 'Close import';
});
$('strudel-clear-monitor').addEventListener('click', () => {
  $('strudel-monitor').replaceChildren(emptyMonitorItem());
});

$('strudel-import').addEventListener('click', () => {
  try {
    const code = codeFromInput($('strudel-share').value);
    const count = presets.filter(isUserPreset).length + 1;
    presets.push(makeUserPreset(`Imported ${count}`, code));
    persistPresets();
    $('strudel-import-box').hidden = true;
    $('strudel-import-toggle').textContent = 'Import';
    switchTo(presets.length - 1);
  } catch (err) {
    setError(err.message);
  }
});

$('strudel-apply').addEventListener('click', async () => {
  const code = $('strudel-code').value;
  if (!code.trim()) {
    setError('There is no code to apply.');
    editorState('There is no code to apply.', 'error');
    return;
  }
  setError('');
  try {
    await playPattern({ code, sampleSpec: presets[index].requiresSamples });
    refreshQuickEditLabels();
    editorState('Applied. Save preset to keep it.', 'success');
  } catch (err) {
    editorState(err.message, 'error');
    setError(err.message);
  }
});

$('strudel-save').addEventListener('click', () => {
  try {
    const code = $('strudel-code').value.trim();
    const label = $('strudel-preset-name').value.trim();
    const current = presets[index];
    if (isUserPreset(current)) {
      current.code = code;
      if (label) current.label = label;
    } else {
      presets.push(makeUserPreset(label || `${current.label} (copy)`, code));
      index = presets.length - 1;
    }
    showPreset(presets[index]);
    if (!persistPresets()) return;
    $('strudel-current').textContent = `Saved "${presets[index].label}".`;
    showSavedDialog(presets[index].label);
  } catch (err) {
    setError(err.message);
  }
});

$('strudel-saved-done').addEventListener('click', () => {
  $('strudel-saved-dialog').close();
});
$('strudel-saved-open-play').addEventListener('click', () => {
  $('strudel-saved-dialog').close();
  showTab('play');
});

$('strudel-delete').addEventListener('click', () => {
  const current = presets[index];
  if (!isUserPreset(current)) return;
  presets.splice(index, 1);
  persistPresets();
  index = Math.max(0, Math.min(index, presets.length - 1));
  if (presets.length) {
    showPreset(presets[index]);
    $('strudel-current').textContent = `Loaded: ${presets[index].label}`;
  } else {
    $('strudel-code').value = '';
    $('strudel-preset-name').value = '';
    $('strudel-delete').disabled = true;
    $('strudel-current').textContent = 'No pattern loaded.';
    renderPresets();
  }
  $('strudel-current').textContent = 'Preset deleted.';
});

$('strudel-download').addEventListener('click', () => {
  try {
    const blob = new Blob([encodePresetFile(presets.filter(isUserPreset))], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fm1-strudel-presets.json';
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    $('strudel-current').textContent = 'Downloaded preset backup.';
  } catch (err) {
    setError(err.message);
  }
});

async function loadSampleSpec(spec) {
  const text = String(spec || '').trim();
  if (!text) return;
  try {
    $('strudel-samples-state').textContent = `Loading ${text}…`;
    await loadSamples(text);
    $('strudel-samples-state').textContent = `Loaded ${text}`;
  } catch (err) {
    $('strudel-samples-state').textContent = `Failed: ${err.message}`;
    setError(`Sample load failed: ${err.message}`);
  }
}
$('strudel-sample-load').addEventListener('click', () => loadSampleSpec($('strudel-sample-spec').value));
$('strudel-sample-dirt').addEventListener('click', () => loadSampleSpec('github:tidalcycles/Dirt-Samples'));
$('strudel-sample-vcsl').addEventListener('click', () => loadSampleSpec('github:sgossner/VCSL'));

// --- FM-1 sampler bank over BLE Web MIDI + SysEx ---------------------------
for (let slot = 0; slot < 8; slot += 1) {
  const option = document.createElement('option');
  option.value = String(slot);
  option.textContent = `Slot ${slot + 1}`;
  $('fm1-slot').append(option);
}
for (const id of ['fm1-reverse', 'fm1-speed', 'fm1-slot']) {
  $(id).addEventListener('change', renderTransformInfo);
}

$('fm1-read-bank').addEventListener('click', async () => {
  try {
    bankStatus('Reading device sample bank…');
    library = await connectLibrary(midi.access);
    entries = await readBank(library, bankProgress);
    bankDirty = false;
    bankWritten = false;
    renderSlots();
    renderBankUi();
    bankStatus(`Bank read. ${entries.filter((s) => s.frames).length}/8 slots in use. Back it up before editing.`);
  } catch (err) {
    bankStatus(`Read failed: ${err.message}`);
  }
});

$('fm1-backup').addEventListener('click', () => {
  if (!entries) return;
  downloadBank(entries);
  bankStatus('Backup downloaded (.fm1s). Keep it to restore the original bank.');
});

$('fm1-find-wav').addEventListener('click', async () => {
  try {
    bankStatus('Looking up WAV URLs…');
    const urls = await soundUrls($('fm1-map-url').value.trim(), $('fm1-sound-name').value.trim());
    const select = $('fm1-wav-url');
    select.replaceChildren();
    urls.forEach((url) => {
      const option = document.createElement('option');
      option.value = url;
      option.textContent = wavFilename(url);
      select.append(option);
    });
    $('fm1-wav-raw').value = urls[0] || '';
    autoFillSampleName();
    renderBankUi();
    bankStatus(`Found ${urls.length} WAV file(s) for that sound.`);
  } catch (err) {
    bankStatus(`Lookup failed: ${err.message}`);
  }
});

$('fm1-load-slot').addEventListener('click', async () => {
  const url = wavInput();
  if (!entries || !url) return bankStatus('Read the bank and pick a WAV URL first.');
  try {
    const slot = Number($('fm1-slot').value);
    const speed = speedFactor();
    if (speed === null) throw Error('Speed must be a number between 0.25 and 4');
    bankStatus('Downloading and decoding WAV…');
    let buffer;
    try {
      const res = await fetch(url);
      if (!res.ok) throw Error(`WAV fetch failed (${res.status})`);
      buffer = await res.arrayBuffer();
    } catch (err) {
      throw Error(describeWavFetchError(err, url));
    }
    const decoded = await decodeWav(
      buffer, Number($('fm1-start').value) || 0, Number($('fm1-end').value) || null,
    );
    const { pcm, frames, duration } = transformPcm(decoded.pcm, {
      reverse: $('fm1-reverse').checked,
      speed,
    });
    const tags = transformLabel();
    const available = globalThis.FM1Samples.availableFrames(entries, slot);
    if (frames > available) {
      const detail = tags.length ? ` with ${tags.join(', ')}` : '';
      throw Error(`Too long: ${duration.toFixed(2)}s${detail}, only ${(available / 32000).toFixed(2)}s free — shorten the trim or raise Speed`);
    }
    bankStatus('Encoding to SEA5…');
    const data = await encode(pcm);
    const name = ($('fm1-sample-name').value || 'SAMPLE').replace(/[^\x20-\x7e]/g, '_').slice(0, 15);
    entries[slot] = { name, frames, data };
    bankDirty = true;
    bankWritten = false;
    renderSlots();
    renderBankUi();
    const label = tags.length ? ` (${tags.join(', ')})` : '';
    bankStatus(`Slot ${slot + 1} ready${label} (${duration.toFixed(2)}s). Nothing on the FM-1 has changed yet — press Write to FM-1.`);
  } catch (err) {
    bankStatus(`Load failed: ${err.message}`);
  }
});

$('fm1-write-bank').addEventListener('click', async () => {
  if (!entries || !library) return;
  if (!confirm('Write the whole 8-slot bank to the FM-1? All slots are replaced and playback pauses.')) return;
  try {
    bankStatus('Writing bank to FM-1…');
    const bank = packBank(entries);
    await writeBank(library, bank, bankProgress);
    bankDirty = false;
    bankWritten = true;
    renderBankUi();
    bankStatus('Bank written and read back identically. Retrigger the SAMPLER slot to hear it.');
  } catch (err) {
    bankStatus(`Write failed: ${err.message}. Re-write a full backup to recover.`);
  }
});

for (const id of ['fm1-wav-raw', 'fm1-wav-url']) {
  const update = () => { autoFillSampleName(); renderBankUi(); };
  $(id).addEventListener('input', update);
  $(id).addEventListener('change', update);
}

tilt.onState = (text) => { $('strudel-tilt-state').textContent = `Tilt: ${text}`; };
tilt.onEvent = ({ type }) => {
  const trigger = $('strudel-trigger').value;
  if (trigger === 'both' || trigger === type) switchTo(index + 1);
};

$('strudel-tilt-enable').addEventListener('click', async () => {
  try {
    await tilt.enable();
    tilt.setThresholds({ enabled: true, degrees: Number($('strudel-threshold').value) || 30 });
    tilt.setShake({ enabled: true, threshold: 1.6 });
    $('strudel-tilt-enable').disabled = true;
    $('strudel-tilt-calibrate').disabled = false;
    $('strudel-tilt-disable').disabled = false;
  } catch (err) {
    $('strudel-tilt-state').textContent = err.message;
  }
});
$('strudel-tilt-calibrate').addEventListener('click', () => {
  $('strudel-tilt-state').textContent = tilt.calibrate()
    ? 'Tilt: calibrated at current orientation.'
    : 'Tilt: waiting for orientation data.';
});
$('strudel-tilt-disable').addEventListener('click', () => {
  tilt.disable();
  $('strudel-tilt-enable').disabled = false;
  $('strudel-tilt-calibrate').disabled = true;
  $('strudel-tilt-disable').disabled = true;
});

function cleanup() {
  activeHold?.();
  stop();
  midi.panic(1, 16);
  tilt.disable();
  library?.disconnect().catch(() => {});
}
window.addEventListener('pagehide', cleanup);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cleanup();
});

// --- Tab navigation ---------------------------------------------------------
const tabButtons = [...document.querySelectorAll('#strudel-tabs .tab')];
function showTab(name) {
  if (name !== 'edit') activeHold?.();
  for (const button of tabButtons) {
    const active = button.dataset.tab === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
    $(`panel-${button.dataset.tab}`).hidden = !active;
  }
}
for (const button of tabButtons) {
  button.addEventListener('click', () => showTab(button.dataset.tab));
}
$('strudel-tabs').addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  const at = tabButtons.indexOf(document.activeElement);
  if (at < 0) return;
  event.preventDefault();
  const next = (at + (event.key === 'ArrowRight' ? 1 : -1) + tabButtons.length) % tabButtons.length;
  tabButtons[next].focus();
  showTab(tabButtons[next].dataset.tab);
});
showTab('connect');

showPreset(presets[index]);
renderOutputs();
renderBankUi();
renderConnection();
init({
  port: midi.output?.name || '',
  channel: Number($('strudel-channel').value) || 1,
  onEvalError: (err) => setError(`Pattern error: ${err.message}`),
  onDiagnostic: (info) => logMonitor(info.phase
    ? `diag ${info.phase}${info.waitMs != null ? ` wait=${info.waitMs}ms` : ''}`
    : `diag lead=${info.leadMs}ms ctx=${info.ctxState} midi=${info.webmidi} contexts=${info.contexts}`),
}).catch((err) => setError(`Strudel failed to load: ${err.message}`));
