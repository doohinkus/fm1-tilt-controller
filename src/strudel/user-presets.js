// User-owned Strudel presets: JSON in localStorage plus a downloadable backup.
// Built-in presets in presets.js are never modified by this code.
export const STORAGE_KEY = 'fm1-strudel-presets-v1';
const FORMAT = 'fm1-strudel-presets';
const VERSION = 1;

export function isUserPreset(preset) {
  return Boolean(preset && typeof preset.id === 'string' && preset.id.startsWith('user-'));
}

export function makeUserPreset(label, code) {
  if (typeof code !== 'string' || !code.trim()) throw new Error('Preset code is empty.');
  const name = String(label || '').trim() || 'Untitled';
  return {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: name,
    code,
  };
}

export function normalizePresets(value) {
  const list = Array.isArray(value) ? value : value?.presets;
  if (!Array.isArray(list)) throw new Error('Preset file must contain a "presets" array.');
  return list
    .filter((preset) => preset && typeof preset.code === 'string' && preset.code.trim())
    .map((preset, i) => ({
      id: typeof preset.id === 'string' && preset.id.startsWith('user-')
        ? preset.id
        : `user-${i + 1}`,
      label: typeof preset.label === 'string' && preset.label.trim()
        ? preset.label.trim().slice(0, 80)
        : `User ${i + 1}`,
      code: preset.code,
    }));
}

export function encodePresetFile(presets) {
  return `${JSON.stringify({
    format: FORMAT,
    version: VERSION,
    presets: normalizePresets(presets),
  }, null, 2)}\n`;
}

export function decodePresetFile(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Preset file is not valid JSON.');
  }
  const presets = normalizePresets(value);
  if (!presets.length) throw new Error('Preset file contains no usable presets.');
  return presets;
}

export function readSavedPresets(storage) {
  const text = storage?.getItem(STORAGE_KEY);
  return text ? decodePresetFile(text) : [];
}

export function writeSavedPresets(storage, presets) {
  if (!storage) throw new Error('Browser storage is unavailable.');
  storage.setItem(STORAGE_KEY, encodePresetFile(presets));
}
