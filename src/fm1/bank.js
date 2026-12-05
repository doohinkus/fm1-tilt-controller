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

const HTTP_URL = /^https?:\/\//i;
const GITHUB_RAW = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/raw\/(.+)$/i;
const excerpt = (text) => String(text ?? '').replace(/\s+/g, ' ').slice(0, 80);

/**
 * GitHub's "Raw" button gives a github.com/.../raw/<ref>/<path> link. Its 302
 * redirect has no CORS header, so a browser fetch from the app fails — Safari
 * reports only "Load failed". Rewrite it to the direct raw.githubusercontent.com
 * form, which serves the same file with Access-Control-Allow-Origin: *.
 */
export function normalizeWavUrl(url) {
  const text = String(url ?? '').trim();
  const match = GITHUB_RAW.exec(text);
  return match ? `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3]}` : text;
}

/** WebKit hides fetch failures behind "Load failed"; name the URL and likely cause. */
export function describeWavFetchError(err, url) {
  const reason = err?.message || String(err || 'unknown error');
  const detail = /load failed|failed to fetch/i.test(reason)
    ? 'network or CORS failure (Safari reports "Load failed")'
    : reason;
  const hint = /github\.com\//i.test(String(url))
    ? 'Use a direct raw.githubusercontent.com URL instead: github.com/.../raw/... redirects are blocked by CORS.'
    : 'Check the URL is https and reachable from this device.';
  return `Could not download ${url}: ${detail}. ${hint}`;
}

/**
 * Fetch a Strudel strudel.json map and return the file paths for one sound name.
 * Errors name the offending URL, entry, or response so WebKit's opaque
 * "Lookup failed" is actionable instead of silent.
 */
export async function soundUrls(mapUrl, name) {
  const url = String(mapUrl ?? '').trim();
  if (!HTTP_URL.test(url)) {
    throw Error('Map URL must start with https:// (http:// is also allowed)');
  }
  const key = String(name ?? '').trim();
  if (!key) throw Error('Sound name is required');

  let response;
  try {
    response = await fetch(url);
  } catch (err) {
    throw Error(`Could not fetch map ${url}: ${err.message}`);
  }
  if (!response.ok) {
    throw Error(`Could not load sample map ${url} (HTTP ${response.status})`);
  }

  const contentType = response.headers?.get?.('content-type') || 'unknown';
  let text;
  try {
    text = await response.text();
  } catch (err) {
    throw Error(`Could not read map ${url}: ${err.message}`);
  }
  let map;
  try {
    map = JSON.parse(text);
  } catch (err) {
    throw Error(
      `Map ${url} is not JSON (HTTP ${response.status}, content-type ${contentType}): `
      + `${excerpt(text) || err.message}`,
    );
  }
  if (typeof map !== 'object' || map === null || Array.isArray(map)) {
    throw Error(`Map ${url} is not a JSON object`);
  }

  let base;
  try {
    base = map._base || new URL('.', url).href;
  } catch (err) {
    throw Error(`Invalid map base in ${url}: ${err.message}`);
  }
  const entry = map[key];
  if (entry === undefined) throw Error(`Sound "${key}" is not in this map`);
  const paths = Array.isArray(entry) ? entry : [entry];
  return paths.map((path) => {
    if (typeof path !== 'string' || !path) {
      throw Error(`Sound "${key}" has an invalid WAV entry: ${String(path)}`);
    }
    try {
      return normalizeWavUrl(new URL(path, base).href);
    } catch (err) {
      throw Error(`Invalid WAV path "${path}" for sound "${key}": ${err.message}`);
    }
  });
}

/** Decode the filename portion of a WAV URL, naming the filename on failure. */
export function wavFilename(url) {
  const raw = String(url ?? '').split('/').pop() || '';
  try {
    return decodeURIComponent(raw);
  } catch (err) {
    throw Error(`Invalid WAV filename "${raw}": ${err.message}`);
  }
}
