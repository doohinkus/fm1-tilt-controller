import { TILT_TARGETS, TRACKS, clamp7, targetById, trackById } from './cc-map.js';
import { MidiOutput, describeMessage } from './midi.js';
import { TiltSource } from './tilt.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'fm1-tilt-controller/v1';
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const PAD_HINT = 'Drag the pad to send CCs. Values are per selected track/channel.';

const defaultState = {
  track: 1,
  octave: 0,
  preset: 0,
  x: { target: 'pan', neutral: 64, range: 45, invert: false },
  y: { target: 'expression', neutral: 127, range: 45, invert: true },
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      ...defaultState,
      ...saved,
      x: { ...defaultState.x, ...(saved.x || {}) },
      y: { ...defaultState.y, ...(saved.y || {}) },
    };
  } catch {
    return structuredClone(defaultState);
  }
}

const state = loadState();
const saveState = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
const channel = () => trackById(state.track).channel;

const midi = new MidiOutput();
const tilt = new TiltSource();

function log(message) {
  const line = describeMessage(message);
  if (!line) return;
  const list = $('monitor');
  const item = document.createElement('li');
  item.textContent = line;
  list.prepend(item);
  while (list.children.length > 12) list.lastElementChild.remove();
}

let ccCount = 0;
midi.onMessage = (message) => {
  log(message);
  if ((message[0] & 0xf0) === 0xb0) ccCount += 1;
};
midi.onChange = () => {
  if (!midi.connected) releaseAllKeys();
  renderConnection();
};

function renderConnection() {
  const select = $('outputs');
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
  $('midi-support').textContent = midi.supported
    ? 'Web MIDI detected. On iOS this requires MIDIWeb Browser.'
    : 'No Web MIDI. Use Chrome/Edge on desktop, or MIDIWeb Browser on iOS.';
  $('status').textContent = midi.connected
    ? `Connected to ${midi.output.name || 'FM-1'} · channel ${channel()}`
    : midi.access ? 'MIDI access granted; select an output.' : 'Not connected.';
}

function populateSelects() {
  const trackSelect = $('track');
  for (const track of TRACKS) {
    const option = document.createElement('option');
    option.value = String(track.id);
    option.textContent = track.label;
    trackSelect.append(option);
  }
  trackSelect.value = String(state.track);
  $('octave').value = String(state.octave);

  for (const [axis, elementId] of [['x', 'x-target'], ['y', 'y-target']]) {
    const select = $(elementId);
    for (const target of TILT_TARGETS) {
      const option = document.createElement('option');
      option.value = target.id;
      option.textContent = target.label;
      select.append(option);
    }
    select.value = state[axis].target;
  }
  syncAxisInputs();
}

function syncAxisInputs() {
  for (const axis of ['x', 'y']) {
    $(`${axis}-neutral`).value = String(state[axis].neutral);
    $(`${axis}-range`).value = String(state[axis].range);
    $(`${axis}-invert`).checked = Boolean(state[axis].invert);
    const target = targetById(state[axis].target);
    $(`${axis}-cc`).textContent = String(target.cc);
  }
}

function applyTiltConfig() {
  for (const axis of ['x', 'y']) {
    const target = targetById(state[axis].target);
    tilt.setAxis(axis, {
      target: target.id,
      neutral: state[axis].neutral,
      range: state[axis].range,
      invert: state[axis].invert,
      unipolar: target.unipolar,
      deadZone: 3,
    });
  }
}

function buildKeyboard() {
  const keyboard = $('keyboard');
  const whiteSemitones = [0, 2, 4, 5, 7, 9, 11, 12];
  const blackSemitones = [1, 3, 6, 8, 10];
  const whitePositions = [0, 1, 2, 3, 4, 5, 6, 7];

  for (const semitone of whiteSemitones) {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'key white';
    key.dataset.semitone = String(semitone);
    key.textContent = NOTE_NAMES[semitone % 12];
    keyboard.append(key);
  }
  blackSemitones.forEach((semitone, index) => {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'key black';
    key.dataset.semitone = String(semitone);
    key.style.left = `${((index + 1) / 8) * 100}%`;
    key.textContent = '·';
    keyboard.append(key);
  });

  keyboard.addEventListener('pointerdown', (event) => {
    const key = event.target.closest('.key');
    if (!key) return;
    event.preventDefault();
    key.setPointerCapture(event.pointerId);
    const note = 60 + state.octave * 12 + Number(key.dataset.semitone);
    const noteChannel = channel();
    midi.noteOn(noteChannel, note);
    key.dataset.note = String(note);
    key.dataset.channel = String(noteChannel);
    key.classList.add('pressed');
  });
  const release = (event) => {
    const key = event.target.closest?.('.key');
    if (!key || !key.dataset.note) return;
    midi.noteOff(Number(key.dataset.channel) || channel(), Number(key.dataset.note));
    delete key.dataset.note;
    delete key.dataset.channel;
    key.classList.remove('pressed');
  };
  keyboard.addEventListener('pointerup', release);
  keyboard.addEventListener('pointercancel', release);
  keyboard.addEventListener('lostpointercapture', release);
}

function releaseAllKeys() {
  for (const key of $('keyboard').querySelectorAll('.key.pressed')) {
    delete key.dataset.note;
    delete key.dataset.channel;
    key.classList.remove('pressed');
  }
}

function cleanupMidi() {
  midi.panic(channel(), channel()); // note-offs on original channels + CC123/120/121
  if (tilt.enabled) {
    for (const axis of ['x', 'y']) {
      midi.cc(channel(), targetById(state[axis].target).cc, clamp7(state[axis].neutral));
    }
  }
  releaseAllKeys();
}

let padPointer = null;
let padSentAt = 0;

function padToCC(event) {
  const pad = $('xy');
  const rect = pad.getBoundingClientRect();
  const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  return { x: clamp7(nx * 127), y: clamp7((1 - ny) * 127), nx, ny };
}

function sendPad(event, force = false) {
  const now = performance.now();
  if (!force && now - padSentAt < 25) return;
  padSentAt = now;
  const { x, y, nx, ny } = padToCC(event);
  const xTarget = targetById(state.x.target);
  const yTarget = targetById(state.y.target);
  midi.cc(channel(), xTarget.cc, x);
  midi.cc(channel(), yTarget.cc, y);
  $('xy-x').textContent = String(x);
  $('xy-y').textContent = String(y);
  $('xy-dot').style.left = `${nx * 100}%`;
  $('xy-dot').style.top = `${ny * 100}%`;
}

function wireEvents() {
  const midiweb = window.midiweb;
  const btSetup = $('bt-setup');
  const canOpenBluetoothSetup = Boolean(
    midiweb?.bluetoothMIDIAvailable && typeof midiweb.openBluetoothMIDI === 'function'
  );
  btSetup.disabled = !canOpenBluetoothSetup;
  btSetup.title = canOpenBluetoothSetup ? '' : 'Requires MIDIWeb Browser 2.0.7+ on iPhone/iPad';
  btSetup.addEventListener('click', () => {
    // Must be called synchronously from the tap; MIDIWeb presents its dialog.
    if (!midiweb?.openBluetoothMIDI?.()) {
      $('status').textContent = 'Bluetooth MIDI setup needs MIDIWeb Browser 2.0.7+ on iPhone/iPad.';
      return;
    }
    $('status').textContent = 'Bluetooth MIDI setup opened. Connect the FM-1 there, then select it as the output.';
  });

  $('connect').addEventListener('click', async () => {
    try {
      const outputs = await midi.connect();
      if (outputs.length === 1) midi.select(outputs[0].id);
      renderConnection();
    } catch (error) {
      $('status').textContent = error.message;
    }
  });
  $('outputs').addEventListener('change', (event) => midi.select(event.target.value));

  $('track').addEventListener('change', (event) => {
    state.track = Number(event.target.value);
    saveState();
    renderConnection();
  });
  $('octave').addEventListener('change', (event) => {
    state.octave = Number(event.target.value);
    saveState();
  });
  $('panic').addEventListener('click', () => midi.panic(channel(), channel()));

  $('preset-down').addEventListener('click', () => changePreset(-1));
  $('preset-up').addEventListener('click', () => changePreset(1));

  const pad = $('xy');
  pad.addEventListener('pointerdown', (event) => {
    if (tilt.enabled) return; // tilt owns the CCs while it is running
    padPointer = event.pointerId;
    pad.setPointerCapture(event.pointerId);
    sendPad(event, true);
  });
  pad.addEventListener('pointermove', (event) => {
    if (padPointer === event.pointerId) sendPad(event);
  });
  pad.addEventListener('pointerup', () => { padPointer = null; });
  pad.addEventListener('pointercancel', () => { padPointer = null; });

  for (const axis of ['x', 'y']) {
    $(`${axis}-target`).addEventListener('change', (event) => {
      state[axis].target = event.target.value;
      const target = targetById(state[axis].target);
      state[axis].neutral = target.neutral;
      saveState();
      syncAxisInputs();
      applyTiltConfig();
    });
    $(`${axis}-neutral`).addEventListener('change', (event) => {
      state[axis].neutral = clamp7(event.target.value);
      saveState();
      applyTiltConfig();
    });
    $(`${axis}-range`).addEventListener('change', (event) => {
      state[axis].range = Math.max(5, Math.min(90, Number(event.target.value) || 45));
      saveState();
      applyTiltConfig();
    });
    $(`${axis}-invert`).addEventListener('change', (event) => {
      state[axis].invert = event.target.checked;
      saveState();
      applyTiltConfig();
    });
  }

  $('tilt-enable').addEventListener('click', async () => {
    try {
      await tilt.enable();
      applyTiltConfig();
      padPointer = null;
      $('xy').classList.add('locked');
      $('xy-hint').textContent = 'Tilt is driving these CCs; disable tilt to use the pad.';
      $('tilt-enable').disabled = true;
      $('tilt-calibrate').disabled = false;
      $('tilt-disable').disabled = false;
      $('tilt-state').textContent = 'Tilt enabled; hold the phone how you want neutral to be, then calibrate.';
    } catch (error) {
      $('tilt-state').textContent = error.message;
    }
  });
  $('tilt-calibrate').addEventListener('click', () => {
    $('tilt-state').textContent = tilt.calibrate()
      ? 'Calibrated at current orientation.' : 'Waiting for orientation data.';
  });
  $('tilt-disable').addEventListener('click', () => {
    for (const axis of ['x', 'y']) {
      midi.cc(channel(), targetById(state[axis].target).cc, clamp7(state[axis].neutral));
    }
    tilt.disable();
    $('xy').classList.remove('locked');
    $('xy-hint').textContent = PAD_HINT;
    $('tilt-enable').disabled = false;
    $('tilt-calibrate').disabled = true;
    $('tilt-disable').disabled = true;
    $('tilt-state').textContent = 'Tilt off; CCs returned to neutral.';
  });
}

function changePreset(delta) {
  state.preset = (state.preset + delta + 128) % 128;
  saveState();
  midi.programChange(channel(), state.preset);
  $('preset-label').textContent = `PC ${state.preset}`;
}

tilt.onState = (message) => { $('tilt-state').textContent = `Tilt: ${message}.`; };
tilt.onValue = ({ values, dx, dy }) => {
  for (const axis of ['x', 'y']) {
    if (!(axis in values)) continue;
    const target = targetById(state[axis].target);
    midi.cc(channel(), target.cc, values[axis]);
    $(`xy-${axis}`).textContent = String(values[axis]);
  }
  const nx = Math.max(0, Math.min(1, (dx + 45) / 90));
  const ny = Math.max(0, Math.min(1, (45 - dy) / 90));
  $('xy-dot').style.left = `${nx * 100}%`;
  $('xy-dot').style.top = `${ny * 100}%`;
};

populateSelects();
buildKeyboard();
wireEvents();
applyTiltConfig();
renderConnection();
$('preset-label').textContent = `PC ${state.preset}`;
$('tilt-state').textContent = 'Tilt off.';

window.addEventListener('pagehide', cleanupMidi);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cleanupMidi();
});

let rateStart = performance.now();
setInterval(() => {
  const now = performance.now();
  const elapsed = now - rateStart || 1;
  $('cc-rate').textContent = `${Math.round((ccCount * 1000) / elapsed)} CC/s`;
  ccCount = 0;
  rateStart = now;
}, 1000);
