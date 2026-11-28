import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { querySelector: () => null };
const { initialize } = await import('../../docs/assets/js/crows.mjs');

class Element {
  constructor() {
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.children = [];
    this.className = '';
    this.classList = { toggle: (name, value) => {
      const classes = new Set(this.className.split(' ').filter(Boolean));
      value ? classes.add(name) : classes.delete(name);
      this.className = [...classes].join(' ');
    } };
  }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelector() { return this.svg ||= new Element(); }
  append(element) { this.children.push(element); element.parent = this; }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  animate() {
    const animation = { playState: 'running', plays: 0,
      cancel() { this.playState = 'idle'; },
      play() { this.playState = 'running'; this.plays++; },
      pause() { this.playState = 'paused'; } };
    return this.animation = animation;
  }
}

test('controller reconciles controls, visibility, resize, and reduced motion without duplicate timers', async () => {
  const elements = new Map();
  const root = new Element();
  root.querySelector = selector => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector);
  };
  let width = 1200;
  root.getBoundingClientRect = () => ({ width });
  const doc = new Element();
  doc.hidden = false;
  doc.createElement = () => new Element();
  globalThis.document = doc;
  const win = new Element();
  globalThis.window = win;
  const motion = new Element();
  motion.matches = false;
  globalThis.matchMedia = () => motion;
  let resize;
  globalThis.ResizeObserver = class {
    constructor(callback) { resize = callback; }
    observe() {}
  };
  let time = 0;
  const originalPerformance = globalThis.performance;
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => time } });
  const originalSet = globalThis.setTimeout;
  const originalClear = globalThis.clearTimeout;
  const timers = new Map();
  let id = 0;
  globalThis.setTimeout = callback => { timers.set(++id, callback); return id; };
  globalThis.clearTimeout = timer => timers.delete(timer);
  const tick = (count = 1) => {
    for (let i = 0; i < count; i++) {
      assert.equal(timers.size, 1);
      const [key, callback] = timers.entries().next().value;
      timers.delete(key);
      time += 250;
      callback();
    }
  };
  try {
    initialize(root);
    const layer = elements.get('.crow-birds');
    const pause = elements.get('[data-crow-pause]');
    const hide = elements.get('[data-crow-hide]');
    const sound = elements.get('[data-crow-sound]');
    assert.equal(layer.children.length, 2);
    assert.equal(timers.size, 1);
    tick(20);
    assert.equal(layer.children.length, 3);
    const flight = layer.children[2].animation;
    assert.equal(flight.playState, 'running');
    // A finished browser effect must not be restarted by routine rendering.
    flight.playState = 'finished';
    tick();
    assert.ok(flight.currentTime > 0);
    assert.ok(flight.currentTime < 2300);
    assert.equal(flight.playState, 'running');
    flight.playState = 'running';
    pause.listeners.click();
    assert.equal(flight.playState, 'paused');
    assert.equal(timers.size, 0);
    assert.equal(sound.disabled, true);
    hide.listeners.click();
    pause.listeners.click(); // Resuming while hidden must not start a timer.
    assert.equal(timers.size, 0);
    hide.listeners.click();
    assert.equal(timers.size, 1);
    assert.equal(flight.playState, 'running');
    doc.hidden = true;
    doc.listeners.visibilitychange();
    assert.equal(timers.size, 0);
    assert.equal(flight.playState, 'paused');
    time += 60000;
    doc.hidden = false;
    doc.listeners.visibilitychange();
    assert.equal(timers.size, 1);
    tick();
    assert.equal(layer.children.length, 3);
    motion.matches = true;
    motion.listeners.change();
    assert.equal(timers.size, 0);
    assert.equal(layer.children.length, 2);
    assert.ok(layer.children.every(child => !child.className.includes('is-flying')));
    assert.equal(pause.disabled, true);
    assert.equal(sound.disabled, true);
    motion.matches = false;
    motion.listeners.change();
    assert.equal(timers.size, 1);
    width = 390;
    resize();
    assert.equal(layer.children.length, 2);
    assert.equal(timers.size, 1);
    win.listeners.pagehide();
    assert.equal(timers.size, 0);
    win.listeners.pageshow();
    assert.equal(timers.size, 1);
    win.listeners.pageshow();
    assert.equal(timers.size, 1);
    await sound.listeners.click(); // Unsupported audio is handled without an exception.
    assert.equal(sound.attributes['aria-pressed'], 'false');
    assert.match(elements.get('[data-crow-message]').textContent, /unavailable/);
  } finally {
    globalThis.setTimeout = originalSet;
    globalThis.clearTimeout = originalClear;
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: originalPerformance });
  }
});
