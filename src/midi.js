// Thin Web MIDI output wrapper. Channel numbers passed in are 1-based.

export class MidiOutput {
  constructor() {
    this.access = null;
    this.output = null;
    this.activeNotes = new Set(); // "channel:note" keys, channel as sent on the wire
    this.onChange = () => {};
    this.onMessage = () => {};
  }

  get supported() {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  get connected() {
    return Boolean(this.output && this.output.state === 'connected');
  }

  async connect({ sysex = false } = {}) {
    if (!this.supported) {
      throw new Error('Web MIDI is not available. On iOS, open this page in MIDIWeb Browser.');
    }
    const access = await navigator.requestMIDIAccess({ sysex });
    this.access = access;
    access.onstatechange = () => {
      const outputs = this.outputs();
      if (this.output && !outputs.some((o) => o.id === this.output.id)) {
        this.output = null;
        this.activeNotes.clear(); // no way to send note-offs to a disconnected output
      }
      this.onChange();
    };
    for (const input of access.inputs.values()) {
      input.onmidimessage = (event) => this.onMessage(Array.from(event.data));
    }
    this.onChange();
    return this.outputs();
  }

  outputs() {
    if (!this.access) return [];
    return Array.from(this.access.outputs.values()).filter((o) => o.state === 'connected');
  }

  select(id) {
    this.output = this.outputs().find((o) => o.id === id) || null;
    this.onChange();
    return this.connected;
  }

  send(data) {
    if (!this.connected) return false;
    const bytes = Uint8Array.from(data);
    this.output.send(bytes);
    this.onMessage(Array.from(bytes));
    return true;
  }

  noteOn(channel, note, velocity = 100) {
    const sent = this.send([0x90 | ((channel - 1) & 15), note & 127, velocity & 127]);
    if (sent) this.activeNotes.add(`${channel}:${note & 127}`);
    return sent;
  }

  noteOff(channel, note) {
    this.activeNotes.delete(`${channel}:${note & 127}`);
    return this.send([0x80 | ((channel - 1) & 15), note & 127, 0]);
  }

  cc(channel, controller, value) {
    return this.send([0xb0 | ((channel - 1) & 15), controller & 127, value & 127]);
  }

  programChange(channel, program) {
    return this.send([0xc0 | ((channel - 1) & 15), program & 127]);
  }

  pitchBend(channel, value14bit) {
    const v = Math.max(0, Math.min(16383, Math.round(value14bit)));
    return this.send([0xe0 | ((channel - 1) & 15), v & 127, (v >> 7) & 127]);
  }

  allNotesOff(channel) {
    this.cc(channel, 123, 0);
    this.cc(channel, 120, 0);
    this.cc(channel, 121, 0);
  }

  // Send explicit note-offs on the channels the notes were actually started on.
  releaseAll() {
    for (const key of [...this.activeNotes]) {
      const [channel, note] = key.split(':').map(Number);
      this.noteOff(channel, note);
    }
    this.activeNotes.clear();
  }

  panic(from = 1, to = 16) {
    for (let channel = from; channel <= to; channel += 1) this.allNotesOff(channel);
    this.releaseAll();
  }
}

export function describeMessage(bytes) {
  if (!bytes || !bytes.length) return '';
  const status = bytes[0];
  const channel = (status & 15) + 1;
  const type = status & 0xf0;
  if (type === 0x90 && bytes[2] > 0) return `ch${channel} note ${bytes[1]} on ${bytes[2]}`;
  if (type === 0x80 || (type === 0x90 && bytes[2] === 0)) return `ch${channel} note ${bytes[1]} off`;
  if (type === 0xb0) return `ch${channel} CC${bytes[1]} = ${bytes[2]}`;
  if (type === 0xc0) return `ch${channel} program ${bytes[1]}`;
  if (type === 0xe0) return `ch${channel} bend ${(bytes[2] << 7) | bytes[1]}`;
  if (status >= 0xf8) return 'clock/realtime';
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');
}
