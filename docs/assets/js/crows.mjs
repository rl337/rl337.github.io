import { Colony, makePerches } from './crow-colony.mjs';
import { CrowAudio } from './crow-audio.mjs';

const root = document.querySelector('.crow-neighborhood');
if (root) initialize(root);

function birdArt() {
  return `<svg viewBox="0 0 64 56" focusable="false">
    <g class="crow-body">
      <path d="M21 31L5 39l14-1-6 6 19-8z"/>
      <path d="M20 31c-3-9 3-17 11-18 11-2 17 6 14 16-2 9-18 13-25 2z"/>
      <path class="crow-wing" d="M19 27c2-9 12-13 21-7l-6 14-15 1 5-5z"/>
      <g class="crow-head">
        <path d="M32 20c-4-6-1-14 6-15 7-1 12 5 10 11l-5 11z"/>
        <path class="crow-beak" d="M45 10l15 5-15 2z"/>
        <path class="crow-beak-lower" d="M45 16l13-1-12 5z"/>
        <path class="crow-mouth" d="M47 15h9"/>
        <circle class="crow-eye" cx="42.5" cy="11.5" r="1.25"/>
      </g>
    </g>
    <path class="crow-feet" d="M29 36l-1 8m-4 0h8m5-9 1 9m-4 0h8"/>
  </svg>`;
}

function scenery(width, layout) {
  const { pole: p, roof: r, wireEnd: end } = layout;
  const line = width >= 600 ? `
    <path class="crow-clothesline" d="M${width * .34} 92Q${width * .465} 101 ${width * .59} 92"/>
    <path class="crow-laundry" d="M${width * .41} 95l-4 12 15 2 1-13z"/>
    <path class="crow-laundry crow-laundry-blue" d="M${width * .47} 96l-2 12 18 0-3-12z"/>` : '';
  return `<ellipse class="crow-wash" cx="${width * .42}" cy="82" rx="${width * .35}" ry="65"/>
    <path class="crow-wire" d="M${p} 48Q${(p + end) / 2} 69 ${end} 52"/>
    <path class="crow-pole" d="M${p} 114V34M${p - 20} 45H${p + 20}M${p - 13} 36V49M${p + 13} 36V49"/>
    <path class="crow-building" d="M${r} 114V80H${width}V114"/>
    <path class="crow-ledge" d="M${r - 7} 80H${width}M${r} 85H${width}"/>
    ${line}`;
}

export function initialize(root) {
  const drawing = root.querySelector('.crow-scenery');
  const layer = root.querySelector('.crow-birds');
  const controls = root.querySelector('.crow-controls');
  const soundButton = root.querySelector('[data-crow-sound]');
  const pauseButton = root.querySelector('[data-crow-pause]');
  const hideButton = root.querySelector('[data-crow-hide]');
  const caption = root.querySelector('[data-crow-caption]');
  const message = root.querySelector('[data-crow-message]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const audio = new CrowAudio();
  const birds = new Map();
  let width = 0;
  let colony;
  let paused = false;
  let hidden = false;
  let active = false;
  let sound = false;
  let soundRequest = 0;
  let timer = null;
  let previous = performance.now();

  function resize() {
    const nextWidth = Math.round(root.getBoundingClientRect().width);
    if (!nextWidth || nextWidth === width) return;
    width = nextWidth;
    const layout = makePerches(width);
    drawing.setAttribute('viewBox', `0 0 ${width} 112`);
    drawing.innerHTML = scenery(width, layout);
    for (const view of birds.values()) { view.animation?.cancel(); view.element.remove(); }
    birds.clear();
    if (colony) colony.reset(layout.slots, layout.cap);
    else colony = new Colony(layout.slots, layout.cap);
    colony.setMotion(!reduced.matches);
    colony.setActive(active);
    render();
  }

  const transform = (point) => `translate(${point.x - 24}px, ${point.y - 33}px)`;

  function render() {
    const living = new Set(colony.birds.map(bird => bird.id));
    for (const [id, view] of birds) {
      if (!living.has(id)) {
        view.animation?.cancel(); view.element.remove(); birds.delete(id);
      }
    }
    for (const bird of colony.birds) {
      let view = birds.get(bird.id);
      if (!view) {
        const element = document.createElement('span');
        element.className = 'crow';
        element.innerHTML = birdArt();
        layer.append(element);
        view = { element, flight: null, animation: null };
        birds.set(bird.id, view);
      }
      const element = view.element;
      element.querySelector('svg').style.transform = `scaleX(${bird.facing})`;
      element.className = 'crow' + (bird.flight ? ' is-flying' : '') +
        (bird.action ? ' is-' + bird.action : '');
      if (bird.flight && view.flight !== bird.flight) {
        view.animation?.cancel();
        const { from, to, duration } = bird.flight;
        const arc = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 38 };
        element.style.transform = transform(to);
        if (typeof element.animate === 'function') {
          view.animation = element.animate([
            { transform: transform(from) },
            { transform: transform(arc), offset: .48 },
            { transform: transform(to) }
          ], { duration, easing: 'cubic-bezier(.25,.4,.3,1)', fill: 'both' });
        }
        view.animation?.pause();
        view.flight = bird.flight;
      } else if (!bird.flight) {
        view.animation?.cancel(); view.animation = null; view.flight = null;
        element.style.transform = transform(bird.slot);
      }
      if (view.animation) {
        // WAAPI interpolates between ticks; the colony owns elapsed active time.
        const elapsed = Math.min(bird.flight.duration, colony.clock - bird.flight.start);
        view.animation.currentTime = elapsed;
        if (active && elapsed < bird.flight.duration) {
          if (view.animation.playState !== 'running') view.animation.play();
        } else if (view.animation.playState === 'running') view.animation.pause();
      }
    }
    caption.textContent = reduced.matches ? 'Still crows · reduced motion' :
      paused ? 'The neighborhood is taking a breather.' :
      colony.birds.length >= 8 ? 'A murder, in the nicest possible sense.' :
      'A little company while you read.';
  }

  function silence() {
    ++soundRequest;
    sound = false;
    audio.disable();
    soundButton.textContent = 'Sound off';
    soundButton.setAttribute('aria-pressed', 'false');
    soundButton.disabled = !active;
  }

  function tick() {
    timer = null;
    if (!active) return;
    const now = performance.now();
    const events = colony.step(now - previous);
    previous = now;
    render();
    if (sound) for (const event of events) if (event.type === 'caw') audio.caw();
    timer = setTimeout(tick, 250);
  }

  function reconcile() {
    const next = !paused && !hidden && !document.hidden && !reduced.matches;
    if (next !== active) {
      active = next;
      colony.setActive(active);
      clearTimeout(timer); timer = null;
      previous = performance.now();
      if (active) timer = setTimeout(tick, 250);
      else silence();
    }
    root.classList.toggle('is-paused', !active);
    root.classList.toggle('is-hidden', hidden);
    pauseButton.disabled = reduced.matches;
    pauseButton.textContent = reduced.matches ? 'Still crows' : paused ? 'Resume crows' : 'Pause crows';
    pauseButton.setAttribute('aria-pressed', String(paused || reduced.matches));
    soundButton.disabled = !active;
    hideButton.textContent = hidden ? 'Show scene' : 'Hide scene';
    hideButton.setAttribute('aria-expanded', String(!hidden));
    render();
  }

  soundButton.addEventListener('click', async () => {
    if (sound) { silence(); return; }
    const request = ++soundRequest;
    soundButton.disabled = true;
    try {
      const enabled = await audio.enable();
      if (request !== soundRequest) return;
      if (enabled && active) {
        sound = true;
        message.textContent = '';
        soundButton.textContent = 'Sound on';
        soundButton.setAttribute('aria-pressed', 'true');
      } else {
        silence();
        message.textContent = active ? 'Sound is unavailable in this browser.' : '';
      }
    } finally {
      if (request === soundRequest) soundButton.disabled = !active;
    }
  });
  pauseButton.addEventListener('click', () => { paused = !paused; reconcile(); });
  hideButton.addEventListener('click', () => { hidden = !hidden; reconcile(); });
  document.addEventListener('visibilitychange', reconcile);
  window.addEventListener('pagehide', () => {
    clearTimeout(timer); timer = null; active = false;
    colony.setActive(false); silence();
    root.classList.toggle('is-paused', true); render();
  });
  window.addEventListener('pageshow', reconcile);
  reduced.addEventListener('change', () => { colony.setMotion(!reduced.matches); reconcile(); });
  // Scrolling and deliberate interaction postpone arrivals; pointer motion alone does not.
  window.addEventListener('scroll', () => colony.activity(), { passive: true });
  document.addEventListener('keydown', () => colony.activity());
  document.addEventListener('pointerdown', () => colony.activity(), { passive: true });
  const observer = new ResizeObserver(resize);
  resize();
  observer.observe(root);
  controls.hidden = false;
  reconcile();
}
