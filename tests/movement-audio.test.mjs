import test from 'node:test';
import assert from 'node:assert/strict';
import { createMovementAudio } from '../src/movement-audio.js';

function audioFixture() {
  const eventTarget = new EventTarget(), sources = [];
  let allowed = true, created = 0;
  const parameter = () => ({ value: 0, cancelScheduledValues() {},
    setValueAtTime(value) { this.value = value; },
    setTargetAtTime(value) { this.value = value; } });
  const node = () => ({ gain: parameter(), frequency: parameter(),
    connect(output) { this.output = output; },
    disconnect() { this.output = null; },
    start() {}, stop() {} });
  const context = {
    state: 'suspended', sampleRate: 16000, currentTime: 5, destination: {},
    createGain: node, createBiquadFilter: node, createOscillator: node,
    createBuffer(_channels, size) {
      const samples = new Float32Array(size);
      return { getChannelData: () => samples };
    },
    createBufferSource() {
      return { ...node(), stops: 0,
        start() { if (!this.loop) sources.push(this); },
        stop() { this.stops++; },
      };
    },
    async resume() { this.state = 'running'; },
    async close() { this.state = 'closed'; },
  };
  const audio = createMovementAudio({ eventTarget, isAllowed: () => allowed,
    contextFactory: () => { created++; return context; } });
  return { audio, eventTarget, context, sources, contexts: () => created,
    setAllowed(value) { allowed = value; } };
}

test('punches use a cached swing and delayed contact even when movement is silent', async () => {
  const { audio, context, sources } = audioFixture();
  assert.equal(await audio.unlock(), true);
  audio.update({ time: 0, position: [1, 2, 3], active: true, grounded: true });
  assert.equal(audio.getState().mode, 'silent');
  assert.equal(audio.playPunch(false), true);
  const swing = sources[0], swingPCM = swing.buffer.getChannelData(0);
  assert.equal(swing.output.output, context.destination);
  assert.equal(swing.output.gain.value, .35);
  assert.equal(Math.round(swingPCM.length / context.sampleRate * 1000), 145);
  assert.ok(swingPCM.some(sample => Math.abs(sample) > .07));

  audio.update({ time: 16, position: [1, 2, 3], active: false });
  assert.equal(swing.stops, 0, 'movement silence does not stop a punch');
  assert.equal(audio.playPunch(true), true);
  assert.equal(swing.stops, 1);
  assert.equal(swing.output, null);
  const hit = sources[1], hitPCM = hit.buffer.getChannelData(0);
  assert.equal(Math.round(hitPCM.length / context.sampleRate * 1000), 255);
  assert.ok(hitPCM.every(sample => Number.isFinite(sample) && Math.abs(sample) <= 1));
  const contactTail = hitPCM.slice(swingPCM.length);
  assert.ok(contactTail.some(sample => Math.abs(sample) > .06), 'contact is audible after the swing');
  hit.onended();
  assert.equal(hit.output, null);
  assert.equal(audio.getState().punches, 2);
  assert.equal(audio.getState().lastPunchEffect, 'hit');

  assert.equal(audio.playPunch(false), true);
  assert.equal(sources[2].buffer, swing.buffer);
  assert.equal(audio.getState().lastPunchEffect, 'swing');
  audio.dispose();
});

test('punches respect session, volume, blur, explicit stop, mute, and disposal', async () => {
  const f = audioFixture();
  assert.equal(f.audio.playPunch(true), false);
  assert.equal(f.contexts(), 0, 'background packets do not unlock audio');
  assert.equal(await f.audio.unlock(), true);
  f.setAllowed(false);
  assert.equal(f.audio.playPunch(true), false);
  f.setAllowed(true);
  f.audio.setSettings({ volume: .2 });
  assert.equal(f.audio.playPunch(false), true);
  const first = f.sources.at(-1);
  assert.equal(first.output.gain.value, .2);
  f.eventTarget.dispatchEvent(new Event('blur'));
  assert.equal(first.stops, 1);
  assert.equal(first.output, null);

  assert.equal(f.audio.playPunch(true), true);
  const second = f.sources.at(-1);
  f.audio.stopPunch(); f.audio.stopPunch();
  assert.equal(second.stops, 1);
  assert.equal(second.output, null);

  assert.equal(f.audio.playPunch(true), true);
  const muted = f.sources.at(-1), gain = muted.output.gain;
  f.audio.setSettings({ enabled: false });
  assert.equal(gain.value, 0);
  assert.equal(muted.stops, 1);
  assert.equal(f.audio.playPunch(false), false);
  f.audio.setSettings({ enabled: true, volume: 0 });
  assert.equal(f.audio.playPunch(false), false);

  f.audio.setSettings({ volume: .3 });
  assert.equal(f.audio.playPunch(true), true);
  const disposed = f.sources.at(-1);
  f.audio.dispose();
  assert.equal(disposed.stops, 1);
  assert.equal(disposed.output, null);
  assert.equal(f.context.state, 'closed');
  assert.equal(f.audio.playPunch(true), false);
});

test('disposing during an unlock request does not create an audio context', async () => {
  const f = audioFixture();
  const unlock = f.audio.unlock();
  f.audio.dispose();
  assert.equal(await unlock, false);
  assert.equal(f.contexts(), 0);
});
