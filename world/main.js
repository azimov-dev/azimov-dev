import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as BufferGeometryUtils from "three/addons/utils/BufferGeometryUtils.js";
import { PANELS, PROJECTS, CONTACTS, SKILLS, AREAS, CAR_MODEL, EXPERIENCE } from "./content.js";
import { createProps } from "./props.js";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { buildPorsche, buildWheel } from "./car.js";
import { loadCarModel } from "./carModel.js";
import { createProgress, formatLap } from "./progress.js";
import { createEffects } from "./effects.js";
import { createWeather } from "./weather.js";
import { loadNature, instance } from "./nature.js";
import { createAudio } from "./audio.js";

// ---------- palette: Tashkent sand, majolica turquoise and blue
const C = {
  skyTop: "#79c3c4",
  horizon: "#f3dcb0",
  sand: 0xf0c486,
  sandDark: 0xe3a866,
  turq: 0x2fb3a8,
  blue: 0x1d4e89,
  red: 0xd62828,
  white: 0xf7f3ea,
  ink: 0x241c2b,
  gold: 0xf2b134,
  trunk: 0x7a5233,
};

const isTouch = matchMedia("(pointer: coarse)").matches;
const audio = createAudio(); // silent until Start is clicked

// loading screen: files counted by three's loading manager fill the road; each stage of
// building the world sets a floor under it and says what is happening
const loader = document.querySelector("#loader");
const loaderText = loader.querySelector("[data-loader-text]");
let loaded = 0;
function loading(fraction, text) {
  loaded = Math.max(loaded, fraction);
  loader.style.setProperty("--progress", `${Math.round(4 + loaded * 96)}%`);
  if (text) loaderText.textContent = text;
}
THREE.DefaultLoadingManager.onProgress = (url, done, total) => loading(0.1 + 0.6 * (done / Math.max(total, 1)));
loading(0.05, "Building the island…");

// canvas text needs the web fonts; wait briefly so signs don't render in a fallback face
await Promise.race([
  Promise.all([document.fonts.load('800 80px "Big Shoulders Display"'), document.fonts.load('800 80px "Manrope"')]),
  new Promise((r) => setTimeout(r, 2500)),
]);
// CC0 trees, rocks and plants (Quaternius); loaded before the world is built
loading(0.1, "Planting the trees…");
const nature = await loadNature();
loading(0.6, "Laying the track…");

// ---------- renderer, scene, camera
const canvas = document.querySelector("#world");
// MSAA costs about a third of the frame on integrated and mobile GPUs (measured on Intel
// Iris Xe in Firefox: 37 fps with it, 56 without), so those go without; ?aa=0 / ?aa=1 override
const weakGpu = (() => {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /intel|mesa|llvmpipe|swiftshader|mali|adreno|powervr|apple gpu|hd graphics/i.test(name);
  } catch {
    return true;
  }
})();
const aaParam = location.search.match(/[?&]aa=([01])/)?.[1];
const renderer = new THREE.WebGLRenderer({ canvas, antialias: aaParam ? aaParam === "1" : !weakGpu, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// shadows are redrawn every second frame (they move slowly); see frame()
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
// resolution that follows the frame rate: weak GPUs (a laptop's integrated graphics at
// 1080p) drop toward 0.6 of the screen's pixels, strong ones keep full sharpness
// adaptive resolution: once a second, compare the median frame time with the display's
// refresh interval. Missing frames lowers the pixel ratio; keeping pace raises it again,
// but not back to a level that just failed for 8 s, so it doesn't see-saw. The refresh
// interval comes from steady seconds only (a burst of uneven frames while something
// loads says nothing about the screen), snapped to the usual refresh rates.
const REFRESH = [240, 165, 144, 120, 100, 90, 75, 60, 50, 30].map((hz) => 1 / hz);
const RES = { max: Math.min(window.devicePixelRatio, 1.5), min: 0.6, now: Math.min(window.devicePixelRatio, 1.5), times: [], vsync: Infinity, ceiling: Infinity, ceilingUntil: 0, clock: 0 };
function adaptResolution(rawDt) {
  if (document.hidden || rawDt > 0.25) return; // a stalled frame says nothing about load
  RES.clock += rawDt;
  RES.times.push(rawDt);
  if (RES.times.length < 30 || RES.times.reduce((t, d) => t + d, 0) < 1) return;
  const d = RES.times.sort((x, y) => x - y);
  const median = d[d.length >> 1];
  const p25 = d[Math.floor(d.length * 0.25)];
  const p75 = d[Math.floor(d.length * 0.75)];
  RES.times = [];
  if (p75 - p25 < 0.0025) RES.vsync = Math.min(RES.vsync, REFRESH.reduce((best, r) => (Math.abs(r - p25) < Math.abs(best - p25) ? r : best)));
  if (RES.clock < 3 || RES.vsync === Infinity) return; // shaders compile in the first seconds
  if (RES.clock > RES.ceilingUntil) RES.ceiling = Infinity;
  let next = RES.now;
  if (median > RES.vsync * 1.3) {
    next = Math.max(RES.min, RES.now - (median > RES.vsync * 1.8 ? 0.15 : 0.08));
    RES.ceiling = RES.now;
    RES.ceilingUntil = RES.clock + 8;
  } else if (median < RES.vsync * 1.12) next = Math.min(RES.max, RES.now + 0.05, RES.ceiling - 0.01);
  if (Math.abs(next - RES.now) > 0.001 && next >= RES.min) {
    RES.now = next;
    renderer.setPixelRatio(next);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(C.horizon, 60, 135);

// camera from bruno-simon.com's View.js: a narrow 25° lens (almost isometric), 45° around,
// 34° above the ground (spherical phi 0.31π), 21 m away within a 15–30 m zoom, pulling
// back as the car speeds up. It follows the car's position, not its heading.
const camera = new THREE.PerspectiveCamera(25, window.innerWidth / window.innerHeight, 0.5, 300);
const CAM_DEFAULT = { yaw: Math.PI / 4, pitch: Math.PI * (0.5 - 0.31), dist: 21 };
const orbit = { ...CAM_DEFAULT, follow: 0, idle: 99 };

const hemi = new THREE.HemisphereLight(0xfff1dc, 0xb88c5a, 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe9c8, 2.6);
const SUN_OFFSET = new THREE.Vector3(-14, 26, 12);
sun.castShadow = true;
// the narrow camera sees about 25 x 20 m, so the shadow map only has to cover that
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ---------- physics
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
world.allowSleep = true;
const groundMat = new CANNON.Material("ground");
const wheelMat = new CANNON.Material("wheel");
world.defaultContactMaterial.friction = 0.35;
world.defaultContactMaterial.restitution = 0.15;
world.addContactMaterial(
  new CANNON.ContactMaterial(wheelMat, groundMat, { friction: 0.3, restitution: 0, contactEquationStiffness: 1000 }),
);
// bodies in this group are pushed by the car but never driven onto: the wheel rays skip them
// (cannon's RaycastVehicle casts through world.rayTest, so filter there)
const NO_RIDE = 4;
world.rayTest = function (from, to, result) {
  this.raycastClosest(from, to, { skipBackfaces: true, collisionFilterMask: ~NO_RIDE }, result);
};
const groundBody = new CANNON.Body({ mass: 0, material: groundMat, shape: new CANNON.Plane() });
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

// ground with soft colour variation so the sand doesn't read as a flat sheet
let groundMesh;
{
  const geo = new THREE.PlaneGeometry(360, 360, 140, 140).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const a = new THREE.Color(C.sand);
  const b = new THREE.Color(C.sandDark);
  const g = new THREE.Color(0xd9b46a);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 0.07) * Math.cos(z * 0.09) + Math.sin((x + z) * 0.031 + 1.7) * 0.8 + Math.sin(x * 0.23 - z * 0.19) * 0.25;
    col.copy(a).lerp(b, THREE.MathUtils.clamp(n * 0.35 + 0.3, 0, 1));
    col.lerp(g, THREE.MathUtils.clamp(Math.sin(x * 0.05 + 2) * Math.sin(z * 0.045) * 0.6, 0, 0.35));
    colors.push(col.r, col.g, col.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  // cartoon speckles: a few soft darker and lighter dots, tiled small across the ground
  const sc = document.createElement("canvas");
  sc.width = sc.height = 256;
  const sg = sc.getContext("2d");
  sg.fillStyle = "#ffffff";
  sg.fillRect(0, 0, 256, 256);
  let sd = 7;
  const sr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 60; i++) {
    sg.fillStyle = i % 4 ? "rgba(176,96,52,0.28)" : "rgba(255,246,226,0.6)";
    sg.beginPath();
    sg.ellipse(sr() * 256, sr() * 256, 1.5 + sr() * 2.5, 1 + sr() * 1.5, sr() * 3, 0, Math.PI * 2);
    sg.fill();
  }
  const speckle = new THREE.CanvasTexture(sc);
  speckle.colorSpace = THREE.SRGBColorSpace;
  speckle.wrapS = speckle.wrapT = THREE.RepeatWrapping;
  speckle.repeat.set(90, 90);
  speckle.anisotropy = 8;
  groundMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: speckle }));
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
}

// ---------- helpers
const synced = [];
const sync = (mesh, body) => synced.push({ mesh, body });
const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

// Bruno's shading (MeshDefaultMaterial in bruno-simon.com): no ambient light; a surface is
// base x light colour where the sun reaches it and base x shadow colour where it faces away
// or lies in shadow, blended softly between. Fog blends from the fog colour in the middle
// of the screen to a second colour at its edges. Applied to every material once the world
// is built; the weather sets the colours.
const STYLE = {
  uLight: { value: new THREE.Color(1, 1, 1) },
  uShade: { value: new THREE.Color(0.4, 0.3, 1) },
  uSun: { value: new THREE.Color(1, 1, 1) },
  uFogB: { value: new THREE.Color(0.6, 0.55, 1) },
  uRes: { value: new THREE.Vector2(1, 1) },
};
const STYLE_PARS = `uniform vec3 uLight;
uniform vec3 uShade;
uniform vec3 uSun;
uniform vec3 uFogB;
uniform vec2 uRes;
`;
function stylize(material) {
  if (!material || material.userData.styled) return;
  material.userData.styled = true;
  const lit = material.isMeshLambertMaterial || material.isMeshStandardMaterial || material.isMeshPhongMaterial || material.isMeshToonMaterial;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, r) => {
    prev?.call(material, shader, r);
    Object.assign(shader.uniforms, STYLE);
    let f = STYLE_PARS + shader.fragmentShader;
    if (lit && f.includes("#include <opaque_fragment>")) {
      f = f.replace(
        "#include <opaque_fragment>",
        `{
  // how much of the sun reaches this point: N.L times its shadow, from the direct light
  float sunLum = max(dot(material.diffuseColor * uSun, vec3(0.3333)), 1e-4);
  float sunLit = clamp(dot(reflectedLight.directDiffuse, vec3(0.3333)) / sunLum, 0.0, 1.0);
  float shade = 1.0 - smoothstep(-0.25, 1.0, sunLit);
  vec3 styled = mix(material.diffuseColor * uLight, material.diffuseColor * uShade, shade);
  // lamps, headlights and explosions still add their light on top
  styled += max(reflectedLight.directDiffuse - material.diffuseColor * uSun, vec3(0.0)) * 0.6;
  outgoingLight = styled + totalEmissiveRadiance;
}
#include <opaque_fragment>`,
      );
    }
    f = f.replace(
      "#include <fog_fragment>",
      `#ifdef USE_FOG
  float styleFog = smoothstep(fogNear, fogFar, vFogDepth);
  float styleRadial = smoothstep(0.0, 0.85, length(gl_FragCoord.xy / uRes - 0.5));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uFogB, styleRadial), styleFog);
#endif`,
    );
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => prevKey + "|style";
  material.needsUpdate = true;
}

// three-step ramp for cartoon (toon) shading
const toonRamp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

// see-through: anything with this material that stands between the camera and the car
// dissolves in a dither pattern around the car, so trees never hide it
const seeUniforms = { uSee: { value: new THREE.Vector3(-1e4, -1e4, 0) }, uSeeR: { value: 100 } };
function seeThrough(material) {
  const prev = material.onBeforeCompile;
  const prevKey = prev ? prev.toString() : "";
  material.onBeforeCompile = (shader, r) => {
    prev?.call(material, shader, r);
    Object.assign(shader.uniforms, seeUniforms);
    shader.vertexShader = "varying float vSeeZ;\n" + shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvSeeZ = -mvPosition.z;");
    shader.fragmentShader =
      `uniform vec3 uSee;
uniform float uSeeR;
varying float vSeeZ;
float seeBayer(vec2 p) {
  int i = int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4;
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  return (m[i] + 0.5) / 16.0;
}
` +
      shader.fragmentShader.replace(
        "void main() {",
        `void main() {
  if (vSeeZ < uSee.z - 1.2) {
    float sr = length(gl_FragCoord.xy - uSee.xy) / uSeeR;
    if (sr < 1.0 && seeBayer(gl_FragCoord.xy) < smoothstep(1.0, 0.6, sr) * 0.9) discard;
  }`,
      );
  };
  material.customProgramCacheKey = () => prevKey + "|see";
  material.needsUpdate = true;
  return material;
}
const _see = new THREE.Vector3();
function updateSeeThrough() {
  _see.set(chassisBody.position.x, chassisBody.position.y + 0.3, chassisBody.position.z);
  const viewZ = -_see.clone().applyMatrix4(camera.matrixWorldInverse).z;
  _see.project(camera);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  seeUniforms.uSee.value.set((_see.x * 0.5 + 0.5) * size.x, (_see.y * 0.5 + 0.5) * size.y, viewZ);
  seeUniforms.uSeeR.value = size.y * 0.16 * (17 / Math.max(8, viewZ));
}

function shadowed(obj) {
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return obj;
}

function staticBox(w, h, d, x, y, z, color, rotY = 0) {
  const mesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color)));
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  scene.add(mesh);
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)) });
  body.position.set(x, y, z);
  body.quaternion.setFromEuler(0, rotY, 0);
  world.addBody(body);
  return mesh;
}

function textCanvas(lines, { width = 1024, height = 256, color = "#241c2b", bg = null, size = 120, display = false } = {}) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d");
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, width, height);
  }
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const list = Array.isArray(lines) ? lines : [lines];
  list.forEach((line, i) => {
    const s = i === 0 ? size : size * 0.42;
    g.font = display ? `800 ${s}px "Big Shoulders Display", sans-serif` : `${i === 0 ? 800 : 600} ${s}px "Manrope", system-ui, sans-serif`;
    const y = list.length === 1 ? height / 2 : height * (0.36 + i * 0.36);
    g.fillText(display ? line.toUpperCase() : line, width / 2, y);
  });
  return c;
}

function canvasTexture(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
const textTexture = (lines, opts) => canvasTexture(textCanvas(lines, opts));

const groundRects = []; // everything painted flat on the ground, kept clear of path stones
function groundText(lines, x, z, w, h, opts) {
  groundRects.push({ x, z, w, h });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: textTexture(lines, opts), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.035, z);
  scene.add(mesh);
  return mesh;
}
const sectionTitle = (text, x, z, w = 14) => groundText(text, x, z, w, w / 4, { color: "rgba(36,28,43,0.8)", size: 170, display: true });

function signPlane(tex, w, h) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
}

// ---------- the car: a 911 on raycast-vehicle physics
const chassisBody = new CANNON.Body({ mass: 220 });
// the box sits above and inside the wheel rays' start points, or the rays hit the car itself
chassisBody.addShape(new CANNON.Box(new CANNON.Vec3(0.8, 0.36, 1.85)), new CANNON.Vec3(0, 0.48, 0));
// low bumpers at both ends: they meet a ball below its middle and push it, instead of the
// box's edge riding up onto it (they sit ahead of the wheels, clear of the wheel rays)
// (world height about 0.47-0.73 m: above low steps like the booth stage, below a ball's middle)
chassisBody.addShape(new CANNON.Box(new CANNON.Vec3(0.75, 0.13, 0.2)), new CANNON.Vec3(0, 0.15, -1.85));
chassisBody.addShape(new CANNON.Box(new CANNON.Vec3(0.75, 0.13, 0.2)), new CANNON.Vec3(0, 0.15, 1.85));
chassisBody.position.set(12.5, 1.5, 10.5); // start between the map kiosk and the controls corner
chassisBody.angularDamping = 0.4;
// the car's knocks: light things (crates, cones, letters) tick, heavy or fixed things thud,
// louder the harder it hits; the ground only sounds on a hard landing
let carHitAt = 0;
chassisBody.addEventListener("collide", (e) => {
  const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
  const now = performance.now();
  if (now - carHitAt < 90) return;
  const other = e.body;
  if (other === groundBody) {
    if (v < 3.5) return;
    carHitAt = now;
    audio.play("thud", { volume: Math.min(1, v / 9) });
    return;
  }
  if (v < 1.6) return;
  carHitAt = now;
  if (other.mass > 0 && other.mass < 6) audio.play("hit-light", { volume: Math.min(1, v / 7) });
  else audio.play(v > 5 ? "hit-heavy" : "thud", { volume: Math.min(1.2, v / 7) });
});
chassisBody.allowSleep = false;

const vehicle = new CANNON.RaycastVehicle({ chassisBody, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
const wheelOpts = {
  radius: 0.42,
  directionLocal: new CANNON.Vec3(0, -1, 0),
  suspensionStiffness: 38,
  suspensionRestLength: 0.32,
  frictionSlip: 2.6,
  dampingRelaxation: 2.4,
  dampingCompression: 4.2,
  maxSuspensionForce: 100000,
  rollInfluence: 0.02,
  axleLocal: new CANNON.Vec3(-1, 0, 0),
  maxSuspensionTravel: 0.3,
  customSlidingRotationalSpeed: -30,
  useCustomSlidingRotationalSpeed: true,
};
// nose toward -z; wheels 0 and 1 steer, 2 and 3 drive (rear engine, rear drive)
for (const [x, z] of [[-0.86, -1.15], [0.86, -1.15], [-0.88, 1.2], [0.88, 1.2]]) {
  vehicle.addWheel({ ...wheelOpts, chassisConnectionPointLocal: new CANNON.Vec3(x, 0.05, z) });
}
vehicle.addToWorld(world);
for (const w of vehicle.wheelInfos) w.material = wheelMat;

const { group: car, paint: proceduralPaint } = buildPorsche();
let carPaint = proceduralPaint;
scene.add(car);
const wheelMeshes = vehicle.wheelInfos.map(() => {
  const w = buildWheel(0.42);
  scene.add(w);
  return w;
});
// the real 911 model (see CAR_MODEL in content.js). Its Blender materials are procedural
// and don't survive export, so each one is replaced here by name; the body is the paint.
let carVisual = car;
let modelWheels = null;
const modelPaint = new THREE.MeshPhongMaterial({ color: 0xc8102e, shininess: 90, specular: 0x777777 });
modelPaint.userData.isPaint = true;
const MODEL_MATS = {
  "Material.001": modelPaint, // body
  "Material.009": new THREE.MeshLambertMaterial({ color: 0x16141b }), // interior, underside
  "Material.002": new THREE.MeshPhongMaterial({ color: 0x24222a, shininess: 40 }), // dark trim
  "Material.014": new THREE.MeshPhongMaterial({ color: 0x1c2a3a, shininess: 120, specular: 0xbbbbbb, transparent: true, opacity: 0.82 }), // glass
  "Material.007": new THREE.MeshPhongMaterial({ color: 0xdedede, shininess: 120, specular: 0xffffff }), // chrome
  "Material.010": new THREE.MeshLambertMaterial({ color: 0xfff3c4, emissive: 0xffe7a0, emissiveIntensity: 0.9 }), // headlights
  "Material.004": new THREE.MeshLambertMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 1 }), // lamps
  "Material.003": new THREE.MeshPhongMaterial({ color: 0xc9a45c, shininess: 80 }), // badge
  "Material.011": new THREE.MeshLambertMaterial({ color: 0xff9a2a, emissive: 0xff8a20, emissiveIntensity: 0.5 }), // indicators
  "Material.013": new THREE.MeshLambertMaterial({ color: 0xff7a1a, emissive: 0xff5a10, emissiveIntensity: 0.4 }), // reflectors
  "Material.006": new THREE.MeshLambertMaterial({ color: 0xff2a1a, emissive: 0xff1a0a, emissiveIntensity: 0.6 }), // tail lights
  "Material.012": new THREE.MeshLambertMaterial({ color: 0x8a8a8a }),
  "Material.005": new THREE.MeshPhongMaterial({ color: 0xd2d0cb, shininess: 90 }), // rims
  "Material.008": new THREE.MeshLambertMaterial({ color: 0x1b1a1f }), // tyres
};
for (const [name, m] of Object.entries(MODEL_MATS)) m.userData.source = name;
if (CAR_MODEL.enabled) {
  loadCarModel(CAR_MODEL.url, { length: 4.1, materials: (name) => MODEL_MATS[name] || null, frontMaterial: "Material.010" }).then((res) => {
    if (!res) return;
    scene.add(res.group);
    car.visible = false;
    carVisual = res.group;
    carPaint = modelPaint;
    modelPaint.color.copy(car.userData.paintColor || new THREE.Color(0xc8102e));
    if (res.wheels.length === 4) {
      wheelMeshes.forEach((w) => (w.visible = false));
      // match the physics wheels to the model's: physics order is FL, FR, RL, RR
      const order = [
        (w) => w.center.z < 0 && w.center.x < 0,
        (w) => w.center.z < 0 && w.center.x > 0,
        (w) => w.center.z > 0 && w.center.x < 0,
        (w) => w.center.z > 0 && w.center.x > 0,
      ];
      modelWheels = order.map((test) => res.wheels.find(test));
      modelWheels.forEach((w, i) => {
        const info = vehicle.wheelInfos[i];
        info.chassisConnectionPointLocal.set(w.center.x, 0.05, w.center.z);
        info.radius = w.radius;
      });
      modelWheels.qm = res.model.quaternion.clone();
      modelWheels.qmInv = res.model.quaternion.clone().invert();
    }
    const credit = document.querySelector("[data-credit]");
    if (credit) credit.hidden = false;
  });
}
const _q = new THREE.Quaternion();
const _qc = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
// spin and steer the model's wheels from the physics wheels: the wheel's rotation relative
// to the chassis, re-expressed in the model's own frame, applied on top of its rest pose
function updateModelWheels() {
  if (!modelWheels) return;
  _qc.copy(chassisBody.quaternion).invert();
  modelWheels.forEach((w, i) => {
    vehicle.updateWheelTransform(i);
    const wq = vehicle.wheelInfos[i].worldTransform.quaternion; // a cannon quaternion: convert first
    _q.copy(_qc).multiply(_qw.set(wq.x, wq.y, wq.z, wq.w));
    w.node.quaternion.copy(modelWheels.qmInv).multiply(_q).multiply(modelWheels.qm).multiply(w.base);
  });
}

const flags = []; // waving cloth, animated in the loop

// ---------- knockable things are tracked for achievements
const tracked = []; // { group, key, body, home }
function track(group, key, body) {
  tracked.push({ group, key, body, home: body.position.clone() });
}

// ---------- voxel letters "AZYMV"
// text (one or more characters) as a merged mesh of small cubes
function voxelLetter(ch, voxel = 0.32, step = 4) {
  const c = document.createElement("canvas");
  c.width = 8 + 36 * ch.length;
  c.height = 44;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.font = '900 44px "Arial Black", Arial, sans-serif';
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.fillText(ch, c.width / 2, 40);
  const data = g.getImageData(0, 0, c.width, c.height).data;
  const cells = [];
  for (let y = 0; y < c.height; y += step) {
    for (let x = 0; x < c.width; x += step) {
      let hit = 0;
      for (let yy = 0; yy < step; yy++) for (let xx = 0; xx < step; xx++) if (data[((y + yy) * c.width + x + xx) * 4 + 3] > 128) hit++;
      if (hit > step * step * 0.45) cells.push([x / step, y / step]);
    }
  }
  const minX = Math.min(...cells.map((p) => p[0]));
  const maxX = Math.max(...cells.map((p) => p[0]));
  const minY = Math.min(...cells.map((p) => p[1]));
  const maxY = Math.max(...cells.map((p) => p[1]));
  const w = (maxX - minX + 1) * voxel;
  const h = (maxY - minY + 1) * voxel;
  const depth = voxel * 2;
  const geos = cells.map(([x, y]) =>
    new THREE.BoxGeometry(voxel, voxel, depth).translate((x - minX + 0.5) * voxel - w / 2, (maxY - y + 0.5) * voxel - h / 2, 0),
  );
  return { geo: BufferGeometryUtils.mergeGeometries(geos), w, h, depth };
}
{
  const letterColors = [C.turq, C.blue, C.red, C.gold, C.turq];
  const letters = "AZYMV".split("").map((ch) => voxelLetter(ch));
  const gap = 0.7;
  let cursor = -(letters.reduce((s, l) => s + l.w, 0) + gap * (letters.length - 1)) / 2;
  letters.forEach((l, i) => {
    const mesh = shadowed(new THREE.Mesh(l.geo, lambert(letterColors[i])));
    scene.add(mesh);
    const body = new CANNON.Body({ mass: 4, shape: new CANNON.Box(new CANNON.Vec3(l.w / 2, l.h / 2, l.depth / 2)) });
    body.position.set(cursor + l.w / 2, l.h / 2 + 0.01, -11);
    body.sleepSpeedLimit = 0.2;
    world.addBody(body);
    sync(mesh, body);
    track("letters", String(i), body);
    cursor += l.w + gap;
  });
}

// ---------- pads: drive onto one, press Enter
const pads = [];
function pad({ x, z, w, d, label, sub, verb = "Open", color, action }) {
  // no block on the ground: like bruno-simon.com, only the floating marker shows the spot
  const base = { material: new THREE.MeshLambertMaterial() };
  const marker = document.createElement("button");
  marker.type = "button";
  marker.className = "marker";
  marker.setAttribute("aria-label", `${verb} ${label}`);
  marker.innerHTML = `<span class="marker-label"></span><span class="marker-diamond"><span>↵</span></span>`;
  marker.querySelector(".marker-label").textContent = label;
  marker.addEventListener("click", () => action());
  document.querySelector("#markers").append(marker);
  pads.push({ x, z, w, d, label, verb, action, base, marker, color: new THREE.Color(color) });
}

function billboard({ x, z, w, h, image, color = C.white, lift = 0.3 }) {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.3), lambert(color));
  frame.position.y = lift + h / 2 + 0.2;
  group.add(frame);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  new THREE.TextureLoader().load(image, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    mat.map = t;
    mat.needsUpdate = true;
  });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  pic.position.set(0, frame.position.y, 0.16);
  group.add(pic);
  for (const px of [-w / 2 + 0.3, w / 2 - 0.3]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, lift + 0.4, 0.3), lambert(C.ink));
    post.position.set(px, (lift + 0.4) / 2, -0.05);
    group.add(post);
  }
  group.position.set(x, 0, z);
  scene.add(shadowed(group));
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3((w + 0.4) / 2, (h + lift + 0.6) / 2, 0.3)) });
  body.position.set(x, (h + lift + 0.6) / 2, z);
  world.addBody(body);
}

// start hint
groundText(
  isTouch ? ["Drive with the buttons", "Tap the prompt on a glowing pad"] : ["Arrows / WASD to drive", "Space brake · R reset · Enter open · M menu"],
  0,
  4.2,
  9,
  2.25,
  { color: "rgba(36,28,43,0.6)", size: 92 },
);

// ---------- projects booth (east): a big screen, arrows, and a column of thumbnails
const BOOTH = { x: 26, z: -19, screenY: 3.7, screenW: 10, screenH: 5.625 };
const booth = { index: 0, on: false, flip: 0, clickables: [], thumbs: [] };
const loadImage = (src) =>
  new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
function drawContain(g, img, x, y, w, h) {
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function drawPoster(g, style, W, H) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (style === "asteroids") {
    g.fillStyle = "#07060d";
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.7})`;
      g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 2, 2 + rnd() * 2);
    }
    g.strokeStyle = "#f7f3ea";
    g.lineWidth = 6;
    for (let i = 0; i < 9; i++) {
      const cx = rnd() * W;
      const cy = rnd() * H;
      const r = 40 + rnd() * 110;
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const rr = r * (0.7 + rnd() * 0.35);
        if (k) g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        else g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      g.closePath();
      g.stroke();
    }
    // the ship, its thrust and a few shots
    g.save();
    g.translate(W * 0.5, H * 0.62);
    g.rotate(-0.5);
    g.strokeStyle = "#2fb3a8";
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(0, -60);
    g.lineTo(40, 50);
    g.lineTo(0, 30);
    g.lineTo(-40, 50);
    g.closePath();
    g.stroke();
    g.strokeStyle = "#f2b134";
    g.beginPath();
    g.moveTo(-18, 48);
    g.lineTo(0, 100);
    g.lineTo(18, 48);
    g.stroke();
    g.fillStyle = "#f7f3ea";
    for (let i = 1; i < 5; i++) g.fillRect(-5, -60 - i * 70, 10, 10);
    g.restore();
    g.fillStyle = "#f7f3ea";
    g.font = '800 170px "Big Shoulders Display", sans-serif';
    g.textAlign = "center";
    g.fillText("ASTEROIDS", W / 2, H * 0.24);
    return;
  }
  // "world": a painted card of this portfolio
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, C.skyTop);
  grad.addColorStop(0.6, C.horizon);
  grad.addColorStop(1, "#e2c18a");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(255,240,200,0.8)";
  g.beginPath();
  g.arc(W * 0.78, H * 0.22, 90, 0, Math.PI * 2);
  g.fill();
  const cols = ["#2fb3a8", "#1d4e89", "#d62828", "#f2b134", "#2fb3a8"];
  g.font = '800 300px "Big Shoulders Display", sans-serif';
  g.textAlign = "center";
  "AZYMV".split("").forEach((ch, i) => {
    g.fillStyle = cols[i];
    g.fillText(ch, W / 2 + (i - 2) * 200, H * 0.62);
  });
  g.fillStyle = "#241c2b";
  g.font = '800 60px "Manrope", sans-serif';
  g.fillText("three.js · cannon-es · a car", W / 2, H * 0.82);
}
async function paintProject(p, tex) {
  const W = 1600;
  const H = 900;
  const g = tex.image.getContext("2d");
  const s = p.screen;
  g.fillStyle = s.bg || "#111";
  g.fillRect(0, 0, W, H);
  try {
    if (s.type === "image") drawContain(g, await loadImage(s.src), 0, 0, W, H);
    else if (s.type === "phones") {
      const imgs = await Promise.all(s.srcs.map(loadImage));
      imgs.forEach((img, i) => drawContain(g, img, (W / 3) * i + 40, 50, W / 3 - 80, H - 100));
    } else drawPoster(g, s.style, W, H);
  } catch {
    drawPoster(g, "world", W, H);
  }
  tex.needsUpdate = true;
}
const projectTextures = PROJECTS.map((p) => {
  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 900;
  const tex = canvasTexture(c);
  paintProject(p, tex);
  return tex;
});

{
  const { x, z, screenY, screenW, screenH } = BOOTH;
  // platform and frame
  staticBox(23, 0.4, 3.4, x + 2.6, 0.2, z, C.sandDark);
  staticBox(0.7, 9.2, 0.7, x - 5.65, 4.6, z, C.blue);
  staticBox(0.7, 9.2, 0.7, x + 5.65, 4.6, z, C.blue);
  staticBox(12, 7.6, 0.3, x, 4.1, z - 0.35, C.ink);
  const title = shadowed(new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.7, 0.4), lambert(C.blue)));
  title.position.set(x, 8.65, z);
  scene.add(title);
  const plate = shadowed(new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.8, 0.3), lambert(C.turq)));
  plate.position.set(x, 7.35, z + 0.15);
  scene.add(plate);
  booth.titleCanvas = textCanvas("", { width: 1400, height: 180 });
  booth.titleTex = canvasTexture(booth.titleCanvas);
  const titleText = signPlane(booth.titleTex, 12, 1.55);
  titleText.position.set(x, 8.65, z + 0.21);
  scene.add(titleText);
  booth.plateCanvas = textCanvas("", { width: 900, height: 110 });
  booth.plateTex = canvasTexture(booth.plateCanvas);
  const plateText = signPlane(booth.plateTex, 6.3, 0.77);
  plateText.position.set(x, 7.35, z + 0.31);
  scene.add(plateText);

  // the screen
  booth.screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), new THREE.MeshBasicMaterial({ map: projectTextures[0] }));
  booth.screen.position.set(x, screenY, z - 0.18);
  booth.screen.userData.action = () => openPanel(PROJECTS[booth.index].id);
  scene.add(booth.screen);
  booth.clickables.push(booth.screen);

  // arrows
  const arrowShape = new THREE.Shape();
  [[-0.65, 0.3], [0.05, 0.3], [0.05, 0.68], [0.72, 0], [0.05, -0.68], [0.05, -0.3], [-0.65, -0.3]].forEach(([a, b], i) => {
    if (i) arrowShape.lineTo(a, b);
    else arrowShape.moveTo(a, b);
  });
  const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
  arrowGeo.translate(0, 0, -0.16);
  for (const dir of [-1, 1]) {
    const arrow = shadowed(new THREE.Mesh(arrowGeo, lambert(C.gold)));
    arrow.position.set(x + dir * 5.65, screenY, z + 0.75);
    arrow.rotation.y = dir < 0 ? Math.PI : 0;
    arrow.userData.action = () => showProject(booth.index + dir);
    arrow.userData.baseX = arrow.position.x;
    scene.add(arrow);
    booth.clickables.push(arrow);
    booth[dir < 0 ? "prevArrow" : "nextArrow"] = arrow;
  }

  // thumbnail column
  const colX = x + 8.9;
  staticBox(3.4, 9.4, 0.3, colX, 4.9, z - 0.3, C.red);
  PROJECTS.forEach((p, i) => {
    const ty = 8.45 - i * 1.78;
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.66), new THREE.MeshBasicMaterial({ color: C.ink }));
    frame.position.set(colX, ty, z - 0.13);
    scene.add(frame);
    const thumb = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.4625), new THREE.MeshBasicMaterial({ map: projectTextures[i] }));
    thumb.position.set(colX, ty, z - 0.12);
    thumb.userData.action = () => showProject(i);
    scene.add(thumb);
    booth.clickables.push(thumb);
    const label = signPlane(textTexture(p.title, { width: 512, height: 96, color: "#f7f3ea", bg: "#241c2b", size: 64, display: true }), 1.9, 0.36);
    label.position.set(colX, ty - 0.68, z - 0.1);
    scene.add(label);
    booth.thumbs.push({ frame, thumb });
  });

  // chalkboard sign: how to use the booth
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 600;
  const g = c.getContext("2d");
  g.fillStyle = "#241c2b";
  g.fillRect(0, 0, 512, 600);
  g.strokeStyle = "#f2b134";
  g.lineWidth = 14;
  g.strokeRect(7, 7, 498, 586);
  g.fillStyle = "#f7f3ea";
  g.font = '800 104px "Big Shoulders Display", sans-serif';
  g.textAlign = "center";
  ["NEXT →", "PREV ←", "ENTER", "DETAILS"].forEach((t, i) => g.fillText(t, 256, 128 + i * 128));
  const board = signPlane(canvasTexture(c), 2.6, 3.05);
  const sign = new THREE.Group();
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.35, 0.16), lambert(C.trunk));
  back.position.z = -0.1;
  sign.add(back, board);
  sign.position.set(x - 8.3, 1.75, z + 1.2);
  sign.rotation.x = -0.14;
  sign.rotation.y = 0.25;
  scene.add(shadowed(sign));
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(1.45, 1.7, 0.2)) });
  body.position.set(x - 8.3, 1.7, z + 1.2);
  body.quaternion.setFromEuler(0, 0.25, 0);
  world.addBody(body);

  sectionTitle("Projects", x + 2, z + 14.5, 15);
}
// dressing around the booth: a "</>" statue, benches, planters, banners and crates
{
  const plinth = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 1, 8), lambert(0xe6dccb)));
  plinth.position.set(15.5, 0.5, -17);
  scene.add(plinth);
  const code = voxelLetter("</>", 0.16, 3);
  const statue = shadowed(new THREE.Mesh(code.geo, new THREE.MeshPhongMaterial({ color: 0x2fb3a8, shininess: 90 })));
  statue.position.set(15.5, 1 + code.h / 2 + 0.1, -17);
  scene.add(statue);
  const sb = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(1.8, 1.8, 1, 8) });
  sb.position.set(15.5, 0.5, -17);
  world.addBody(sb);
  const bench = (x, z, rot) => {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 0.7), lambert(0xc62a1f));
    seat.position.y = 0.55;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 0.12), lambert(0xc62a1f));
    back.position.set(0, 0.95, -0.32);
    g.add(seat, back);
    for (const px of [-1.1, 1.1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.6), lambert(0x3a2f3a));
      leg.position.set(px, 0.27, 0);
      g.add(leg);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(shadowed(g));
    const b = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(1.3, 0.6, 0.4)) });
    b.position.set(x, 0.6, z);
    b.quaternion.setFromEuler(0, rot, 0);
    world.addBody(b);
  };
  bench(17.5, -9.5, 0.4);
  bench(35.5, -9.5, -0.4);
  // planters with flowers from the nature pack
  const flowerItems = [];
  for (const [x, z] of [[19.5, -14], [32.5, -14], [41.5, -12], [13, -12]]) {
    const box = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 1.1), lambert(0x8e5a3c)));
    box.position.set(x, 0.35, z);
    scene.add(box);
    const b = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(1, 0.35, 0.55)) });
    b.position.set(x, 0.35, z);
    world.addBody(b);
    for (const dx of [-0.55, 0, 0.55]) flowerItems.push({ x: x + dx, y: 0.7, z, rotY: dx * 3, scale: 0.9 });
  }
  if (nature.flowers1) instance(scene, nature.flowers1, flowerItems.map((it) => ({ ...it, scale: 0.9 / nature.flowers1.height })), { shadows: false });
  // banners on poles
  for (const [x, z, text, color] of [[13.5, -20.5, "PROJECTS", "#1d4e89"], [40, -20.5, "AZYMV", "#d62828"]]) {
    staticBox(0.16, 6, 0.16, x, 3, z, C.ink);
    const banner = signPlane(textTexture(text, { width: 640, height: 160, bg: color, color: "#fbf5ea", size: 120, display: true }), 1.2, 4.6);
    banner.material.side = THREE.DoubleSide;
    banner.position.set(x + 0.7, 3.4, z);
    // vertical text: rotate the texture on the plane
    banner.material.map.center.set(0.5, 0.5);
    banner.material.map.rotation = Math.PI / 2;
    scene.add(banner);
  }
  // a stack of wooden crates to knock over
  const crateMat = lambert(0xb07a45);
  for (let i = 0; i < 6; i++) {
    const row = i < 3 ? 0 : i < 5 ? 1 : 2;
    const col = i < 3 ? i : i < 5 ? i - 3 : 0;
    const mesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), crateMat));
    scene.add(mesh);
    const body = new CANNON.Body({ mass: 0.8, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)) });
    body.position.set(38 + col * 1.02 + row * 0.5, 0.5 + row, -14.5);
    body.sleepSpeedLimit = 0.3;
    world.addBody(body);
    sync(mesh, body);
  }
}

pad({ x: BOOTH.x, z: BOOTH.z + 8, w: 8, d: 4.4, label: "Projects", sub: "Enter to browse", verb: "Browse", color: C.blue, action: () => enterBooth() });

function drawSign(canvasEl, tex, text, opts) {
  const fresh = textCanvas(text, { width: canvasEl.width, height: canvasEl.height, ...opts });
  const g = canvasEl.getContext("2d");
  g.clearRect(0, 0, canvasEl.width, canvasEl.height);
  g.drawImage(fresh, 0, 0);
  tex.needsUpdate = true;
}

function showProject(i) {
  booth.index = (i + PROJECTS.length) % PROJECTS.length;
  const p = PROJECTS[booth.index];
  booth.pending = projectTextures[booth.index];
  booth.flip = 1;
  drawSign(booth.titleCanvas, booth.titleTex, p.title, { color: "#f7f3ea", size: 150, display: true });
  drawSign(booth.plateCanvas, booth.plateTex, p.plate, { color: "#241c2b", size: 78, display: true });
  booth.thumbs.forEach(({ frame }, k) => frame.material.color.setHex(k === booth.index ? C.gold : C.ink));
  document.querySelector("[data-booth-count]").textContent = `${p.title} · ${booth.index + 1}/${PROJECTS.length}`;
  if (booth.on) {
    progress.mark("gallery", p.id);
    audio.play("page", { volume: 0.7 });
  }
}

// ---------- about + education (west)
sectionTitle("About", -27, -2.5);
billboard({ x: -22, z: -15, w: 4.4, h: 4.4, image: "images/photo.jpg", color: C.gold });
pad({ x: -22, z: -9.5, w: 7, d: 4.4, label: "About me", sub: "Enter to open", color: C.gold, action: () => openPanel("about") });
// Uzbekistan flag by the education marker
{
  const fx = -27.5;
  const fz = -14.5;
  const flags_ = { x: fx, z: fz };
  // Uzbekistan flag on a pole at the corner
  staticBox(0.12, 6.2, 0.12, flags_.x, 3.1, flags_.z, 0xd8d6d0);
  const fc = document.createElement("canvas");
  fc.width = 240;
  fc.height = 120;
  const fg = fc.getContext("2d");
  fg.fillStyle = "#1eb5e0";
  fg.fillRect(0, 0, 240, 40);
  fg.fillStyle = "#ffffff";
  fg.fillRect(0, 40, 240, 40);
  fg.fillStyle = "#1eb53a";
  fg.fillRect(0, 80, 240, 40);
  fg.fillStyle = "#ce1126";
  fg.fillRect(0, 38, 240, 3);
  fg.fillRect(0, 79, 240, 3);
  fg.fillStyle = "#ffffff";
  fg.beginPath();
  fg.arc(30, 20, 13, 0, Math.PI * 2);
  fg.fill();
  fg.fillStyle = "#1eb5e0";
  fg.beginPath();
  fg.arc(35, 20, 12, 0, Math.PI * 2);
  fg.fill();
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 12, 1), new THREE.MeshLambertMaterial({ map: canvasTexture(fc), side: THREE.DoubleSide }));
  flag.position.set(flags_.x + 1.02, 5.65, flags_.z);
  scene.add(flag);
  flags.push(flag);
}
// a fountain beside the education marker: a red stone ring, blue Greek-key trim,
// a central spout and jets of water drawn as particles
const fountain = { x: -44, z: -11, jets: null };
{
  const { x, z } = fountain;
  const ring = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.7, 12, 1, true), new THREE.MeshPhongMaterial({ color: 0x8e3b2c, shininess: 40, side: THREE.DoubleSide })));
  ring.position.set(x, 0.35, z);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.18, 6, 12).rotateX(Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0xa04634, shininess: 50 }));
  rim.position.set(x, 0.72, z);
  const k = document.createElement("canvas");
  k.width = 256;
  k.height = 32;
  const kg = k.getContext("2d");
  kg.fillStyle = "#e9f1f5";
  kg.fillRect(0, 0, 256, 32);
  kg.strokeStyle = "#1d4e89";
  kg.lineWidth = 4;
  kg.beginPath();
  for (let i = 0; i < 256; i += 32) kg.moveTo(i + 4, 26), kg.lineTo(i + 4, 6), kg.lineTo(i + 26, 6), kg.lineTo(i + 26, 20), kg.lineTo(i + 14, 20), kg.lineTo(i + 14, 14);
  kg.stroke();
  const keyTex = canvasTexture(k);
  keyTex.wrapS = THREE.RepeatWrapping;
  keyTex.repeat.set(6, 1);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.3, 24, 1, true), new THREE.MeshBasicMaterial({ map: keyTex, side: THREE.DoubleSide }));
  band.position.set(x, 0.55, z);
  const water = new THREE.Mesh(new THREE.CircleGeometry(3.25, 24).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x5cc6d6, shininess: 120, specular: 0xffffff }));
  water.position.set(x, 0.5, z);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.8, 0.9, 12), new THREE.MeshPhongMaterial({ color: 0xdfe8ee, shininess: 80 }));
  spout.position.set(x, 0.75, z);
  scene.add(ring, rim, band, water, spout);
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(3.6, 3.6, 0.8, 12) });
  body.position.set(x, 0.4, z);
  world.addBody(body);
  // jets: water drops that loop up and fall back into the basin
  const N = 260;
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 5, 4), new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.85 }), N);
  drops.frustumCulled = false;
  scene.add(drops);
  fountain.jets = { mesh: drops, seeds: Array.from({ length: N }, () => [Math.random(), Math.random() * Math.PI * 2, Math.random()]) };
}
function updateFountain(t) {
  const { mesh, seeds } = fountain.jets;
  const m = new THREE.Matrix4();
  seeds.forEach(([phase, angle, kind], i) => {
    const u = (t * 0.55 + phase) % 1; // life of one drop
    const centre = kind < 0.35;
    const reach = centre ? 0.35 : 1.6 + kind * 0.8;
    const up = centre ? 5.2 : 3.2;
    const x = fountain.x + Math.cos(angle) * reach * u;
    const z = fountain.z + Math.sin(angle) * reach * u;
    const y = 0.9 + up * 4 * u * (1 - u);
    m.makeTranslation(x, y, z);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

pad({ x: -33, z: -9.5, w: 7, d: 4.4, label: "Education", sub: "Enter to open", color: C.blue, action: () => openPanel("education") });

// ---------- skills: a pyramid of labelled crates
sectionTitle("Skills", -24, 8.5);
{
  const size = 1.5;
  const rows = [4, 2, 1];
  let k = 0;
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      const name = SKILLS[k % SKILLS.length];
      const face = new THREE.MeshLambertMaterial({ map: textTexture(name, { width: 512, height: 512, bg: "#f2b134", size: name.length > 6 ? 92 : 120 }) });
      const side = lambert(0xe09e22);
      const mesh = shadowed(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), [side, side, side, side, face, face]));
      scene.add(mesh);
      const body = new CANNON.Body({ mass: 1.2, shape: new CANNON.Box(new CANNON.Vec3(size / 2, size / 2, size / 2)) });
      body.position.set(-24 + (i - (n - 1) / 2) * (size + 0.05), size / 2 + row * size + 0.01, 14);
      body.sleepSpeedLimit = 0.3;
      world.addBody(body);
      sync(mesh, body);
      track("stack", String(k), body);
      k++;
    }
  });
}

// ---------- experience (south of contact): a career timeline like bruno-simon.com. Drive
// north along it: a glowing year counter rides beside the car, and each role (from LinkedIn,
// to the month) is a neon line from its start to its end; while you're inside a role's
// months its stone (with the label) rises and slides along ahead of you.
const nowYear = new Date().getFullYear() + new Date().getMonth() / 12;
const ROLES = [...EXPERIENCE].sort((a, b) => a.from - b.from); // oldest on the left
const CAREER = { x0: 8, z0: 75, perYear: 9, lane: 5.5, start: Math.floor(Math.min(...ROLES.map((e) => e.from))) };
CAREER.end = Math.ceil(Math.max(...ROLES.map((e) => e.to ?? nowYear)));
CAREER.zOf = (year) => CAREER.z0 - (year - CAREER.start) * CAREER.perYear; // north is -z
const career = { lines: [], year: null };
sectionTitle("Experience", CAREER.x0 + 12, CAREER.z0 + 3.5, 14);
{
  const colors = [0xffd04a, 0xff4fd8, 0x4fd8ff, 0xa2ffab, 0xff8039];
  // year ticks along the west edge of the area
  for (let y = CAREER.start; y <= CAREER.end; y++) {
    const z = CAREER.zOf(y);
    const tick = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.12), new THREE.MeshBasicMaterial({ color: 0x3a2f48 }));
    tick.position.set(CAREER.x0 - 1.4, 0.05, z);
    scene.add(tick);
    const num = signPlane(textTexture(String(y), { width: 256, height: 96, color: "rgba(36,28,43,0.75)", size: 84, display: true }), 2.2, 0.82);
    num.rotation.x = -Math.PI / 2;
    num.position.set(CAREER.x0 - 3.6, 0.05, z);
    scene.add(num);
  }
  ROLES.forEach((e, i) => {
    const color = colors[i % colors.length];
    const x = CAREER.x0 + 3 + i * CAREER.lane;
    const z0 = CAREER.zOf(e.from);
    const z1 = CAREER.zOf(e.to ?? nowYear);
    const glow = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, z0 - z1), glow);
    bar.position.set(x, 0.06, (z0 + z1) / 2);
    scene.add(bar);
    const node = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.9), glow);
    node.position.set(x, 0.07, z0);
    node.rotation.y = Math.PI / 4;
    scene.add(node);
    if (e.to != null) {
      const end = node.clone();
      end.position.z = z1;
      scene.add(end);
    } else {
      // still going: an arrow at the open end
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 4).rotateX(-Math.PI / 2), glow);
      arrow.position.set(x, 0.3, z1 - 0.4);
      scene.add(arrow);
    }
    // the stone: a dark block carrying the label, which rises while you're in its years
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 240;
    const g = c.getContext("2d");
    const hex = `#${color.toString(16).padStart(6, "0")}`;
    g.fillStyle = "#251f2b";
    g.fillRect(0, 0, c.width, c.height);
    g.textBaseline = "top";
    g.fillStyle = hex;
    g.font = '800 84px "Big Shoulders Display", sans-serif';
    g.fillText(e.org.toUpperCase(), 24, 18);
    // shrink the role line until it fits the stone's face
    let size = 50;
    do g.font = `800 ${size}px "Big Shoulders Display", sans-serif`;
    while (g.measureText(e.role.toUpperCase()).width > c.width - 48 && --size > 24);
    g.fillText(e.role.toUpperCase(), 24, 110 + (50 - size) / 2);
    g.fillStyle = "rgba(251,245,234,0.7)";
    g.font = '700 38px "Manrope", sans-serif';
    g.fillText(e.dates, 24, 178);
    const labelMat = new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false });
    const stone = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.8, 0.7), lambert(0x251f2b));
    block.position.y = 1;
    stone.add(block);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.725), labelMat);
    face.position.set(0, 1, 0.36);
    stone.add(face);
    stone.position.set(x, -2.05, z0);
    scene.add(shadowed(stone));
    career.lines.push({ e, stone, z0, z1, hasEnd: e.to != null, y: -2.05, off: 0 });
    pad({ x, z: z0 + 1.5, w: 3, d: 2.4, label: e.title, sub: "Enter", verb: "Read", color, action: () => openPanel(e.id) });
  });
  // the year counter: seven-segment digits that glow, riding beside the car
  const yc = document.createElement("canvas");
  yc.width = 512;
  yc.height = 200;
  const yearTex = canvasTexture(yc);
  const yearMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.8), new THREE.MeshBasicMaterial({ map: yearTex, transparent: true, toneMapped: false, depthWrite: false }));
  yearMesh.position.set(CAREER.x0 - 2.6, 2.2, CAREER.zOf(CAREER.start));
  scene.add(yearMesh);
  const SEG = [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b]; // a b c d e f g
  function drawYear(year) {
    const g = yc.getContext("2d");
    g.clearRect(0, 0, yc.width, yc.height);
    g.shadowColor = "#ffcf7a";
    g.shadowBlur = 18;
    g.fillStyle = "#fff4d6";
    String(year)
      .split("")
      .forEach((ch, i) => {
        const bits = SEG[Number(ch)];
        const ox = 24 + i * 120;
        const W = 80;
        const H = 70;
        const T = 14;
        const on = (k) => bits & (1 << (6 - k));
        if (on(0)) g.fillRect(ox + T, 20, W - 2 * T, T); // a
        if (on(1)) g.fillRect(ox + W - T, 20 + T, T, H - T); // b
        if (on(2)) g.fillRect(ox + W - T, 20 + H + T, T, H - T); // c
        if (on(3)) g.fillRect(ox + T, 20 + 2 * H, W - 2 * T, T); // d
        if (on(4)) g.fillRect(ox, 20 + H + T, T, H - T); // e
        if (on(5)) g.fillRect(ox, 20 + T, T, H - T); // f
        if (on(6)) g.fillRect(ox + T, 20 + H, W - 2 * T, T); // g
      });
    yearTex.needsUpdate = true;
  }
  career.year = { mesh: yearMesh, current: null, draw: drawYear };
  drawYear(CAREER.start);
}
function updateCareer(dt, camera) {
  const p = chassisBody.position;
  const inside = p.x > CAREER.x0 - 6 && p.x < CAREER.x0 + CAREER.lane * ROLES.length + 4 && p.z < CAREER.z0 + 4 && p.z > CAREER.zOf(CAREER.end) - 4;
  // year counter follows the car along the timeline
  const zc = THREE.MathUtils.clamp(p.z, CAREER.zOf(CAREER.end), CAREER.zOf(CAREER.start));
  const ym = career.year.mesh;
  ym.position.z += ((inside ? zc : CAREER.zOf(CAREER.start)) - ym.position.z) * Math.min(1, dt * 8);
  // ride a little to the car's left, inside the timeline
  const xc = inside ? THREE.MathUtils.clamp(p.x - 5, CAREER.x0 - 2.6, CAREER.x0 + CAREER.lane * (ROLES.length - 1)) : CAREER.x0 - 2.6;
  ym.position.x += (xc - ym.position.x) * Math.min(1, dt * 6);
  ym.quaternion.copy(camera.quaternion);
  const year = Math.min(CAREER.end, CAREER.start + Math.floor((CAREER.zOf(CAREER.start) - ym.position.z) / CAREER.perYear));
  if (year !== career.year.current) {
    career.year.current = year;
    career.year.draw(year);
  }
  for (const l of career.lines) {
    const within = inside && p.z <= l.z0 + 1 && p.z >= l.z1 - 1;
    // up while you're within its years; a finished role drops at its end, a current one stays up
    const up = within || (inside && !l.hasEnd && p.z < l.z1);
    l.y += ((up ? 0.3 : -2.05) - l.y) * Math.min(1, dt * 3);
    // the stone leads the car a few metres up its line, so it never sits on top of it
    const target = within ? THREE.MathUtils.clamp(p.z - 5.5, l.z1, l.z0) : p.z < l.z1 && inside ? l.z1 : l.z0;
    l.stone.position.z += (target - l.stone.position.z) * Math.min(1, dt * 6);
    l.stone.position.y = l.y;
  }
}

// ---------- contact (south): a pad per channel, each with its platform's logo spinning
// on a pedestal behind it (Simple Icons artwork, extruded)
sectionTitle("Contact", 0, 12.6);
const totems = [];
const logoData = Object.fromEntries(
  await Promise.all(
    CONTACTS.map(async (c) => {
      try {
        const text = await (await fetch(`images/icons/${c.icon}.svg`)).text();
        return [c.icon, new SVGLoader().parse(text)];
      } catch {
        return [c.icon, null];
      }
    }),
  ),
);
function logoMesh(data, color, size = 2.1) {
  const shapes = data.paths.flatMap((p) => p.toShapes(true));
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.25, bevelSegments: 2, curveSegments: 10 });
  geo.center();
  geo.rotateX(Math.PI); // SVG y points down
  geo.scale(size / 24, size / 24, size / 24);
  return new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x666666 }));
}
CONTACTS.forEach((c, i) => {
  const x = (i - 2) * 6.2;
  staticBox(2.6, 0.8, 2.2, x, 0.4, 17.4, 0xf3ead8);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 2.4), lambert(c.color));
  trim.position.set(x, 0.86, 17.4);
  scene.add(trim);
  const holder = new THREE.Group();
  if (logoData[c.icon]) holder.add(shadowed(logoMesh(logoData[c.icon], c.color)));
  holder.position.set(x, 2.35, 17.4);
  scene.add(holder);
  totems.push({ holder, baseY: holder.position.y, label: c.label });
  pad({
    x,
    z: 21.2,
    w: 5.2,
    d: 3.6,
    label: c.label,
    color: c.color,
    action: () => {
      progress.mark("hello", c.label);
      window.open(c.href, c.href.startsWith("mailto:") ? "_self" : "_blank", "noopener");
    },
  });
});

// ---------- controls corner: a giant keyboard and a joystick; Enter shows the controls
{
  const x = 17;
  const z = 2;
  const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.5, 2.2), lambert(0x2c2836)));
  base.position.set(x - 1.2, 0.25, z);
  base.rotation.y = 0.15;
  scene.add(base);
  const capGeo = new THREE.BoxGeometry(0.38, 0.2, 0.38);
  const capMat = lambert(0x4a4458);
  const glowMat = lambert(0xffd04a, { emissive: 0xffb020, emissiveIntensity: 0.8 });
  const keyboard = new THREE.Group();
  const lit = new Set(["1,1", "2,0", "2,1", "2,2", "3,9", "3,10", "3,11", "2,10", "3,5", "3,6", "3,4"]);
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 12; k++) {
      const cap = new THREE.Mesh(capGeo, lit.has(`${r},${k}`) ? glowMat : capMat);
      cap.position.set(-2.3 + k * 0.42, 0.6, -0.75 + r * 0.45);
      keyboard.add(cap);
    }
  keyboard.position.set(x - 1.2, 0, z);
  keyboard.rotation.y = 0.15;
  scene.add(shadowed(keyboard));
  // joystick: base, stick, ball
  const js = new THREE.Group();
  const jsBase = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.5, 20), lambert(0x2c2836));
  jsBase.position.y = 0.25;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.5, 10), lambert(0x1c1a22));
  stick.position.set(0.25, 1.1, 0);
  stick.rotation.z = -0.32;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), new THREE.MeshLambertMaterial({ color: 0xffe066, emissive: 0xffc020, emissiveIntensity: 0.7 }));
  ball.position.set(0.5, 1.85, 0);
  js.add(jsBase, stick, ball);
  js.position.set(x + 2.6, 0, z + 0.2);
  scene.add(shadowed(js));
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(3.6, 0.6, 1.3)) });
  body.position.set(x, 0.6, z);
  world.addBody(body);
  pad({ x, z: z + 4.4, w: 5, d: 3.2, label: "Controls", sub: "Enter to see keys", verb: "Show", color: 0x5a4a8a, action: () => progress.openMenu("controls") });
}

// ---------- map kiosk: a little stand with the island map; Enter opens it full size
const mapDialog = document.querySelector("#map");
const mapCanvas = mapDialog.querySelector("canvas");
let mapKioskTex = null;
{
  const x = 7.5;
  const z = 7.5;
  const stand = new THREE.Group();
  const wood = lambert(0x7a5233);
  for (const px of [-1.8, 1.8]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, 0.25), wood);
    post.position.set(px, 1.8, 0);
    stand.add(post);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3, 0.2), wood);
  board.position.y = 2.2;
  stand.add(board);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.35, 1.3), lambert(0xc62a1f));
  roof.position.set(0, 4, 0.1);
  roof.rotation.x = 0.25;
  stand.add(roof);
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  mapKioskTex = canvasTexture(c);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.75), new THREE.MeshBasicMaterial({ map: mapKioskTex }));
  face.position.set(0, 2.2, 0.11);
  stand.add(face);
  stand.position.set(x, 0, z);
  scene.add(shadowed(stand));
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(2, 2, 0.3)) });
  body.position.set(x, 2, z);
  world.addBody(body);
  pad({ x, z: z + 4, w: 4.4, d: 3, label: "Map", sub: "Enter to open", color: 0xc62a1f, action: () => openMap() });
}

// ---------- playground (north): a bowling alley with real pin shapes, a polished lane,
// gutters, a scoreboard, and a big score call-out after every throw
sectionTitle("Playground", 0, -18.5);
const bowling = { pins: [], ball: null, settle: 0, reset: 0, frame: 0, lastScore: null };
let pinSoundAt = 0;
const LANE = { z0: -20.6, z1: -37.4, w: 3.6 };
{
  const len = LANE.z0 - LANE.z1;
  const midZ = (LANE.z0 + LANE.z1) / 2;
  // lane: planks, approach dots, aiming arrows, foul line
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 1024;
  const g = c.getContext("2d");
  const woods = ["#e2b47a", "#d9a86c", "#e8bd85", "#d4a165", "#e0b077"];
  for (let i = 0; i < 16; i++) {
    g.fillStyle = woods[i % woods.length];
    g.fillRect(i * 16, 0, 16, 1024);
    g.fillStyle = "rgba(90,50,20,0.18)";
    g.fillRect(i * 16, 0, 1, 1024);
  }
  g.fillStyle = "#3a2430";
  for (let i = 0; i < 7; i++) {
    const x = 32 + i * 32;
    const y = 320 + Math.abs(i - 3) * 22;
    g.beginPath();
    g.moveTo(x, y - 14);
    g.lineTo(x + 7, y + 8);
    g.lineTo(x - 7, y + 8);
    g.closePath();
    g.fill();
  }
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.arc(48 + i * 40, 90, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#c62a1f";
  g.fillRect(0, 150, 256, 6); // foul line
  g.fillStyle = "rgba(255,255,255,0.12)";
  g.fillRect(0, 760, 256, 264); // pin deck, lighter
  const laneTex = new THREE.CanvasTexture(c);
  laneTex.colorSpace = THREE.SRGBColorSpace;
  laneTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const lane = new THREE.Mesh(new THREE.BoxGeometry(LANE.w, 0.08, len), new THREE.MeshPhongMaterial({ map: laneTex, shininess: 120, specular: 0x8a6a4a }));
  lane.material.map.rotation = 0;
  lane.position.set(0, 0.04, midZ);
  lane.receiveShadow = true;
  scene.add(lane);
  // rounded gutters on both sides
  const gutterGeo = new THREE.CylinderGeometry(0.32, 0.32, len, 12, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  const gutterMat = new THREE.MeshPhongMaterial({ color: 0x2f2a36, shininess: 80, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const gutter = new THREE.Mesh(gutterGeo, gutterMat);
    gutter.position.set(side * (LANE.w / 2 + 0.32), 0.33, midZ);
    gutter.rotation.z = Math.PI;
    scene.add(gutter);
    staticBox(0.18, 0.5, len, side * (LANE.w / 2 + 0.75), 0.25, midZ, 0x2a2232); // capping
  }
  // pit, back curtain and the header with a scoreboard
  staticBox(5.4, 2.2, 0.5, 0, 1.1, LANE.z1 - 1.2, 0x18141c);
  for (const side of [-1, 1]) staticBox(0.4, 2.2, 3.2, side * 2.7, 1.1, LANE.z1 - 0.2, 0x2a2232);
  const header = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.3, 0.4), lambert(C.blue)));
  header.position.set(0, 2.9, LANE.z1 + 0.4);
  scene.add(header);
  bowling.boardCanvas = document.createElement("canvas");
  bowling.boardCanvas.width = 768;
  bowling.boardCanvas.height = 170;
  bowling.boardTex = canvasTexture(bowling.boardCanvas);
  const board = signPlane(bowling.boardTex, 5.5, 1.2);
  board.position.set(0, 2.9, LANE.z1 + 0.61);
  scene.add(board);

  // neon edge lines and a glowing start square under the ball
  const neon = new THREE.MeshBasicMaterial({ color: 0xff4fd8, toneMapped: false });
  for (const side of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, len + 6), neon);
    line.position.set(side * (LANE.w / 2 + 1.15), 0.05, midZ + 3);
    scene.add(line);
  }
  const startGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd04a, transparent: true, opacity: 0.55, toneMapped: false }));
  startGlow.position.set(0, 0.09, -23);
  scene.add(startGlow);

  // the ball, with finger holes
  const ballGroup = new THREE.Group();
  ballGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 20), new THREE.MeshPhongMaterial({ color: 0x6b2bb8, shininess: 140, specular: 0xffffff })));
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x120a18 });
  for (const [hx, hy] of [[-0.12, 0.1], [0.12, 0.1], [0, -0.14]]) {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), holeMat);
    hole.position.set(hx * 1.5, hy * 1.5, 0.851);
    ballGroup.add(hole);
  }
  shadowed(ballGroup);
  scene.add(ballGroup);
  const ballBody = new CANNON.Body({ mass: 18, shape: new CANNON.Sphere(0.85), linearDamping: 0.06, angularDamping: 0.1, collisionFilterGroup: NO_RIDE });
  ballBody.position.set(0, 0.93, -23);
  world.addBody(ballBody);
  sync(ballGroup, ballBody);
  bowling.ball = { body: ballBody, home: ballBody.position.clone() };
}
{
  // a real pin silhouette, turned on a lathe: foot, belly, neck, head
  const profile = [[0, 0], [0.09, 0], [0.13, 0.08], [0.17, 0.28], [0.16, 0.42], [0.1, 0.62], [0.075, 0.7], [0.085, 0.8], [0.1, 0.9], [0.085, 1.02], [0.04, 1.09], [0, 1.1]].map(
    ([r, y]) => new THREE.Vector2(r, y),
  );
  const PIN = 1.5; // pins are drawn half again as big as life, to match the ball
  const pinGeo = new THREE.LatheGeometry(profile, 20).translate(0, -0.55, 0).scale(PIN, PIN, PIN);
  const pinMat = new THREE.MeshPhongMaterial({ color: 0xfbf8f2, shininess: 100, specular: 0x999999 });
  const stripeGeo = new THREE.CylinderGeometry(0.081 * PIN, 0.077 * PIN, 0.035 * PIN, 20);
  const stripeMat = new THREE.MeshPhongMaterial({ color: 0xc8102e, shininess: 80 });
  let k = 0;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(pinGeo, pinMat));
      for (const y of [0.17, 0.23]) {
        const st = new THREE.Mesh(stripeGeo, stripeMat);
        st.position.y = (y - 0.04) * PIN;
        mesh.add(st);
      }
      shadowed(mesh);
      scene.add(mesh);
      const body = new CANNON.Body({ mass: 1.2, shape: new CANNON.Cylinder(0.1 * PIN, 0.16 * PIN, 1.1 * PIN, 10), collisionFilterGroup: NO_RIDE });
      body.position.set((i - row / 2) * 0.92, 0.55 * PIN + 0.08, -31.6 - row * 0.88);
      body.sleepSpeedLimit = 0.25;
      world.addBody(body);
      sync(mesh, body);
      track("strike", String(k++), body);
      bowling.pins.push({ body, home: body.position.clone() });
      body.addEventListener("collide", (ev) => {
        const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (v > 1.5 && performance.now() - pinSoundAt > 45) {
          pinSoundAt = performance.now();
          audio.play("hit-light", { volume: Math.min(0.8, v / 8), rate: 1.35, jitter: 0.12 });
        }
      });
    }
  }
}

// ---------- race track: one long circuit that winds around the whole island, like
// bruno-simon.com. A closed spline; everything (asphalt, kerbs, barriers, the lap logic)
// is placed by distance along it. Driving direction is increasing s; s = 0 is the line.
const TRACK = {
  half: 5.5, // half the asphalt width
  // traced from bruno-simon.com's own map (stylized-map.png in his open-source repo) and
  // scaled onto this island: a long loop through the west and north that crosses itself
  // once, over a bridge, in the north-west
  pts: [
    [-61, -2], [-61.1, 21.1], [-73.9, 38.7], [-93.1, 59.5], [-105.9, 65], [-128.3, 65], [-139.5, 56.3], [-142.7, 38.7], [-142.7, 16.3],
    [-136.3, 3.5], [-121.9, 0.3], [-104.3, 0.3], [-95.7, -7.7], [-94.4, -25.3], [-94.4, -52.5], [-95, -82.9], [-95.7, -110.1],
    [-101.1, -120.6], [-118.7, -121.3], [-136.3, -120.6], [-143.7, -111.7], [-144.3, -86.1], [-143.7, -62.1], [-136.3, -53.4],
    [-112.3, -53.4], [-95, -53.4], [-73.9, -53.4], [-66.9, -60.5], [-65.6, -82.9], [-65, -105.3], [-57.9, -114.9], [-25.9, -114.9],
    [9.3, -114.2], [19.5, -105.3], [20.5, -89.3], [12.5, -78.1], [-9.9, -77.1], [-22.1, -71.7], [-35.5, -57.3], [-51.5, -41.3], [-59.5, -28.5],
  ],
  bridge: { height: 2.9, flat: 8, ramp: 26 },
};
const trackCurve = new THREE.CatmullRomCurve3(TRACK.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "centripetal");
TRACK.length = trackCurve.getLength();
TRACK.samples = (() => {
  const n = Math.ceil(TRACK.length / 0.5);
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const p = trackCurve.getPointAt(u);
    const t = trackCurve.getTangentAt(u);
    out.push({ x: p.x, z: p.z, y: 0, tx: t.x, tz: t.z, a: Math.atan2(t.z, t.x), s: u * TRACK.length });
  }
  // where the loop crosses itself, the north-south stretch goes over on a bridge
  let best = Infinity;
  for (const p of out) {
    if (Math.abs(p.tz) < 0.85) continue;
    for (const q of out) {
      if (Math.abs(q.tx) < 0.85) continue;
      const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (d < best) {
        best = d;
        TRACK.bridge.s = p.s;
        TRACK.bridge.x = p.x;
        TRACK.bridge.z = p.z;
      }
    }
  }
  return out;
})();
// height of the road at distance s: flat ground, except the ramps and deck of the bridge
function trackY(s) {
  const B = TRACK.bridge;
  const L = TRACK.length;
  let d = Math.abs((((s - B.s) % L) + L) % L);
  d = Math.min(d, L - d);
  return B.height * (1 - THREE.MathUtils.smoothstep(d, B.flat, B.flat + B.ramp));
}
for (const p of TRACK.samples) p.y = trackY(p.s);
// point at distance s along the track, `off` metres to the left (+) or right (-) of the centre
function trackAt(s, off = 0) {
  const L = TRACK.length;
  const u = (((s % L) + L) % L) / L;
  const p = trackCurve.getPointAt(u);
  const t = trackCurve.getTangentAt(u);
  return { x: p.x + t.z * off, z: p.z - t.x * off, y: trackY(s), a: Math.atan2(t.z, t.x), tx: t.x, tz: t.z };
}
// nearest place on the track: distance along it and distance from the centre line.
// Height counts too, so on the bridge you're on the bridge, not the road beneath it.
function trackProject(x, z, y = 0.45) {
  let best = Infinity;
  let bi = 0;
  const S = TRACK.samples;
  for (let i = 0; i < S.length; i++) {
    const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2 + ((S[i].y + 0.45 - y) * 3) ** 2;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return { s: S[bi].s, dist: Math.hypot(S[bi].x - x, S[bi].z - z) };
}
const gateLights = [];
{
  const S = TRACK.samples;
  const n = S.length;
  // asphalt ribbon (it rises over the bridge)
  const pos = [];
  const idx = [];
  for (let i = 0; i < n; i++) {
    const p = S[i];
    pos.push(p.x + p.tz * TRACK.half, p.y + 0.015, p.z - p.tx * TRACK.half, p.x - p.tz * TRACK.half, p.y + 0.015, p.z + p.tx * TRACK.half);
    const j = (i + 1) % n;
    idx.push(i * 2, j * 2, i * 2 + 1, i * 2 + 1, j * 2, j * 2 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const asphalt = new THREE.Mesh(geo, seeThrough(lambert(0x4b4453, { side: THREE.DoubleSide })));
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  // red and white kerbs along both edges
  const m = new THREE.Object3D();
  const kerbs = [];
  for (const off of [TRACK.half + 0.25, -TRACK.half - 0.25]) for (let s = 0; s < TRACK.length; s += 1.15) kerbs.push({ ...trackAt(s, off), red: Math.round(s / 1.15) % 2 === 0 });
  const kerbMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.12, 0.5), seeThrough(new THREE.MeshLambertMaterial()), kerbs.length);
  kerbs.forEach((k, i) => {
    m.position.set(k.x, k.y + 0.06, k.z);
    m.rotation.set(0, -k.a, 0);
    m.updateMatrix();
    kerbMesh.setMatrixAt(i, m.matrix);
    kerbMesh.setColorAt(i, new THREE.Color(k.red ? C.red : C.white));
  });
  kerbMesh.receiveShadow = true;
  scene.add(kerbMesh);

  // dashed centre line
  const dashes = [];
  for (let s = 4; s < TRACK.length - 4; s += 3.2) dashes.push(trackAt(s));
  const dashMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.02, 0.2), seeThrough(lambert(C.white)), dashes.length);
  dashes.forEach((d, i) => {
    m.position.set(d.x, d.y + 0.03, d.z);
    m.rotation.set(0, -d.a, 0);
    m.updateMatrix();
    dashMesh.setMatrixAt(i, m.matrix);
  });
  scene.add(dashMesh);

  // the bridge: a deck of tilted slabs under the raised road (one compound body per stretch,
  // so the wheels ride up the ramp and over), side walls, and pillars beside the road below
  {
    const B = TRACK.bridge;
    const deckMat = seeThrough(lambert(0x5e5468));
    const slabs = [];
    for (let s = B.s - B.flat - B.ramp; s <= B.s + B.flat + B.ramp; s += 1) {
      const a0 = trackAt(s - 0.5);
      const a1 = trackAt(s + 0.5);
      const mid = trackAt(s);
      if (mid.y < 0.05) continue;
      slabs.push({ ...mid, pitch: Math.atan2(a1.y - a0.y, 1) });
    }
    const slabMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.06, 0.4, TRACK.half * 2 + 1.4), deckMat, slabs.length);
    const qa = new CANNON.Quaternion();
    const qb = new CANNON.Quaternion();
    let body = null;
    slabs.forEach((sl, i) => {
      m.position.set(sl.x, sl.y - 0.23, sl.z); // just under the asphalt so the slab edges never poke through
      m.rotation.set(0, 0, 0);
      m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -sl.a).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sl.pitch));
      m.updateMatrix();
      slabMesh.setMatrixAt(i, m.matrix);
      if (!body || body.shapes.length >= 16) {
        body = new CANNON.Body({ mass: 0 });
        body.position.set(sl.x, sl.y, sl.z);
        world.addBody(body);
      }
      qa.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -sl.a);
      qb.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), sl.pitch);
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 0.2, TRACK.half + 0.7)), new CANNON.Vec3(sl.x - body.position.x, sl.y - 0.2 - body.position.y, sl.z - body.position.z), qa.mult(qb));
    });
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    scene.add(slabMesh);
    // low walls along both sides of the raised part
    const walls = [];
    for (const sl of slabs) if (sl.y > 0.5) for (const side of [-1, 1]) walls.push({ ...sl, side });
    const wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.06, 0.7, 0.3), deckMat, walls.length);
    let wb = null;
    walls.forEach((w, i) => {
      const off = w.side * (TRACK.half + 0.55);
      const x = w.x + w.tz * off;
      const z = w.z - w.tx * off;
      m.position.set(x, w.y + 0.35, z);
      m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -w.a).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), w.pitch));
      m.updateMatrix();
      wallMesh.setMatrixAt(i, m.matrix);
      if (!wb || wb.shapes.length >= 16) {
        wb = new CANNON.Body({ mass: 0 });
        wb.position.set(x, w.y, z);
        world.addBody(wb);
      }
      qa.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -w.a);
      wb.addShape(new CANNON.Box(new CANNON.Vec3(0.53, 0.5, 0.15)), new CANNON.Vec3(x - wb.position.x, w.y + 0.35 - wb.position.y, z - wb.position.z), qa);
    });
    wallMesh.castShadow = true;
    scene.add(wallMesh);
    // pillars just outside the road that runs beneath
    for (const d of [-B.flat + 0.6, B.flat - 0.6])
      for (const side of [-1, 1]) {
        const p = trackAt(B.s + d, side * (TRACK.half + 0.2));
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, p.y, 0.9), lambert(0x6e6478));
        pillar.position.set(p.x, p.y / 2 - 0.2, p.z);
        scene.add(shadowed(pillar));
        const pb = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(0.45, p.y / 2, 0.45)) });
        pb.position.set(p.x, p.y / 2 - 0.2, p.z);
        world.addBody(pb);
      }
  }

  // barriers on the outside of the tighter corners (the rest stays open, so the island
  // is never fenced off), and tyre stacks at the sharpest ones
  const barrierSegs = [];
  const tyres = [];
  const curv = (s) => {
    const a0 = trackAt(s - 4).a;
    const a1 = trackAt(s + 4).a;
    return Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) / 8; // radians per metre, + turns left
  };
  for (let s = 0; s < TRACK.length; s += 1.25) {
    const c = curv(s);
    if (Math.abs(c) < 0.018 || s < 20 || s > TRACK.length - 30 || trackY(s) > 0.05) continue;
    const side = c > 0 ? 1 : -1; // outside of the turn (+off is the left of the driving line)
    barrierSegs.push({ ...trackAt(s, side * (TRACK.half + 1.1)), red: Math.round(s / 1.25) % 2 === 0 });
    if (Math.abs(c) > 0.03 && Math.round(s / 1.25) % 7 === 0) tyres.push(trackAt(s, side * (TRACK.half + 3)));
  }
  const barrierMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.18, 0.8, 0.5), new THREE.MeshLambertMaterial(), Math.max(1, barrierSegs.length));
  const q = new CANNON.Quaternion();
  let chunk = null;
  barrierSegs.forEach((b, i) => {
    m.position.set(b.x, 0.4, b.z);
    m.rotation.set(0, -b.a, 0);
    m.updateMatrix();
    barrierMesh.setMatrixAt(i, m.matrix);
    barrierMesh.setColorAt(i, new THREE.Color(b.red ? C.red : C.white));
    if (!chunk || chunk.shapes.length >= 14 || Math.hypot(b.x - chunk.position.x, b.z - chunk.position.z) > 20) {
      chunk = new CANNON.Body({ mass: 0 });
      chunk.position.set(b.x, 0.4, b.z);
      world.addBody(chunk);
    }
    q.setFromEuler(0, -b.a, 0);
    chunk.addShape(new CANNON.Box(new CANNON.Vec3(0.59, 0.4, 0.25)), new CANNON.Vec3(b.x - chunk.position.x, 0, b.z - chunk.position.z), q.clone());
  });
  barrierMesh.count = barrierSegs.length;
  barrierMesh.castShadow = true;
  barrierMesh.receiveShadow = true;
  scene.add(barrierMesh);
  const tyreGeo = new THREE.TorusGeometry(0.42, 0.2, 8, 14).rotateX(Math.PI / 2);
  const tyreMesh = new THREE.InstancedMesh(tyreGeo, lambert(0x2a2630), Math.max(1, tyres.length * 3));
  tyres.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      m.position.set(t.x, 0.2 + k * 0.38, t.z);
      m.rotation.set(0, i + k, 0);
      m.updateMatrix();
      tyreMesh.setMatrixAt(i * 3 + k, m.matrix);
    }
    const body = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(0.62, 0.62, 1.2, 10) });
    body.position.set(t.x, 0.6, t.z);
    world.addBody(body);
  });
  tyreMesh.count = tyres.length * 3;
  tyreMesh.castShadow = true;
  scene.add(tyreMesh);

  // start / finish: chequered line across the track and a gate over it
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 352;
  const g = c.getContext("2d");
  for (let y = 0; y < 11; y++)
    for (let x = 0; x < 2; x++) {
      g.fillStyle = (x + y) % 2 ? "#241c2b" : "#f7f3ea";
      g.fillRect(x * 32, y * 32, 32, 32);
    }
  const chequer = new THREE.CanvasTexture(c);
  chequer.colorSpace = THREE.SRGBColorSpace;
  chequer.magFilter = THREE.NearestFilter;
  const st = trackAt(0);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(1.4, TRACK.half * 2), new THREE.MeshBasicMaterial({ map: chequer }));
  line.rotation.set(-Math.PI / 2, 0, -st.a);
  line.position.set(st.x, 0.04, st.z);
  scene.add(line);
  const gate = new THREE.Group();
  const span = TRACK.half * 2 + 2.4;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 0.45), lambert(C.ink));
    post.position.set(0, 1.8, (side * span) / 2);
    gate.add(post);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, span + 0.45), lambert(C.red));
  banner.position.y = 3.75;
  gate.add(banner);
  const bannerText = signPlane(textTexture("START · FINISH", { width: 1024, height: 110, color: "#f7f3ea", size: 92, display: true }), span - 4, 0.75);
  bannerText.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
  bannerText.position.set(0, 4.21, -1.2);
  gate.add(bannerText);
  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8), new THREE.MeshLambertMaterial({ color: 0x3a1010, emissive: 0xe5484d, emissiveIntensity: 1 }));
    lamp.position.set(0, 4.28, span / 2 - 2.6 + i * 0.6);
    gate.add(lamp);
    gateLights.push(lamp);
  }
  gate.position.set(st.x, 0, st.z);
  gate.rotation.y = -st.a; // local x along the track, the banner spans local z across it
  scene.add(shadowed(gate));
  for (const side of [-1, 1]) {
    const pp = trackAt(0, (side * span) / 2);
    staticBox(0.45, 3.6, 0.45, pp.x, 1.8, pp.z, C.ink).visible = false;
  }

  // labels on the infield side of the start
  const inner = trackAt(22, TRACK.half + 9); // on the left: the side toward the areas
  sectionTitle("Race", inner.x, inner.z, 10);
  const inner2 = trackAt(22, TRACK.half + 12.5);
  groundText(isTouch ? "Start at the red marker" : "Enter at the red marker · one lap around the island", inner2.x, inner2.z, 16, 1.6, {
    color: "rgba(36,28,43,0.65)",
    size: 64,
  });

  // cones on the inside of a few corners, to knock over
  const coneGeo = new THREE.ConeGeometry(0.34, 0.9, 10);
  const bandGeo = new THREE.CylinderGeometry(0.19, 0.24, 0.14, 10);
  let k = 0;
  for (let s = 40; s < TRACK.length - 40 && k < 9; s += 7) {
    const cc = curv(s);
    if (Math.abs(cc) < 0.03) continue;
    const p = trackAt(s, Math.sign(cc) * (TRACK.half - 0.8));
    const cone = new THREE.Group();
    cone.add(new THREE.Mesh(coneGeo, lambert(0xf2752b)), new THREE.Mesh(bandGeo, lambert(C.white)));
    shadowed(cone);
    scene.add(cone);
    const body = new CANNON.Body({ mass: 0.4, shape: new CANNON.Cylinder(0.06, 0.34, 0.9, 8), collisionFilterGroup: NO_RIDE });
    body.position.set(p.x, 0.46, p.z);
    body.sleepSpeedLimit = 0.3;
    world.addBody(body);
    sync(cone, body);
    track("cones", String(k++), body);
    s += 25;
  }
}
{
  const p = trackAt(-9, 0);
  pad({ x: p.x, z: p.z, w: 5, d: 5, label: "Race", sub: "Enter to start", verb: "Start", color: C.red, action: () => startRace() });
}
// leaderboard board beside the start: a lit panel with the ten fastest laps
const leaderboard = {};
{
  const x = -48.5;
  const z = -17;
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(6.4, 7, 0.4), lambert(0x2a2240));
  frame.position.y = 4.6;
  g.add(frame);
  for (const px of [-2.6, 2.6]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 0.4), lambert(0x2a2240));
    leg.position.set(px, 0.7, 0);
    g.add(leg);
  }
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 560;
  leaderboard.canvas = c;
  leaderboard.tex = canvasTexture(c);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(6, 6.56), new THREE.MeshBasicMaterial({ map: leaderboard.tex, toneMapped: false }));
  panel.position.set(0, 4.6, 0.21);
  g.add(panel);
  g.position.set(x, 0, z);
  g.rotation.y = 0.45; // turned toward the camera
  scene.add(shadowed(g));
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(3.2, 4, 0.4)) });
  body.position.set(x, 4, z);
  body.quaternion.setFromEuler(0, 0.45, 0);
  world.addBody(body);
}
function drawLeaderboard() {
  const c = leaderboard.canvas;
  const g = c.getContext("2d");
  g.fillStyle = "#14101c";
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = '800 72px "Big Shoulders Display", sans-serif';
  g.shadowColor = "#ff9a2a";
  g.shadowBlur = 24;
  g.fillStyle = "#ffcf7a";
  g.fillText("LEADERBOARD", c.width / 2, 58);
  g.shadowBlur = 0;
  const laps = progress.laps();
  g.font = '800 34px "Big Shoulders Display", sans-serif';
  for (let i = 0; i < 10; i++) {
    const y = 128 + i * 40;
    const lap = laps[i];
    g.fillStyle = "rgba(251,245,234,0.55)";
    g.textAlign = "right";
    g.fillText(String(i + 1), 70, y);
    g.textAlign = "left";
    g.fillStyle = lap ? "#fbf5ea" : "rgba(251,245,234,0.25)";
    g.fillText(lap ? lap.name : "---", 100, y);
    g.textAlign = "right";
    g.fillStyle = lap ? "#b6f26b" : "rgba(251,245,234,0.25)";
    g.fillText(lap ? formatLap(lap.ms) : "--:--:---", 470, y);
  }
  g.textAlign = "center";
  g.font = '600 22px "Manrope", sans-serif';
  g.fillStyle = "rgba(251,245,234,0.6)";
  g.fillText("best laps on this device", c.width / 2, 534);
  leaderboard.tex.needsUpdate = true;
}

// podium beside the leaderboard: after a finished lap the car is set on the top step,
// the time goes up on a plaque behind it and confetti falls, like a real prize-giving
const podium = { x: -47, z: 9, steps: [] };
{
  const { x, z } = podium;
  const g = new THREE.Group();
  const stepMat = lambert(0xf6e7f0);
  for (const [n, dx, h] of [[2, -3.4, 1], [1, 0, 1.45], [3, 3.4, 0.65]]) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(3.4, h, 5), stepMat);
    step.position.set(dx, h / 2, 0);
    g.add(step);
    const num = signPlane(textTexture(String(n), { width: 256, height: 256, color: "#3a2a4a", size: 200, display: true }), Math.min(1.2, h * 0.85), Math.min(1.2, h * 0.85));
    num.position.set(dx, h / 2, 2.51);
    g.add(num);
    const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(1.7, h / 2, 2.5)) });
    body.position.set(x + dx, h / 2, z);
    world.addBody(body);
    podium.steps.push({ n, x: x + dx, h });
  }
  // chequered backdrop
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const cg = c.getContext("2d");
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 16; i++) {
      cg.fillStyle = (i + j) % 2 ? "#2b2140" : "#fbf2f7";
      cg.fillRect(i * 32, j * 32, 32, 32);
    }
  cg.font = '800 34px "Big Shoulders Display", sans-serif';
  cg.textAlign = "center";
  cg.textBaseline = "middle";
  for (let i = 0; i < 4; i++) {
    cg.fillStyle = "#ff4fd8";
    cg.fillRect(i * 128 + 24, 72, 80, 48);
    cg.fillStyle = "#fbf2f7";
    cg.fillText("AZYMV", i * 128 + 64, 97);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(10.6, 4, 0.3), [lambert(0x2b2140), lambert(0x2b2140), lambert(0x2b2140), lambert(0x2b2140), new THREE.MeshLambertMaterial({ map: canvasTexture(c) }), lambert(0x2b2140)]);
  back.position.set(0, 2, -2.9);
  g.add(back);
  staticBox(10.6, 4, 0.3, x, 2, z - 2.9, 0x2b2140).visible = false;
  // time plaque on a post behind the third step
  const pc = document.createElement("canvas");
  pc.width = 512;
  pc.height = 160;
  podium.plaqueCanvas = pc;
  podium.plaqueTex = canvasTexture(pc);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(4, 1.25, 0.25), [lambert(0x4a3a2a), lambert(0x4a3a2a), lambert(0x4a3a2a), lambert(0x4a3a2a), new THREE.MeshBasicMaterial({ map: podium.plaqueTex, toneMapped: false }), lambert(0x4a3a2a)]);
  plaque.position.set(3.6, 4.6, -2.4);
  plaque.rotation.z = -0.06;
  g.add(plaque);
  g.position.set(x, 0, z);
  scene.add(shadowed(g));
  podium.plaque = plaque;
}
function drawPlaque(ms) {
  const c = podium.plaqueCanvas;
  const g = c.getContext("2d");
  g.fillStyle = "#3b2c22";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fbf5ea";
  g.fillRect(10, 10, c.width - 20, c.height - 20);
  g.fillStyle = "#241c2b";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = '800 104px "Big Shoulders Display", sans-serif';
  g.fillText(ms == null ? "--:--:---" : formatLap(ms), c.width / 2, c.height / 2 + 4);
  podium.plaqueTex.needsUpdate = true;
}

const race = {
  state: "idle", // idle | countdown | running
  count: 0,
  start: 0,
  seen: new Set(),
  wasOnLine: false,
  outside: 0,
  noteUntil: 0,
  lastS: 0,
  // eight checkpoints spread along the lap: all must be passed before the line counts
  checkpoints: Array.from({ length: 8 }, (_, i) => ((i + 0.5) / 8) * TRACK.length),
};

// ---------- lake (north-east): animated water, an island with a lighthouse, an arched bridge
const LAKE = { x: 44, z: -40, island: 5.6, bridgeHalf: 2.1 };
const lakeRadius = (a) => 13.5 + 1.8 * Math.sin(3 * a + 0.4) + 1.1 * Math.sin(5 * a + 1.1);
LAKE.south = lakeRadius(Math.PI / 2); // shore distance straight south of the centre
LAKE.bridge = { z0: LAKE.z + LAKE.south + 2.2, z1: LAKE.z + LAKE.island - 2.2 };
const waterTime = { value: 0 };
const waterMeshes = []; // lake and ponds, for joining their shores with the channels
{
  // water: a ring of vertices from the island edge out to the shore; `edge` is the distance
  // to the nearest bank, which the shader turns into foam and shallow colour
  const A = 96;
  const R = 12;
  const pos = [];
  const edge = [];
  const index = [];
  for (let j = 0; j <= R; j++) {
    for (let i = 0; i < A; i++) {
      const a = (i / A) * Math.PI * 2;
      const outer = lakeRadius(a);
      const r = LAKE.island + ((outer - LAKE.island) * j) / R;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      edge.push(Math.min(r - LAKE.island, outer - r));
    }
  }
  for (let j = 0; j < R; j++)
    for (let i = 0; i < A; i++) {
      const a = j * A + i;
      const b = j * A + ((i + 1) % A);
      index.push(a, b, a + A, b, b + A, a + A); // counter-clockwise seen from above
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("edge", new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: `
      attribute float edge;
      uniform float uTime;
      varying float vEdge;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vEdge = edge;
        // waves in world space, so the lake, ponds, channels and sea all move together
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.y += sin(world.x * 0.6 + uTime * 1.4) * 0.025 + cos(world.z * 0.5 - uTime * 1.1) * 0.025; // small: troughs must stay above the sand banks
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime;
      varying float vEdge;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      void main() {
        vec3 deep = vec3(0.09, 0.42, 0.50);
        vec3 shallow = vec3(0.30, 0.74, 0.72);
        vec3 col = mix(shallow, deep, smoothstep(0.4, 5.5, vEdge));
        float ripple = sin(vWorld.x * 0.9 + uTime * 0.8) * sin(vWorld.z * 0.8 - uTime * 0.7);
        col += smoothstep(0.75, 1.0, ripple) * 0.08;
        float foamLine = 0.55 + 0.22 * sin(uTime * 1.6 + vWorld.x * 0.7 + vWorld.z * 0.5);
        col = mix(col, vec3(0.97, 0.99, 0.98), 1.0 - smoothstep(foamLine - 0.12, foamLine + 0.12, vEdge));
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  });
  waterTime.material = mat;
  const water = new THREE.Mesh(geo, mat);
  waterMeshes.push(water);
  water.position.set(LAKE.x, 0.13, LAKE.z);
  scene.add(water);

  // light sand around the shore and on the island
  const bank = [];
  const bankIdx = [];
  const A2 = 96;
  for (let i = 0; i < A2; i++) {
    const a = (i / A2) * Math.PI * 2;
    const r = lakeRadius(a);
    bank.push(Math.cos(a) * (r - 0.3), 0, Math.sin(a) * (r - 0.3), Math.cos(a) * (r + 2.6), 0, Math.sin(a) * (r + 2.6));
  }
  for (let i = 0; i < A2; i++) {
    const a = i * 2;
    const b = ((i + 1) % A2) * 2;
    bankIdx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const bankGeo = new THREE.BufferGeometry();
  bankGeo.setAttribute("position", new THREE.Float32BufferAttribute(bank, 3));
  bankGeo.setIndex(bankIdx);
  bankGeo.computeVertexNormals();
  const bankMesh = new THREE.Mesh(bankGeo, new THREE.MeshLambertMaterial({ color: 0xf0dcae, side: THREE.DoubleSide }));
  bankMesh.position.set(LAKE.x, 0.03, LAKE.z);
  bankMesh.receiveShadow = true;
  scene.add(bankMesh);
  const island = new THREE.Mesh(new THREE.CylinderGeometry(LAKE.island + 0.3, LAKE.island + 0.9, 0.3, 40), lambert(0xe8cf98));
  island.position.set(LAKE.x, 0.05, LAKE.z);
  island.receiveShadow = true;
  scene.add(island);

  // lighthouse in the middle of the island
  const lh = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.85 - k * 0.08, 0.9 - k * 0.08, 1.2, 14), lambert(k % 2 ? C.white : C.red));
    band.position.y = 0.6 + k * 1.2;
    lh.add(band);
  }
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.8, 12), lambert(0xfff1b8, { emissive: 0xffd76a, emissiveIntensity: 1 }));
  lantern.position.y = 6.4;
  const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.8, 12), lambert(C.ink));
  lhRoof.position.y = 7.2;
  lh.add(lantern, lhRoof);
  lh.position.set(LAKE.x - 2.2, 0.15, LAKE.z - 1.8);
  scene.add(shadowed(lh));
  const lhBody = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(0.9, 0.9, 6, 12) });
  lhBody.position.set(LAKE.x - 2.2, 3, LAKE.z - 1.8);
  world.addBody(lhBody);
  sectionTitle("Lake", LAKE.x, LAKE.z + LAKE.south + 5.5, 9);

  // arched wooden bridge from the south shore to the island: the deck is a chain of tilted
  // boxes in one compound body, so the car's wheels ride up and over it
  const { z0, z1 } = LAKE.bridge;
  const len = z0 - z1;
  const rise = 1.15;
  const N = 14;
  const deckBody = new CANNON.Body({ mass: 0 });
  deckBody.position.set(LAKE.x, 0, (z0 + z1) / 2);
  const deckMat = lambert(0x9a6a43);
  const railMat = lambert(0x6e4a2f);
  const yAt = (t) => rise * Math.sin(Math.PI * t);
  const q = new CANNON.Quaternion();
  for (let k = 0; k < N; k++) {
    const ta = k / N;
    const tb = (k + 1) / N;
    const za = z0 - ta * len;
    const zb = z0 - tb * len;
    const ya = yAt(ta);
    const yb = yAt(tb);
    const segLen = Math.hypot(za - zb, ya - yb) + 0.06;
    const tiltX = Math.atan2(yb - ya, za - zb); // rising toward -z tilts the box about x
    const cz = (za + zb) / 2;
    const cy = (ya + yb) / 2 - 0.12;
    const plank = shadowed(new THREE.Mesh(new THREE.BoxGeometry(LAKE.bridgeHalf * 2, 0.24, segLen), deckMat));
    plank.position.set(LAKE.x, cy, cz);
    plank.rotation.x = tiltX;
    scene.add(plank);
    q.setFromEuler(tiltX, 0, 0);
    deckBody.addShape(new CANNON.Box(new CANNON.Vec3(LAKE.bridgeHalf, 0.12, segLen / 2)), new CANNON.Vec3(0, cy, cz - deckBody.position.z), q.clone());
    // railing posts and handrails
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.14), railMat);
      post.position.set(LAKE.x + side * (LAKE.bridgeHalf - 0.1), ya + 0.45, za);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, segLen), railMat);
      rail.position.set(LAKE.x + side * (LAKE.bridgeHalf - 0.1), cy + 0.95, cz);
      rail.rotation.x = tiltX;
      scene.add(shadowed(post), rail);
    }
  }
  world.addBody(deckBody);
  // side rails as invisible walls so the car can't drop off mid-span
  for (const side of [-1, 1]) {
    const wall = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(0.08, 0.6, len / 2 - 1.2)) });
    wall.position.set(LAKE.x + side * (LAKE.bridgeHalf + 0.05), rise * 0.8, (z0 + z1) / 2);
    world.addBody(wall);
  }
}
const inLakeWater = (x, z) => {
  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  const d = Math.hypot(dx, dz);
  const onBridge = Math.abs(dx) < LAKE.bridgeHalf + 0.4 && z < LAKE.bridge.z0 && z > LAKE.bridge.z1;
  return !onBridge && d > LAKE.island + 0.2 && d < lakeRadius(Math.atan2(dz, dx)) - 0.5;
};

// ---------- ponds: shallow water you can drive straight through (with spray)
const PONDS = [
  [-40, -28, 5], [-22, -46, 6.5], [13, -50, 6], [46, 49, 5.5], [-112, 30, 9], [-120, -72, 5], [-76, 18, 4],
];
const pondR = (i, a) => PONDS[i][2] * (1 + 0.12 * Math.sin(3 * a + i) + 0.07 * Math.sin(5 * a + i * 2));
PONDS.forEach(([cx, cz], i) => {
  const A = 64;
  const R = 6;
  const pos = [0, 0, 0];
  const edge = [PONDS[i][2]];
  const index = [];
  for (let j = 1; j <= R; j++)
    for (let k = 0; k < A; k++) {
      const a = (k / A) * Math.PI * 2;
      const r = (pondR(i, a) * j) / R;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      edge.push(pondR(i, a) - r);
    }
  for (let k = 0; k < A; k++) index.push(0, 1 + ((k + 1) % A), 1 + k);
  for (let j = 1; j < R; j++)
    for (let k = 0; k < A; k++) {
      const a = 1 + (j - 1) * A + k;
      const b = 1 + (j - 1) * A + ((k + 1) % A);
      index.push(a, b, a + A, b, b + A, a + A);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("edge", new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(index);
  const pond = new THREE.Mesh(geo, waterTime.material);
  waterMeshes.push(pond);
  pond.position.set(cx, 0.13, cz);
  scene.add(pond);
  const bank = new THREE.Mesh(new THREE.RingGeometry(PONDS[i][2] * 0.9, PONDS[i][2] * 1.45, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf0dcae }));
  bank.position.set(cx, 0.025, cz);
  bank.receiveShadow = true;
  scene.add(bank);
});
const inPond = (x, z) =>
  PONDS.some(([cx, cz], i) => {
    const d = Math.hypot(x - cx, z - cz);
    return d < pondR(i, Math.atan2(z - cz, x - cx)) - 0.3;
  });
// ---------- water channels: shallow rivers that wind between the areas and split the
// land into islands, like bruno-simon.com. Each runs from a pond or the lake to another.
const CHANNELS = [
  // north: from the pond behind About, through two ponds, into the lake
  [[-40, -28], [-31, -38], [-22, -46], [-8, -47], [3, -48], [13, -50], [24, -48], [33, -45], [38, -43]],
  // west: through the big loop of the circuit, out of its lake
  [[-112, 30], [-100, 22], [-86, 24], [-76, 18]],
  // east: out of the lake, down the east side to the pond in the south-east
  [[48, -34], [53, -29], [60, -18], [64, -2], [62, 14], [58, 28], [53, 40], [46, 49]],
];
const channels = CHANNELS.map((pts, ci) => {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
  const length = curve.getLength();
  const n = Math.ceil(length / 0.8);
  const samples = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u);
    const half = 3.1 + 0.9 * Math.sin(u * 17 + ci * 2) + 0.5 * Math.sin(u * 41 + ci); // wobbly width
    samples.push({ x: p.x, z: p.z, tx: t.x, tz: t.z, half });
  }
  return { samples, length };
});
// distance to the nearest channel centre, less its half width (< 0 means in the water)
function channelDist(x, z) {
  let best = Infinity;
  for (const ch of channels)
    for (const p of ch.samples) {
      const d = Math.hypot(p.x - x, p.z - z) - p.half;
      if (d < best) best = d;
    }
  return best;
}
{
  // water ribbons share the lake's water shader (foam along the banks), with sand banks
  for (const ch of channels) {
    const S = ch.samples;
    const pos = [];
    const edge = [];
    const idx = [];
    const bank = [];
    const bankIdx = [];
    const across = [-1, -0.5, 0, 0.5, 1];
    S.forEach((p, i) => {
      for (const f of across) {
        pos.push(p.x + p.tz * p.half * f, 0, p.z - p.tx * p.half * f);
        edge.push(p.half * (1 - Math.abs(f)));
      }
      const bw = p.half + 2.4;
      bank.push(p.x + p.tz * bw, 0, p.z - p.tx * bw, p.x - p.tz * bw, 0, p.z + p.tx * bw);
      if (i < S.length - 1) {
        for (let k = 0; k < across.length - 1; k++) {
          const a = i * 5 + k;
          idx.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
        }
        bankIdx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("edge", new THREE.Float32BufferAttribute(edge, 1));
    geo.setIndex(idx);
    const water = new THREE.Mesh(geo, waterTime.material);
    water.material.side = THREE.DoubleSide;
    water.position.y = 0.12;
    scene.add(water);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(bank, 3));
    bg.setIndex(bankIdx);
    bg.computeVertexNormals();
    const banks = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: 0xf0dcae, side: THREE.DoubleSide }));
    banks.position.y = 0.025;
    banks.receiveShadow = true;
    scene.add(banks);
  }
}
const inChannel = (x, z) => channelDist(x, z) < -0.3;
// where a channel runs into the lake or a pond there is no shore, so no foam: lift the
// "distance to the bank" of those vertices so the foam line doesn't cut across the water
{
  const v = new THREE.Vector3();
  for (const mesh of waterMeshes) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position;
    const edge = mesh.geometry.attributes.edge;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const inside = -channelDist(v.x, v.z); // metres inside a channel's water
      if (inside > -0.6) edge.setX(i, Math.max(edge.getX(i), 2.2 + inside));
    }
    edge.needsUpdate = true;
  }
}
// the lake, ponds and channels are all shallow: drive in, splash, keep going
const inShallow = (x, z) => inLakeWater(x, z) || inPond(x, z) || inChannel(x, z);
let sprayTimer = 0;

// ---------- TNT crates: hit one hard and it explodes, setting off its neighbours
const effects = createEffects(scene);
const crates = [];
let shake = 0;
const boom = new THREE.PointLight(0xffb060, 0, 26, 1.6);
scene.add(boom);
{
  // 16×16 pixel-art faces in the style of a classic block-game TNT: red sides with darker
  // stripes and a white "TNT" band, a grey top with the fuse, a plain bottom
  const pixelFace = (draw) => {
    const c = document.createElement("canvas");
    c.width = c.height = 16;
    const g = c.getContext("2d");
    draw(g);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    return new THREE.MeshLambertMaterial({ map: t });
  };
  const px = (g, color, x, y, w = 1, h = 1) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const side = pixelFace((g) => {
    px(g, "#db3022", 0, 0, 16, 16);
    for (let x = 0; x < 16; x += 4) px(g, "#a61b12", x + 3, 0, 1, 16); // vertical seams
    for (let x = 0; x < 16; x += 4) px(g, "#ef5a3c", x, 0, 1, 16); // highlights
    px(g, "#ece9e4", 0, 5, 16, 6); // white band
    px(g, "#c9c4bd", 0, 5, 16, 1);
    px(g, "#c9c4bd", 0, 10, 16, 1);
    const T = ["###", ".#.", ".#.", ".#."];
    const N = ["#..#", "##.#", "#.##", "#..#"];
    const letter = (rows, x0) => rows.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && px(g, "#1e1b1b", x0 + x, 6 + y)));
    letter(T, 2);
    letter(N, 6);
    letter(T, 11);
  });
  const top = pixelFace((g) => {
    px(g, "#9c9893", 0, 0, 16, 16);
    for (let i = 0; i < 26; i++) px(g, Math.random() < 0.5 ? "#8a8681" : "#b0aca6", (Math.random() * 16) | 0, (Math.random() * 16) | 0);
    px(g, "#db3022", 0, 0, 16, 1);
    px(g, "#db3022", 0, 15, 16, 1);
    px(g, "#db3022", 0, 0, 1, 16);
    px(g, "#db3022", 15, 0, 1, 16);
    px(g, "#3a3330", 6, 6, 4, 4); // fuse hole
    px(g, "#5c5350", 7, 7, 2, 2);
  });
  const bottom = pixelFace((g) => {
    px(g, "#7a7570", 0, 0, 16, 16);
    px(g, "#a61b12", 0, 0, 16, 2);
    px(g, "#a61b12", 0, 14, 16, 2);
  });
  const face = [side, side, top, bottom, side, side];
  const geo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
  const spots = [
    [LAKE.x + 2.4, LAKE.z + 1.5], [LAKE.x + 3.4, LAKE.z + 2.6], [LAKE.x + 1.2, LAKE.z + 3.2], [LAKE.x + 3.9, LAKE.z + 0.2], [LAKE.x - 3.8, LAKE.z + 2.4],
    [7.5, -30], [8.7, -30], [8.1, -28.9], [-7.6, -31],
    [-10, -13], [10.5, -13.5],
  ];
  spots.forEach(([x, z], i) => {
    const mesh = shadowed(new THREE.Mesh(geo, face));
    scene.add(mesh);
    const body = new CANNON.Body({ mass: 1.5, shape: new CANNON.Box(new CANNON.Vec3(0.55, 0.55, 0.55)) });
    body.position.set(x, 0.56, z);
    body.sleepSpeedLimit = 0.3;
    world.addBody(body);
    sync(mesh, body);
    const crate = { mesh, body, home: body.position.clone(), alive: true, fuse: 0, respawn: 0, index: i };
    body.addEventListener("collide", (e) => {
      if (!crate.alive || crate.fuse) return;
      const other = e.body;
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if ((other === chassisBody && impact > 2.2) || impact > 7) crate.fuse = 0.05;
    });
    crates.push(crate);
  });
}
let explosions = 0;
function explode(crate) {
  crate.alive = false;
  crate.fuse = 0;
  const p = crate.body.position.clone();
  world.removeBody(crate.body);
  crate.mesh.visible = false;
  crate.respawn = 14;
  effects.explosion(p);
  audio.play("explosion", { volume: Math.max(0.25, 1.3 - camera.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) / 40) });
  boom.position.set(p.x, 2, p.z);
  boom.intensity = 60;
  const camDist = camera.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z));
  shake = Math.min(1.2, shake + Math.max(0, 1 - camDist / 45));
  progress.mark("kaboom");
  progress.mark("demolition", `${Date.now()}-${explosions++}`);
  // push everything nearby, the car included
  const R = 7;
  for (const b of world.bodies) {
    if (b.mass === 0) continue;
    const d = b.position.distanceTo(p);
    if (d > R || d < 0.01) continue;
    const dir = b.position.vsub(p);
    dir.y += 1.2;
    dir.normalize();
    const f = 1 - d / R;
    const dv = b === chassisBody ? 9 * f : 14 * f;
    b.wakeUp();
    b.applyImpulse(dir.scale(b.mass * dv), b.position);
    if (b === chassisBody) b.angularVelocity.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3);
  }
  // chain reaction
  for (const other of crates) {
    if (other.alive && !other.fuse && other.body.position.distanceTo(p) < 3.6) other.fuse = 0.15 + Math.random() * 0.15;
  }
}
// scoring: once a pin falls, wait for the rest to settle, count, call it out big on screen,
// show it on the scoreboard, then stand the pins back up
const tiltV = new CANNON.Vec3();
const pinDown = (p) => {
  p.body.quaternion.vmult(tiltV.set(0, 1, 0), tiltV);
  return tiltV.y < 0.6 || p.body.position.distanceTo(p.home) > 0.5;
};
function drawScoreboard(big, small) {
  bowling.board = [big, small];
  const c = bowling.boardCanvas;
  const g = c.getContext("2d");
  g.fillStyle = "#101018";
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#f2b134";
  g.lineWidth = 6;
  g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#f2b134";
  g.font = '800 34px "Big Shoulders Display", sans-serif';
  g.fillText("AZYMV LANES", c.width / 2, 34);
  g.fillStyle = "#f7f3ea";
  g.font = '800 84px "Big Shoulders Display", sans-serif';
  g.fillText(big, c.width / 2, 100);
  g.fillStyle = "rgba(247,243,234,0.7)";
  g.font = '600 24px "Manrope", sans-serif';
  g.fillText(small, c.width / 2, 148);
  // pin diagram: lit dots for pins still standing, the head pin nearest the bowler
  const order = [[0, 0], [1, 0], [1, 1], [2, 0], [2, 1], [2, 2], [3, 0], [3, 1], [3, 2], [3, 3]];
  order.forEach(([row, i], k) => {
    const standing = bowling.pins[k] ? !pinDown(bowling.pins[k]) : true;
    const px = 660 + (i - row / 2) * 22;
    const py = 128 - row * 22;
    g.beginPath();
    g.arc(px, py, 7, 0, Math.PI * 2);
    g.fillStyle = standing ? "#fbf5ea" : "rgba(251,245,234,0.15)";
    g.fill();
  });
  g.beginPath();
  g.arc(110, 95, 0, 0, 0);
  bowling.boardTex.needsUpdate = true;
}
drawScoreboard("READY", "push the ball into the pins");
const bowlPopup = document.querySelector("#bowl-score");
function callOut(big, small) {
  bowlPopup.querySelector("[data-big]").textContent = big;
  bowlPopup.querySelector("[data-small]").textContent = small;
  bowlPopup.classList.remove("is-showing");
  void bowlPopup.offsetWidth;
  bowlPopup.classList.add("is-showing");
}
function updateBowling(dt) {
  const down = bowling.pins.filter(pinDown).length;
  if (down !== bowling.shownDown) {
    bowling.shownDown = down;
    if (bowling.board) drawScoreboard(...bowling.board);
  }
  if (bowling.reset > 0) {
    bowling.reset -= dt;
    const carNear = Math.hypot(chassisBody.position.x, chassisBody.position.z + 33) < 4;
    if (bowling.reset <= 0 && !carNear) {
      for (const item of [...bowling.pins, bowling.ball]) {
        item.body.position.copy(item.home);
        item.body.velocity.setZero();
        item.body.angularVelocity.setZero();
        item.body.quaternion.set(0, 0, 0, 1);
        item.body.wakeUp();
      }
      drawScoreboard("READY", bowling.lastScore ? `last: ${bowling.lastScore}` : "push the ball into the pins");
    } else if (bowling.reset <= 0) bowling.reset = 0.5;
    return;
  }
  if (down > 0 && bowling.settle === 0) bowling.settle = 3;
  if (bowling.settle > 0) {
    bowling.settle -= dt;
    if (bowling.settle <= 0) {
      bowling.settle = 0;
      bowling.frame++;
      const big = down === 10 ? "STRIKE!" : `${down} PIN${down === 1 ? "" : "S"}`;
      const small = down === 10 ? "all ten down" : `${10 - down} still standing`;
      if (down === 10) progress.mark("bowler");
      callOut(big, small);
      drawScoreboard(big, `frame ${bowling.frame}`);
      bowling.lastScore = big;
      bowling.reset = 4;
    }
  }
  // a ball that rolls off the lane without touching a pin
  const ball = bowling.ball.body;
  if (!bowling.settle && ball.position.z < LANE.z1 + 1 && down === 0) {
    callOut("GUTTER!", "no pins down");
    drawScoreboard("GUTTER", `frame ${++bowling.frame}`);
    bowling.reset = 3;
  }
}
function updateCrates(dt) {
  for (const c of crates) {
    if (c.fuse) {
      c.fuse -= dt;
      if (c.fuse <= 0) explode(c);
    } else if (!c.alive) {
      c.respawn -= dt;
      if (c.respawn <= 0 && chassisBody.position.distanceTo(c.home) > 4) {
        c.body.position.copy(c.home);
        c.body.velocity.setZero();
        c.body.angularVelocity.setZero();
        c.body.quaternion.set(0, 0, 0, 1);
        world.addBody(c.body);
        c.mesh.visible = true;
        c.mesh.scale.setScalar(0.01);
        c.alive = true;
      }
    } else if (c.mesh.scale.x < 1) c.mesh.scale.setScalar(Math.min(1, c.mesh.scale.x + dt * 3));
  }
  boom.intensity *= Math.exp(-dt * 7);
}

// ---------- weather and time of day
const weather = createWeather({
  style: STYLE,
  scene,
  hemi,
  sun,
  sunOffset: SUN_OFFSET,
  effects,
  onStrike: (p) => {
    // thunder: shake the screen, harder when the bolt lands close
    shake = Math.min(1.6, shake + 1.4 * Math.max(0.35, 1 - camera.position.distanceTo(p) / 60));
    audio.play("thunder", { volume: Math.max(0.5, 1.2 - camera.position.distanceTo(p) / 80), jitter: 0.1 });
    canvas.classList.remove("is-quaking");
    void canvas.offsetWidth; // restart the animation
    canvas.classList.add("is-quaking");
    for (const c of crates) if (c.alive && !c.fuse && c.body.position.distanceTo(p) < 4) c.fuse = 0.05;
  },
});
// headlights that switch on after dark
const headlights = new THREE.Group();
{
  const beam = new THREE.SpotLight(0xfff1cc, 0, 34, 0.55, 0.6, 1.2);
  beam.position.set(0, 0.7, -1.9);
  beam.target.position.set(0, -0.6, -12);
  headlights.add(beam, beam.target);
  headlights.userData.beam = beam;
}
scene.add(headlights);

// ---------- scenery: paths, grass, trees, rocks, lamps, domes
// stone paths from the start to every area
const PATHS = [
  [[0, 2], [8, -3], [18, -7], [26, -11]],
  [[0, 2], [-9, -3], [-20, -6], [-27, -9]],
  [[0, 2], [-8, 5], [-18, 9]],
  [[0, 6], [0, 18]],
  [[0, 24], [-2, 40], [-4, 54], [-6, 64]],
  [[2, -6], [9, -14], [6, -19], [2.5, -20.5]],
  [[30, -12], [38, -16], [LAKE.x, LAKE.z + LAKE.south + 2]],
];
const pathSegments = [];
for (const pts of PATHS) for (let i = 1; i < pts.length; i++) pathSegments.push([pts[i - 1], pts[i]]);
function distToPath(x, z) {
  let best = Infinity;
  for (const [[ax, az], [bx, bz]] of pathSegments) {
    const dx = bx - ax;
    const dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}
// places where nothing grows or stands: pads, booth, track, piles of things to knock over
const CLEAR = [
  [-8, 8, -14, 7], // start and letters
  [13, 40, -23, -6], // booth and its pad
  [-38, -16, -18, -6], // about and education
  [-50, -38, -17, -5], // fountain and flag
  [-29, -11, -103, -89], // campsite
  [-30, -8, 64, 84], // picnic tables
  [-12, 12, -68, -54], // mushrooms and blossoms
  [-130, -110, -100, -82], // farm corner
  [3, 34, 26, 81], // experience timeline
  [-29, -19, 10, 18], // crates
  [-16, 16, 15, 25], // contact pads and totems
  [3, 21, -1, 14], // map kiosk and controls corner
  [-86, -70, -36, -20], // blossom grove
  [60, 74, 28, 44], // barrels and hay
  [-54, -40, -22, 14], // leaderboard, podium and race start
  [70, 78, 4, 12], // tube man east
  [-4, 4, -39, -20], // bowling lane
  [27, 61, -57, -23], // lake
];
const isClear = (x, z, pad = 0) => CLEAR.some(([x0, x1, z0, z1]) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad);
// the world is an island: beyond this coastline is the sea
// a big, squarish island (like bruno-simon.com's) stretching west, where the circuit is.
// The shore is a rounded square (superellipse) with a little wobble; coastR(a) is its
// distance from the origin at angle a, looked up from a table built once.
const ISLAND = { cx: -30, cz: -15, A: 140, B: 124, n: 5 };
const coastR = (() => {
  const N = 1440;
  const table = new Float32Array(N + 1);
  const inside = (x, z) => Math.abs((x - ISLAND.cx) / ISLAND.A) ** ISLAND.n + Math.abs((z - ISLAND.cz) / ISLAND.B) ** ISLAND.n < 1;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    let lo = 0;
    let hi = 400;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (inside(Math.cos(a) * mid, Math.sin(a) * mid)) lo = mid;
      else hi = mid;
    }
    table[i] = lo * (1 + 0.02 * Math.sin(5 * a + 1) + 0.012 * Math.sin(11 * a + 2));
  }
  return (a) => {
    const f = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * N;
    const i = Math.floor(f);
    return table[i] + (table[i + 1] - table[i]) * (f - i);
  };
})();
// the map frames the whole island
const MAP = { cx: -30, cz: -15, R: 150 };
// beach umbrellas a little inland from the shore: [angle, colour]; nothing else grows there
const BEACH = [[0.25, 0xe5484d], [1.0, 0x3f7dd1], [1.6, 0xf2b134], [2.3, 0xff4fd8], [5.6, 0x3fd1c4]];
const BEACH_IN = 4.5; // metres inland from the shoreline (the track runs further in)
for (const [a] of BEACH) {
  const rr = coastR(a) - BEACH_IN;
  const x = Math.cos(a) * rr;
  const z = Math.sin(a) * rr;
  CLEAR.push([x - 3.5, x + 3.5, z - 3.5, z + 3.5]);
}
const coastDist = (x, z) => coastR(Math.atan2(z, x)) - Math.hypot(x, z); // > 0 on land
const inOcean = (x, z) => coastDist(x, z) < 0.6;
const blocked = (x, z, pad = 1) =>
  isClear(x, z, pad) ||
  distToPath(x, z) < 1.6 + pad ||
  coastDist(x, z) < 4 + pad ||
  trackProject(x, z).dist < TRACK.half + 2.5 + pad ||
  channelDist(x, z) < 2.4 + pad ||
  PLAZAS.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + pad); // paved squares stay open
// flat things painted on the ground (pads, signs, the lane): path stones keep off them
const onFlatThing = (x, z) =>
  pads.some((p) => Math.abs(x - p.x) < p.w / 2 + 0.8 && Math.abs(z - p.z) < p.d / 2 + 0.8) ||
  groundRects.some((r) => Math.abs(x - r.x) < r.w / 2 + 0.3 && Math.abs(z - r.z) < r.h / 2 + 0.3) ||
  (Math.abs(x) < 3 && z < -20 && z > -38);

{
  // path stepping stones (kept off pads, signs and the lane, where they used to flicker)
  const stones = [];
  for (const [[ax, az], [bx, bz]] of pathSegments) {
    const len = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d < len; d += 1.05) {
      const t = d / len;
      const x = ax + (bx - ax) * t + (Math.random() - 0.5) * 0.35;
      const z = az + (bz - az) * t + (Math.random() - 0.5) * 0.35;
      if (!onFlatThing(x, z)) stones.push([x, z]);
    }
  }
  const stoneMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.55, 0.08, 20), lambert(0xf3e6c8), stones.length);
  const m = new THREE.Object3D();
  const col = new THREE.Color();
  stones.forEach(([x, z], i) => {
    m.position.set(x, 0.04, z);
    m.rotation.set(0, Math.random() * Math.PI, 0);
    const sc = 0.75 + Math.random() * 0.4;
    m.scale.set(sc, 1, sc);
    m.updateMatrix();
    stoneMesh.setMatrixAt(i, m.matrix);
    stoneMesh.setColorAt(i, col.setHSL(0.11, 0.35, 0.8 + Math.random() * 0.1));
  });
  stoneMesh.receiveShadow = true;
  scene.add(stoneMesh);
}

// the sea: same water shader as the lake, a ring from the coastline out to the horizon
{
  const A = 160;
  const rings = [0, 0.6, 1.5, 3, 6, 12, 24, 50, 110, 220];
  const pos = [];
  const edge = [];
  const index = [];
  rings.forEach((off) => {
    for (let i = 0; i < A; i++) {
      const a = (i / A) * Math.PI * 2;
      const r = coastR(a) - 1.2 + off;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      edge.push(Math.max(0, off - 0.4));
    }
  });
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < A; i++) {
      const a = j * A + i;
      const b = j * A + ((i + 1) % A);
      index.push(a, b, a + A, b, b + A, a + A);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("edge", new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(index);
  const sea = new THREE.Mesh(geo, waterTime.material);
  sea.position.y = 0.13;
  scene.add(sea);
  // pale beach along the coast
  const bank = [];
  const idx = [];
  for (let i = 0; i < A; i++) {
    const a = (i / A) * Math.PI * 2;
    const r = coastR(a);
    bank.push(Math.cos(a) * (r - 5), 0, Math.sin(a) * (r - 5), Math.cos(a) * (r + 0.5), 0, Math.sin(a) * (r + 0.5));
  }
  for (let i = 0; i < A; i++) {
    const a = i * 2;
    const b = ((i + 1) % A) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.Float32BufferAttribute(bank, 3));
  bg.setIndex(idx);
  bg.computeVertexNormals();
  const beach = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ color: 0xf2deb0, side: THREE.DoubleSide }));
  beach.position.y = 0.03;
  beach.receiveShadow = true;
  scene.add(beach);
}

// paved plazas around the areas: stone tiles that fade into the sand at their edges
const PLAZAS = [
  [0, -1, 11], [26, -10, 8], [-30, -9, 11], [-24, 12, 7], [0, 17.5, 13], [19, 40, 12], [19, 64, 12], [0, -22, 6.5], [12, 6, 8.5], [44, -21, 5],
];
const onPlaza = (x, z) => PLAZAS.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r - 0.5);
{
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#e9b886";
  g.fillRect(0, 0, 256, 256);
  const tones = ["#f6dcb4", "#f3d6aa", "#f8e2bf", "#f1d2a6", "#f5dab0"];
  const tile = (x, y, w, h) => {
    g.beginPath();
    g.roundRect(x, y, w, h, 10);
    g.fill();
  };
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const off = y % 2 ? 32 : 0;
      g.fillStyle = tones[(x * 3 + y * 7) % tones.length];
      tile(((x * 64 + off) % 256) + 3, y * 64 + 3, 58, 58);
      if (off) {
        g.fillStyle = tones[(x * 5 + y) % tones.length];
        tile(-29, y * 64 + 3, 58, 58);
      }
    }
  const tileTex = new THREE.CanvasTexture(c);
  tileTex.colorSpace = THREE.SRGBColorSpace;
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
  tileTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const a = document.createElement("canvas");
  a.width = a.height = 128;
  const ag = a.getContext("2d");
  const grad = ag.createRadialGradient(64, 64, 40, 64, 64, 64);
  grad.addColorStop(0, "#fff");
  grad.addColorStop(1, "#000");
  ag.fillStyle = grad;
  ag.fillRect(0, 0, 128, 128);
  const fade = new THREE.CanvasTexture(a);
  for (const [x, z, r] of PLAZAS) {
    const t = tileTex.clone();
    t.repeat.set(r / 2.2, r / 2.2);
    t.needsUpdate = true;
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: t, alphaMap: fade, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    );
    plaza.position.set(x, 0.012, z);
    plaza.receiveShadow = true;
    plaza.renderOrder = -1;
    scene.add(plaza);
  }
}

// swaying grass tufts; the car flattens them and they slowly stand back up.
// `trample` is a texture over the whole island: wheels paint into it, it fades over time.
const grassTime = { value: 0 };
const TRAMPLE = { size: 1280, half: 176 }; // covers the whole island, centred on the origin
const trampleData = new Uint8Array(TRAMPLE.size * TRAMPLE.size);
let trampleActive = []; // indices of pixels that are still pressed, so fading skips the rest
const trampleTex = new THREE.DataTexture(trampleData, TRAMPLE.size, TRAMPLE.size, THREE.RedFormat, THREE.UnsignedByteType);
trampleTex.magFilter = THREE.LinearFilter;
trampleTex.minFilter = THREE.LinearFilter;
trampleTex.needsUpdate = true;
function stampTrample(x, z, radius = 1.2) {
  const S = TRAMPLE.size;
  const px = ((x + TRAMPLE.half) / (TRAMPLE.half * 2)) * S;
  const pz = ((z + TRAMPLE.half) / (TRAMPLE.half * 2)) * S;
  const r = (radius / (TRAMPLE.half * 2)) * S;
  const j0 = Math.max(0, Math.floor(pz - r));
  const j1 = Math.min(S - 1, Math.ceil(pz + r));
  if (j1 < j0) return;
  for (let j = j0; j <= j1; j++)
    for (let i = Math.floor(px - r); i <= Math.ceil(px + r); i++) {
      if (i < 0 || j < 0 || i >= S || j >= S) continue;
      const d = Math.hypot(i - px, j - pz) / r;
      if (d <= 1) {
        const k = j * S + i;
        if (!trampleData[k]) trampleActive.push(k);
        trampleData[k] = Math.max(trampleData[k], 255 * (1 - d * d * 0.5));
      }
    }
  trampleDirty = true;
}
// the 1.6 MB texture goes to the GPU at most 15 times a second, not on every stamp
// (three's partial texture uploads only work for RGBA textures, one row at a time)
let trampleDirty = false;
let trampleFlush = 0;
function flushTrample(dt) {
  trampleFlush += dt;
  if (!trampleDirty || trampleFlush < 1 / 15) return;
  trampleFlush = 0;
  trampleDirty = false;
  trampleTex.needsUpdate = true;
}
let trampleFade = 0;
function fadeTrample(dt) {
  trampleFade += dt;
  if (trampleFade < 0.2) return;
  trampleFade = 0;
  if (!trampleActive.length) return;
  const still = [];
  for (const k of trampleActive) {
    trampleData[k] -= Math.min(trampleData[k], 2);
    if (trampleData[k]) still.push(k);
  }
  trampleActive = still;
  trampleDirty = true;
}
// where grass grows: a mask over the whole island, white on open land, black on paths,
// plazas, the track, water, the beach and anything painted on the ground
const grassMask = (() => {
  const S = 768;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const H = TRAMPLE.half;
  const P = (x, z) => [((x + H) / (2 * H)) * S, ((z + H) / (2 * H)) * S];
  const k = S / (2 * H); // pixels per metre
  const shape = (fn, n = 120) => {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const [px, py] = fn((i / n) * Math.PI * 2);
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
  };
  g.fillStyle = "#000";
  g.fillRect(0, 0, S, S);
  g.fillStyle = "#fff";
  shape((a) => P(Math.cos(a) * (coastR(a) - 6), Math.sin(a) * (coastR(a) - 6))); // a sandy beach stays bare
  g.fillStyle = "#000";
  for (const [x, z, r] of PLAZAS) shape((a) => P(x + Math.cos(a) * r * 0.9, z + Math.sin(a) * r * 0.9), 48);
  shape((a) => P(LAKE.x + Math.cos(a) * (lakeRadius(a) + 2.5), LAKE.z + Math.sin(a) * (lakeRadius(a) + 2.5)));
  PONDS.forEach(([x, z], i) => shape((a) => P(x + Math.cos(a) * (pondR(i, a) * 1.45), z + Math.sin(a) * (pondR(i, a) * 1.45)), 48));
  // the track and the channels (with their sandy banks) stay bare
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "#000";
  g.lineWidth = (TRACK.half * 2 + 2.6) * k;
  g.beginPath();
  TRACK.samples.forEach((q, i) => (i ? g.lineTo(...P(q.x, q.z)) : g.moveTo(...P(q.x, q.z))));
  g.closePath();
  g.stroke();
  for (const ch of channels)
    for (const q of ch.samples) {
      g.beginPath();
      g.arc(...P(q.x, q.z), (q.half + 2.6) * k, 0, Math.PI * 2);
      g.fill();
    }
  for (const r of groundRects) {
    const [px, py] = P(r.x - r.w / 2 - 0.4, r.z - r.h / 2 - 0.4);
    g.fillRect(px, py, (r.w + 0.8) * k, (r.h + 0.8) * k);
  }
  const rect = (x0, x1, z0, z1) => {
    const [px, py] = P(x0, z0);
    g.fillRect(px, py, (x1 - x0) * k, (z1 - z0) * k);
  };
  rect(-3.5, 3.5, -40, -19); // bowling lane
  rect(4, 33, 27, 80); // experience timeline
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "#000";
  g.lineWidth = 2.6 * k;
  for (const pts of PATHS) {
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(...P(x, z)) : g.moveTo(...P(x, z))));
    g.stroke();
  }
  // soften every edge
  const out = document.createElement("canvas");
  out.width = out.height = S;
  const og = out.getContext("2d");
  og.filter = "blur(2px)";
  og.drawImage(c, 0, 0);
  const data = og.getImageData(0, 0, S, S).data;
  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = false; // canvas row 0 is the island's north edge, v = 0 in the shaders
  const at = (x, z) => {
    const i = Math.floor(((x + H) / (2 * H)) * S);
    const j = Math.floor(((z + H) / (2 * H)) * S);
    if (i < 0 || j < 0 || i >= S || j >= S) return 0;
    return data[(j * S + i) * 4] / 255;
  };
  return { tex, at };
})();

// a dense carpet of short grass blades, like bruno-simon.com. Only a square around the
// camera is drawn; each blade is fixed in the world and wraps around as the square moves.
// Wheels press the blades flat (the trample texture), which leaves thin tyre tracks.
const _sunDir = new THREE.Vector3();
const grass = (() => {
  // a square around the view: the narrow camera sees about 25 x 20 m (more when zoomed out)
  const N = 72000;
  const SIZE = 44;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pos = new Float32Array(N * 9);
  const blade = new Float32Array(N * 12);
  for (let i = 0; i < N; i++) {
    // base left, base right, tip
    pos.set([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0], i * 9);
    const b = [rnd() * SIZE, rnd() * SIZE, rnd(), rnd()];
    blade.set([...b, ...b, ...b], i * 12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aBlade", new THREE.BufferAttribute(blade, 4));
  const uniforms = {
    uTime: grassTime,
    uCenter: { value: new THREE.Vector2() },
    uSize: { value: SIZE },
    uHalf: { value: TRAMPLE.half },
    uMask: { value: grassMask.tex },
    uTrample: { value: trampleTex },
    uSunShadow: { value: null },
    uSunShadowMatrix: { value: sun.shadow.matrix },
    uSunBias: { value: sun.shadow.bias },
  };
  // shaded per vertex, on an unlit material: a blade is a few pixels wide, and per-pixel
  // lighting on 72k overlapping blades was the heaviest cost in the frame on integrated
  // GPUs. The vertex does Bruno's light/shadow-colour mix itself (the style patch then
  // only adds the fog), with the sun's shadow looked up once per blade at its root.
  uniforms.uSunNdl = { value: 1 };
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, STYLE);
    shader.vertexShader =
      `uniform float uTime, uSize, uHalf, uSunBias, uSunNdl;
uniform vec2 uCenter;
uniform sampler2D uMask, uTrample;
uniform sampler2DShadow uSunShadow;
uniform mat4 uSunShadowMatrix;
uniform vec3 uLight, uShade;
attribute vec4 aBlade;
varying vec3 vGrass;
` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `vec2 lo = uCenter - uSize * 0.5;
  vec2 w = lo + mod(aBlade.xy - lo, uSize);
  vec2 uv = (w + uHalf) / (2.0 * uHalf);
  float grows = smoothstep(0.35, 0.7, texture2D(uMask, uv).r);
  float pressed = texture2D(uTrample, uv).r;
  vec2 fromC = abs(w - uCenter) / (uSize * 0.5);
  float fade = 1.0 - smoothstep(0.78, 1.0, max(fromC.x, fromC.y));
  float h = (0.24 + 0.26 * aBlade.z) * grows * fade * (1.0 - smoothstep(0.05, 0.6, pressed) * 0.9);
  float ang = aBlade.w * 6.2832;
  vec2 dir = vec2(cos(ang), sin(ang));
  float t = position.y;
  float sway = sin(uTime * 1.8 + w.x * 0.35 + w.y * 0.25) * 0.07 + sin(uTime * 3.1 + w.x * 1.3) * 0.02;
  vec3 transformed = vec3(w.x + dir.x * position.x * 0.11 + (sway + 0.05 * (aBlade.z - 0.5)) * t, t * h, w.y + dir.y * position.x * 0.11 + sway * 0.6 * t);
  vec4 sc = uSunShadowMatrix * vec4(w.x, 0.05, w.y, 1.0);
  float lit = (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) ? 1.0 : texture(uSunShadow, vec3(sc.xy, sc.z + uSunBias));
  // greens chosen for Bruno's warm light colour (it pulls everything toward pink)
  float tone = clamp(sin(w.x * 0.11 + 1.3) * cos(w.y * 0.09) * 0.5 + 0.5 + (aBlade.z - 0.5) * 0.35, 0.0, 1.0);
  vec3 base = mix(vec3(0.04, 0.16, 0.03), mix(vec3(0.55, 0.98, 0.16), vec3(0.95, 0.92, 0.26), tone), t);
  // the style patch's mix: a blade faces up, so N.L is the sun's height, times its shadow
  vGrass = mix(base * uLight, base * uShade, 1.0 - smoothstep(-0.25, 1.0, uSunNdl * lit));`,
      );
    shader.fragmentShader = "varying vec3 vGrass;\n" + shader.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( vGrass, opacity );");
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // the shadow map exists after the first shadow pass and its matrix moves with the sun
  mesh.onBeforeRender = () => {
    uniforms.uSunShadow.value = sun.shadow.map?.depthTexture ?? null;
    uniforms.uSunNdl.value = Math.max(0, _sunDir.subVectors(sun.position, sun.target.position).normalize().y);
  };
  scene.add(mesh);
  return { mesh, uniforms };
})();

// green-brown ground under the grass (from the same mask), so the carpet reads full
// and the map shows it; drawn per pixel so narrow paths keep a crisp sandy edge
{
  const gm = groundMesh.material;
  gm.onBeforeCompile = (shader) => {
    shader.uniforms.uMask = { value: grassMask.tex };
    shader.uniforms.uTrample = { value: trampleTex };
    shader.uniforms.uHalf = { value: TRAMPLE.half };
    shader.vertexShader = "varying vec2 vGroundXZ;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader =
      "uniform sampler2D uMask, uTrample;\nuniform float uHalf;\nvarying vec2 vGroundXZ;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
  vec2 gUv = (vGroundXZ + uHalf) / (2.0 * uHalf);
  float soil = smoothstep(0.2, 0.75, texture2D(uMask, gUv).r);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.26, 0.05), soil * 0.92);
  // tyre tracks: pressed soil turns a darker, muddy brown
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.1, 0.03), smoothstep(0.05, 0.6, texture2D(uTrample, gUv).r) * soil * 0.8);`,
      );
  };
  gm.needsUpdate = true;
}

// trees, rocks and plants from the CC0 pack, instanced per model
{
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (list) => list[(rnd() * list.length) | 0];
  const treeKinds = ["tree1", "tree2", "tree3", "tree4", "tree5"].filter((k) => nature[k]);
  const items = {};
  const add = (kind, it) => (items[kind] ||= []).push(it);
  let planted = 0;
  const spotX = () => ISLAND.cx + (rnd() - 0.5) * ISLAND.A * 2;
  const spotZ = () => ISLAND.cz + (rnd() - 0.5) * ISLAND.B * 2;
  for (let tries = 0; planted < 130 && tries < 3000; tries++) {
    const x = spotX();
    const z = spotZ();
    if (blocked(x, z, 3) || Math.hypot(x, z) < 9) continue;
    const kind = pick(treeKinds);
    const h = 5.2 * (0.85 + rnd() * 0.35);
    add(kind, { x, z, rotY: rnd() * Math.PI * 2, scale: h / nature[kind].height });
    const body = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(0.4, 0.4, 3, 8) });
    body.position.set(x, 1.5, z);
    world.addBody(body);
    planted++;
    // a bush or flowers at the foot of some trees
    if (rnd() < 0.5) add(pick(["bush", "bush-flowers", "fern", "plant"]), { x: x + (rnd() - 0.5) * 3, z: z + (rnd() - 0.5) * 3, rotY: rnd() * 6, scale: 1 });
  }
  for (let i = 0, placed = 0; placed < 50 && i < 1200; i++) {
    const x = spotX();
    const z = spotZ();
    if (blocked(x, z, 2)) continue;
    const kind = pick(["rock1", "rock2", "rock3"]);
    const r = 0.6 + rnd() * 1.1;
    const scale = (r * 2) / nature[kind].width;
    add(kind, { x, z, rotY: rnd() * 6, scale });
    // a cylinder the size of the rock you see, so you neither pass into it nor stop short
    const h = nature[kind].height * scale;
    const body = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(r * 0.88, r * 0.88, h, 12) });
    body.position.set(x, h / 2, z);
    world.addBody(body);
    placed++;
  }
  // flowers and ferns along the paths and around the areas
  for (let i = 0, placed = 0; placed < 150 && i < 3500; i++) {
    const x = spotX();
    const z = spotZ();
    if (blocked(x, z, 0.2) || onFlatThing(x, z)) continue;
    add(pick(["flowers1", "flowers2", "fern", "bush", "bush-flowers", "plant"]), { x, z, rotY: rnd() * 6, scale: 0.8 + rnd() * 0.5 });
    placed++;
  }
  // full canopies: the model's leaf cards read thin at a distance, so each tree also gets a
  // few lumpy low-poly foliage blobs around where its leaves are
  {
    const blobGeo = new THREE.SphereGeometry(1, 14, 10); // smooth enough under toon shading
    const bp = blobGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(bp, i);
      v.multiplyScalar(1 + (Math.sin(v.x * 5.1) + Math.cos(v.y * 4.3 + v.z * 3.7)) * 0.08);
      bp.setXYZ(i, v.x, v.y, v.z);
    }
    blobGeo.computeVertexNormals();
    const leafBoxes = {};
    for (const kind of treeKinds) {
      const box = new THREE.Box3();
      for (const part of nature[kind].parts) {
        if (!part.leaves) continue;
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix));
      }
      leafBoxes[kind] = box.isEmpty() ? nature[kind].box : box;
    }
    const canopyTones = [0x5f9e4a, 0x6fae52, 0x88a83f, 0x4f8a45, 0xd9a03a, 0xe07a3a, 0xc9a44a];
    const blobsList = [];
    for (const kind of treeKinds) {
      for (const it of items[kind] || []) {
        const box = leafBoxes[kind];
        const c = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const r = Math.max(size.x, size.z) * 0.3 * it.scale;
        const tone = canopyTones[(Math.abs(Math.floor(it.x * 7 + it.z * 3)) % canopyTones.length)];
        for (let k = 0; k < 4; k++) {
          const a = it.rotY + k * 1.9;
          const off = k === 0 ? 0 : r * 0.75;
          blobsList.push({
            x: it.x + Math.cos(a) * off + c.x * it.scale,
            y: c.y * it.scale + (k === 0 ? r * 0.35 : -r * 0.1 + (k % 2) * r * 0.3),
            z: it.z + Math.sin(a) * off + c.z * it.scale,
            r: r * (k === 0 ? 1.05 : 0.8),
            tone,
          });
        }
      }
    }
    // grouped into cells like the tree models, so off-screen canopies are skipped
    const canopyMat = seeThrough(new THREE.MeshToonMaterial({ gradientMap: toonRamp }));
    const cells = new Map();
    blobsList.forEach((b, i) => {
      const key = `${Math.floor(b.x / 64)},${Math.floor(b.z / 64)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ ...b, i });
    });
    const cm = new THREE.Object3D();
    const cc = new THREE.Color();
    for (const list of cells.values()) {
      const canopy = new THREE.InstancedMesh(blobGeo, canopyMat, list.length);
      list.forEach((b, j) => {
        cm.position.set(b.x, b.y, b.z);
        cm.rotation.set(b.i, b.i * 0.7, 0);
        cm.scale.set(b.r, b.r * 0.85, b.r);
        cm.updateMatrix();
        canopy.setMatrixAt(j, cm.matrix);
        canopy.setColorAt(j, cc.setHex(b.tone).offsetHSL(0, 0, (b.i % 3) * 0.03 - 0.03));
      });
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      canopy.computeBoundingSphere();
      scene.add(canopy);
    }
  }
  // a soft round shadow under every tree, standing in for the leaf shadows
  const trees = Object.entries(items).filter(([k]) => /^(tree|pine|twisted)/.test(k)).flatMap(([, l]) => l);
  const blobTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, "rgba(40,25,20,0.45)");
    grad.addColorStop(1, "rgba(40,25,20,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const blobs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    trees.length,
  );
  const bm = new THREE.Object3D();
  trees.forEach((t, i) => {
    bm.position.set(t.x + 0.8, 0.04, t.z + 0.6);
    bm.scale.setScalar(6.5);
    bm.updateMatrix();
    blobs.setMatrixAt(i, bm.matrix);
  });
  scene.add(blobs);
  for (const kind of Object.keys(items)) {
    if (/^(tree|pine|twisted)/.test(kind) && nature[kind]) for (const part of nature[kind].parts) if (!part.material.userData.see) {
      part.material.userData.see = true;
      seeThrough(part.material);
    }
  }
  for (const [kind, list] of Object.entries(items)) {
    if (!nature[kind]) continue;
    // small plants are sized by their model; scale is relative for them
    const fit = kind.startsWith("tree") || kind.startsWith("pine") || kind.startsWith("twisted") || kind.startsWith("rock") ? 1 : 1.2 / nature[kind].height;
    instance(scene, nature[kind], list.map((it) => ({ ...it, scale: it.scale * fit })), { shadows: !["flowers1", "flowers2", "fern"].includes(kind), name: kind });
  }
}

// street lamps along the paths; at night their heads glow and a soft halo appears
const lampMat = lambert(0xfff0c0, { emissive: 0xffd98a, emissiveIntensity: 0.5 });
const glowMat = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,226,160,0.9)");
  grad.addColorStop(0.35, "rgba(255,200,120,0.35)");
  grad.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, fog: false });
})();
for (const [x, z] of [[6, -1], [-6, -1], [14, -6.5], [-15, -6.5], [2.2, 12], [-1.5, 31], [-12, 7], [8.5, -18], [51, -32], [57, -32]]) {
  staticBox(0.22, 3.4, 0.22, x, 1.7, z, C.ink);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), lampMat);
  head.position.set(x, 3.55, z);
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(x, 3.55, z);
  glow.scale.setScalar(4.5);
  scene.add(glow);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.35, 4), lambert(C.ink));
  cap.position.set(x, 3.95, z);
  cap.rotation.y = Math.PI / 4;
  scene.add(shadowed(head), shadowed(cap));
}

function dome(x, z, r, color) {
  const g = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, r * 0.9, 14), lambert(C.sandDark));
  drum.position.y = r * 0.45;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2), lambert(color));
  cap.position.y = r * 0.9;
  cap.scale.y = 1.25;
  g.add(drum, cap);
  // a thin minaret beside the bigger domes
  if (r > 3) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, r * 3.2, 10), lambert(C.sandDark));
    tower.position.set(r * 1.4, r * 1.6, 0);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lambert(color));
    top.position.set(r * 1.4, r * 3.2, 0);
    g.add(tower, top);
  }
  g.position.set(x, 0, z);
  scene.add(shadowed(g));
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(r * 0.9, r * 0.9, r * 2, 10) });
  body.position.set(x, r, z);
  world.addBody(body);
}


// ---------- props that fill the island, like bruno-simon.com
const props = createProps({ scene, world, sync, seeThrough, toonRamp });
{
  // campsite
  props.tent(-23, -98, 0.6);
  props.campfire(-17.5, -93);
  props.lantern(-20.5, -90);
  props.barrel(-26, -92, 0x6aa84f);
  // picnic tables and a tube man
  props.picnic(-16, 70, 0.3, 0xe5484d);
  props.picnic(-24, 75, -0.4, 0x3f7dd1);
  props.picnic(-15, 78, 1.2, 0xf2b134);
  props.tubeMan(74, 8, 0xff7a2a);
  // mushrooms and blossom trees in the north
  props.mushroom(-4, -60, 1.4);
  props.mushroom(3, -63, 1);
  props.mushroom(6.5, -58, 1.8);
  props.mushroom(-7, -65, 0.9);
  props.blossom(-9, -58);
  props.blossom(9, -64, 1.1);
  // farm corner: fences, hay, a tube man
  props.fence(-128, -98, -116, -98);
  props.fence(-128, -98, -128, -86);
  props.hay(-124, -94);
  props.hay(-121, -90, 0.6);
  props.hay(-125, -88.5, 1.2);
  props.tubeMan(-114, -92, 0xb04dff);
  // blossom grove with a pink picnic table
  props.blossom(-82, -33, 1.2);
  props.blossom(-74, -22);
  props.blossom(-82, -22, 0.9);
  props.blossom(-73, -33, 1.1);
  props.picnic(-78, -28, 0.2, 0xff4fd8);
  // barrels to knock over, more hay
  const barrelCols = [0x3f7dd1, 0xe5484d, 0xf2b134, 0x3f7dd1, 0x6aa84f];
  [[64, 34], [65.1, 35.1], [63.8, 35.7], [65.2, 33.6], [64.4, 34.9]].forEach(([x, z], i) => props.barrel(x, z, barrelCols[i]));
  props.fence(60, 40, 72, 40);
  props.hay(70, 31, 0.3);
  // tube men by the race start and in the south-east
  props.tubeMan(-44, 25, 0xff4fd8);
  props.tubeMan(-8, 88, 0x3fd1c4);
  // beach umbrellas and loungers around the coast, facing the sea
  for (const [a, color] of BEACH) {
    const rr = coastR(a) - BEACH_IN;
    props.beachSpot(Math.cos(a) * rr, Math.sin(a) * rr, Math.atan2(Math.cos(a), Math.sin(a)), color);
  }
  // signposts at the start pointing toward the areas
  const toward = (x, z, tx, tz) => Math.atan2(-(tz - z), tx - x);
  props.signpost(-9.5, 5, [
    ["Projects", toward(-9.5, 5, 26, -17), 0x1d4e89],
    ["About", toward(-9.5, 5, -30, -9), 0xf2b134],
    ["Race", toward(-9.5, 5, -61, 0), 0xd62828],
    ["Playground", toward(-9.5, 5, 0, -30), 0x8a4fd8],
  ]);
}

// static bodies were moved and rotated after construction; recompute their bounds,
// or ray casts (the car's wheels) and collisions miss them in parts of the world
for (const body of world.bodies) body.updateAABB();

// ---------- progress: achievements, laps, paints
const progress = createProgress({
  onAchievement: () => audio.play("achievement", { volume: 0.8, jitter: 0 }),
  onMenuOpen: () => audio.play("open", { volume: 0.6 }),
  onPaint: (color) => {
    car.userData.paintColor = new THREE.Color(color);
    proceduralPaint.color.setHex(color);
    modelPaint.color.setHex(color);
  },
});

// ---------- the island map (kiosk board and full-size dialog)
const MAP_LABELS = [
  ["Projects", 26, -17], ["About", -22, -12], ["Skills", -24, 15], ["Contact", -2, 22],
  ["Experience", 20, 52], ["Playground", 0, -30], ["Race", -50, 0], ["Lake", LAKE.x, LAKE.z], ["Spawn · controls", 13, 3],
];
const MAP_SIGHTS = [
  ["Campsite", -20, -96], ["Picnic", -20, 74], ["Mushrooms", 0, -61], ["Farm", -121, -92], ["Blossoms", -78, -28],
];
// a real top-down render of the island, taken once; labels and the car are drawn over it
let mapImage = null;
function renderMapImage(size = 1024) {
  const R = MAP.R;
  const rt = new THREE.WebGLRenderTarget(size, size);
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.OrthographicCamera(-R, R, R, -R, 1, 500);
  cam.position.set(MAP.cx, 300, MAP.cz);
  cam.up.set(0, 0, -1); // north (-z) at the top, like the drawn map
  cam.lookAt(MAP.cx, 0, MAP.cz);
  const { near, far } = scene.fog;
  scene.fog.near = 2000; // no fog from up here, without recompiling every material
  scene.fog.far = 3000;
  renderer.setRenderTarget(rt);
  grass.mesh.visible = false;
  renderer.render(scene, cam);
  grass.mesh.visible = true;
  renderer.setRenderTarget(null);
  scene.fog.near = near;
  scene.fog.far = far;
  const px = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
  rt.dispose();
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4); // flip rows
  g.putImageData(img, 0, 0);
  mapImage = c;
}

function drawMap(el, withCar) {
  const S = el.width;
  const g = el.getContext("2d");
  const R = MAP.R;
  const P = (x, z) => [((x - MAP.cx + R) / (2 * R)) * S, ((z - MAP.cz + R) / (2 * R)) * S];
  if (mapImage) {
    g.drawImage(mapImage, 0, 0, S, S);
    return drawMapOverlay(g, S, P, withCar);
  }
  const loop = (fn, n = 160) => {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const [px, py] = fn((i / n) * Math.PI * 2);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
  };
  g.fillStyle = "#2f9fb4";
  g.fillRect(0, 0, S, S);
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.lineWidth = S * 0.003;
  for (let k = 1; k < 5; k++) {
    loop((a) => P(Math.cos(a) * (coastR(a) + k * 4), Math.sin(a) * (coastR(a) + k * 4)));
    g.stroke();
  }
  loop((a) => P(Math.cos(a) * coastR(a), Math.sin(a) * coastR(a)));
  g.fillStyle = "#e8cd9b";
  g.fill();
  g.strokeStyle = "#f8ecc8";
  g.lineWidth = S * 0.014;
  g.stroke();
  // lake and its island
  loop((a) => P(LAKE.x + Math.cos(a) * lakeRadius(a), LAKE.z + Math.sin(a) * lakeRadius(a)));
  g.fillStyle = "#3fb4c4";
  g.fill();
  loop((a) => P(LAKE.x + Math.cos(a) * LAKE.island, LAKE.z + Math.sin(a) * LAKE.island));
  g.fillStyle = "#e8cf98";
  g.fill();
  // race track
  g.strokeStyle = "#4b4453";
  g.lineWidth = ((TRACK.half * 2) / (2 * R)) * S;
  g.beginPath();
  TRACK.samples.forEach((q, i) => (i ? g.lineTo(...P(q.x, q.z)) : g.moveTo(...P(q.x, q.z))));
  g.closePath();
  g.stroke();
  // paths
  g.strokeStyle = "#fbf1d8";
  g.lineWidth = S * 0.008;
  g.setLineDash([S * 0.01, S * 0.008]);
  for (const pts of PATHS) {
    g.beginPath();
    pts.forEach(([x, z], i) => {
      const [px, py] = P(x, z);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.stroke();
  }
  g.setLineDash([]);
  // pads
  return drawMapOverlay(g, S, P, withCar);
}
function drawMapOverlay(g, S, P, withCar) {
  // labels
  const label = (text, x, z, sight) => {
    const [px, py] = P(x, z);
    g.font = `800 ${S * (sight ? 0.022 : 0.028)}px "Big Shoulders Display", sans-serif`;
    const w = g.measureText(text.toUpperCase()).width;
    g.fillStyle = sight ? "rgba(29,78,137,0.92)" : "rgba(36,28,43,0.9)";
    g.fillRect(px - w / 2 - S * 0.008, py - S * 0.02, w + S * 0.016, S * 0.036);
    g.fillStyle = "#fbf5ea";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text.toUpperCase(), px, py - S * 0.001);
  };
  for (const [t, x, z] of MAP_SIGHTS) {
    const [px, py] = P(x, z);
    g.fillStyle = "#1d4e89";
    g.beginPath();
    g.arc(px, py + S * 0.03, S * 0.008, 0, Math.PI * 2);
    g.fill();
    label(t, x, z, true);
  }
  for (const [t, x, z] of MAP_LABELS) label(t, x, z, false);
  // you are here
  if (withCar) {
    const p = chassisBody.position;
    chassisBody.quaternion.vmult(fwd.set(0, 0, -1), fwd);
    const [px, py] = P(p.x, p.z);
    const a = Math.atan2(fwd.z, fwd.x);
    g.save();
    g.translate(px, py);
    g.rotate(a);
    g.fillStyle = "#d62828";
    g.strokeStyle = "#fff";
    g.lineWidth = S * 0.005;
    g.beginPath();
    g.moveTo(S * 0.03, 0);
    g.lineTo(-S * 0.02, S * 0.018);
    g.lineTo(-S * 0.01, 0);
    g.lineTo(-S * 0.02, -S * 0.018);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  g.fillStyle = "rgba(36,28,43,0.85)";
  g.fillRect(S * 0.03, S * 0.03, S * 0.34, S * 0.075);
  g.fillStyle = "#fbf5ea";
  g.font = `800 ${S * 0.05}px "Big Shoulders Display", sans-serif`;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText("AZYMV ISLAND", S * 0.045, S * 0.068);
}
function openMap() {
  releaseKeys();
  drawMap(mapCanvas, true);
  mapDialog.showModal();
  audio.play("open", { volume: 0.6 });
}
mapDialog.addEventListener("click", (e) => {
  if (e.target === mapDialog || e.target.closest("[data-close]")) mapDialog.close();
});
renderMapImage();
drawMap(mapKioskTex.image, false);
mapKioskTex.needsUpdate = true;
drawLeaderboard();
drawPlaque(progress.bestLap());

// ---------- input
const keys = { up: false, down: false, left: false, right: false, brake: false };
const KEYMAP = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "brake",
};
let started = false;
const panel = document.querySelector("#panel");
const dialogOpen = () => !!document.querySelector("dialog[open]");
const releaseKeys = () => Object.keys(keys).forEach((k) => (keys[k] = false));

window.addEventListener("keydown", (e) => {
  if (!started || dialogOpen()) return;
  if (e.code === "KeyM") {
    releaseKeys();
    progress.openMenu();
    return;
  }
  if (race.state !== "idle" && e.code === "Escape") {
    stopRace();
    return;
  }
  if (booth.on) {
    if (e.code === "ArrowLeft" || e.code === "KeyA") showProject(booth.index - 1);
    else if (e.code === "ArrowRight" || e.code === "KeyD") showProject(booth.index + 1);
    else if (e.code === "Enter" || e.code === "NumpadEnter") openPanel(PROJECTS[booth.index].id);
    else if (["ArrowDown", "KeyS", "ArrowUp", "KeyW", "Escape"].includes(e.code)) exitBooth();
    else return;
    e.preventDefault();
    return;
  }
  if (KEYMAP[e.code]) {
    keys[KEYMAP[e.code]] = true;
    e.preventDefault();
  } else if (e.code === "KeyR") resetCar();
  else if (e.code === "KeyH" && !e.repeat) audio.play("horn", { volume: 0.8, jitter: 0 });
  else if ((e.code === "Enter" || e.code === "NumpadEnter") && activePad) {
    // the dialog this opens focuses its close button; without this the same Enter would press it
    e.preventDefault();
    activePad.action();
  }
});
window.addEventListener("keyup", (e) => {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
});
window.addEventListener("blur", releaseKeys);

document.querySelectorAll("[data-key]").forEach((btn) => {
  const k = btn.dataset.key;
  const on = (e) => {
    e.preventDefault();
    keys[k] = true;
    btn.classList.add("is-down");
  };
  const off = () => {
    keys[k] = false;
    btn.classList.remove("is-down");
  };
  btn.addEventListener("pointerdown", on);
  btn.addEventListener("pointerup", off);
  btn.addEventListener("pointercancel", off);
  btn.addEventListener("pointerleave", off);
});

// drag to orbit, wheel to zoom; a short click in the booth presses what is under the pointer
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;
function pick(e) {
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.intersectObjects(booth.clickables, false)[0]?.object;
}
canvas.addEventListener("pointerdown", (e) => {
  drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!booth.on) {
      orbit.yaw -= dx * 0.005;
      orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + dy * 0.004, 0.35, 1.1);
      orbit.idle = 0;
    }
  } else if (booth.on) {
    canvas.style.cursor = pick(e) ? "pointer" : "";
  }
});
canvas.addEventListener("pointerup", (e) => {
  if (drag && drag.moved < 8 && booth.on) pick(e)?.userData.action?.();
  drag = null;
});
canvas.addEventListener(
  "wheel",
  (e) => {
    if (booth.on) return;
    orbit.dist = THREE.MathUtils.clamp(orbit.dist * (1 + e.deltaY * 0.001), 15, 30);
    e.preventDefault();
  },
  { passive: false },
);

// ---------- HUD: prompt, panel, booth, menu
const prompt = document.querySelector("#prompt");
const promptLabel = prompt.querySelector("[data-label]");
const promptVerb = prompt.querySelector("[data-verb]");
prompt.addEventListener("click", () => activePad?.action());
document.querySelector("#menu-open").addEventListener("click", () => {
  releaseKeys();
  progress.openMenu();
});

function openPanel(id) {
  const p = PANELS[id];
  releaseKeys();
  if (id === "about" || id === "education") progress.mark("reader", id);
  panel.querySelector("[data-kicker]").textContent = p.kicker;
  panel.querySelector("[data-title]").textContent = p.title;
  panel.querySelector("[data-body]").replaceChildren(...p.body.map((t) => Object.assign(document.createElement("p"), { textContent: t })));
  const facts = panel.querySelector("[data-facts]");
  facts.replaceChildren(
    ...p.facts.flatMap(([k, v]) => [Object.assign(document.createElement("dt"), { textContent: k }), Object.assign(document.createElement("dd"), { textContent: v })]),
  );
  facts.hidden = p.facts.length === 0;
  const imgs = panel.querySelector("[data-images]");
  imgs.replaceChildren(...p.images.map((src) => Object.assign(document.createElement("img"), { src, alt: `${p.title} screen`, loading: "lazy" })));
  imgs.dataset.count = p.images.length;
  imgs.hidden = p.images.length === 0;
  const links = panel.querySelector("[data-links]");
  links.replaceChildren(...p.links.map(([label, href]) => Object.assign(document.createElement("a"), { textContent: label, href, target: "_blank", rel: "noopener" })));
  links.hidden = p.links.length === 0;
  panel.showModal();
  audio.play("open", { volume: 0.6 });
}
panel.addEventListener("click", (e) => {
  if (e.target === panel || e.target.closest("[data-close]")) panel.close();
});

function enterBooth() {
  releaseKeys();
  booth.on = true;
  document.body.classList.add("is-browsing");
  showProject(booth.index);
}
function exitBooth() {
  booth.on = false;
  canvas.style.cursor = "";
  document.body.classList.remove("is-browsing");
}
document.querySelectorAll("[data-booth]").forEach((b) =>
  b.addEventListener("click", () => {
    const a = b.dataset.booth;
    if (a === "prev") showProject(booth.index - 1);
    else if (a === "next") showProject(booth.index + 1);
    else if (a === "open") openPanel(PROJECTS[booth.index].id);
    else exitBooth();
  }),
);
showProject(0);

// World tab: time of day and weather
document.querySelectorAll("[data-choice]").forEach((group) =>
  group.addEventListener("click", (e) => {
    const b = e.target.closest("[data-value]");
    if (!b) return;
    group.querySelectorAll("[data-value]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    weather.set({ [group.dataset.choice]: b.dataset.value });
  }),
);

// sound and music switches: the menu's World tab and the speaker in the top bar
const soundBtn = document.querySelector("#sound-toggle");
function showAudioPrefs() {
  soundBtn.setAttribute("aria-pressed", String(audio.prefs.sound));
  soundBtn.setAttribute("aria-label", audio.prefs.sound ? "Sound on" : "Sound off");
  for (const group of document.querySelectorAll("[data-audio]")) {
    const on = audio.prefs[group.dataset.audio];
    group.querySelectorAll("[data-value]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.value === "on") === on)));
  }
}
soundBtn.addEventListener("click", () => {
  audio.setSound(!audio.prefs.sound);
  showAudioPrefs();
  canvas.focus();
});
document.querySelectorAll("[data-audio]").forEach((group) =>
  group.addEventListener("click", (e) => {
    const b = e.target.closest("[data-value]");
    if (!b) return;
    const on = b.dataset.value === "on";
    if (group.dataset.audio === "sound") audio.setSound(on);
    else audio.setMusic(on);
    showAudioPrefs();
  }),
);
showAudioPrefs();
// a click for buttons in dialogs, and a soft close when a dialog shuts
document.addEventListener("click", (e) => {
  if (e.target.closest("dialog button, [data-tab], [data-booth], .marker")) audio.play("click", { volume: 0.5 });
});
for (const d of document.querySelectorAll("dialog")) d.addEventListener("close", () => audio.play("close", { volume: 0.5 }));

const intro = document.querySelector("#intro");
document.querySelector("#start").addEventListener("click", () => {
  started = true;
  audio.start();
  intro.classList.add("is-hidden");
  document.body.classList.add("is-driving");
  canvas.focus();
});

// ---------- car control
let steer = 0;
const MAX_STEER = 0.55;
const ENGINE = 1150;
const TOP_SPEED = 15; // m/s, about 54 km/h
const REVERSE_SPEED = 6; // m/s, a slow reverse gear
let flippedFor = 0;
let beachedFor = 0;
const up = new CANNON.Vec3();
const fwd = new CANNON.Vec3();

function resetCar() {
  const e = new CANNON.Vec3();
  chassisBody.quaternion.toEuler(e);
  chassisBody.position.set(chassisBody.position.x, 1.6, chassisBody.position.z);
  chassisBody.quaternion.setFromEuler(0, e.y, 0);
  chassisBody.velocity.setZero();
  chassisBody.angularVelocity.setZero();
}

function driveStep(dt) {
  const speed = chassisBody.velocity.length();
  chassisBody.quaternion.vmult(fwd.set(0, 0, -1), fwd);
  const along = fwd.dot(chassisBody.velocity);
  const driving = started && !booth.on && !dialogOpen() && race.state !== "countdown";

  let force = 0;
  if (driving && keys.up) force = along < TOP_SPEED ? ENGINE * Math.min(1, (TOP_SPEED - along) / 4) : 0;
  // reverse is slow, like a real gearbox: it fades out toward REVERSE_SPEED
  if (driving && keys.down) force = along > 1 ? 0 : -ENGINE * 0.65 * THREE.MathUtils.clamp((REVERSE_SPEED + along) / 2, 0, 1);
  const braking = !driving || keys.brake || (keys.down && along > 1);
  vehicle.applyEngineForce(0, 0);
  vehicle.applyEngineForce(0, 1);
  vehicle.applyEngineForce(force, 2);
  vehicle.applyEngineForce(force, 3);
  // braking about 1g; rolling with no pedal slows the car gently
  const brake = braking ? 10 : !keys.up && !keys.down ? 2.4 : 0;
  for (let i = 0; i < 4; i++) vehicle.setBrake(brake, i);

  const target = driving ? (keys.left ? 1 : 0) - (keys.right ? 1 : 0) : 0;
  const limit = MAX_STEER * THREE.MathUtils.clamp(1.12 - speed / 26, 0.42, 1);
  steer = THREE.MathUtils.damp(steer, target * limit, 10, dt);
  vehicle.setSteeringValue(steer, 0);
  vehicle.setSteeringValue(steer, 1);

  chassisBody.quaternion.vmult(up.set(0, 1, 0), up);
  if (up.y < -0.3) progress.mark("turtle");
  flippedFor = up.y < 0.3 && speed < 2 ? flippedFor + dt : 0;
  // high-centred: resting on something (a barrier, a rock) with every wheel in the air
  const wheelsDown = vehicle.wheelInfos.some((w) => w.raycastResult.hasHit);
  beachedFor = !wheelsDown && speed < 1 && up.y > 0.5 ? beachedFor + dt : 0;
  if (beachedFor > 2.5) {
    // lifting it in place would only drop it back on whatever it is stuck on
    beachedFor = 0;
    chassisBody.position.set(lastSafe.x, 1.2, lastSafe.z);
    chassisBody.quaternion.setFromEuler(0, lastSafe.yaw, 0);
    chassisBody.velocity.setZero();
    chassisBody.angularVelocity.setZero();
  } else if (flippedFor > 1.2 || chassisBody.position.y < -5) resetCar();
  if (started) progress.addValue("roadtrip", speed * dt);

  // driving into the lake: splash, sink for a moment, come back on the last dry spot
  const p = chassisBody.position;
  if (sinking > 0) {
    sinking -= dt;
    chassisBody.velocity.scale(Math.exp(-dt * 6), chassisBody.velocity);
    if (sinking <= 0) {
      sinking = 0; // exactly zero, or the dry-spot tracking below stays switched off
      chassisBody.position.set(lastSafe.x, 1.4, lastSafe.z);
      chassisBody.quaternion.setFromEuler(0, lastSafe.yaw, 0);
      chassisBody.velocity.setZero();
      chassisBody.angularVelocity.setZero();
    }
  } else if (p.y < 1.2 && inOcean(p.x, p.z)) {
    sinking = 0.9;
    effects.splash(p, 1.4);
    audio.play("splash-big", { volume: 1 });
  } else if (p.y < 1.2 && inShallow(p.x, p.z)) {
    // shallow water: drag, and spray from the wheels while moving
    chassisBody.velocity.scale(Math.exp(-dt * 0.9), chassisBody.velocity);
    progress.mark("splash");
    sprayTimer -= dt;
    if (speed > 2.5 && sprayTimer <= 0) {
      sprayTimer = 0.12;
      effects.splash(p, Math.min(0.6, speed / 25));
      audio.play("splash", { volume: Math.min(0.9, 0.25 + speed / 20), jitter: 0.12 });
    }
  }
}
let sinking = 0;
const lastSafe = { x: 0, z: 2, yaw: 0 };

// ---------- pads
let activePad = null;
function updatePads() {
  const p = chassisBody.position;
  let found = null;
  if (!booth.on && race.state === "idle") for (const pd of pads) if (Math.abs(p.x - pd.x) < pd.w / 2 + 1 && Math.abs(p.z - pd.z) < pd.d / 2 + 1) found = pd;
  if (found !== activePad) {
    activePad?.base.material.emissive.setHex(0x000000);
    activePad = found;
    if (activePad) {
      activePad.base.material.emissive.copy(activePad.color).multiplyScalar(0.35);
      promptLabel.textContent = activePad.label;
      promptVerb.textContent = activePad.verb;
    }
    prompt.classList.toggle("is-visible", !!activePad);
  }
}

// floating markers: project each pad's marker point to the screen; near ones show, the active
// one opens into a label with the Enter symbol
const markerPoint = new THREE.Vector3();
function updateMarkers() {
  const hideAll = !started || booth.on || dialogOpen() || race.state !== "idle";
  for (const pd of pads) {
    const m = pd.marker;
    markerPoint.set(pd.x, 2.6, pd.z);
    const dist = markerPoint.distanceTo(camera.position);
    markerPoint.project(camera);
    const visible = !hideAll && markerPoint.z < 1 && dist < 55 && Math.abs(markerPoint.x) < 1.1 && Math.abs(markerPoint.y) < 1.1;
    m.hidden = !visible;
    if (!visible) continue;
    const x = (markerPoint.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-markerPoint.y * 0.5 + 0.5) * window.innerHeight;
    m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-100%, -50%) translateX(26px)`;
    m.classList.toggle("is-active", pd === activePad);
  }
}

// ---------- areas and knocked-over things
let checkTimer = 0;
const tilt = new CANNON.Vec3();
function updateAchievements(dt) {
  checkTimer += dt;
  if (checkTimer < 0.25 || !started) return;
  checkTimer = 0;
  const { x, z } = chassisBody.position;
  for (const a of AREAS) {
    const inside = x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1;
    if (inside) progress.mark("traveler", a.id);
    if (a.id === "start" && !inside) progress.mark("adventure");
  }
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.island) progress.mark("island");
  // remember the last dry, upright spot for respawning after a swim
  if (sinking <= 0 && up.y > 0.85 && vehicle.wheelInfos.every((w) => w.raycastResult.hasHit) && coastDist(x, z) > 3 && !inShallow(x, z) && Math.hypot(x - LAKE.x, z - LAKE.z) > lakeRadius(Math.atan2(z - LAKE.z, x - LAKE.x)) + 2.5) {
    const e = new CANNON.Vec3();
    chassisBody.quaternion.toEuler(e);
    Object.assign(lastSafe, { x, z, yaw: e.y });
  }
  for (const t of tracked) {
    t.body.quaternion.vmult(tilt.set(0, 1, 0), tilt);
    if (tilt.y < 0.55 || t.body.position.distanceTo(t.home) > 1.3) progress.mark(t.group, t.key);
  }
}

// ---------- race HUD and lap logic (times in milliseconds)
const raceHud = document.querySelector("#race");
const raceTime = raceHud.querySelector("[data-time]");
const raceBest = raceHud.querySelector("[data-best]");
const raceNote = raceHud.querySelector("[data-note]");
const showBest = () => (raceBest.textContent = progress.bestLap() ? formatLap(progress.bestLap()) : "–");
showBest();
function note(text, seconds = 2.5) {
  raceNote.textContent = text;
  race.noteUntil = performance.now() + seconds * 1000;
}

// a race starts from the start pad with Enter: the car is placed on the grid, a 3-2-1
// countdown runs with the car held, then the clock runs until you cancel (Esc) or leave
function startRace() {
  releaseKeys();
  const V = chassisBody.position.constructor;
  // on the grid a few metres before the line, facing along the track
  const g = trackAt(-7);
  chassisBody.position.set(g.x, 0.9, g.z);
  chassisBody.quaternion.setFromAxisAngle(new V(0, 1, 0), Math.atan2(-g.tx, -g.tz));
  chassisBody.velocity.setZero();
  chassisBody.angularVelocity.setZero();
  race.state = "countdown";
  race.count = 3.2;
  race.seen.clear();
  raceTime.textContent = formatLap(0);
}
function finishRace(ms, best) {
  race.state = "idle";
  audio.play("win", { jitter: 0 });
  raceTime.textContent = formatLap(ms);
  note(best ? `New best ${formatLap(ms)}` : `Finished ${formatLap(ms)}`, 6);
  raceHud.classList.add("is-flash");
  setTimeout(() => raceHud.classList.remove("is-flash"), 900);
  releaseKeys();
  // the car goes up on the top step, facing the camera
  const top = podium.steps.find((s) => s.n === 1);
  const V = chassisBody.position.constructor;
  chassisBody.position.set(top.x, top.h + 1.1, podium.z + 0.3);
  chassisBody.quaternion.setFromAxisAngle(new V(0, 1, 0), Math.PI * 0.85);
  chassisBody.velocity.setZero();
  chassisBody.angularVelocity.setZero();
  chassisBody.wakeUp();
  drawPlaque(ms);
  callOut(best ? "NEW RECORD!" : "FINISH!", `Congratulations! ${formatLap(ms)}`);
  for (let i = 0; i < 4; i++) setTimeout(() => effects.confetti(new THREE.Vector3(podium.x + (i - 1.5) * 2.5, 7, podium.z)), i * 260);
  shake = Math.max(shake, 0.3);
  // ask for initials once the moment has landed
  setTimeout(() => {
    progress.recordLap(ms).then((rank) => {
      showBest();
      drawLeaderboard();
      if (rank) note(`#${rank} on the leaderboard`, 4);
    });
  }, 2600);
}
function stopRace(text = "Race cancelled") {
  race.state = "idle";
  note(text, 2);
}

function updateRace(dt) {
  const now = performance.now();
  if (dialogOpen()) {
    // the clock stops while a dialog (like the record name entry) is open
    return; // the clock stands still while a dialog is open
  }
  const p = chassisBody.position;
  const proj = race.state === "idle" ? null : trackProject(p.x, p.z);
  const nearTrack = proj && proj.dist < TRACK.half + 4;
  // crossing the line: s wraps from the end of the lap back to its start, on the asphalt
  const L = TRACK.length;
  const onLine = !!proj && proj.dist < TRACK.half + 1 && race.lastS > L - 25 && proj.s < 25;
  if (proj) race.lastS = proj.s;

  if (race.state === "countdown") {
    const before = Math.ceil(race.count);
    race.count -= dt;
    const n = Math.ceil(race.count);
    if (n !== before || !raceNote.textContent) {
      note(n > 0 ? String(n) : "GO!", n > 0 ? 1 : 1.2);
      if (n !== before) audio.play(n > 0 ? "beep" : "go", { jitter: 0 });
    }
    raceHud.dataset.lights = String(Math.max(0, 3 - Math.max(0, n)));
    if (race.count <= 0) {
      race.state = "running";
      race.elapsed = 0; // lap time counts game time, so it pauses with the game
      race.wasOnLine = onLine;
    }
  } else if (race.state === "running") {
    if (onLine && race.seen.size === race.checkpoints.length) {
      const ms = race.elapsed;
      const prevBest = progress.bestLap();
      progress.mark("lap");
      if (ms < 65000) progress.mark("fast"); // the lap is 810 m: 54 s at top speed all the way
      finishRace(ms, !prevBest || ms < prevBest);
      return;
    }
    race.checkpoints.forEach((cs, i) => {
      if (nearTrack && Math.abs(proj.s - cs) < 12) race.seen.add(i);
    });
    race.outside = nearTrack ? 0 : race.outside + dt;
    if (race.outside > 2.5) stopRace("You left the track");
    race.elapsed += dt * 1000;
    raceTime.textContent = formatLap(race.elapsed);
  }
  if (raceNote.textContent && now > race.noteUntil) raceNote.textContent = "";
  const active = race.state !== "idle";
  raceHud.classList.toggle("is-running", race.state === "running");
  raceHud.classList.toggle("is-racing", active);
  raceHud.classList.toggle("is-visible", active || !!raceNote.textContent);
  for (const [i, lamp] of gateLights.entries()) {
    const lit = race.state === "running" ? 0x46d17a : race.state === "countdown" && i < Number(raceHud.dataset.lights || 0) ? 0xffb020 : 0xe5484d;
    lamp.material.emissive.setHex(lit);
  }
}

// ---------- loop
const timer = new THREE.Timer();
timer.connect(document);
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
const goalTarget = new THREE.Vector3();
const goalPos = new THREE.Vector3();
let first = true;
let camZoom = 1;

function boothView(target, pos) {
  const aspect = camera.aspect;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // frame the screen and the thumbnail column on wide screens, just the screen on narrow ones
  const wide = aspect > 0.85;
  const cx = BOOTH.x + (wide ? 2.4 : 0);
  const halfWidth = wide ? 11 : 5.6;
  const dist = Math.max(15, halfWidth / (tanHalf * aspect), 5.2 / tanHalf);
  target.set(cx, 4.4, BOOTH.z);
  pos.set(cx, 5.4, BOOTH.z + dist);
}

// one step of the game (physics, logic, animation), without the camera or drawing;
// `stepPhysics` advances cannon. Split out so tests can run the world without frames.
function simulate(dt, stepPhysics) {
  driveStep(dt);
  stepPhysics();

  carVisual.position.copy(chassisBody.position);
  carVisual.quaternion.copy(chassisBody.quaternion);
  vehicle.wheelInfos.forEach((w, i) => {
    vehicle.updateWheelTransform(i);
    wheelMeshes[i].position.copy(w.worldTransform.position);
    wheelMeshes[i].quaternion.copy(w.worldTransform.quaternion);
  });
  updateModelWheels();
  // wheels flatten the grass they roll over
  // (isInContact reads false between physics steps, so use the chassis height instead)
  if (chassisBody.velocity.length() > 1 && chassisBody.position.y < 1.2) {
    vehicle.wheelInfos.forEach((w, i) => {
      vehicle.updateWheelTransform(i);
      stampTrample(w.worldTransform.position.x, w.worldTransform.position.z, 0.42); // a tyre-wide track
    });
  }
  fadeTrample(dt);
  flushTrample(dt);
  for (const { mesh, body } of synced) {
    mesh.position.copy(body.position);
    mesh.quaternion.copy(body.quaternion);
  }
  updatePads();
  updateCareer(dt, camera);
  updateAchievements(dt);
  if (started) updateRace(dt);
  grassTime.value += dt;
  grass.uniforms.uCenter.value.set(camTarget.x, camTarget.z);
  // on a slow GPU, thin the carpet (blades are in random order, so fewer stays even)
  if (started && grass.check !== "done") {
    grass.check ||= { t: 0, frames: 0 };
    grass.check.t += dt;
    grass.check.frames++;
    if (grass.check.t > 4) {
      const fps = grass.check.frames / grass.check.t;
      if (fps < 40) grass.mesh.geometry.setDrawRange(0, Math.floor((fps < 28 ? 0.45 : 0.65) * grass.mesh.geometry.attributes.position.count / 3) * 3);
      grass.check = "done";
    }
  }
  waterTime.material.uniforms.uTime.value += dt;
  const ws = weather.update(dt, camTarget);
  {
    // engine, skid and ambience follow the car and the weather
    const v = chassisBody.velocity;
    chassisBody.quaternion.vmult(fwd.set(0, 0, -1), fwd);
    const along = fwd.x * v.x + fwd.z * v.z;
    const side = Math.hypot(v.x - fwd.x * along, v.z - fwd.z * along);
    audio.update({
      speed: Math.hypot(v.x, v.z),
      throttle: started && (keys.up || keys.down) ? 1 : 0,
      slip: side,
      braking: started && (keys.brake || (keys.down && along > 1)),
      onGround: vehicle.wheelInfos.some((w) => w.raycastResult.hasHit),
      rain: ws.rain,
      night: ws.night,
      driving: started,
    });
  }
  lampMat.emissiveIntensity = 0.5 + ws.night * 1.6;
  glowMat.opacity = ws.night * 0.85;
  headlights.position.copy(chassisBody.position);
  headlights.quaternion.copy(chassisBody.quaternion);
  headlights.userData.beam.intensity = ws.night * 90;
  groundMesh.material.color.setScalar(1 - ws.rain * 0.22 - ws.night * 0.05);
  effects.update(dt);
  updateCrates(dt);
  updateBowling(dt);
  const now = performance.now() / 1000;
  for (const flag of flags) {
    const pos = flag.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + 1; // 0 at the pole, 2 at the free end
      pos.setZ(i, Math.sin(u * 2.6 - now * 5) * 0.12 * u);
    }
    pos.needsUpdate = true;
  }
  props.update(dt, now, ws.night);
  updateFountain(now);
  for (const t of totems) {
    const active = activePad && activePad.label === t.label;
    t.holder.rotation.y += dt * (active ? 3 : 0.5);
    t.holder.position.y = t.baseY + (active ? Math.abs(Math.sin(now * 6)) * 0.6 : Math.sin(now * 1.5 + t.baseY) * 0.08);
  }

  // booth: flip the screen when the project changes, bob the arrows
  if (booth.flip > 0) {
    booth.flip = Math.max(0, booth.flip - dt * 4);
    if (booth.flip < 0.5 && booth.pending) {
      booth.screen.material.map = booth.pending;
      booth.pending = null;
    }
    booth.screen.scale.y = Math.max(0.02, Math.abs(booth.flip - 0.5) * 2);
  }
  const bob = Math.sin(performance.now() / 300) * 0.12;
  booth.prevArrow.position.x = booth.prevArrow.userData.baseX - bob;
  booth.nextArrow.position.x = booth.nextArrow.userData.baseX + bob;
}

let frameNo = 0;
let lastFrameTime = 0;
function frame(time) {
  timer.update();
  const rawDt = timer.getDelta();
  const dt = Math.min(rawDt, 1 / 20);
  // the frame's own timestamp is aligned to the display refresh, unlike the timer's
  if (lastFrameTime) adaptResolution((time - lastFrameTime) / 1000);
  lastFrameTime = time;
  if (++frameNo % 2 === 0) renderer.shadowMap.needsUpdate = true;
  simulate(dt, () => world.fixedStep(1 / 60, 3));

  // camera: orbit around the car, or fly to the booth
  if (booth.on) boothView(goalTarget, goalPos);
  else {
    const v = chassisBody.velocity;
    const yaw = orbit.yaw;
    // pull back as the car speeds up (Bruno: zoom ratio -0.4 across his speed range)
    const pull = 1 + 0.28 * THREE.MathUtils.smoothstep(Math.hypot(v.x, v.z), 3, 15);
    camZoom += (pull - camZoom) * Math.min(1, dt * 2);
    goalTarget.set(chassisBody.position.x + THREE.MathUtils.clamp(v.x * 0.15, -2.5, 2.5), 0.8, chassisBody.position.z + THREE.MathUtils.clamp(v.z * 0.15, -2.5, 2.5));
    const d = orbit.dist * camZoom;
    goalPos.set(Math.sin(yaw) * Math.cos(orbit.pitch) * d, Math.sin(orbit.pitch) * d, Math.cos(yaw) * Math.cos(orbit.pitch) * d).add(goalTarget);
  }
  if (first) {
    camTarget.copy(goalTarget);
    camPos.copy(goalPos);
    first = false;
  }
  const k = 1 - Math.exp(-dt * (booth.on ? 3.2 : 6));
  camTarget.lerp(goalTarget, k);
  camPos.lerp(goalPos, k);
  camera.position.copy(camPos);
  if (shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.9;
    camera.position.y += (Math.random() - 0.5) * shake * 0.9;
    shake *= Math.exp(-dt * 5);
  }
  camera.lookAt(camTarget);
  sun.position.copy(camTarget).add(SUN_OFFSET);
  sun.target.position.copy(camTarget);

  // shading inputs: the sun as the materials receive it, the screen size, and fog that
  // starts and ends relative to the ground the camera can see (Bruno's fog ratios)
  STYLE.uSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  renderer.getDrawingBufferSize(STYLE.uRes.value);
  {
    const camDist = camPos.distanceTo(camTarget);
    const nearD = camDist * 0.77;
    const farD = camDist * 1.52;
    const ws = weather.state;
    scene.fog.near = nearD + (ws.fogNear ?? 0.315) * (farD - nearD);
    scene.fog.far = nearD + (ws.fogFar ?? 1.25) * (farD - nearD);
  }
  updateMarkers();
  camera.updateMatrixWorld();
  updateSeeThrough();
  renderer.render(scene, camera);
}
// give every material in the world Bruno's shading and fog
scene.traverse((o) => {
  if (o.material) for (const m of [].concat(o.material)) stylize(m);
});
renderer.setAnimationLoop(frame);
// the world is built: once two frames are on screen, lift the loading screen and bring in
// the intro card
loading(1, "Ready");
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    loader.classList.add("is-done");
    document.querySelector("#intro").classList.add("is-arriving");
  }),
);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 0.8 ? 40 : 25; // a phone held upright needs a wider lens
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});
window.dispatchEvent(new Event("resize"));

// handle for testing from the console
window.__world = { nature, trampleData, chassisBody, vehicle, keys, race, booth, progress, orbit, camera, renderer, scene, world, get modelWheels() { return modelWheels; }, weather, get carVisual() { return carVisual; }, openPanel, resetCar, enterBooth, exitBooth, showProject, pads, get activePad() { return activePad; }, finishRace, startRace, podium, stampTrample, TRACK,
  // test hooks: jump the camera to the car on the next frame; advance the world n fixed
  // steps of 1/60 s with no drawing
  get lastSafe() {
    return lastSafe;
  },
  snapCamera() {
    first = true;
  },
  tick(n = 1) {
    for (let i = 0; i < n; i++) simulate(1 / 60, () => world.step(1 / 60));
  },
  trackAt, trackProject, coastDist, inShallow, channelDist, isClear, blocked, bowling, LAKE, PONDS, CAREER, career, effects, THREE, audio, RES };
if (/[?&]bench\b/.test(location.search)) import("./bench.js").then((m) => m.run(window.__world));
