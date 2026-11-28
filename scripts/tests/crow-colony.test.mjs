import test from 'node:test';
import assert from 'node:assert/strict';
import { Colony, makePerches } from '../../docs/assets/js/crow-colony.mjs';
import { CrowAudio } from '../../docs/assets/js/crow-audio.mjs';

function colony(width = 1200, random = () => .4) {
  const { slots, cap } = makePerches(width);
  return new Colony(slots, cap, random);
}
function advance(c, ms) {
  for (let i = 0; i < ms; i += 250) c.step(Math.min(250, ms - i));
}
function invariant(c) {
  assert.ok(c.birds.length <= c.cap);
  assert.equal(new Set(c.birds.map(b => b.slot.id)).size, c.birds.length);
  assert.ok(c.birds.every(b => c.slots.some(s => s.id === b.slot.id)));
}

test('an idle visitor sees arrivals, reservations, and a bounded murder', () => {
  const c = colony();
  advance(c, 5000);
  assert.equal(c.birds.length, 3);
  assert.equal(c.birds.filter(b => b.flight).length, 1);
  assert.equal(c.freeSlots().length, c.slots.length - 3);
  advance(c, 2500);
  assert.equal(c.birds[2].flight, null);
  for (let i = 0; i < 2000; i++) { c.step(250); invariant(c); }
  assert.equal(c.birds.length, 12);
});

test('scrolling postpones arrivals even when an arrival deadline has passed', () => {
  const c = colony();
  for (let i = 0; i < 30; i++) { advance(c, 3000); c.activity(); }
  assert.equal(c.birds.length, 2);
  advance(c, 4500);
  assert.equal(c.birds.length, 3);
});

test('pause, hide, and hidden-tab policy freeze active time and resume remaining flights', () => {
  for (const phase of [0, 750, 2000]) {
    const c = colony();
    advance(c, 5000 + phase);
    const flight = c.birds[2].flight;
    const clock = c.clock;
    c.setActive(false);
    advance(c, 60000);
    assert.equal(c.clock, clock);
    assert.equal(c.birds[2].flight, flight);
    c.setActive(true);
    advance(c, 2500 - phase);
    assert.equal(c.birds[2].flight, null);
    assert.equal(c.birds.length, 3);
    assert.ok(c.idle < 4500);
  }
});

test('long foreground stalls do not cause catch-up arrivals', () => {
  const c = colony();
  c.step(3600000);
  assert.equal(c.clock, 1000);
  assert.equal(c.birds.length, 2);
});

test('reduced motion during flight produces two still birds and no events', () => {
  const c = colony();
  advance(c, 5000);
  c.setMotion(false);
  assert.equal(c.birds.length, 2);
  assert.ok(c.birds.every(b => !b.flight && !b.action));
  const clock = c.clock;
  advance(c, 60000);
  assert.equal(c.clock, clock);
  assert.deepEqual(c.events, []);
  c.setMotion(true);
  advance(c, 1000);
  assert.equal(c.birds.length, 2);
});

test('resizing replaces reservations and immediately applies the mobile cap', () => {
  const c = colony();
  advance(c, 140000);
  const mobile = makePerches(390);
  c.reset(mobile.slots, mobile.cap);
  assert.equal(c.birds.length, 2);
  assert.ok(c.birds.every(b => !b.flight));
  advance(c, 140000);
  assert.equal(c.birds.length, 5);
  invariant(c);
  assert.ok(c.birds.every(b => b.slot.x >= 20 && b.slot.x < 390));
});

test('departures release their slot; repeated simulation never duplicates a perch', () => {
  let seed = 337;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const c = colony(1200, random);
  let sawLeave = false;
  for (let i = 0; i < 12000; i++) {
    c.step(250);
    invariant(c);
    sawLeave ||= c.birds.some(b => b.flight?.kind === 'leave');
  }
  assert.ok(sawLeave);
});

test('caw events have a global cooldown and are suppressed while inactive', () => {
  const c = colony(1200, () => .1);
  let previous = -Infinity;
  let calls = 0;
  for (let i = 0; i < 2000; i++) {
    for (const event of c.step(250)) {
      assert.equal(event.type, 'caw');
      assert.ok(c.clock - previous >= 10000);
      previous = c.clock; calls++;
    }
  }
  assert.ok(calls > 2);
  c.setActive(false);
  assert.deepEqual(c.step(1000), []);
});

class FakeContext {
  constructor() { this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 200; this.nodes = []; }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
  node() {
    const node = { connect: n => n, disconnect() {}, start() {},
      stop() { this.onended?.(); } };
    this.nodes.push(node);
    return node;
  }
  createBufferSource() { return this.node(); }
  createBiquadFilter() { return { ...this.node(), frequency: {}, Q: {} }; }
  createGain() { return { ...this.node(), gain: {
    setValueAtTime() {}, linearRampToValueAtTime() {}
  } }; }
}

test('audio is opt-in, single-voice, rate-limited, and stopped on disable', async () => {
  const audio = new CrowAudio(FakeContext);
  assert.equal(audio.context, null);
  assert.equal(audio.caw(), false);
  assert.equal(await audio.enable(), true);
  assert.equal(audio.caw(), true);
  assert.equal(audio.caw(), false);
  const source = [...audio.sources][0];
  source.onended();
  assert.equal(audio.caw(), false);
  audio.context.currentTime = 10;
  assert.equal(audio.caw(), true);
  audio.disable();
  assert.equal(audio.sources.size, 0);
  assert.equal(audio.enabled, false);
  assert.equal(audio.caw(), false);
});

test('late audio enable cannot revive sound after pause or hide', async () => {
  let resume;
  class SlowContext extends FakeContext {
    resume() { return new Promise(resolve => { resume = () => { this.state = 'running'; resolve(); }; }); }
  }
  const audio = new CrowAudio(SlowContext);
  const enabling = audio.enable();
  audio.disable();
  resume();
  assert.equal(await enabling, false);
  assert.equal(audio.enabled, false);
  assert.equal(audio.context.state, 'suspended');
});

test('unsupported or rejected audio is an ordinary silent fallback', async () => {
  assert.equal(await new CrowAudio(null).enable(), false);
  class DeniedContext extends FakeContext { async resume() { throw Error('denied'); } }
  assert.equal(await new CrowAudio(DeniedContext).enable(), false);
});


test('roof perches and crow bodies stay in bounds across phone, tablet, and desktop widths', () => {
  for (const width of [320, 390, 599, 600, 650, 720, 800, 844, 1024, 1440, 1920]) {
    const { slots, cap } = makePerches(width);
    assert.ok(slots.length >= cap);
    for (const kind of ['wire', 'roof', 'line']) {
      const peers = slots.filter(slot => slot.id.startsWith(kind));
      for (let i = 1; i < peers.length; i++) {
        assert.ok(peers[i].x - peers[i - 1].x >= 40);
      }
    }
    for (const slot of slots) {
      assert.ok(slot.x >= 20 && slot.x <= width - 20, `${width}: ${slot.id}`);
      assert.ok(slot.y >= 48 && slot.y <= 98);
    }
  }
});
