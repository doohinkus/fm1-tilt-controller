import test from 'node:test';
import assert from 'node:assert/strict';
import {
  soundUrls,
  wavFilename,
  normalizeWavUrl,
  describeWavFetchError,
} from '../src/fm1/bank.js';

const MAP_URL = 'https://example.test/samples/strudel.json';

function stubFetch(response) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response;
  return () => { globalThis.fetch = original; };
}

function fakeResponse(body, { status = 200, contentType = 'application/json' } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? contentType : null) },
    text: async () => body,
  };
}

test('valid casio map resolves its WAV paths against _base', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify({
    _base: 'https://cdn.example.test/dirt/',
    casio: ['high.wav', 'low.wav', 'noise.wav'],
  })));
  try {
    assert.deepEqual(await soundUrls(MAP_URL, 'casio'), [
      'https://cdn.example.test/dirt/high.wav',
      'https://cdn.example.test/dirt/low.wav',
      'https://cdn.example.test/dirt/noise.wav',
    ]);
  } finally {
    restore();
  }
});

test('a string entry and a relative base resolve against the map URL', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify({ casio: 'high.wav' })));
  try {
    assert.deepEqual(await soundUrls(MAP_URL, ' casio '), ['https://example.test/samples/high.wav']);
  } finally {
    restore();
  }
});

test('a URL without a scheme is rejected before fetch', async () => {
  const restore = stubFetch(() => { throw Error('fetch should not be called'); });
  try {
    await assert.rejects(
      () => soundUrls('raw.githubusercontent.com/strudel.json', 'casio'),
      /must start with https/i,
    );
  } finally {
    restore();
  }
});

test('an empty sound name is rejected', async () => {
  const restore = stubFetch(() => { throw Error('fetch should not be called'); });
  try {
    await assert.rejects(() => soundUrls(MAP_URL, '  '), /sound name is required/i);
  } finally {
    restore();
  }
});

test('an HTML body reports HTTP status, content-type and a body excerpt', async () => {
  const body = '<!doctype html><html><head><title>Not found</title></head><body>Nope</body></html>';
  const restore = stubFetch(fakeResponse(body, { contentType: 'text/html' }));
  try {
    await assert.rejects(
      () => soundUrls(MAP_URL, 'casio'),
      (err) => /is not JSON/.test(err.message)
        && /HTTP 200/.test(err.message)
        && /content-type text\/html/.test(err.message)
        && err.message.includes('<!doctype html><html><head><title>Not found</title></head><bo'),
    );
  } finally {
    restore();
  }
});

test('a non-OK HTTP status is reported', async () => {
  const restore = stubFetch(fakeResponse('', { status: 404 }));
  try {
    await assert.rejects(() => soundUrls(MAP_URL, 'casio'), /HTTP 404/);
  } finally {
    restore();
  }
});

test('a failed fetch is reported with the offending URL', async () => {
  const restore = stubFetch(null);
  globalThis.fetch = async () => { throw Error('Lookup failed: The string did not match the expected pattern.'); };
  try {
    await assert.rejects(
      () => soundUrls(MAP_URL, 'casio'),
      (err) => err.message.includes(MAP_URL) && /Lookup failed/.test(err.message),
    );
  } finally {
    restore();
  }
});

test('an unknown sound name is reported', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify({ jazz: 'jazz.wav' })));
  try {
    await assert.rejects(() => soundUrls(MAP_URL, 'casio'), /casio.*not in this map/i);
  } finally {
    restore();
  }
});

test('a JSON array is not accepted as a map', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify(['casio'])));
  try {
    await assert.rejects(() => soundUrls(MAP_URL, 'casio'), /not a JSON object/i);
  } finally {
    restore();
  }
});

test('a non-string entry is reported with the offending sound name', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify({ casio: 42 })));
  try {
    await assert.rejects(() => soundUrls(MAP_URL, 'casio'), /casio.*invalid WAV entry/i);
  } finally {
    restore();
  }
});

test('an invalid WAV path is reported with the offending path', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify({ casio: ['http://['] })));
  try {
    await assert.rejects(
      () => soundUrls(MAP_URL, 'casio'),
      (err) => err.message.includes('http://[') && /Invalid WAV path/.test(err.message),
    );
  } finally {
    restore();
  }
});

test('normalizeWavUrl rewrites GitHub Raw links to direct CORS-enabled URLs', () => {
  assert.equal(
    normalizeWavUrl('https://github.com/tidalcycles/Dirt-Samples/raw/refs/heads/master/battles/000_explo1.wav'),
    'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/refs/heads/master/battles/000_explo1.wav',
  );
  assert.equal(
    normalizeWavUrl('https://github.com/Artynnn/samples/raw/main/break/sample%20one.wav'),
    'https://raw.githubusercontent.com/Artynnn/samples/main/break/sample%20one.wav',
  );
});

test('normalizeWavUrl leaves direct and unrelated URLs alone', () => {
  const direct = 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/casio/high.wav';
  assert.equal(normalizeWavUrl(direct), direct);
  assert.equal(normalizeWavUrl(`  ${direct}  `), direct);
  assert.equal(normalizeWavUrl('https://cdn.example.test/high.wav'), 'https://cdn.example.test/high.wav');
  assert.equal(normalizeWavUrl(''), '');
});

test('soundUrls normalizes GitHub Raw entries from a map', async () => {
  const restore = stubFetch(fakeResponse(JSON.stringify({
    casio: 'https://github.com/tidalcycles/Dirt-Samples/raw/refs/heads/master/casio/high.wav',
  })));
  try {
    assert.deepEqual(await soundUrls(MAP_URL, 'casio'), [
      'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/refs/heads/master/casio/high.wav',
    ]);
  } finally {
    restore();
  }
});

test('describeWavFetchError names Safari\'s opaque failure and the GitHub Raw fix', () => {
  const message = describeWavFetchError(
    Error('Load failed'),
    'https://github.com/tidalcycles/Dirt-Samples/raw/refs/heads/master/battles/000_explo1.wav',
  );
  assert.ok(message.includes('github.com/tidalcycles/Dirt-Samples/raw/refs/heads/master/battles/000_explo1.wav'));
  assert.ok(/network or CORS failure/i.test(message));
  assert.ok(/raw\.githubusercontent\.com/.test(message));
});

test('describeWavFetchError keeps a specific reason for non-GitHub URLs', () => {
  const message = describeWavFetchError(Error('WAV fetch failed (404)'), 'https://cdn.example.test/high.wav');
  assert.ok(message.includes('WAV fetch failed (404)'));
  assert.ok(/check the URL is https/i.test(message));
});

test('wavFilename decodes a normal filename', () => {
  assert.equal(wavFilename('https://cdn.example.test/casio/high%20note.wav'), 'high note.wav');
});

test('wavFilename reports malformed percent-encoding with the raw filename', () => {
  assert.throws(
    () => wavFilename('https://cdn.example.test/casio/%E0%A4%A.wav'),
    (err) => err.message.includes('%E0%A4%A.wav') && /Invalid WAV filename/.test(err.message),
  );
});
