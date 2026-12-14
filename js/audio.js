// Zvuky generované přímo ve Web Audio API – žádné soubory, žádné licence.
//
// Signál (začátek / konec meditace) se skládá z opakovaných úderů daného
// nástroje, které procházejí společným "master" zesilovačem. Ten začíná
// skoro neslyšně a exponenciálně (tj. pro ucho rovnoměrně) se zesiluje až
// na cílovou hlasitost, chvíli drží a na konci plynule dozní.
//
// Signály jde naplánovat dopředu na hodinách AudioContextu, takže zazní
// přesně i ve chvíli, kdy prohlížeč přibrzdí JavaScriptové časovače.

const FLOOR = 0.0003; // výchozí "skoro ticho" (~ -70 dB)

let ctx = null;
let out = null;

export const SOUNDS = [
  { id: 'bowl', name: 'Tibetská mísa', desc: 'Opakované jemné údery' },
  { id: 'singing', name: 'Zpívající mísa', desc: 'Táhlý, pomalu vlnící se tón' },
  { id: 'gong', name: 'Gong', desc: 'Hluboký a plný' },
  { id: 'bell', name: 'Zvonek', desc: 'Jasný, jemný zvonek' },
  { id: 'chimes', name: 'Zvonkohra', desc: 'Volně plynoucí vysoké tóny' },
];

// ---------------------------------------------------------------- nástroje

// r = poměr k základní frekvenci, g = hlasitost, d = doba doznění (s),
// beat = rozladění druhého hlasu v Hz (pomalé "vlnění" typické pro mísy)
const BOWL = [
  { r: 1, g: 0.5, d: 9, beat: 1.3 },
  { r: 2.71, g: 0.3, d: 7, beat: 2.2 },
  { r: 5.12, g: 0.14, d: 4.5 },
  { r: 8.33, g: 0.07, d: 3 },
  { r: 12.1, g: 0.03, d: 2 },
];

const GONG = [
  { r: 1, g: 0.45, d: 12, beat: 0.6, a: 0.04 },
  { r: 1.53, g: 0.3, d: 10, a: 0.05 },
  { r: 2.07, g: 0.25, d: 9, beat: 1.1, a: 0.05 },
  { r: 2.61, g: 0.18, d: 8, a: 0.06 },
  { r: 3.33, g: 0.14, d: 6, a: 0.07 },
  { r: 4.12, g: 0.1, d: 5, a: 0.08 },
  { r: 5.4, g: 0.06, d: 4, a: 0.08 },
  { r: 6.93, g: 0.04, d: 3, a: 0.1 },
];

const BELL = [
  { r: 1, g: 0.4, d: 5, beat: 0.8 },
  { r: 2, g: 0.18, d: 3.5 },
  { r: 2.42, g: 0.14, d: 3 },
  { r: 3.0, g: 0.08, d: 2.2 },
  { r: 4.2, g: 0.04, d: 1.5 },
];

const CHIME = [
  { r: 1, g: 0.3, d: 3.5 },
  { r: 2.76, g: 0.08, d: 1.8 },
  { r: 5.4, g: 0.03, d: 0.9 },
];

const CHIME_NOTES = [1047, 1175, 1319, 1568, 1760, 2093, 2349]; // pentatonika

function strike(c, dest, t, base, partials, amp, nodes) {
  for (const p of partials) {
    const voices = p.beat ? [0, p.beat] : [0];
    for (const detune of voices) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = base * p.r + detune;
      const g = c.createGain();
      const peak = (amp * p.g) / voices.length;
      const atk = p.a ?? 0.006;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p.d);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + p.d + 0.05);
      o._stopAt = t + p.d + 0.05;
      nodes.push(o);
    }
  }
}

function drone(c, dest, t0, end, nodes) {
  const bus = c.createGain();
  bus.gain.value = 0.7;
  bus.connect(dest);
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.18;
  const lfoGain = c.createGain();
  lfoGain.gain.value = 0.22;
  lfo.connect(lfoGain).connect(bus.gain);
  lfo.start(t0);
  lfo.stop(end + 0.2);
  lfo._stopAt = end + 0.2;
  nodes.push(lfo);
  const parts = [
    [196, 0.32], [197.1, 0.18], [393, 0.12], [394.4, 0.08], [588.5, 0.05], [784, 0.03],
  ];
  for (const [f, gain] of parts) {
    const o = c.createOscillator();
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.value = gain;
    o.connect(g).connect(bus);
    o.start(t0);
    o.stop(end + 0.2);
    o._stopAt = end + 0.2;
    nodes.push(o);
  }
  strike(c, dest, t0, 196, BOWL, 0.3, nodes);
}

const DEFS = {
  bowl: {
    level: 1.4,
    schedule(c, d, t0, end, nodes) {
      for (let t = t0; t < end - 2; t += 4.5) strike(c, d, t, 196, BOWL, 0.5, nodes);
    },
    single(c, d, t, nodes) {
      strike(c, d, t, 196, BOWL, 0.5, nodes);
    },
  },
  singing: {
    level: 0.5,
    schedule(c, d, t0, end, nodes) {
      drone(c, d, t0, end, nodes);
    },
    single(c, d, t, nodes) {
      strike(c, d, t, 196, BOWL, 0.5, nodes);
    },
  },
  gong: {
    level: 1.5,
    schedule(c, d, t0, end, nodes) {
      for (let t = t0; t < end - 3; t += 7) strike(c, d, t, 73, GONG, 0.45, nodes);
    },
    single(c, d, t, nodes) {
      strike(c, d, t, 73, GONG, 0.45, nodes);
    },
  },
  bell: {
    level: 1.9,
    schedule(c, d, t0, end, nodes) {
      let i = 0;
      for (let t = t0; t < end - 1.5; t += 3.5, i++) {
        strike(c, d, t, i % 2 ? 494 : 587, BELL, 0.5, nodes);
      }
    },
    single(c, d, t, nodes) {
      strike(c, d, t, 587, BELL, 0.5, nodes);
    },
  },
  chimes: {
    level: 1.4,
    schedule(c, d, t0, end, nodes) {
      let t = t0;
      while (t < end - 1) {
        const f = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];
        strike(c, d, t, f, CHIME, 0.45 + Math.random() * 0.25, nodes);
        t += 0.45 + Math.random() * 0.9;
      }
    },
    single(c, d, t, nodes) {
      strike(c, d, t, 1568, CHIME, 0.6, nodes);
      strike(c, d, t + 0.35, 1175, CHIME, 0.6, nodes);
    },
  },
};

// ---------------------------------------------------------------- výstup

export function volToGain(v) {
  const x = Math.min(100, Math.max(0, v)) / 100;
  return x * x; // vnímaná hlasitost je zhruba kvadratická
}

export function makeOutput(c) {
  // jemný limiter, aby se překrývající údery nikdy nezkreslily
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -8;
  comp.knee.value = 6;
  comp.ratio.value = 10;
  comp.attack.value = 0.003;
  comp.release.value = 0.3;
  comp.connect(c.destination);
  return comp;
}

function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'playback' });
    out = makeOutput(ctx);
  }
  return ctx;
}

/** Musí se zavolat z obsluhy ťuknutí – mobilní prohlížeče jinak zvuk nepustí. */
export function unlock() {
  try {
    // iOS 17+: hrát i při zapnutém tichém režimu
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch { /* nepodporováno */ }
  const c = getCtx();
  if (c.state !== 'running') c.resume().catch(() => {});
  const buf = c.createBuffer(1, 1, c.sampleRate);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(c.destination);
  src.start();
}

export function resume() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

function makeHandle(c, g, nodes, t0, end) {
  let stopTimer = 0;
  const h = {
    t0,
    end,
    done: false,
    /** Signál už začal hrát (nebo začne během pár ms). */
    isDue() {
      return c.currentTime >= t0 - 0.3;
    },
    /** Zastaví signál; pokud ještě nezačal, prostě ho zruší. */
    stop(fade = 0.6) {
      if (h.done) return;
      const now = c.currentTime;
      if (now < t0 || fade <= 0) {
        kill();
        return;
      }
      try {
        if (g.gain.cancelAndHoldAtTime) {
          g.gain.cancelAndHoldAtTime(now);
        } else {
          const v = g.gain.value;
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(Math.max(FLOOR, v), now);
        }
        g.gain.exponentialRampToValueAtTime(FLOOR, now + fade);
      } catch { /* ignore */ }
      clearTimeout(stopTimer);
      stopTimer = setTimeout(kill, fade * 1000 + 100);
    },
  };
  function kill() {
    if (h.done) return;
    h.done = true;
    clearTimeout(stopTimer);
    for (const n of nodes) {
      try { n.stop(); } catch { /* už zastaveno */ }
      try { n.disconnect(); } catch { /* ignore */ }
    }
    try { g.disconnect(); } catch { /* ignore */ }
  }
  // úklid po posledním dohraném tónu (podle hodin AudioContextu)
  let last = null;
  for (const n of nodes) if (!last || n._stopAt > last._stopAt) last = n;
  if (last) last.onended = kill;
  return h;
}

/**
 * Naplánuje signál do libovolného kontextu (používá se i pro offline testy).
 * @returns handle se stop()/isDue()
 */
export function scheduleSignal(c, dest, { sound, volume, fadeIn, length, delay = 0 }) {
  const def = DEFS[sound] || DEFS.bowl;
  const target = Math.max(FLOOR * 2, volToGain(volume) * def.level);
  const t0 = c.currentTime + 0.05 + Math.max(0, delay);
  const end = t0 + length;
  const fadeOut = Math.min(4, length * 0.3);
  const fi = Math.max(0.05, Math.min(fadeIn, length - fadeOut));

  const g = c.createGain();
  g.gain.value = FLOOR;
  g.gain.setValueAtTime(FLOOR, t0);
  g.gain.exponentialRampToValueAtTime(target, t0 + fi);
  g.gain.setValueAtTime(target, end - fadeOut);
  g.gain.exponentialRampToValueAtTime(FLOOR, end);
  g.connect(dest);

  const nodes = [];
  def.schedule(c, g, t0, end, nodes);
  return makeHandle(c, g, nodes, t0, end + 0.5);
}

/** Signál začátku / konce meditace. delay v sekundách. */
export function playSignal(opts) {
  const c = getCtx();
  return scheduleSignal(c, out, opts);
}

/** Krátký, okamžitě slyšitelný úder – při přerušení meditace a pro ukázku zvuku. */
export function playStrike({ sound, volume }) {
  const c = getCtx();
  const def = DEFS[sound] || DEFS.bowl;
  const g = c.createGain();
  g.gain.value = Math.max(FLOOR, volToGain(volume) * def.level);
  g.connect(out);
  const nodes = [];
  const t = c.currentTime + 0.03;
  def.single(c, g, t, nodes);
  return makeHandle(c, g, nodes, t, t + 12);
}

export const _defs = DEFS; // pro testy
