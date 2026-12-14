import * as audio from './audio.js';
import * as store from './storage.js';

const APP_VERSION = '1.0.0';

const PRESETS = [5, 10, 15, 20, 30, 45, 60];
const PREPS = [0, 10, 20, 30, 60];
const MIN_MINUTES = 1;
const MAX_MINUTES = 120;
const PLUS_MS = 5 * 60 * 1000;
const PAUSE_AUTO_END_MS = 5 * 60 * 1000;
const MIN_RECORD_MS = 10 * 1000; // kratší přerušené meditace se do historie neukládají
const R = 128;
const CIRC = 2 * Math.PI * R;

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const settings = store.loadSettings();
const history = store.loadHistory();

// ================================================================ pomocné

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function plural(n, one, few, many) {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function fmtDur(sec) {
  sec = Math.round(sec);
  if (sec < 60) return `${sec} s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

function fmtPrep(sec) {
  if (!sec) return 'Bez';
  return sec < 60 ? `${sec} s` : `${sec / 60} min`;
}

let currentScreen = 'setup';
function show(id) {
  for (const s of $$('.screen')) s.classList.toggle('active', s.id === id);
  currentScreen = id;
}

function setBlack(on) {
  document.body.classList.toggle('black', on);
  $('meta[name="theme-color"]').content = on ? '#000000' : '#14161c';
}

function saveSettings() {
  store.saveSettings(settings);
}

// ================================================================ wake lock

const wake = {
  lock: null,
  want: false,
  async on() {
    this.want = true;
    if (!('wakeLock' in navigator) || this.lock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      this.lock = lock;
      lock.addEventListener('release', () => {
        if (this.lock === lock) this.lock = null;
      });
      if (!this.want) this.off();
    } catch { /* nepodporováno nebo stránka není vidět */ }
  },
  off() {
    this.want = false;
    if (this.lock) {
      this.lock.release().catch(() => {});
      this.lock = null;
    }
  },
};

// ================================================================ nastavení času

const dial = $('#dial');
const dialArc = $('#dialArc');
const dialKnob = $('#dialKnob');

function buildChips() {
  $('#presets').innerHTML = PRESETS.map(
    (m) => `<button class="chip" data-min="${m}">${m}</button>`,
  ).join('');
  $('#preps').innerHTML = PREPS.map(
    (s) => `<button class="chip" data-prep="${s}">${fmtPrep(s)}</button>`,
  ).join('');
}

function setMinutes(m, haptic = false) {
  m = clamp(Math.round(m), MIN_MINUTES, MAX_MINUTES);
  if (m === settings.minutes) return;
  settings.minutes = m;
  if (haptic) navigator.vibrate?.(4);
  renderSetup();
}

function renderSetup() {
  const m = settings.minutes;
  $('#dialValue').textContent = m;
  $('#dialUnit').textContent = plural(m, 'minuta', 'minuty', 'minut');
  const frac = m % 60 === 0 ? 1 : (m % 60) / 60;
  dialArc.style.strokeDasharray = CIRC;
  dialArc.style.strokeDashoffset = CIRC * (1 - frac);
  const a = frac * 2 * Math.PI;
  dialKnob.setAttribute('cx', 150 + R * Math.sin(a));
  dialKnob.setAttribute('cy', 150 - R * Math.cos(a));
  dial.classList.toggle('lap2', m > 60);
  dial.setAttribute('aria-valuenow', m);
  for (const c of $$('#presets .chip')) c.classList.toggle('active', +c.dataset.min === m);
  for (const c of $$('#preps .chip')) c.classList.toggle('active', +c.dataset.prep === settings.prep);
}

function initDial() {
  let dragging = false;
  let lastAngle = 0;
  let acc = 0;
  const angleOf = (e) => {
    const r = dial.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2);
    const y = e.clientY - (r.top + r.height / 2);
    let a = Math.atan2(x, -y); // 0 = nahoře, po směru hodin
    if (a < 0) a += 2 * Math.PI;
    return a;
  };
  dial.addEventListener('pointerdown', (e) => {
    dragging = true;
    dial.setPointerCapture(e.pointerId);
    lastAngle = angleOf(e);
    acc = settings.minutes;
    // ťuknutí přímo na kruh nastaví hodnotu (v rámci první hodiny)
    const r = dial.getBoundingClientRect();
    const dist = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    if (dist > r.width * 0.32 && settings.minutes <= 60) {
      acc = Math.max(MIN_MINUTES, Math.round((lastAngle / (2 * Math.PI)) * 60) || 60);
      setMinutes(acc, true);
    }
  });
  dial.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const a = angleOf(e);
    let d = a - lastAngle;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    lastAngle = a;
    acc = clamp(acc + (d / (2 * Math.PI)) * 60, MIN_MINUTES, MAX_MINUTES);
    setMinutes(acc, true);
  });
  const stop = () => {
    if (!dragging) return;
    dragging = false;
    saveSettings();
  };
  dial.addEventListener('pointerup', stop);
  dial.addEventListener('pointercancel', stop);
  dial.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setMinutes(settings.minutes + 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setMinutes(settings.minutes - 1);
    else return;
    e.preventDefault();
    saveSettings();
  });
}

function initStepper(btn, delta) {
  // podržení tlačítka přidává/ubírá opakovaně
  let t1 = 0;
  let t2 = 0;
  const step = () => { setMinutes(settings.minutes + delta, true); };
  const end = () => {
    clearTimeout(t1);
    clearInterval(t2);
    saveSettings();
  };
  btn.addEventListener('pointerdown', () => {
    step();
    t1 = setTimeout(() => { t2 = setInterval(step, 90); }, 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, end));
}

// ================================================================ meditace

const S = {
  phase: 'idle', // idle | prep | meditating | paused | ended | summary
  pausedPhase: null,
  phaseEnd: 0, // čas (ms), kdy skončí aktuální fáze
  remaining: 0, // zbývající čas fáze při pauze
  pausedAt: 0,
  prepMs: 0,
  medMs: 0, // plánovaná délka meditace (bez přípravy)
  meditated: 0, // skutečně odmeditovaný čas bez pauz (uzavřené úseky)
  segStart: 0,
  record: null,
  guardUntil: 0,
  startSig: null,
  endSig: null,
  timer: 0,
  lastSave: 0,
  releaseTimer: 0,
  hintTimer: 0,
};

function sigOpts(delayMs) {
  return {
    sound: settings.sound,
    volume: settings.volume,
    fadeIn: settings.fadeIn,
    length: settings.length,
    delay: delayMs / 1000,
  };
}

/** Naplánuje zvuky dopředu na hodinách zvukového kontextu. */
function scheduleSignals(startDelayMs, endDelayMs) {
  cancelSignals(0);
  if (startDelayMs != null) S.startSig = audio.playSignal(sigOpts(startDelayMs));
  S.endSig = audio.playSignal(sigOpts(endDelayMs));
}

function cancelSignals(fade = 0.6) {
  S.startSig?.stop(fade);
  S.endSig?.stop(fade);
  S.startSig = null;
  S.endSig = null;
}

function startLoop() {
  stopLoop();
  S.timer = setInterval(tick, 250);
}
function stopLoop() {
  clearInterval(S.timer);
}

function showHint() {
  const h = $('#sessionHint');
  h.classList.add('show');
  clearTimeout(S.hintTimer);
  S.hintTimer = setTimeout(() => h.classList.remove('show'), 4000);
}

function enterDark() {
  show('session');
  setBlack(true);
  wake.on();
  showHint();
  startLoop();
  render();
}

function startSession() {
  audio.unlock();
  const now = Date.now();
  clearTimeout(S.releaseTimer);
  S.prepMs = settings.prep * 1000;
  S.medMs = settings.minutes * 60000;
  S.meditated = 0;
  S.record = null;
  S.guardUntil = now + 600;
  if (S.prepMs > 0) {
    S.phase = 'prep';
    S.phaseEnd = now + S.prepMs;
    scheduleSignals(S.prepMs, S.prepMs + S.medMs);
  } else {
    scheduleSignals(0, S.medMs);
    beginMeditation(now);
  }
  enterDark();
}

function beginMeditation(at) {
  S.phase = 'meditating';
  S.segStart = at;
  S.phaseEnd = at + (S.medMs - S.meditated);
  if (!S.record) {
    S.record = {
      id: String(at),
      startedAt: at,
      plannedSec: Math.round(S.medMs / 1000),
      actualSec: 0,
      completed: false,
      sound: settings.sound,
    };
  }
  // pokud zvukový kontext mezitím stál (např. telefon v pozadí), zahraj teď
  if (S.startSig && !S.startSig.isDue()) {
    S.startSig.stop(0);
    S.startSig = audio.playSignal(sigOpts(0));
  }
}

function meditatedNow(now) {
  return S.phase === 'meditating' ? S.meditated + (now - S.segStart) : S.meditated;
}

function saveProgress(now) {
  if (!S.record) return;
  S.record.actualSec = Math.round(meditatedNow(now) / 1000);
  S.record.plannedSec = Math.round(S.medMs / 1000);
  if (S.record.actualSec * 1000 >= MIN_RECORD_MS) store.upsert(history, S.record);
  S.lastSave = now;
}

function tick() {
  const now = Date.now();
  if (S.phase === 'prep' && now >= S.phaseEnd) beginMeditation(S.phaseEnd);
  if (S.phase === 'meditating') {
    if (now >= S.phaseEnd) {
      completeMeditation();
      return;
    }
    if (now - S.lastSave > 15000) saveProgress(now);
  }
  if (S.phase === 'paused' && now - S.pausedAt >= PAUSE_AUTO_END_MS) {
    endEarly(true);
    return;
  }
  render();
}

function completeMeditation() {
  stopLoop();
  S.meditated = S.medMs;
  S.phase = 'ended';
  S.record.actualSec = Math.round(S.medMs / 1000);
  S.record.plannedSec = Math.round(S.medMs / 1000);
  S.record.completed = true;
  store.upsert(history, S.record);
  if (S.endSig && !S.endSig.isDue()) {
    S.endSig.stop(0);
    S.endSig = audio.playSignal(sigOpts(0));
  }
  render();
  // displej necháme zhasnutý; po dohrání zvuku už ho nemusíme držet zapnutý
  clearTimeout(S.releaseTimer);
  S.releaseTimer = setTimeout(() => {
    if (S.phase === 'ended') wake.off();
  }, (settings.length + 2) * 1000);
}

function pause() {
  const now = Date.now();
  audio.unlock();
  if (S.phase === 'meditating') S.meditated += now - S.segStart;
  S.pausedPhase = S.phase;
  S.remaining = S.phaseEnd - now;
  S.phase = 'paused';
  S.pausedAt = now;
  cancelSignals(0.4);
  // upozornění, že se meditace přerušila (třeba omylem)
  audio.playStrike({ sound: settings.sound, volume: settings.volume });
  navigator.vibrate?.([60, 80, 60]);
  wake.off();
  setBlack(false);
  saveProgress(now);
  render();
}

function resume() {
  const now = Date.now();
  audio.unlock();
  S.phase = S.pausedPhase;
  S.phaseEnd = now + S.remaining;
  S.guardUntil = now + 500;
  if (S.phase === 'meditating') {
    S.segStart = now;
    scheduleSignals(null, S.remaining);
  } else {
    scheduleSignals(S.remaining, S.remaining + S.medMs - S.meditated);
  }
  enterDark();
}

function addFiveWhilePaused() {
  S.medMs += PLUS_MS;
  if (S.pausedPhase === 'meditating') S.remaining += PLUS_MS;
  saveProgress(Date.now());
  render();
}

function endEarly(auto = false) {
  stopLoop();
  cancelSignals(0.3);
  wake.off();
  setBlack(false);
  if (!S.record || S.meditated < MIN_RECORD_MS) {
    if (S.record) store.remove(history, S.record.id);
    S.phase = 'idle';
    S.record = null;
    renderSetup();
    show('setup');
    return;
  }
  S.record.actualSec = Math.round(S.meditated / 1000);
  S.record.plannedSec = Math.round(S.medMs / 1000);
  store.upsert(history, S.record);
  showSummary(auto ? 'auto' : 'stopped');
}

function showSummary(kind) {
  stopLoop();
  clearTimeout(S.releaseTimer);
  wake.off();
  setBlack(false);
  S.phase = 'summary';
  const r = S.record;
  const st = store.stats(history);
  $('#summaryTitle').textContent = kind === 'completed' ? 'Meditace dokončena' : 'Meditace ukončena';
  $('#summaryBig').textContent = fmtDur(r.actualSec);
  let sub = '';
  if (kind !== 'completed') sub = `z plánovaných ${fmtDur(r.plannedSec)}`;
  if (kind === 'auto') sub += ' · ukončeno automaticky po 5 minutách pauzy';
  $('#summarySub').textContent = sub;
  $('#summaryStats').innerHTML =
    `<div><b>${fmtDur(st.todaySec)}</b>dnes celkem</div>` +
    `<div><b>${st.streak}</b>${plural(st.streak, 'den', 'dny', 'dní')} v řadě</div>`;
  $('#summaryPlus5').style.display = kind === 'completed' ? '' : 'none';
  show('summary');
}

function continueFive() {
  audio.unlock();
  const now = Date.now();
  S.medMs += PLUS_MS;
  S.phase = 'meditating';
  S.segStart = now;
  S.phaseEnd = now + PLUS_MS;
  S.guardUntil = now + 600;
  S.record.plannedSec = Math.round(S.medMs / 1000);
  scheduleSignals(0, PLUS_MS);
  enterDark();
}

function finish() {
  S.phase = 'idle';
  S.record = null;
  renderSetup();
  show('setup');
}

function onSessionTap() {
  if (Date.now() < S.guardUntil) return;
  if (S.phase === 'prep' || S.phase === 'meditating') {
    pause();
  } else if (S.phase === 'ended') {
    cancelSignals(1.2);
    showSummary('completed');
  }
}

function render() {
  if (currentScreen !== 'session') return;
  const now = Date.now();
  const el = $('#session');
  const ph = S.phase;
  const paused = ph === 'paused';
  const vis = paused ? S.pausedPhase : ph;
  el.classList.toggle('dim', ph === 'prep' || ph === 'meditating');
  el.classList.toggle('paused', paused);
  el.classList.toggle('ended', ph === 'ended');

  let remaining = 0;
  let total = 1;
  let label = '';
  let sub = '';
  if (vis === 'prep') {
    remaining = paused ? S.remaining : S.phaseEnd - now;
    total = S.prepMs;
    label = paused ? 'Příprava pozastavena' : 'Příprava';
    sub = `pak ${fmtDur((S.medMs - S.meditated) / 1000)} meditace`;
  } else if (vis === 'meditating') {
    remaining = paused ? S.remaining : S.phaseEnd - now;
    total = S.medMs;
    label = paused ? 'Pozastaveno' : '';
    sub = paused ? `zbývá z ${fmtDur(S.medMs / 1000)}` : '';
  }
  const p = clamp(remaining / total, 0, 1);
  const arc = $('#ringArc');
  arc.style.strokeDasharray = CIRC;
  arc.style.strokeDashoffset = CIRC * (1 - p);
  $('#sessionLabel').textContent = label;
  $('#sessionTime').textContent = ph === 'ended' ? '' : fmtClock(remaining);
  $('#sessionSub').textContent = sub;
  $('#autoEndNote').textContent = paused
    ? `Bez akce se meditace ukončí sama za ${fmtClock(PAUSE_AUTO_END_MS - (now - S.pausedAt))}`
    : '';
}

function initSession() {
  $('#session').addEventListener('click', onSessionTap);
  $('#resume').addEventListener('click', resume);
  $('#pausePlus5').addEventListener('click', addFiveWhilePaused);

  const hold = $('#holdEnd');
  let holdTimer = 0;
  const cancelHold = () => {
    clearTimeout(holdTimer);
    hold.classList.remove('holding');
  };
  hold.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    hold.classList.add('holding');
    holdTimer = setTimeout(() => {
      hold.classList.remove('holding');
      navigator.vibrate?.(30);
      endEarly(false);
    }, 1000);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, cancelHold));
  hold.addEventListener('contextmenu', (e) => e.preventDefault());

  $('#summaryDone').addEventListener('click', finish);
  $('#summaryPlus5').addEventListener('click', continueFive);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    audio.resume();
    if (wake.want) wake.on();
    if (['prep', 'meditating', 'paused'].includes(S.phase)) tick();
  });
}

// ================================================================ nastavení zvuku

let preview = null;
let strikePreview = null;

function stopPreview() {
  preview?.stop(0.5);
  preview = null;
  $('#preview').textContent = '▶ Přehrát ukázku';
}

function playStrikePreview() {
  audio.unlock();
  strikePreview?.stop(0.3);
  strikePreview = audio.playStrike({ sound: settings.sound, volume: settings.volume });
}

function renderSettings() {
  $('#soundList').innerHTML = audio.SOUNDS.map(
    (s) => `<button class="sound${s.id === settings.sound ? ' active' : ''}" data-sound="${s.id}">
        <span class="radio"></span>
        <span><div class="name">${s.name}</div><div class="desc">${s.desc}</div></span>
      </button>`,
  ).join('');
  $('#volume').value = settings.volume;
  $('#fadeIn').value = settings.fadeIn;
  $('#length').value = settings.length;
  $('#volumeVal').textContent = `${settings.volume} %`;
  $('#fadeInVal').textContent = `${settings.fadeIn} s`;
  $('#lengthVal').textContent = `${settings.length} s`;
}

function initSettings() {
  $('#soundList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sound]');
    if (!b) return;
    settings.sound = b.dataset.sound;
    saveSettings();
    stopPreview();
    renderSettings();
    playStrikePreview();
  });
  $('#volume').addEventListener('input', (e) => {
    settings.volume = +e.target.value;
    renderSettings();
  });
  $('#volume').addEventListener('change', () => {
    saveSettings();
    if (!preview) playStrikePreview();
  });
  $('#fadeIn').addEventListener('input', (e) => {
    settings.fadeIn = +e.target.value;
    if (settings.length < settings.fadeIn + 2) settings.length = settings.fadeIn + 2;
    renderSettings();
  });
  $('#length').addEventListener('input', (e) => {
    settings.length = +e.target.value;
    if (settings.fadeIn > settings.length - 2) settings.fadeIn = Math.max(1, settings.length - 2);
    renderSettings();
  });
  for (const id of ['#fadeIn', '#length']) $(id).addEventListener('change', saveSettings);

  $('#preview').addEventListener('click', () => {
    if (preview && !preview.done) {
      stopPreview();
      return;
    }
    audio.unlock();
    strikePreview?.stop(0.3);
    preview = audio.playSignal(sigOpts(0));
    $('#preview').textContent = '■ Zastavit ukázku';
    const p = preview;
    setTimeout(() => {
      if (preview === p) stopPreview();
    }, settings.length * 1000 + 300);
  });
  $('#version').textContent = `Ticho ${APP_VERSION}`;
}

// ================================================================ historie

function dayLabel(ts) {
  const key = store.dayKey(ts);
  const now = Date.now();
  if (key === store.dayKey(now)) return 'Dnes';
  if (key === store.dayKey(now - 864e5)) return 'Včera';
  return new Date(ts).toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
}

function renderHistory() {
  const st = store.stats(history);
  $('#stats').innerHTML = [
    [fmtDur(st.totalSec), 'celkem'],
    [st.count, plural(st.count, 'meditace', 'meditace', 'meditací')],
    [st.streak, `${plural(st.streak, 'den', 'dny', 'dní')} v řadě`],
    [fmtDur(st.weekSec), 'posledních 7 dní'],
  ].map(([v, l]) => `<div class="stat"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');

  const list = $('#historyList');
  if (!history.length) {
    list.innerHTML = '<div class="empty">Zatím tu nic není.<br>První meditace se objeví tady.</div>';
    $('#clearHistory').style.display = 'none';
    return;
  }
  $('#clearHistory').style.display = '';
  const sorted = [...history].sort((a, b) => b.startedAt - a.startedAt);
  let html = '';
  let lastDay = '';
  for (const r of sorted) {
    const day = store.dayKey(r.startedAt);
    if (day !== lastDay) {
      html += `<div class="day-head">${dayLabel(r.startedAt)}</div>`;
      lastDay = day;
    }
    const time = new Date(r.startedAt).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
    const badge = r.completed
      ? '<span class="badge">dokončeno</span>'
      : '<span class="badge stopped">přerušeno</span>';
    const of = r.completed ? '' : `<small>z ${fmtDur(r.plannedSec)}</small>`;
    html += `<div class="entry">
        <span class="time">${time}</span>
        <span class="dur">${fmtDur(r.actualSec)}${of}</span>
        ${badge}
        <button class="del" data-del="${r.id}" aria-label="Smazat záznam">×</button>
      </div>`;
  }
  list.innerHTML = html;
}

function initHistory() {
  $('#historyList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    if (!confirm('Smazat tento záznam?')) return;
    store.remove(history, b.dataset.del);
    renderHistory();
  });
  $('#clearHistory').addEventListener('click', () => {
    if (!confirm('Opravdu smazat celou historii? Tohle nejde vrátit.')) return;
    store.clear(history);
    renderHistory();
  });
}

// ================================================================ start

function init() {
  buildChips();
  renderSetup();
  initDial();
  initStepper($('#minus'), -1);
  initStepper($('#plus'), +1);

  $('#presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-min]');
    if (!b) return;
    setMinutes(+b.dataset.min);
    saveSettings();
  });
  $('#preps').addEventListener('click', (e) => {
    const b = e.target.closest('[data-prep]');
    if (!b) return;
    settings.prep = +b.dataset.prep;
    saveSettings();
    renderSetup();
  });
  $('#start').addEventListener('click', startSession);

  $('#openSettings').addEventListener('click', () => {
    renderSettings();
    show('settings');
  });
  $('#openHistory').addEventListener('click', () => {
    renderHistory();
    show('history');
  });
  for (const b of $$('[data-back]')) {
    b.addEventListener('click', () => {
      stopPreview();
      renderSetup();
      show('setup');
    });
  }

  initSession();
  initSettings();
  initHistory();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  navigator.storage?.persist?.().catch(() => {});
}

init();
