import {PlanetEngine} from './planet-engine.js';

const DISC = '#2f4bf0';
const HOLD_MS = 5000;

/** Release order: each let-go turns it into the next planet. */
const planets = {
  earth: {name: 'Earth', src: 'images/planets/earth.jpg', atmo: '#7fb4ff', tilt: 0.41, mood: 'home base'},
  mars: {name: 'Mars', src: 'images/planets/mars.jpg', atmo: '#ff9a6b', tilt: 0.44, mood: 'terraforming'},
  jupiter: {name: 'Jupiter', src: 'images/planets/jupiter.jpg', atmo: '#f1d2a8', tilt: 0.05, mood: 'biggest project yet'},
  neptune: {name: 'Neptune', src: 'images/planets/neptune.jpg', atmo: '#7aa2ff', tilt: 0.49, mood: 'far out'},
  venus: {name: 'Venus', src: 'images/planets/venus.jpg', atmo: '#ffd08a', tilt: 0.05, mood: 'running hot'},
  saturn: {name: 'Saturn', src: 'images/planets/saturn.jpg', atmo: '#f3dfae', tilt: 0.47, mood: 'lost its rings'},
};
const order = Object.keys(planets);

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------------- theme ---------------- */
const toggle = document.getElementById('theme-toggle');
const applyTheme = (t) => {
  document.documentElement.dataset.theme = t;
  toggle.setAttribute('aria-pressed', String(t === 'dark'));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0e1015' : '#e8ebf1');
};
applyTheme(document.documentElement.dataset.theme || 'light');
toggle.addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(t);
  try {
    localStorage.setItem('mw-theme', t);
  } catch {
    /* not persisted; fine */
  }
});

/* ---------------- headline fit ---------------- */
// From 768px up, size the one-line headline to span its parent exactly and publish it as --mega.
const headline = document.getElementById('headline');
const hero = headline.parentElement;
const wide = window.matchMedia('(min-width: 768px)');
const fit = () => {
  if (wide.matches) {
    headline.style.fontSize = '100px';
    const cs = getComputedStyle(hero);
    const avail = hero.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const natural = headline.offsetWidth;
    if (natural > 0) headline.style.fontSize = `${(100 * avail) / natural}px`;
  } else {
    headline.style.fontSize = '';
  }
  hero.style.setProperty('--mega', getComputedStyle(headline).fontSize);
};
fit();
document.fonts?.ready.then(fit);
new ResizeObserver(fit).observe(hero);

/* ---------------- reveals ---------------- */
const revealIO = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      revealIO.unobserve(e.target);
    }),
  {rootMargin: '0px 0px -8% 0px'},
);
document.querySelectorAll('.reveal').forEach((el) => revealIO.observe(el));

/* ---------------- nav state ---------------- */
const pills = [...document.querySelectorAll('.nav .pill')];
const navIO = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      pills.forEach((p) => p.classList.toggle('pill--on', p.getAttribute('href') === `#${e.target.id}`));
    }),
  {rootMargin: '-45% 0px -50% 0px'},
);
['work', 'experience', 'education', 'contact'].forEach((id) => navIO.observe(document.getElementById(id)));

/* ---------------- contact form (opens the visitor's mail app) ---------------- */
document.getElementById('contact-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = document.getElementById('name').value.trim();
  const email = document.getElementById('email').value.trim();
  const message = document.getElementById('message').value.trim();
  const status = document.getElementById('form-status');
  if (!name || !email || !message) {
    status.textContent = 'Please complete every field.';
    return;
  }
  status.textContent = 'Opening your email app…';
  window.location.href = `mailto:mason.tyler.wooldridge@gmail.com?subject=${encodeURIComponent(
    `Portfolio message from ${name}`,
  )}&body=${encodeURIComponent(`From: ${name} (${email})\n\n${message}`)}`;
});

/* ---------------- the planet ---------------- */
const canvas = document.getElementById('planet-canvas');
const stageEl = document.getElementById('stage');
const hit = document.getElementById('hit');
const ring = document.getElementById('grab-ring');
const hint = document.getElementById('hint');
const nameEl = document.getElementById('planet-name');
const moodEl = document.getElementById('planet-mood');
const numEl = document.getElementById('stability-num');
const barEl = document.getElementById('stability-bar');

function load(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const failed = () => document.documentElement.classList.add('no-webgl');

(async () => {
  const first = await load(planets.earth.src);
  if (!first) return failed();
  const map = new Map([['earth', {img: first, atmo: planets.earth.atmo, tilt: planets.earth.tilt}]]);

  let e;
  try {
    e = new PlanetEngine(canvas, map, 'earth', DISC);
  } catch {
    return failed();
  }
  document.documentElement.classList.add('has-webgl');

  // The rest load in the background; a planet that fails is skipped.
  const available = ['earth'];
  Promise.all(
    order.slice(1).map(async (k) => {
      const img = await load(planets[k].src);
      if (img) map.set(k, {img, atmo: planets[k].atmo, tilt: planets[k].tilt});
    }),
  ).then(() => {
    available.splice(0, available.length, ...order.filter((k) => map.has(k)));
    e.warm();
  });

  const stage = {x: 0, y: 0, size: 1};
  const layout = () => {
    const c = canvas.getBoundingClientRect();
    const r = stageEl.getBoundingClientRect();
    Object.assign(stage, {x: r.left - c.left, y: r.top - c.top, size: r.width});
    e.resize(c.width, c.height, Math.min(window.devicePixelRatio || 1, 2));
    e.setStage(stage);
    if (reduced.matches) e.still();
  };
  layout();
  const ro = new ResizeObserver(layout);
  ro.observe(canvas);
  ro.observe(stageEl);
  document.fonts?.ready.then(layout);

  // --- director ---------------------------------------------------------
  let current = 'earth';
  let mood = planets.earth.mood;
  let mode = 'neutral';
  let afterAt = 0;
  let pulls = 0;
  let reported = '';
  const downs = new Map();

  const report = () => {
    const stability = Math.round((1 - e.heat) * 100);
    const key = `${current}|${mood}|${stability}`;
    if (key === reported) return;
    reported = key;
    nameEl.textContent = planets[current].name;
    moodEl.textContent = mood;
    numEl.textContent = `${stability}%`;
    barEl.style.width = `${stability}%`;
    barEl.style.background = `color-mix(in oklab, var(--disc) ${stability}%, #e8412c)`;
  };

  const local = (ev) => {
    const c = canvas.getBoundingClientRect();
    return {x: ev.clientX - c.left, y: ev.clientY - c.top};
  };

  const setRing = (ev, over) => {
    if (ev.pointerType !== 'mouse') return;
    ring.style.transform = `translate3d(${ev.clientX}px, ${ev.clientY}px, 0)`;
    const on = over || e.held;
    ring.dataset.on = on ? '1' : '';
    ring.dataset.held = e.held ? '1' : '';
    hit.style.cursor = on ? 'none' : '';
  };

  const nextPlanet = () => {
    const i = available.indexOf(current);
    return available[(i + 1) % available.length];
  };

  const onDown = (ev) => {
    layout();
    const p = local(ev);
    const at = e.pick(p.x, p.y);
    if (!at) return;
    ev.preventDefault();
    hit.setPointerCapture(ev.pointerId);
    e.grab(ev.pointerId, at.u, at.v, p.x, p.y);
    downs.set(ev.pointerId, {t: performance.now(), x: p.x, y: p.y, moved: 0, u: at.u, v: at.v});
    mood = 'under tidal stress';
    mode = 'held';
    if (reduced.matches) e.start();
    report();
    setRing(ev, true);
  };

  const onMove = (ev) => {
    const p = local(ev);
    const d = downs.get(ev.pointerId);
    if (d) {
      d.moved = Math.max(d.moved, Math.hypot(p.x - d.x, p.y - d.y));
      e.drag(ev.pointerId, p.x, p.y);
    }
    setRing(ev, !!e.pick(p.x, p.y));
  };

  const onUp = (ev) => {
    const d = downs.get(ev.pointerId);
    if (!d) return;
    downs.delete(ev.pointerId);
    e.release(ev.pointerId);
    setRing(ev, !!e.pick(local(ev).x, local(ev).y));
    if (downs.size) return;
    const tap = performance.now() - d.t < 240 && d.moved < 8;
    if (tap) {
      e.poke(d.u, d.v);
      mood = 'meteor strike';
    } else {
      pulls += 1;
      hint.classList.add('is-gone');
      if (e.heat > 0.8) {
        e.kick(6);
        mood = 'knocked out of orbit';
      } else {
        current = nextPlanet();
        e.setPlanet(current);
        mood = planets[current].mood;
      }
    }
    mode = 'after';
    afterAt = performance.now();
    report();
  };

  // Touch: block page scroll only when the finger lands on the planet.
  const onTouchStart = (ev) => {
    const c = canvas.getBoundingClientRect();
    const t = ev.touches[0];
    if (t && e.pick(t.clientX - c.left, t.clientY - c.top)) ev.preventDefault();
  };

  // Idle: the planet leans its spin toward the cursor.
  const onWindowMove = (ev) => {
    if (ev.pointerType !== 'mouse') return;
    const p = local(ev);
    e.setLean((p.x - (stage.x + stage.size / 2)) / (stage.size * 0.9));
  };

  hit.addEventListener('pointerdown', onDown);
  hit.addEventListener('pointermove', onMove);
  hit.addEventListener('pointerup', onUp);
  hit.addEventListener('pointercancel', onUp);
  hit.addEventListener('pointerleave', () => (ring.dataset.on = ''));
  hit.addEventListener('touchstart', onTouchStart, {passive: false});
  window.addEventListener('pointermove', onWindowMove, {passive: true});

  setInterval(() => {
    if (mode === 'after' && !e.held && performance.now() - afterAt > HOLD_MS) {
      mode = 'neutral';
      mood = planets[current].mood;
    }
    report();
  }, 120);

  // Only run the loop while the hero is on screen; under reduced motion, draw stills
  // except while the visitor is actually pulling.
  let visible = true;
  const run = () => {
    if (visible && !reduced.matches) e.start();
    else if (!e.held) e.stop();
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  }).observe(canvas);
  reduced.addEventListener?.('change', run);
  if (reduced.matches) {
    e.still();
    // Keep animating briefly after a pull so the spring can settle, then stop.
    hit.addEventListener('pointerup', () => setTimeout(() => !e.held && (e.stop(), e.still()), 1800));
  }
  run();
  report();
})();
