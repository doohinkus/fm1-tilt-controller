import {
  DEFAULT_SCENES, GESTURES, GRAIN_PARAMS, GRAIN_PARAM_BY_ID, TRACKS,
  clamp7, gestureById, isValidLearnCC, mapGesture, trackById,
} from './cc-map.js';
import { MidiOutput, describeMessage } from './midi.js';
import { TiltSource } from './tilt.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'fm1-karma-tilt-controller/v1';
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const PAD_HINT = 'Drag the pad to send the selected gestures. Locked while tilt is running.';
const CURVES = new Set(['linear', 'exp', 'log', 'smooth']);
const ccForParam = (id) => state.grainCC[id] ?? GRAIN_PARAM_BY_ID[id]?.cc ?? 0;
const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || min));
const clamp01 = (value) => Math.max(0, Math.min(1, value));

const defaultState = {
  track: 1,
  octave: 0,
  grainCC: Object.fromEntries(GRAIN_PARAMS.map((p) => [p.id, p.cc])),
  x: { enabled: true, gesture: 'pan', range: 15, curve: 'exp', invert: false },
  y: { enabled: true, gesture: 'texture-sweep', range: 15, curve: 'linear', invert: false },
  scenes: structuredClone(DEFAULT_SCENES),
  activeScene: 'A',
  threshold: { enabled: false, degrees: 30 },
  shake: { enabled: false, threshold: 1.6 },
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const grainCC = { ...defaultState.grainCC, ...(saved.grainCC || {}) };
    for (const p of GRAIN_PARAMS) {
      if (!isValidLearnCC(grainCC[p.id])) grainCC[p.id] = p.cc;
    }
    const scenes = structuredClone(DEFAULT_SCENES);
    for (const name of ['A', 'B']) {
      for (const p of GRAIN_PARAMS) {
        const value = saved.scenes?.[name]?.[p.id];
        if (Number.isFinite(value)) scenes[name][p.id] = clamp7(value);
      }
    }
    return {
      ...defaultState,
      ...saved,
      grainCC,
      scenes,
      x: { ...defaultState.x, ...(saved.x || {}) },
      y: { ...defaultState.y, ...(saved.y || {}) },
      threshold: { ...defaultState.threshold, ...(saved.threshold || {}) },
      shake: { ...defaultState.shake, ...(saved.shake || {}) },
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

  for (const axis of ['x', 'y']) {
    const select = $(`${axis}-gesture`);
    for (const gesture of GESTURES) {
      const option = document.createElement('option');
      option.value = gesture.id;
      option.textContent = gesture.label;
      select.append(option);
    }
    select.value = state[axis].gesture;
  }
  buildGrainRows();
  buildSceneRows();
  syncAxisInputs();
  $('scene-active').textContent = `Active: ${state.activeScene}`;
}

function syncAxisInputs() {
  for (const axis of ['x', 'y']) {
    const cfg = state[axis];
    $(`${axis}-enabled`).checked = Boolean(cfg.enabled);
    $(`${axis}-range`).value = String(cfg.range);
    $(`${axis}-curve`).value = CURVES.has(cfg.curve) ? cfg.curve : 'linear';
    $(`${axis}-invert`).checked = Boolean(cfg.invert);
  }
  $('threshold-enabled').checked = Boolean(state.threshold.enabled);
  $('threshold-degrees').value = String(state.threshold.degrees);
  $('shake-enabled').checked = Boolean(state.shake.enabled);
  $('shake-threshold').value = String(state.shake.threshold);
}

function applyTiltConfig() {
  for (const axis of ['x', 'y']) {
    tilt.setAxis(axis, {
      enabled: state[axis].enabled,
      gesture: state[axis].gesture,
      range: state[axis].range,
      curve: state[axis].curve,
      invert: state[axis].invert,
      deadZone: 3,
    });
  }
  tilt.setThresholds(state.threshold);
  tilt.setShake(state.shake);
}

function buildGrainRows() {
  const box = $('grain-rows');
  box.replaceChildren();
  for (const param of GRAIN_PARAMS) {
    const row = document.createElement('div');
    row.className = 'grain-row';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = param.label;

    const label = document.createElement('label');
    label.textContent = 'CC';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.max = '127';
    input.value = String(state.grainCC[param.id]);
    input.addEventListener('change', () => {
      const value = Number(input.value);
      const duplicate = Object.entries(state.grainCC)
        .some(([id, cc]) => id !== param.id && cc === value);
      if (!isValidLearnCC(value) || duplicate) {
        input.value = String(state.grainCC[param.id]);
        $('grain-status').textContent = `CC ${value} is reserved or already assigned.`;
        return;
      }
      state.grainCC[param.id] = value;
      saveState();
      $('grain-status').textContent = `${param.label} → CC ${value}`;
    });
    label.append(input);

    const ping = document.createElement('button');
    ping.type = 'button';
    ping.textContent = 'Send CC';
    ping.addEventListener('click', () => {
      midi.cc(channel(), state.grainCC[param.id], 64);
      $('grain-status').textContent = `Sent CC ${state.grainCC[param.id]} = 64 for ${param.label}.`;
    });

    row.append(name, label, ping);
    box.append(row);
  }
}

function buildSceneRows() {
  const box = $('scene-rows');
  box.replaceChildren();
  for (const name of ['A', 'B']) {
    const column = document.createElement('div');
    column.className = 'scene-col';
    const title = document.createElement('h3');
    title.textContent = `Scene ${name}`;
    column.append(title);
    for (const param of GRAIN_PARAMS) {
      const label = document.createElement('label');
      label.textContent = param.label;
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = '127';
      input.value = String(state.scenes[name][param.id]);
      input.addEventListener('change', () => {
        state.scenes[name][param.id] = clamp7(input.value);
        input.value = String(state.scenes[name][param.id]);
        saveState();
      });
      label.append(input);
      column.append(label);
    }
    box.append(column);
  }
}

function buildKeyboard() {
  const keyboard = $('keyboard');
  const whiteSemitones = [0, 2, 4, 5, 7, 9, 11, 12];
  const blackSemitones = [1, 3, 6, 8, 10];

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

function axisMapping(axis, delta) {
  const cfg = state[axis];
  return mapGesture(gestureById(cfg.gesture), delta, {
    ccForParam,
    range: cfg.range,
    curve: cfg.curve,
    invert: cfg.invert,
    deadZone: 3,
  });
}

function sendAxis(axis, delta) {
  if (!state[axis].enabled) return;
  const { cc, bend } = axisMapping(axis, delta);
  for (const target of cc) midi.cc(channel(), target.controller, target.value);
  if (bend !== null) midi.pitchBend(channel(), bend);
  $(`${axis}-values`).textContent = cc.length
    ? cc.map((target) => `${target.label} ${target.value}`).join(' · ')
    : `BEND ${bend}`;
}

function resetAxis(axis) {
  const { cc, bend } = axisMapping(axis, 0);
  for (const target of cc) midi.cc(channel(), target.controller, target.value);
  if (bend !== null) midi.pitchBend(channel(), bend);
}

function cleanupMidi() {
  midi.panic(channel(), channel());
  if (tilt.enabled) {
    resetAxis('x');
    resetAxis('y');
  }
  releaseAllKeys();
}

function sendScene(name) {
  const scene = state.scenes[name];
  if (!scene) return;
  for (const param of GRAIN_PARAMS) {
    midi.cc(channel(), state.grainCC[param.id], clamp7(scene[param.id] ?? param.neutral));
  }
  state.activeScene = name;
  saveState();
  $('scene-active').textContent = `Active: ${name}`;
}

function flipScene() {
  sendScene(state.activeScene === 'A' ? 'B' : 'A');
}

let padPointer = null;
let padSentAt = 0;

function padPosition(event) {
  const pad = $('xy');
  const rect = pad.getBoundingClientRect();
  const nx = clamp01((event.clientX - rect.left) / rect.width);
  const ny = clamp01((event.clientY - rect.top) / rect.height);
  return { nx, ny };
}

function sendPad(event, force = false) {
  const now = performance.now();
  if (!force && now - padSentAt < 25) return;
  padSentAt = now;
  const { nx, ny } = padPosition(event);
  sendAxis('x', (nx * 2 - 1) * state.x.range);
  sendAxis('y', ((1 - ny) * 2 - 1) * state.y.range);
  $('xy-dot').style.left = `${nx * 100}%`;
  $('xy-dot').style.top = `${ny * 100}%`;
}

function wireEvents() {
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

  const pad = $('xy');
  pad.addEventListener('pointerdown', (event) => {
    if (tilt.enabled) return;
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
    $(`${axis}-gesture`).addEventListener('change', (event) => {
      state[axis].gesture = event.target.value;
      saveState();
      applyTiltConfig();
    });
    $(`${axis}-range`).addEventListener('change', (event) => {
      state[axis].range = clamp(event.target.value, 5, 90);
      event.target.value = String(state[axis].range);
      saveState();
      applyTiltConfig();
    });
    $(`${axis}-curve`).addEventListener('change', (event) => {
      state[axis].curve = CURVES.has(event.target.value) ? event.target.value : 'linear';
      saveState();
      applyTiltConfig();
    });
    $(`${axis}-invert`).addEventListener('change', (event) => {
      state[axis].invert = event.target.checked;
      saveState();
      applyTiltConfig();
    });
    $(`${axis}-enabled`).addEventListener('change', (event) => {
      state[axis].enabled = event.target.checked;
      saveState();
      applyTiltConfig();
    });
  }

  $('threshold-enabled').addEventListener('change', (event) => {
    state.threshold.enabled = event.target.checked;
    saveState();
    applyTiltConfig();
  });
  $('threshold-degrees').addEventListener('change', (event) => {
    state.threshold.degrees = clamp(event.target.value, 10, 80);
    event.target.value = String(state.threshold.degrees);
    saveState();
    applyTiltConfig();
  });
  $('shake-enabled').addEventListener('change', (event) => {
    state.shake.enabled = event.target.checked;
    saveState();
    applyTiltConfig();
    if (event.target.checked && tilt.enabled && !tilt.shakeAvailable) {
      $('tilt-state').textContent = 'Tilt: shake not available on this device/browser.';
    }
  });
  $('shake-threshold').addEventListener('change', (event) => {
    state.shake.threshold = clamp(event.target.value, 0.5, 5);
    event.target.value = String(state.shake.threshold);
    saveState();
    applyTiltConfig();
  });

  $('scene-a').addEventListener('click', () => sendScene('A'));
  $('scene-b').addEventListener('click', () => sendScene('B'));

  $('tilt-enable').addEventListener('click', async () => {
    try {
      await tilt.enable();
      applyTiltConfig();
      padPointer = null;
      $('xy').classList.add('locked');
      $('xy-hint').textContent = 'Tilt is driving the gestures; disable tilt to use the pad.';
      $('tilt-enable').disabled = true;
      $('tilt-calibrate').disabled = false;
      $('tilt-disable').disabled = false;
    } catch (error) {
      $('tilt-state').textContent = error.message;
    }
  });
  $('tilt-calibrate').addEventListener('click', () => {
    $('tilt-state').textContent = tilt.calibrate()
      ? 'Calibrated at current orientation.' : 'Waiting for orientation data.';
  });
  $('tilt-disable').addEventListener('click', () => {
    resetAxis('x');
    resetAxis('y');
    midi.pitchBend(channel(), 8192);
    tilt.disable();
    $('xy').classList.remove('locked');
    $('xy-hint').textContent = PAD_HINT;
    $('tilt-enable').disabled = false;
    $('tilt-calibrate').disabled = true;
    $('tilt-disable').disabled = true;
    $('x-values').textContent = '—';
    $('y-values').textContent = '—';
  });
}

tilt.onValue = ({ dx, dy }) => {
  sendAxis('x', dx);
  sendAxis('y', dy);
  const nx = clamp01((dx + state.x.range) / (2 * state.x.range));
  const ny = clamp01((state.y.range - dy) / (2 * state.y.range));
  $('xy-dot').style.left = `${nx * 100}%`;
  $('xy-dot').style.top = `${ny * 100}%`;
};
tilt.onEvent = ({ type }) => {
  if (type === 'threshold' || type === 'shake') flipScene();
};

populateSelects();
buildKeyboard();
wireEvents();
applyTiltConfig();
renderConnection();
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
