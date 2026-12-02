import test from 'node:test';
import assert from 'node:assert/strict';
import { codeFromInput, PRESETS } from '../src/strudel/presets.js';

test('raw Strudel code passes through unchanged', () => {
  const code = '$: note("c e g").midi()';
  assert.equal(codeFromInput(`  ${code}  `), code);
});

test('a long strudel.cc URL decodes to its code', () => {
  const code = '$: note("<c e g>").midi()';
  const url = `https://strudel.cc/${encodeURIComponent(code)}`;
  assert.equal(codeFromInput(url), code);
});

test('a short strudel.cc hash is rejected with a useful message', () => {
  assert.throws(
    () => codeFromInput('https://strudel.cc/G0b0aNbF6mM1'),
    /cannot be decoded/i,
  );
});

test('empty input is rejected', () => {
  assert.throws(() => codeFromInput('   '), /paste/i);
});

test('presets contain playable Strudel code', () => {
  assert.ok(PRESETS.length >= 3);
  for (const preset of PRESETS) {
    assert.match(preset.code, /\.(midi|sound)\(/, `${preset.id} must have an output`);
  }
  const effects = PRESETS.find((p) => p.id === 'pattern-effects');
  assert.match(effects.code, /casio/);
  assert.match(effects.code, /jazz/);
  assert.equal(effects.requiresSamples, 'github:tidalcycles/Dirt-Samples');
});
