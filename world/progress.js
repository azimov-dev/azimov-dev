// Achievements, lap records and paint rewards, kept in this browser's localStorage.
import { ACHIEVEMENTS, PAINTS } from "./content.js";

const KEY = "azymv.progress.v1";
const LAPS_SHOWN = 10;
// bump when the circuit changes: laps from an older track are cleared once on load
const TRACK_VERSION = 2;

export const formatLap = (ms) => {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = Math.floor(ms % 1000);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}:${String(r).padStart(3, "0")}`;
};

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "{}");
    const sameTrack = data.trackVersion === TRACK_VERSION;
    return {
      trackVersion: TRACK_VERSION,
      seen: data.seen || {}, // achievement id -> list of keys counted toward it
      values: data.values || {}, // achievement id -> numeric value (odometer)
      unlocked: data.unlocked || [],
      laps: sameTrack ? data.laps || [] : [],
      lastLapAt: sameTrack ? data.lastLapAt || 0 : 0,
      name: data.name || "",
      paint: data.paint || PAINTS[0].id,
    };
  } catch {
    return { trackVersion: TRACK_VERSION, seen: {}, values: {}, unlocked: [], laps: [], name: "", paint: PAINTS[0].id };
  }
}

export function createProgress({ onPaint, onAchievement, onMenuOpen }) {
  const state = load();
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  };
  save(); // stores the cleared laps right away when the track version changed

  const toast = document.querySelector("#toast");
  const menu = document.querySelector("#menu");
  const nameDialog = document.querySelector("#lap-name");
  let toastTimer = 0;

  const count = (a) => (a.unit ? Math.floor(state.values[a.id] || 0) : (state.seen[a.id] || []).length);

  function showToast(a) {
    toast.querySelector("[data-title]").textContent = a.title;
    toast.querySelector("[data-desc]").textContent = a.desc;
    toast.querySelector("[data-count]").textContent = a.unit ? `${a.goal / 1000} km` : `${a.goal}/${a.goal}`;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 4200);
  }

  function check(a) {
    if (state.unlocked.includes(a.id) || count(a) < a.goal) return;
    state.unlocked.push(a.id);
    showToast(a);
    onAchievement?.(a);
    const reward = PAINTS.find((p) => p.need === state.unlocked.length && p.need > 0);
    if (reward) setTimeout(() => note(`New paint unlocked: ${reward.name}. Find it in the menu.`), 4400);
    renderMenu();
  }

  function note(text) {
    toast.querySelector("[data-title]").textContent = "Reward";
    toast.querySelector("[data-desc]").textContent = text;
    toast.querySelector("[data-count]").textContent = "";
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 4200);
  }

  // count `key` once toward achievement `id`
  function mark(id, key = "x") {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    const list = (state.seen[id] ||= []);
    if (list.includes(key)) return;
    list.push(key);
    save();
    check(a);
  }

  function addValue(id, amount) {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    const before = Math.floor(state.values[id] || 0);
    state.values[id] = (state.values[id] || 0) + amount;
    if (Math.floor(state.values[id]) !== before && Math.floor(state.values[id]) % 50 === 0) save();
    check(a);
  }

  // ---------- laps
  function askName() {
    return new Promise((resolve) => {
      const input = nameDialog.querySelector("input");
      input.value = state.name || "";
      nameDialog.showModal();
      input.focus();
      input.select();
      const done = (e) => {
        e?.preventDefault();
        const v = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "YOU";
        nameDialog.close();
        nameDialog.querySelector("form").removeEventListener("submit", done);
        resolve(v);
      };
      nameDialog.querySelector("form").addEventListener("submit", done);
      nameDialog.addEventListener("cancel", () => done(), { once: true });
    });
  }

  // returns the 1-based rank, or 0 when the lap did not make the top ten
  async function recordLap(ms) {
    const sorted = [...state.laps].sort((a, b) => a.ms - b.ms);
    const qualifies = sorted.length < LAPS_SHOWN || ms < sorted[LAPS_SHOWN - 1].ms;
    if (!qualifies) return 0;
    const name = await askName();
    state.name = name;
    const entry = { name, ms: Math.round(ms), at: Date.now() };
    state.laps.push(entry);
    state.laps.sort((a, b) => a.ms - b.ms);
    state.laps = state.laps.slice(0, LAPS_SHOWN);
    state.lastLapAt = entry.at;
    save();
    renderMenu();
    return state.laps.indexOf(entry) + 1;
  }
  const bestLap = () => (state.laps[0] ? state.laps[0].ms : null);

  // ---------- paints
  function setPaint(id) {
    const p = PAINTS.find((x) => x.id === id);
    if (!p || state.unlocked.length < p.need) return;
    state.paint = id;
    save();
    onPaint(p.color);
    renderMenu();
  }

  // ---------- menu
  const tabs = menu.querySelectorAll("[data-tab]");
  const views = menu.querySelectorAll("[data-view]");
  function openMenu(tab = "achievements") {
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === tab)));
    views.forEach((v) => (v.hidden = v.dataset.view !== tab));
    renderMenu();
    if (!menu.open) {
      menu.showModal();
      onMenuOpen?.();
    }
  }
  tabs.forEach((t) => t.addEventListener("click", () => openMenu(t.dataset.tab)));
  menu.addEventListener("click", (e) => {
    if (e.target === menu || e.target.closest("[data-close]")) menu.close();
    const paint = e.target.closest("[data-paint]");
    if (paint) setPaint(paint.dataset.paint);
  });

  function renderMenu() {
    menu.querySelector("[data-ach-count]").textContent = `${state.unlocked.length} / ${ACHIEVEMENTS.length}`;
    menu.querySelector("[data-paints]").replaceChildren(
      ...PAINTS.map((p) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "paint";
        b.dataset.paint = p.id;
        b.style.setProperty("--paint", `#${p.color.toString(16).padStart(6, "0")}`);
        const locked = state.unlocked.length < p.need;
        b.disabled = locked;
        b.title = locked ? `${p.name}: earn ${p.need} achievements` : p.name;
        b.setAttribute("aria-label", b.title);
        b.setAttribute("aria-pressed", String(state.paint === p.id));
        if (locked) b.textContent = "🔒";
        return b;
      }),
    );
    menu.querySelector("[data-ach-list]").replaceChildren(
      ...ACHIEVEMENTS.map((a) => {
        const li = document.createElement("li");
        const done = state.unlocked.includes(a.id);
        const n = Math.min(count(a), a.goal);
        li.className = done ? "is-done" : "";
        const shown = a.unit ? `${(n / 1000).toFixed(1)} / ${a.goal / 1000} km` : `${n}/${a.goal}`;
        li.innerHTML = `<div class="ach-head"><h4></h4><span class="ach-n">${done ? "✓ " : ""}${shown}</span></div><p></p><div class="ach-bar"><i style="width:${(n / a.goal) * 100}%"></i></div>`;
        li.querySelector("h4").textContent = a.title;
        li.querySelector("p").textContent = a.desc;
        return li;
      }),
    );
    const board = menu.querySelector("[data-laps]");
    if (!state.laps.length) {
      board.innerHTML = `<p class="laps-empty">No laps yet. Drive to the race track south of the contact pads and cross the start line.</p>`;
    } else {
      const table = document.createElement("ol");
      table.className = "laps";
      state.laps.forEach((l, i) => {
        const li = document.createElement("li");
        if (l.at === state.lastLapAt) li.className = "is-latest";
        li.innerHTML = `<span class="lap-rank">${i + 1}</span><span class="lap-who"></span><span class="lap-time">${formatLap(l.ms)}</span><span class="lap-date">${new Date(l.at).toLocaleDateString()}</span>`;
        li.querySelector(".lap-who").textContent = l.name;
        table.append(li);
      });
      board.replaceChildren(table);
    }
  }

  // apply the saved paint once the car exists
  const saved = PAINTS.find((p) => p.id === state.paint);
  if (saved && state.unlocked.length >= saved.need) onPaint(saved.color);

  return { mark, addValue, recordLap, bestLap, openMenu, laps: () => state.laps, isUnlocked: (id) => state.unlocked.includes(id) };
}
