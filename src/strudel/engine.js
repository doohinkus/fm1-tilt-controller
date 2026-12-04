// Strudel engine for the FM-1. Built from the individual @strudel packages so
// core, webaudio and midi all share ONE module instance (and one clock bridge).
// @strudel/web inlines its own core, which makes .midi() schedule in the past.
// Keep this first: it must wrap AudioContext before Strudel's MIDI helper creates one.
import { trackedAudioContexts } from './audio-context-shim.js';
import { evalScope, Pattern, setTime } from '@strudel/core';
import {
  webaudioRepl, initAudioOnFirstClick, registerSynthSounds, getAudioContext, samples,
  soundAlias, getSound,
} from '@strudel/webaudio';
import { transpiler } from '@strudel/transpiler';
import { miniAllStrings } from '@strudel/mini';
import * as strudelMidi from '@strudel/midi';
import { suppressMidiStart } from './midi-start-filter.js';
import { isFm808Bank, toFm1808Event } from './drum-map.js';

const settings = { port: '', channel: 1 };
let player = null;
let initPromise = null;
let onDiagnostic = () => {};
let firstEventLogged = false;

// Route bare .midi() from imported strudel.cc code to the selected FM-1 output.
function wrapMidi() {
  const raw = Pattern.prototype.midi; // registered by @strudel/midi
  if (typeof raw !== 'function') throw new Error('@strudel/midi did not register .midi()');
  if (Pattern.prototype.__fm1Midi) return;
  Pattern.prototype.midi = function (port, options = {}) {
    // .bank("FM1_808") already sent this pattern to MIDI; don't send it twice.
    if (this.__fm1BankMidi) return this;
    const pattern = raw.call(this, port || settings.port || undefined, {
      midichannel: settings.channel,
      ...options,
    });
    // One diagnostic per evaluate(): how far ahead the first MIDI event was
    // scheduled, and the clock/MIDI state at that moment.
    return pattern.onTrigger((hap, currentTime, cps, targetTime) => {
      if (firstEventLogged) return;
      firstEventLogged = true;
      const ctx = getAudioContext();
      onDiagnostic({
        leadMs: ctx ? Math.round((targetTime - ctx.currentTime) * 1000) : null,
        ctxState: ctx?.state || 'none',
        webmidi: strudelMidi.WebMidi.enabled,
        contexts: trackedAudioContexts().map((c) => c.state).join(',') || 'none',
      });
    }, false); // don't change the dominant-trigger flag @strudel/midi set
  };
  Pattern.prototype.__fm1Midi = true;
}

// A reserved bank name: `s("bd sd").bank("FM1_808")` sends the FM-1 808 drum
// notes instead of loading samples. Every other bank name is untouched.
function wrapBank() {
  const raw = Pattern.prototype.bank; // registered by @strudel/core
  if (typeof raw !== 'function') throw new Error('@strudel/core did not register .bank()');
  if (Pattern.prototype.__fm1Bank) return;
  Pattern.prototype.bank = function (name, ...args) {
    if (!isFm808Bank(name)) return raw.call(this, name, ...args);
    const sent = this.fmap(toFm1808Event).midi();
    sent.__fm1BankMidi = true;
    return sent;
  };
  Pattern.prototype.__fm1Bank = true;
}

export function setOutput({ port, channel } = {}) {
  if (port !== undefined) settings.port = port;
  if (channel !== undefined) settings.channel = Number(channel) || 1;
}

export function init({ port, channel, onEvalError, onState, onDiagnostic: diagnostic } = {}) {
  setOutput({ port, channel });
  if (diagnostic) onDiagnostic = diagnostic;
  if (initPromise) return initPromise;
  onState?.('loading Strudel…');

  initAudioOnFirstClick();
  miniAllStrings();
  // Drop only the automatic MIDI Start; keep notes, CCs and manual FM-1 PLAY.
  suppressMidiStart(strudelMidi.WebMidi);
  wrapMidi();
  wrapBank();
  player = webaudioRepl({ transpiler, onEvalError });
  setTime(() => player.scheduler.now());

  const hush = () => player.stop();
  const evaluate = (code, autoplay = true) => player.evaluate(code, autoplay);

  initPromise = (async () => {
    await evalScope(
      evalScope,
      import('@strudel/core'),
      import('@strudel/mini'),
      import('@strudel/tonal'),
      import('@strudel/webaudio'),
      import('@strudel/midi'),
      { hush, evaluate, player },
    );
    await registerSynthSounds();
    onState?.('ready');
    return player;
  })();
  return initPromise;
}

// iOS often leaves the AudioContext suspended, freezing Strudel's clock.
export async function resumeAudio() {
  const ctx = getAudioContext();
  if (ctx && ctx.state !== 'running') await ctx.resume();
  // Strudel's MIDI helper has its own AudioContext; resume that one too.
  await Promise.all(trackedAudioContexts()
    .filter((other) => other !== ctx && other.state !== 'running')
    .map((other) => other.resume().catch(() => {})));
  return ctx?.state;
}

export async function play(code) {
  if (!initPromise) throw new Error('Strudel was not initialized.');
  await initPromise;
  onDiagnostic({ phase: 'play' });
  // @strudel/midi enables WebMidi lazily and drops events while enabling.
  // Start it before the awaits so the request stays inside the click gesture.
  const midiReady = strudelMidi.enableWebMidi();
  const midiStart = performance.now();
  await resumeAudio();
  onDiagnostic({ phase: 'audio-ready' });
  await midiReady;
  onDiagnostic({
    phase: 'midi-ready',
    waitMs: midiReady ? Math.round(performance.now() - midiStart) : 0,
  });
  firstEventLogged = false;
  return player.evaluate(code, true);
}

export function stop() {
  player?.stop();
}

/**
 * Register a sample map before a pattern uses it. Accepts everything Strudel's
 * samples() accepts: 'github:user/repo', a strudel.json URL, a direct wav URL
 * map object, or 'shabda:...'. Samples themselves load lazily on first play.
 */
export async function loadSamples(spec, baseUrl) {
  if (!initPromise) throw new Error('Strudel was not initialized.');
  await initPromise;
  await resumeAudio();
  // A preset can need more than one map (e.g. drums plus drum-machine banks).
  for (const item of Array.isArray(spec) ? spec : [spec]) {
    if (baseUrl) await samples(item, baseUrl);
    else await samples(item);
  }
  // The REPL defines these shorthand aliases; Dirt-Samples alone does not.
  for (const [original, alias] of [['perc', 'misc'], ['hh', 'sh'], ['rim', 'tb'], ['cr', 'fx']]) {
    if (getSound(original) && !getSound(alias)) soundAlias(original, alias);
  }
}

export function midiStatus() {
  return strudelMidi.WebMidi.enabled
    ? `enabled · ${strudelMidi.WebMidi.outputs.length} output(s)`
    : 'not enabled';
}
