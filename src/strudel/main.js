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
import { connectLibrary, readBank, packBank, writeBank, downloadBank, soundUrls } from '../fm1/bank.js';
import { encode, decodeWav } from '../fm1/encode.js';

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
let library = null;
let entries = null;
let playT0 = null; // diagnostic: when the last Play/preset switch began

const bankStatus = (text) => { $('fm1-bank-status').textContent = text; };
const bankProgress = (value) => { $('fm1-progress').value = Math.round(value * 100); };

function renderSlots() {
  if (!entries) return;
  $('fm1-slots').textContent = entries.map((slot, i) =>
    `${i + 1}: ${slot.name || 'empty'} (${(slot.frames / 32000).toFixed(2)}s)`).join(' · ');
}

function bankReady() {
  const ok = Boolean(midi.connected && midi.access?.sysexEnabled);
  for (const id of ['fm1-read-bank', 'fm1-write-bank']) $(id).disabled = !ok;
  if (!ok) $('fm1-backup').disabled = true;
  bankStatus(ok
    ? 'SysEx MIDI connected. Read the bank before writing.'
    : 'Connect MIDI with SysEx to begin.');
}

const setError = (text) => { $('strudel-error').textContent = text || ''; };
const setStatus = (text) => { $('strudel-status').textContent = text; };

function logMonitor(text) {
  const list = $('strudel-monitor');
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
    $('strudel-editor-state').textContent = 'Saved in this browser.';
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
  $('strudel-preset-name').value = isUserPreset(preset)
    ? preset.label
    : `${preset.label} (copy)`;
  $('strudel-delete').disabled = !isUserPreset(preset);
  renderPresets();
}

async function switchTo(next) {
  if (switching) return;
  switching = true;
  try {
    const wrapped = ((next % presets.length) + presets.length) % presets.length;
    index = wrapped;
    const preset = presets[wrapped];
    playT0 = performance.now();
    logMonitor(`PLAY ${preset.label}`);
    setError('');
    showPreset(preset);
    if (preset.requiresSamples) {
      $('strudel-samples-state').textContent = `Loading ${preset.requiresSamples}…`;
      await loadSamples(preset.requiresSamples);
      $('strudel-samples-state').textContent = `Loaded ${preset.requiresSamples}`;
    }
    await play(preset.code);
    logMonitor('evaluated');
    $('strudel-midi-state').textContent = `Web MIDI: ${midiStatus()}`;
    $('strudel-current').textContent = `Playing: ${preset.label}`;
  } catch (err) {
    setError(err.message);
  } finally {
    switching = false;
  }
}

midi.onChange = () => {
  renderOutputs();
  applyOutput();
  watchOutputs();
  $('strudel-test-note').disabled = !midi.connected;
  $('strudel-test-all').disabled = !midi.connected;
  bankReady();
  setStatus(midi.connected
    ? `Connected to ${midi.output.name || 'FM-1'}`
    : midi.access ? 'MIDI access granted; choose an output.' : 'Not connected.');
};

$('strudel-connect').addEventListener('click', async () => {
  try {
    const outputs = await midi.connect({ sysex: true });
    watchOutputs();
    renderOutputs();
    if (!midi.connected && outputs.length) midi.select(preferredOutputId(outputs));
    applyOutput();
    setStatus(midi.connected
      ? `Connected to ${midi.output.name || 'FM-1'}`
      : 'MIDI access granted; choose an output.');
  } catch (err) {
    setStatus(err.message);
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

$('strudel-play').addEventListener('click', () => switchTo(index));
$('strudel-stop').addEventListener('click', () => {
  stop();
  $('strudel-current').textContent = 'Stopped.';
});
$('strudel-copy-monitor').addEventListener('click', async () => {
  const text = Array.from($('strudel-monitor').children)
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

$('strudel-import').addEventListener('click', () => {
  try {
    const code = codeFromInput($('strudel-share').value);
    const count = presets.filter(isUserPreset).length + 1;
    presets.push(makeUserPreset(`Imported ${count}`, code));
    persistPresets();
    switchTo(presets.length - 1);
  } catch (err) {
    setError(err.message);
  }
});

$('strudel-apply').addEventListener('click', async () => {
  const code = $('strudel-code').value;
  if (!code.trim()) {
    setError('There is no code to apply.');
    return;
  }
  setError('');
  try {
    await play(code);
    $('strudel-editor-state').textContent = 'Applied. Save preset to keep it.';
  } catch (err) {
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
    persistPresets();
    $('strudel-editor-state').textContent = `Saved "${presets[index].label}".`;
  } catch (err) {
    setError(err.message);
  }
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
  $('strudel-editor-state').textContent = 'Preset deleted.';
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
    $('strudel-editor-state').textContent = 'Downloaded preset backup.';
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

$('fm1-read-bank').addEventListener('click', async () => {
  try {
    bankStatus('Reading device sample bank…');
    library = await connectLibrary(midi.access);
    entries = await readBank(library, bankProgress);
    renderSlots();
    $('fm1-backup').disabled = false;
    $('fm1-write-bank').disabled = false;
    $('fm1-load-slot').disabled = false;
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
      option.textContent = decodeURIComponent(url.split('/').pop());
      select.append(option);
    });
    $('fm1-wav-raw').value = urls[0] || '';
    bankStatus(`Found ${urls.length} WAV file(s) for that sound.`);
  } catch (err) {
    bankStatus(`Lookup failed: ${err.message}`);
  }
});

$('fm1-load-slot').addEventListener('click', async () => {
  if (!entries) return bankStatus('Read the device bank first.');
  const url = $('fm1-wav-raw').value.trim() || $('fm1-wav-url').value;
  if (!url) return bankStatus('Pick a WAV URL first.');
  try {
    const slot = Number($('fm1-slot').value);
    bankStatus('Downloading and decoding WAV…');
    const buffer = await fetch(url).then((res) => {
      if (!res.ok) throw Error(`WAV fetch failed (${res.status})`);
      return res.arrayBuffer();
    });
    const { pcm, frames, duration } = await decodeWav(
      buffer, Number($('fm1-start').value) || 0, Number($('fm1-end').value) || null,
    );
    const available = globalThis.FM1Samples.availableFrames(entries, slot);
    if (frames > available) throw Error(`Too long: ${(frames / 32000).toFixed(2)}s, only ${(available / 32000).toFixed(2)}s free`);
    bankStatus('Encoding to SEA5…');
    const data = await encode(pcm);
    const name = ($('fm1-sample-name').value || 'SAMPLE').replace(/[^\x20-\x7e]/g, '_').slice(0, 15);
    entries[slot] = { name, frames, data };
    renderSlots();
    $('fm1-write-bank').disabled = !library;
    bankStatus(`Slot ${slot + 1} ready (${duration.toFixed(2)}s). Nothing on the FM-1 has changed yet — press Write to FM-1.`);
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
    bankStatus('Bank written and read back identically. Retrigger the SAMPLER slot to hear it.');
  } catch (err) {
    bankStatus(`Write failed: ${err.message}. Re-write a full backup to recover.`);
  }
});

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
  stop();
  midi.panic(1, 16);
  tilt.disable();
  library?.disconnect().catch(() => {});
}
window.addEventListener('pagehide', cleanup);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cleanup();
});

showPreset(presets[index]);
renderOutputs();
bankReady();
init({
  port: midi.output?.name || '',
  channel: Number($('strudel-channel').value) || 1,
  onEvalError: (err) => setError(`Pattern error: ${err.message}`),
  onDiagnostic: (info) => logMonitor(info.phase
    ? `diag ${info.phase}${info.waitMs != null ? ` wait=${info.waitMs}ms` : ''}`
    : `diag lead=${info.leadMs}ms ctx=${info.ctxState} midi=${info.webmidi} contexts=${info.contexts}`),
}).catch((err) => setError(`Strudel failed to load: ${err.message}`));
