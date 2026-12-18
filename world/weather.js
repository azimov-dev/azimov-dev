import * as THREE from "three";

// Time of day (day → sunset → night → dawn) and weather (clear, rain, storm with lightning).
// Each look is a palette; the scene lerps between them every frame.

const PALETTES = {
  day: { top: "#79c3c4", mid: "#cfe0c4", low: "#f3dcb0", hemiSky: 0xfff1dc, hemiGround: 0xb88c5a, hemi: 1.6, sun: 0xffe9c8, sunI: 2.6, sunH: 26 },
  sunset: { top: "#3d3f80", mid: "#e8746a", low: "#ffb36b", hemiSky: 0xffc49a, hemiGround: 0x8a4a3a, hemi: 1.15, sun: 0xff9050, sunI: 2.1, sunH: 9 },
  night: { top: "#0d1033", mid: "#2b2a6b", low: "#4b3f86", hemiSky: 0x8a8cff, hemiGround: 0x4a3a78, hemi: 1.05, sun: 0xaab8ff, sunI: 0.9, sunH: 30 },
};
// auto cycle: [phase 0..1, palette]
const CYCLE = [
  [0, "day"],
  [0.38, "day"],
  [0.48, "sunset"],
  [0.56, "night"],
  [0.88, "night"],
  [0.95, "sunset"],
  [1, "day"],
];
const CYCLE_SECONDS = 170;

const c3 = (v) => new THREE.Color(v);
const mixColor = (a, b, t) => c3(a).lerp(c3(b), t);

export function createWeather({ scene, hemi, sun, sunOffset, effects, onStrike }) {
  const state = { timeMode: "auto", weatherMode: "auto", phase: 0.05, weather: "clear", rain: 0, storm: 0, night: 0, nextWeather: 35 };

  // sky gradient canvas, repainted when the colours change
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext("2d");
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;

  // stars, faded in at night
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = 0.15 + Math.random() * 0.85;
    const r = 150;
    starPos.push(Math.cos(a) * r * Math.sqrt(1 - h * h), h * r * 0.7 + 10, Math.sin(a) * r * Math.sqrt(1 - h * h));
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);

  // rain: falling streaks in a box that follows the camera target
  const RAIN = 1800;
  const rainPos = new Float32Array(RAIN * 6);
  const BOX = { w: 60, h: 28 };
  for (let i = 0; i < RAIN; i++) {
    const x = (Math.random() - 0.5) * BOX.w;
    const y = Math.random() * BOX.h;
    const z = (Math.random() - 0.5) * BOX.w;
    rainPos.set([x, y, z, x + 0.15, y + 0.9, z + 0.1], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xcfe2ff, transparent: true, opacity: 0, depthWrite: false }));
  rain.frustumCulled = false;
  scene.add(rain);

  // lightning bolt: a jagged tube rebuilt for each strike
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xffd6ff, fog: false, transparent: true, opacity: 1 });
  let bolt = null;
  let boltLife = 0;
  let flash = 0;
  let nextStrike = 4;
  function strike(center) {
    const x = center.x + (Math.random() - 0.5) * 40;
    const z = center.z + (Math.random() - 0.5) * 30;
    const pts = [];
    let px = x + (Math.random() - 0.5) * 6;
    let pz = z + (Math.random() - 0.5) * 6;
    for (let k = 0; k <= 9; k++) {
      const y = 40 - k * (40 / 9);
      pts.push(new THREE.Vector3(k === 9 ? x : px, y, k === 9 ? z : pz));
      px += (Math.random() - 0.5) * 5;
      pz += (Math.random() - 0.5) * 5;
    }
    if (bolt) {
      scene.remove(bolt);
      bolt.geometry.dispose();
    }
    bolt = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.1), 40, 0.16, 5, false), boltMat);
    scene.add(bolt);
    boltLife = 0.28;
    flash = 1;
    effects.sparks?.(new THREE.Vector3(x, 0.2, z));
    onStrike?.(new THREE.Vector3(x, 0, z));
  }

  const look = { top: "", mid: "", low: "" };
  function paletteAt(phase) {
    for (let i = 0; i < CYCLE.length - 1; i++) {
      const [p0, a] = CYCLE[i];
      const [p1, b] = CYCLE[i + 1];
      if (phase >= p0 && phase <= p1) return [PALETTES[a], PALETTES[b], p1 > p0 ? (phase - p0) / (p1 - p0) : 0];
    }
    return [PALETTES.day, PALETTES.day, 0];
  }
  const fixedPhase = { day: 0.2, sunset: 0.48, night: 0.7 };

  function update(dt, center) {
    // time
    if (state.timeMode === "auto") state.phase = (state.phase + dt / CYCLE_SECONDS) % 1;
    else state.phase = THREE.MathUtils.damp(state.phase, fixedPhase[state.timeMode], 2, dt);
    const [A, B, t] = paletteAt(state.phase);
    const s = THREE.MathUtils.smoothstep(t, 0, 1);

    // weather
    if (state.weatherMode === "auto") {
      state.nextWeather -= dt;
      if (state.nextWeather <= 0) {
        const r = Math.random();
        state.weather = r < 0.55 ? "clear" : r < 0.82 ? "rain" : "storm";
        state.nextWeather = 40 + Math.random() * 40;
      }
    } else state.weather = state.weatherMode;
    state.rain = THREE.MathUtils.damp(state.rain, state.weather === "clear" ? 0 : 1, 0.8, dt);
    state.storm = THREE.MathUtils.damp(state.storm, state.weather === "storm" ? 1 : 0, 0.8, dt);
    const grey = state.rain * 0.45 + state.storm * 0.25;

    const top = mixColor(A.top, B.top, s).lerp(c3("#4a5060"), grey * 0.7);
    const mid = mixColor(A.mid, B.mid, s).lerp(c3("#6a6f7c"), grey * 0.7);
    const low = mixColor(A.low, B.low, s).lerp(c3("#8a8a8e"), grey * 0.6);
    if (flash > 0) {
      top.lerp(c3("#e8dcff"), flash * 0.6);
      mid.lerp(c3("#f0e8ff"), flash * 0.6);
    }
    const key = top.getHexString() + mid.getHexString() + low.getHexString();
    if (key !== look.key) {
      const g = skyCtx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, `#${top.getHexString()}`);
      g.addColorStop(0.55, `#${mid.getHexString()}`);
      g.addColorStop(1, `#${low.getHexString()}`);
      skyCtx.fillStyle = g;
      skyCtx.fillRect(0, 0, 4, 256);
      skyTex.needsUpdate = true;
      look.key = key;
    }
    scene.fog.color.copy(low);
    scene.fog.near = THREE.MathUtils.lerp(60, 30, state.rain);
    scene.fog.far = THREE.MathUtils.lerp(135, 90, state.rain);

    hemi.color.copy(mixColor(A.hemiSky, B.hemiSky, s));
    hemi.groundColor.copy(mixColor(A.hemiGround, B.hemiGround, s));
    hemi.intensity = THREE.MathUtils.lerp(A.hemi, B.hemi, s) * (1 - grey * 0.35) + flash * 2.2;
    sun.color.copy(mixColor(A.sun, B.sun, s));
    sun.intensity = THREE.MathUtils.lerp(A.sunI, B.sunI, s) * (1 - grey * 0.75);
    sunOffset.y = THREE.MathUtils.lerp(A.sunH, B.sunH, s);

    const nightA = A === PALETTES.night ? 1 : A === PALETTES.sunset ? 0.35 : 0;
    const nightB = B === PALETTES.night ? 1 : B === PALETTES.sunset ? 0.35 : 0;
    state.night = THREE.MathUtils.lerp(nightA, nightB, s);
    stars.material.opacity = Math.max(0, state.night - 0.35) * (1 - state.rain) * 1.4;
    stars.position.set(center.x, 0, center.z);

    // rain streaks fall and wrap around the box
    rain.visible = state.rain > 0.02;
    if (rain.visible) {
      rain.material.opacity = state.rain * 0.55;
      rain.position.set(center.x, 0, center.z);
      const fall = (26 + state.storm * 10) * dt;
      for (let i = 0; i < RAIN; i++) {
        const o = i * 6;
        rainPos[o + 1] -= fall;
        rainPos[o + 4] -= fall;
        if (rainPos[o + 1] < 0) {
          rainPos[o + 1] += BOX.h;
          rainPos[o + 4] += BOX.h;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // lightning
    if (state.storm > 0.6) {
      nextStrike -= dt;
      if (nextStrike <= 0) {
        strike(center);
        nextStrike = 3 + Math.random() * 6;
      }
    }
    if (boltLife > 0) {
      boltLife -= dt;
      boltMat.opacity = boltLife > 0.14 ? 1 : (boltLife / 0.14) * (Math.random() > 0.3 ? 1 : 0.2);
      if (boltLife <= 0) bolt.visible = false;
      else bolt.visible = true;
    }
    flash = Math.max(0, flash - dt * 4);
    return state;
  }

  function set({ time, weather }) {
    if (time) state.timeMode = time;
    if (weather) {
      state.weatherMode = weather;
      if (weather !== "auto") state.weather = weather;
    }
  }
  return { update, set, state };
}
