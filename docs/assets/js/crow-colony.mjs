// The colony uses active elapsed time: inactive tabs never catch up on return.
export function makePerches(width) {
  const mobile = width < 600;
  const pole = mobile ? 24 : Math.max(52, width * .09);
  const roof = width - (mobile ? 88 : Math.min(210, width * .18));
  const wireEnd = roof - 14;
  const slots = [];
  const count = mobile ? 3 : 8;
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / (count + 1);
    slots.push({ id: 'wire-' + i, x: pole + (wireEnd - pole) * t,
      y: 48 + 4 * t + 38 * t * (1 - t) });
  }
  const roofCount = mobile ? 2 : Math.min(4, Math.floor((width - roof) / 48));
  const roofGap = (width - roof - 42) / (roofCount - 1);
  for (let i = 0; i < roofCount; i++) {
    slots.push({ id: 'roof-' + i, x: roof + 21 + i * roofGap, y: 80 });
  }
  if (!mobile) {
    const lineCount = width < 1000 ? 2 : 4;
    for (let i = 0; i < lineCount; i++) {
      const t = .12 + i * (.66 / (lineCount - 1));
      slots.push({ id: 'line-' + i, x: width * (.34 + .25 * t),
        y: 92 + 18 * t * (1 - t) });
    }
  }
  return { slots, cap: mobile ? 5 : 12, pole, roof, wireEnd };
}

export class Colony {
  constructor(slots, cap, random = Math.random) {
    this.random = random;
    this.clock = 0;
    this.idle = 0;
    this.nextArrival = 5000;
    this.nextAntic = 8000;
    this.nextCaw = 0;
    this.sequence = 0;
    this.motion = true;
    this.active = true;
    this.events = [];
    this.reset(slots, cap);
  }

  reset(slots, cap) {
    this.slots = slots;
    this.cap = Math.min(cap, slots.length);
    this.birds = slots.slice(0, Math.min(2, this.cap)).map(slot => this.bird(slot));
    this.idle = 0;
    this.nextArrival = this.clock + 5000;
    this.nextAntic = this.clock + 8000;
    this.events = [];
  }

  bird(slot) {
    return { id: ++this.sequence, slot, flight: null, action: '', until: 0,
      facing: this.random() > .5 ? 1 : -1 };
  }

  freeSlots() {
    const reserved = new Set(this.birds.map(bird => bird.slot.id));
    return this.slots.filter(slot => !reserved.has(slot.id));
  }

  choose(items) { return items[Math.floor(this.random() * items.length)]; }

  activity() { this.idle = 0; }

  setActive(active) {
    this.active = active;
    this.idle = 0;
    this.events = [];
  }

  setMotion(motion) {
    this.motion = motion;
    if (!motion) {
      this.birds = this.birds.filter(b => b.flight?.kind !== 'leave').slice(0, 2);
      for (const bird of this.birds) { bird.flight = null; bird.action = ''; }
    }
    this.idle = 0;
    this.events = [];
  }

  startFlight(bird, from, to, kind, duration = 2300) {
    bird.flight = { from, to, kind, start: this.clock, duration };
    bird.action = '';
  }

  step(elapsed) {
    this.events = [];
    if (!this.active || !this.motion) return this.events;
    // A stalled foreground frame must not create a burst of accumulated events.
    const delta = Math.max(0, Math.min(elapsed, 1000));
    this.clock += delta;
    this.idle += delta;
    for (const bird of [...this.birds]) {
      if (bird.flight && this.clock - bird.flight.start >= bird.flight.duration) {
        if (bird.flight.kind === 'leave') {
          this.birds = this.birds.filter(b => b !== bird);
        } else {
          bird.flight = null;
          bird.action = 'settle';
          bird.until = this.clock + 600;
        }
      }
      if (bird.until <= this.clock) bird.action = '';
    }
    if (this.idle < 4500 || this.birds.some(b => b.flight)) return this.events;
    const free = this.freeSlots();
    if (this.clock >= this.nextArrival && this.birds.length < this.cap && free.length) {
      const slot = this.choose(free);
      const bird = this.bird(slot);
      const fromLeft = this.random() < .5;
      this.startFlight(bird, { x: fromLeft ? -65 : this.slots.at(-1).x + 140, y: -28 },
        slot, 'arrive');
      bird.facing = fromLeft ? 1 : -1;
      this.birds.push(bird); // The destination is reserved during the entire flight.
      this.nextArrival = this.clock + 8500 + this.random() * 5500;
      return this.events;
    }
    if (this.clock < this.nextAntic) return this.events;
    this.nextAntic = this.clock + 3800 + this.random() * 4200;
    const bird = this.choose(this.birds);
    if (!bird) return this.events;
    const choice = this.random();
    if (choice < .30 && this.clock >= this.nextCaw) {
      bird.action = 'caw';
      bird.until = this.clock + 850;
      this.nextCaw = this.clock + 10000;
      this.events.push({ type: 'caw', bird: bird.id });
    } else if (choice < .58 && free.length) {
      const destination = this.choose(free);
      const from = bird.slot;
      bird.slot = destination;
      bird.facing = destination.x > from.x ? 1 : -1;
      this.startFlight(bird, from, destination, 'hop', 1500);
    } else if (choice > .94 && this.birds.length > 3) {
      this.startFlight(bird, bird.slot, { x: -70, y: -70 }, 'leave');
    } else {
      bird.action = this.random() < .5 ? 'look' : 'ruffle';
      bird.until = this.clock + 1100;
    }
    return this.events;
  }
}
