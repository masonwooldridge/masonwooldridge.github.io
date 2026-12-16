/**
 * Taffy-planet renderer, ported from the Otis stretch-face engine (raw WebGL2).
 *
 * The stage is a dense grid in a square UV space. Every grab drags the vertices
 * around its anchor by a gaussian of their rest distance, so a long pull draws
 * the planet out into a tapering tube; let go and a damped spring snaps it back
 * with a wobble. Instead of a photo, the fragment shader shades a sphere from an
 * equirectangular planet texture, and `heat` (Otis's flush) makes it glow molten
 * the longer it is mistreated.
 */

const GRID = 128;
const SLOTS = 4;
const SIGMA = 0.072; // grab falloff, in stage UV
const SPRING = 260;
const DAMPING = 11;
const FADE = 0.22; // planet crossfade, seconds

/** Landmarks in stage UV (0–1, v from the top). The planet breaks out over the disc's top edge. */
export const rig = {
  disc: {x: 0.5, y: 0.58, r: 0.41},
  planet: {x: 0.5, y: 0.45, r: 0.31},
};

const planetVert = `#version 300 es
in vec2 aUv;
uniform vec2 uView;
uniform vec3 uStage;
uniform vec4 uGrab[${SLOTS}];
out vec2 vUv;
out float vStretch;
void main() {
  vec2 p = uStage.xy + aUv * uStage.z;
  float s = 0.0;
  for (int i = 0; i < ${SLOTS}; i++) {
    vec2 d = aUv - uGrab[i].xy;
    float len = length(uGrab[i].zw) / uStage.z;
    float sig = ${SIGMA} * (1.0 + 0.35 * len);
    float w = exp(-dot(d, d) / (2.0 * sig * sig));
    p += uGrab[i].zw * w;
    s += w * len;
  }
  vUv = aUv;
  vStretch = s;
  vec2 c = p / uView * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

const planetFrag = `#version 300 es
precision highp float;
in vec2 vUv;
in float vStretch;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uMix;
uniform vec4 uPlanet;   // x, y, r, antialias width
uniform vec2 uSpin;     // spin of A, spin of B (radians)
uniform vec2 uTilt;     // axial tilt of A, B
uniform vec3 uAtmoA;
uniform vec3 uAtmoB;
uniform float uLod;
uniform float uHeat;
out vec4 outColor;

const float PI = 3.14159265;

vec3 shade(sampler2D tex, vec3 n, float spin, float tilt) {
  float ct = cos(tilt), st = sin(tilt);
  vec3 m = vec3(ct * n.x - st * n.y, st * n.x + ct * n.y, n.z);
  float lon = atan(m.x, m.z) + spin;
  float lat = asin(clamp(m.y, -1.0, 1.0));
  vec2 tc = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  return textureLod(tex, tc, uLod).rgb;
}

void main() {
  vec2 q = (vUv - uPlanet.xy) / uPlanet.z;
  float d = length(q);
  float a = 1.0 - smoothstep(1.0 - uPlanet.w, 1.0 + uPlanet.w, d);
  if (a <= 0.0) discard;
  vec3 n = vec3(q.x, -q.y, sqrt(max(0.0, 1.0 - d * d)));

  vec3 albedo = mix(shade(uA, n, uSpin.x, uTilt.x), shade(uB, n, uSpin.y, uTilt.y), uMix);
  vec3 atmo = mix(uAtmoA, uAtmoB, uMix);

  // Lit from the upper left so the night side separates the planet from the disc.
  vec3 L = normalize(vec3(-0.55, 0.55, 0.65));
  float diff = max(dot(n, L), 0.0);
  vec3 rgb = albedo * (0.07 + 1.05 * diff);
  float rim = pow(1.0 - n.z, 2.6);
  rgb += atmo * rim * (0.25 + 0.85 * smoothstep(-0.2, 0.6, dot(n, L)));

  // Heat: the longer it's held, the more it glows molten; stretched skin glows hottest.
  float h = clamp(uHeat + clamp(vStretch * 0.7, 0.0, 0.45), 0.0, 1.0);
  float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
  vec3 molten = mix(vec3(0.55, 0.06, 0.02), vec3(1.0, 0.62, 0.18), smoothstep(0.15, 0.75, lum));
  rgb = mix(rgb, molten * (0.55 + 0.6 * diff) + vec3(0.25, 0.05, 0.0) * rim, smoothstep(0.0, 1.0, h) * 0.85);

  outColor = vec4(rgb * a, a);
}`;

const discVert = `#version 300 es
in vec2 aUv;
uniform vec2 uView;
uniform vec3 uStage;
uniform vec3 uDisc;
out vec2 vP;
void main() {
  vP = (aUv * 2.0 - 1.0) * (uDisc.z + 0.01);
  vec2 p = uStage.xy + (uDisc.xy + vP) * uStage.z;
  vec2 c = p / uView * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

const discFrag = `#version 300 es
precision highp float;
in vec2 vP;
uniform vec3 uDisc;
uniform float uAa;
uniform vec3 uColor;
uniform float uTime;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float a = 1.0 - smoothstep(uDisc.z - uAa, uDisc.z + uAa, length(vP));
  // A sparse field of twinkling stars inside the disc.
  vec2 g = vP * 34.0;
  vec2 cell = floor(g);
  float r = hash(cell);
  vec2 off = vec2(hash(cell + 7.1), hash(cell + 3.3)) - 0.5;
  float star = r > 0.9 ? smoothstep(0.09, 0.0, length(fract(g) - 0.5 - off * 0.6)) : 0.0;
  star *= 0.45 + 0.55 * sin(uTime * (1.0 + r * 2.0) + r * 40.0);
  vec3 rgb = uColor + vec3(max(star, 0.0)) * 0.75;
  outColor = vec4(rgb * a, a);
}`;

function compile(gl, vs, fs) {
  const prog = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
  return prog;
}

function uniforms(gl, prog, names) {
  return Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export class PlanetEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Map<string, {img: HTMLImageElement, atmo: string, tilt: number}>} planets
   * @param {string} first
   * @param {string} discColor
   */
  constructor(canvas, planets, first, discColor) {
    const gl = canvas.getContext('webgl2', {premultipliedAlpha: true, antialias: true, alpha: true});
    if (!gl) throw new Error('webgl2');
    this.canvas = canvas;
    this.gl = gl;
    this.planets = planets;
    this.textures = new Map();
    this.heat = 0;
    this.spin = 0;
    this.spinA = 0;
    this.spinB = 0;
    this.spinBoost = 0;
    this.lean = 0; // cursor-driven extra spin target
    this.leanNow = 0;
    this.texA = this.texB = first;
    this.mix = 1;
    this.lastHeld = 0;
    this.raf = 0;
    this.last = 0;
    this.time = 0;
    this.stage = {x: 0, y: 0, size: 1};
    this.view = {w: 1, h: 1, dpr: 1};
    this.discColor = hex(discColor);
    this.slots = Array.from({length: SLOTS}, () => ({
      pointer: null, ax: 0, ay: 0, ox: 0, oy: 0, vx: 0, vy: 0, tx: 0, ty: 0, live: false,
    }));

    this.prog = compile(gl, planetVert, planetFrag);
    this.disc = compile(gl, discVert, discFrag);
    this.pu = uniforms(gl, this.prog, ['uView', 'uStage', 'uGrab', 'uA', 'uB', 'uMix', 'uPlanet', 'uSpin', 'uTilt', 'uAtmoA', 'uAtmoB', 'uLod', 'uHeat']);
    this.du = uniforms(gl, this.disc, ['uView', 'uStage', 'uDisc', 'uAa', 'uColor', 'uTime']);

    // Grid mesh in UV space; the vertex shader places and warps it.
    const n = GRID + 1;
    const uv = new Float32Array(n * n * 2);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        uv[(y * n + x) * 2] = x / GRID;
        uv[(y * n + x) * 2 + 1] = y / GRID;
      }
    const idx = new Uint16Array(GRID * GRID * 6);
    let k = 0;
    for (let y = 0; y < GRID; y++)
      for (let x = 0; x < GRID; x++) {
        const a = y * n + x;
        idx.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], k);
        k += 6;
      }
    this.indexCount = idx.length;
    this.meshVao = this.vao(this.prog, uv, idx);
    this.discVao = this.vao(this.disc, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), null);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.texture(first);
  }

  vao(prog, data, idx) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aUv');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    if (idx) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  texture(key) {
    let tex = this.textures.get(key);
    if (tex) return tex;
    const gl = this.gl;
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.planets.get(key).img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(key, tex);
    return tex;
  }

  /** Upload the remaining planets one per idle slot so the first swap never hitches. */
  warm() {
    const keys = [...this.planets.keys()].filter((k) => !this.textures.has(k));
    const next = () => {
      const k = keys.shift();
      if (!k) return;
      this.texture(k);
      setTimeout(next, 40);
    };
    next();
  }

  resize(w, h, dpr) {
    this.view = {w, h, dpr};
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  setStage(stage) {
    this.stage = stage;
  }

  setPlanet(key) {
    if (key === this.texB) return;
    if (this.mix >= 0.5) {
      this.texA = this.texB;
      this.spinA = this.spinB;
    }
    this.texB = key;
    this.spinB = Math.random() * Math.PI * 2;
    this.mix = 0;
  }

  /** Cursor lean: -1 (left) … 1 (right); the planet turns toward the cursor. */
  setLean(x) {
    this.lean = Math.max(-1, Math.min(1, x));
  }

  /** Send it spinning (used when it's knocked out of orbit). */
  kick(amount) {
    this.spinBoost += amount;
  }

  displace(u, v) {
    let dx = 0;
    let dy = 0;
    for (const s of this.slots) {
      if (!s.live) continue;
      const len = Math.hypot(s.ox, s.oy) / this.stage.size;
      const sig = SIGMA * (1 + 0.35 * len);
      const w = Math.exp(-((u - s.ax) ** 2 + (v - s.ay) ** 2) / (2 * sig * sig));
      dx += s.ox * w;
      dy += s.oy * w;
    }
    return [dx, dy];
  }

  /** Rest UV under a canvas point (undoing any wobble in flight), or null if it misses the planet. */
  pick(px, py) {
    const {x, y, size} = this.stage;
    let u = (px - x) / size;
    let v = (py - y) / size;
    for (let i = 0; i < 5; i++) {
      const [dx, dy] = this.displace(u, v);
      u = (px - dx - x) / size;
      v = (py - dy - y) / size;
    }
    const {planet} = rig;
    return Math.hypot(u - planet.x, v - planet.y) < planet.r ? {u, v} : null;
  }

  grab(pointer, u, v, px, py) {
    const free =
      this.slots.find((s) => !s.live) ??
      this.slots.filter((s) => s.pointer === null).sort((a, b) => Math.hypot(a.ox, a.oy) - Math.hypot(b.ox, b.oy))[0];
    if (!free) return;
    Object.assign(free, {pointer, ax: u, ay: v, ox: 0, oy: 0, vx: 0, vy: 0, live: true});
    this.drag(pointer, px, py);
  }

  drag(pointer, px, py) {
    const s = this.slots.find((s) => s.pointer === pointer);
    if (!s) return;
    const {x, y, size} = this.stage;
    // Clamp to the canvas, then rubber-band so the pull gets heavier the further it goes.
    const cx = Math.min(Math.max(px, 4), this.view.w - 4);
    const cy = Math.min(Math.max(py, 4), this.view.h - 4);
    const tx = cx - (x + s.ax * size);
    const ty = cy - (y + s.ay * size);
    const len = Math.hypot(tx, ty);
    const max = size * 1.1;
    const k = len > 0 ? (max * Math.tanh(len / max)) / len : 0;
    s.tx = tx * k;
    s.ty = ty * k;
  }

  release(pointer) {
    const s = this.slots.find((s) => s.pointer === pointer);
    if (s) s.pointer = null;
  }

  /** A tap: no stretch, just a jolt so the planet jiggles. */
  poke(u, v) {
    const s = this.slots.find((s) => !s.live);
    if (!s) return;
    const size = this.stage.size;
    Object.assign(s, {pointer: null, ax: u, ay: v, ox: 0, oy: 0, vx: (0.5 - u) * size * 2.2, vy: size * 0.9, live: true});
  }

  get held() {
    return this.slots.some((s) => s.pointer !== null);
  }

  get stretch() {
    return Math.max(0, ...this.slots.map((s) => (s.live ? Math.hypot(s.ox, s.oy) / this.stage.size : 0)));
  }

  start() {
    if (this.raf) return;
    const tick = (t) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min((t - (this.last || t)) / 1000, 1 / 30);
      this.last = t;
      this.step(dt, t);
      this.draw();
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }

  /** Draw a single still frame (reduced motion). */
  still() {
    this.mix = 1;
    this.texA = this.texB;
    this.spinA = this.spinB;
    this.draw();
  }

  step(dt, now) {
    this.time += dt;
    for (const s of this.slots) {
      if (!s.live) continue;
      if (s.pointer !== null) {
        const nx = s.ox + (s.tx - s.ox) * Math.min(1, dt * 38);
        const ny = s.oy + (s.ty - s.oy) * Math.min(1, dt * 38);
        s.vx = dt > 0 ? (nx - s.ox) / dt : 0;
        s.vy = dt > 0 ? (ny - s.oy) / dt : 0;
        s.ox = nx;
        s.oy = ny;
        continue;
      }
      const h = dt / 3;
      for (let i = 0; i < 3; i++) {
        s.vx += (-SPRING * s.ox - DAMPING * s.vx) * h;
        s.vy += (-SPRING * s.oy - DAMPING * s.vy) * h;
        s.ox += s.vx * h;
        s.oy += s.vy * h;
      }
      if (Math.hypot(s.ox, s.oy) < 0.25 && Math.hypot(s.vx, s.vy) < 6) s.live = false;
    }

    if (this.held) {
      this.lastHeld = now;
      this.heat = Math.min(1, this.heat + dt * 0.14 * Math.min(1, this.stretch / 0.4 + 0.15));
    } else if (now - this.lastHeld > 1600) {
      this.heat = Math.max(0, this.heat - dt * 0.07);
    }

    // Slow rotation, plus a lean toward the cursor and any knock-out spin.
    this.leanNow += (this.lean - this.leanNow) * Math.min(1, dt * 3);
    this.spinBoost *= Math.exp(-dt * 0.9);
    const w = 0.12 + this.leanNow * 0.5 + this.spinBoost;
    this.spinA += w * dt;
    this.spinB += w * dt;

    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + dt / FADE);
      if (this.mix >= 1) {
        this.texA = this.texB;
        this.spinA = this.spinB;
      }
    }
  }

  draw() {
    const gl = this.gl;
    const {w, h, dpr} = this.view;
    const {x, y, size} = this.stage;
    const {disc, planet} = rig;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.disc);
    gl.uniform2f(this.du.uView, w, h);
    gl.uniform3f(this.du.uStage, x, y, size);
    gl.uniform3f(this.du.uDisc, disc.x, disc.y, disc.r);
    gl.uniform1f(this.du.uAa, 1 / (size * dpr));
    gl.uniform3f(this.du.uColor, ...this.discColor);
    gl.uniform1f(this.du.uTime, this.time);
    gl.bindVertexArray(this.discVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const A = this.planets.get(this.texA);
    const B = this.planets.get(this.texB);
    const diameter = Math.max(1, planet.r * 2 * size * dpr);
    gl.useProgram(this.prog);
    gl.uniform2f(this.pu.uView, w, h);
    gl.uniform3f(this.pu.uStage, x, y, size);
    const g = new Float32Array(SLOTS * 4);
    this.slots.forEach((s, i) => s.live && g.set([s.ax, s.ay, s.ox, s.oy], i * 4));
    gl.uniform4fv(this.pu.uGrab, g);
    gl.uniform4f(this.pu.uPlanet, planet.x, planet.y, planet.r, 1.5 / (planet.r * size * dpr));
    gl.uniform2f(this.pu.uSpin, this.spinA, this.spinB);
    gl.uniform2f(this.pu.uTilt, A.tilt, B.tilt);
    gl.uniform3f(this.pu.uAtmoA, ...hex(A.atmo));
    gl.uniform3f(this.pu.uAtmoB, ...hex(B.atmo));
    gl.uniform1f(this.pu.uLod, Math.max(0, Math.log2(A.img.width / 2 / diameter)));
    gl.uniform1f(this.pu.uHeat, this.heat);
    gl.uniform1f(this.pu.uMix, this.mix);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture(this.texA));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texture(this.texB));
    gl.uniform1i(this.pu.uA, 0);
    gl.uniform1i(this.pu.uB, 1);
    gl.bindVertexArray(this.meshVao);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  destroy() {
    this.stop();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
