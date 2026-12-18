// Sound for the world, on Web Audio. Files are made with earshot (sounds/manifest.json):
// one-shots in several takes, seamless loops for the engine, the skid and the ambience.
// Nothing plays until the visitor clicks Start (browsers require a gesture), and the
// visitor's sound and music choices are remembered in this browser.

const PREFS_KEY = "azymv.audio.v1";
const TAKES = { "hit-light": 4, "hit-heavy": 3, thud: 3, splash: 4, explosion: 2, thunder: 2 };
const ONE_SHOTS = ["hit-light", "hit-heavy", "thud", "splash", "splash-big", "explosion", "horn", "click", "open", "close", "page", "achievement", "beep", "go", "win", "thunder", "engine"];
const LOOPS = ["engine-loop", "skid-loop", "birds", "wind", "rain", "music"];

function loadPrefs() {
  try {
    return { sound: true, music: true, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return { sound: true, music: true };
  }
}

export function createAudio(base = "sounds/") {
  const prefs = loadPrefs();
  const savePrefs = () => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {}
  };
  let ctx = null;
  let master, sfxBus, ambBus, musicBus;
  const buffers = {};
  const loops = {};
  let ready = false;
  const ext = (() => {
    const a = document.createElement("audio");
    return a.canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "mp3";
  })();

  async function load(name) {
    try {
      const res = await fetch(`${base}${name}.${ext}`);
      buffers[name] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      // a missing or undecodable file only silences that one sound
    }
  }

  // called from the Start click: the context may only start inside a user gesture
  async function start() {
    if (ctx) return ctx.resume();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = prefs.sound ? 1 : 0;
    // a gentle limiter so piles of hits never clip
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    master.connect(limiter).connect(ctx.destination);
    sfxBus = ctx.createGain();
    ambBus = ctx.createGain();
    musicBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    ambBus.gain.value = 0.55;
    musicBus.gain.value = prefs.music ? 0.22 : 0;
    sfxBus.connect(master);
    ambBus.connect(master);
    musicBus.connect(master);
    const names = [...ONE_SHOTS.flatMap((n) => (TAKES[n] ? Array.from({ length: TAKES[n] }, (_, i) => `${n}_${i + 1}`) : [n])), ...LOOPS];
    await Promise.all(names.map(load));
    ready = true;
    for (const name of LOOPS) startLoop(name);
    // the engine catches as you set off
    play("engine", { volume: 0.5 });
  }

  function startLoop(name) {
    const buf = buffers[name];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const bus = name === "music" ? musicBus : name === "engine-loop" || name === "skid-loop" ? sfxBus : ambBus;
    src.connect(gain).connect(bus);
    src.start(0, Math.random() * buf.duration * 0.9);
    loops[name] = { src, gain };
  }

  // one-shot; `name` picks a random take when the sound has several
  function play(name, { volume = 1, rate = 1, jitter = 0.06 } = {}) {
    if (!ready || !prefs.sound) return;
    const n = TAKES[name];
    const buf = buffers[n ? `${name}_${1 + Math.floor(Math.random() * n)}` : name];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const gain = ctx.createGain();
    gain.gain.value = Math.min(1.5, volume);
    src.connect(gain).connect(sfxBus);
    src.start();
  }

  const set = (name, value, smooth = 0.08) => {
    const l = loops[name];
    if (l) l.gain.gain.setTargetAtTime(value, ctx.currentTime, smooth);
  };

  // every frame: engine pitch and level from speed and throttle, the skid from sideways
  // sliding, the ambience from the weather and the time of day
  function update({ speed = 0, throttle = 0, slip = 0, braking = false, onGround = true, rain = 0, night = 0, driving = false }) {
    if (!ready) return;
    const e = loops["engine-loop"];
    if (e) {
      const rate = 0.72 + Math.min(1, speed / 15) * 0.95 + throttle * 0.12;
      e.src.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.1);
      set("engine-loop", driving ? 0.16 + throttle * 0.14 + Math.min(1, speed / 15) * 0.12 : 0.05);
    }
    // tyres squeal when sliding sideways, or braking hard at speed
    const squeal = Math.max(slip - 0.9, braking && speed > 5 ? (speed - 5) / 5 : 0);
    set("skid-loop", onGround ? Math.min(0.4, Math.max(0, squeal) * 0.35) : 0, 0.05);
    set("birds", (1 - night) * (1 - rain) * 0.7, 0.8);
    set("wind", 0.25 + rain * 0.35, 0.8);
    set("rain", rain * 0.9, 0.8);
    set("music", 1, 0.8);
  }

  function setSound(on) {
    prefs.sound = on;
    savePrefs();
    if (master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05);
  }
  function setMusic(on) {
    prefs.music = on;
    savePrefs();
    if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.22 : 0, ctx.currentTime, 0.2);
  }
  // the tab hidden: go quiet; back: resume
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  // for tests: what loaded and the state of the context
  const debug = () => ({ state: ctx?.state, ext, ready, buffers: Object.keys(buffers).length, loops: Object.fromEntries(Object.entries(loops).map(([k, l]) => [k, +l.gain.gain.value.toFixed(3)])), engineRate: loops["engine-loop"] ? +loops["engine-loop"].src.playbackRate.value.toFixed(2) : null });
  return { start, play, update, setSound, setMusic, prefs, debug };
}
