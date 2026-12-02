// Glue around the official FM1 Open SDK globals (FM1Web / FM1Samples).
// The Library protocol works over any Web MIDI port, including the BLE port
// exposed by MIDIWeb Browser when MidiWrench is connected.

export function connectLibrary(access) {
  if (!globalThis.FM1Web?.Library) throw Error('FM1 SDK did not load');
  const library = new globalThis.FM1Web.Library(access);
  return library.connect().then(() => library);
}

export async function readBank(library, onProgress = () => {}) {
  return globalThis.FM1Samples.read(await library.samplesRead(onProgress));
}

export function packBank(entries) {
  return globalThis.FM1Samples.pack(entries);
}

export async function writeBank(library, bank, onProgress = () => {}) {
  await library.samplesWrite(bank, onProgress);
}

export function downloadBank(entries, filename = 'FM1-samples.fm1s') {
  const blob = new Blob([packBank(entries)], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fetch a Strudel strudel.json map and return the file paths for one sound name. */
export async function soundUrls(mapUrl, name) {
  const response = await fetch(mapUrl);
  if (!response.ok) throw Error(`Could not load sample map (${response.status})`);
  const map = await response.json();
  const base = map._base || new URL('.', mapUrl).href;
  const entry = map[name];
  if (entry === undefined) throw Error(`Sound "${name}" is not in this map`);
  const paths = Array.isArray(entry) ? entry : [entry];
  return paths.map((path) => new URL(path, base).href);
}
