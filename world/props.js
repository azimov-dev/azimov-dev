import * as THREE from "three";
import * as CANNON from "cannon-es";

// Small cartoon props that fill the island the way bruno-simon.com does: waving tube men,
// a campsite, picnic tables, fences, hay bales, barrels, mushrooms, blossom trees, beach
// umbrellas and signposts. Everything is built from simple shapes; a few things can be
// knocked over. `update(dt, t, night)` animates the tube men and the campfire.

const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export function createProps({ scene, world, sync, seeThrough, toonRamp }) {
  const animated = [];
  const fires = [];

  const add = (obj, x, z, rotY = 0) => {
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    obj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    scene.add(obj);
    return obj;
  };
  const solid = (shape, x, y, z, rotY = 0) => {
    const body = new CANNON.Body({ mass: 0, shape });
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(0, rotY, 0);
    world.addBody(body);
    body.updateAABB();
    return body;
  };
  const mesh = (geo, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    return o;
  };

  // ---------- inflatable tube man: a stack of bending segments with two flailing arms
  function tubeMan(x, z, color = 0xb04dff) {
    const g = new THREE.Group();
    const m = mat(color);
    const base = mesh(new THREE.CylinderGeometry(0.9, 1, 0.8, 20), mat(0x3a3346), 0, 0.4, 0);
    g.add(base);
    const segs = [];
    let parent = g;
    let y = 0.8;
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      pivot.position.y = y;
      parent.add(pivot);
      const seg = mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.9, 16), m, 0, 0.45, 0);
      pivot.add(seg);
      segs.push(pivot);
      parent = pivot;
      y = 0.9;
    }
    // head cap and face on the last segment
    const head = mesh(new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0.9, 0);
    parent.add(head);
    const eyeM = mat(0x1d1524);
    for (const ex of [-0.17, 0.17]) {
      const eye = mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeM, ex, 0.62, 0.46);
      eye.scale.z = 0.4;
      parent.add(eye);
    }
    const mouth = mesh(new THREE.SphereGeometry(0.12, 10, 8), mat(0xd62850), 0, 0.36, 0.47);
    mouth.scale.set(1, 1.3, 0.4);
    parent.add(mouth);
    // arms from the fourth segment
    const arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.45, 0.6, 0);
      segs[3].add(shoulder);
      const arm = mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.8, 10), m, side * 0.9, 0, 0);
      arm.rotation.z = (side * Math.PI) / 2;
      shoulder.add(arm);
      arms.push({ shoulder, side });
    }
    add(g, x, z, Math.random() * Math.PI * 2);
    solid(new CANNON.Cylinder(1, 1, 2.2, 12), x, 1.1, z);
    const phase = Math.random() * 10;
    animated.push((t) => {
      segs.forEach((s, i) => {
        s.rotation.z = Math.sin(t * 2.6 + phase - i * 0.7) * (0.12 + i * 0.03);
        s.rotation.x = Math.sin(t * 1.9 + phase - i * 0.5) * 0.08;
      });
      for (const a of arms) a.shoulder.rotation.z = a.side * (0.3 + Math.sin(t * 4.2 + phase + a.side) * 0.7);
    });
  }

  // ---------- campsite: a tent, a crackling fire ringed with stones, log seats, a lantern
  function campfire(x, z) {
    const g = new THREE.Group();
    const stone = mat(0x9a9088);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const s = mesh(new THREE.DodecahedronGeometry(0.28, 1), stone, Math.cos(a) * 0.9, 0.15, Math.sin(a) * 0.9);
      s.scale.y = 0.7;
      g.add(s);
    }
    const wood = mat(0x7a4a2a);
    for (let i = 0; i < 4; i++) {
      const log = mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.2, 8), wood, 0, 0.3, 0);
      log.rotation.set(0.9, (i * Math.PI) / 2, 0);
      g.add(log);
    }
    const flames = [];
    const flameM = [mat(0xffb020, { emissive: 0xff8a00, emissiveIntensity: 1.2 }), mat(0xff5a1f, { emissive: 0xff3a00, emissiveIntensity: 1 }), mat(0xfff1a8, { emissive: 0xffe070, emissiveIntensity: 1.4 })];
    for (let i = 0; i < 3; i++) {
      const f = mesh(new THREE.ConeGeometry(0.32 - i * 0.07, 1 - i * 0.2, 10), flameM[i], (i - 1) * 0.08, 0.7, 0);
      f.castShadow = false;
      g.add(f);
      flames.push(f);
    }
    add(g, x, z);
    for (const f of flames) f.castShadow = false;
    const light = new THREE.PointLight(0xff9a3a, 0, 12, 1.6);
    light.position.set(x, 1.4, z);
    scene.add(light);
    solid(new CANNON.Cylinder(1.1, 1.1, 0.5, 10), x, 0.25, z);
    fires.push({ flames, light });
    // log seats around it
    for (const a of [0.4, 2.2, 4.1]) {
      const seat = new THREE.Group();
      seat.add(mesh(new THREE.CylinderGeometry(0.35, 0.35, 2, 12).rotateZ(Math.PI / 2), wood, 0, 0.35, 0));
      const sx = x + Math.cos(a) * 2.6;
      const sz = z + Math.sin(a) * 2.6;
      add(seat, sx, sz, -a + Math.PI / 2);
      solid(new CANNON.Box(new CANNON.Vec3(1, 0.35, 0.35)), sx, 0.35, sz, -a + Math.PI / 2);
    }
  }
  function tent(x, z, rotY = 0, color = 0xf26b3a) {
    const g = new THREE.Group();
    const shape = new THREE.Shape([new THREE.Vector2(-1.8, 0), new THREE.Vector2(1.8, 0), new THREE.Vector2(0, 2.4)]);
    const body = mesh(new THREE.ExtrudeGeometry(shape, { depth: 3.6, bevelEnabled: false }), mat(color), 0, 0, -1.8);
    g.add(body);
    const door = mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.6, 0), new THREE.Vector2(0.6, 0), new THREE.Vector2(0, 1.3)]), { depth: 0.05, bevelEnabled: false }), mat(0x3a2236), 0, 0.02, 1.81);
    g.add(door);
    for (const pz of [-1.9, 1.9]) g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6), mat(0x5a3a22), 0, 1.4, pz));
    add(g, x, z, rotY);
    solid(new CANNON.Box(new CANNON.Vec3(1.75, 1.1, 1.85)), x, 1.1, z, rotY);
  }
  function lantern(x, z) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), mat(0x3a2a22), 0, 1.1, 0));
    g.add(mesh(new THREE.BoxGeometry(0.4, 0.5, 0.4), mat(0xffe2a0, { emissive: 0xffc060, emissiveIntensity: 0.8 }), 0, 2.3, 0));
    g.add(mesh(new THREE.ConeGeometry(0.34, 0.25, 4), mat(0x3a2a22), 0, 2.67, 0));
    add(g, x, z, Math.PI / 4);
    solid(new CANNON.Cylinder(0.15, 0.15, 2.4, 6), x, 1.2, z);
  }

  // ---------- picnic table with a striped umbrella
  function picnic(x, z, rotY = 0, stripe = 0xe5484d) {
    const g = new THREE.Group();
    const wood = mat(0xb07845);
    g.add(mesh(new THREE.BoxGeometry(2.6, 0.12, 1.1), wood, 0, 0.85, 0));
    for (const sz of [-0.95, 0.95]) g.add(mesh(new THREE.BoxGeometry(2.6, 0.1, 0.35), wood, 0, 0.48, sz));
    for (const lx of [-1, 1]) for (const lz of [-0.6, 0.6]) {
      const leg = mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), wood, lx, 0.45, lz);
      leg.rotation.x = lz > 0 ? -0.35 : 0.35;
      g.add(leg);
    }
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), mat(0xeeeeee), 0, 1.6, 0));
    // one solid colour per panel: non-indexed, so each triangle owns its vertices
    const um = new THREE.ConeGeometry(1.7, 0.6, 12, 1, true).toNonIndexed();
    const pos = um.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const a = new THREE.Color(stripe);
    const b = new THREE.Color(0xfbf5ea);
    for (let t = 0; t < pos.count; t += 3) {
      let sx = 0;
      let sz = 0;
      for (let k = 0; k < 3; k++) {
        sx += pos.getX(t + k);
        sz += pos.getZ(t + k);
      }
      const ang = Math.atan2(sz, sx);
      const c = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12) % 2 ? a : b;
      for (let k = 0; k < 3; k++) cols.set([c.r, c.g, c.b], (t + k) * 3);
    }
    um.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const umbrella = mesh(um, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, flatShading: true }), 0, 2.9, 0);
    g.add(umbrella);
    add(g, x, z, rotY);
    solid(new CANNON.Box(new CANNON.Vec3(1.3, 0.5, 1.15)), x, 0.5, z, rotY);
  }

  // ---------- wooden fence run from (x0,z0) to (x1,z1)
  function fence(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const rot = -Math.atan2(z1 - z0, x1 - x0);
    const g = new THREE.Group();
    const wood = mat(0xc08a55);
    const n = Math.max(2, Math.round(len / 0.6));
    for (let i = 0; i <= n; i++) {
      const p = mesh(new THREE.BoxGeometry(0.14, 1.1, 0.1), wood, -len / 2 + (i / n) * len, 0.55, 0);
      g.add(p);
    }
    for (const y of [0.35, 0.8]) g.add(mesh(new THREE.BoxGeometry(len, 0.12, 0.06), wood, 0, y, -0.07));
    add(g, (x0 + x1) / 2, (z0 + z1) / 2, rot);
    solid(new CANNON.Box(new CANNON.Vec3(len / 2, 0.55, 0.1)), (x0 + x1) / 2, 0.55, (z0 + z1) / 2, rot);
  }

  // ---------- hay bales (static) and barrels (knock them over)
  function hay(x, z, rotY = 0) {
    const g = new THREE.Group();
    const bale = mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.3, 20), mat(0xe8c35a), 0, 0.8, 0);
    bale.rotation.z = Math.PI / 2;
    g.add(bale);
    for (const bx of [-0.3, 0.3]) {
      const band = mesh(new THREE.TorusGeometry(0.81, 0.04, 6, 24), mat(0xb5873a), bx, 0.8, 0);
      band.rotation.y = Math.PI / 2;
      g.add(band);
    }
    add(g, x, z, rotY);
    solid(new CANNON.Box(new CANNON.Vec3(0.65, 0.8, 0.8)), x, 0.8, z, rotY);
  }
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.05, 16);
  const ringGeo = new THREE.TorusGeometry(0.43, 0.03, 6, 20).rotateX(Math.PI / 2);
  function barrel(x, z, color = 0x3f7dd1) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(barrelGeo, mat(color)));
    for (const y of [-0.32, 0.32]) g.add(mesh(ringGeo, mat(0x3a3346), 0, y, 0));
    g.traverse((o) => o.isMesh && ((o.castShadow = true), (o.receiveShadow = true)));
    scene.add(g);
    const body = new CANNON.Body({ mass: 2, shape: new CANNON.Cylinder(0.42, 0.42, 1.05, 10), collisionFilterGroup: 4 }); // 4: wheels never ride on it (NO_RIDE in main.js)
    body.position.set(x, 0.53, z);
    body.sleepSpeedLimit = 0.3;
    world.addBody(body);
    sync(g, body);
  }

  // ---------- big cartoon mushrooms
  function mushroom(x, z, s = 1) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.28 * s, 0.38 * s, 1.3 * s, 14), mat(0xf6ecd8), 0, 0.65 * s, 0));
    const cap = mesh(new THREE.SphereGeometry(0.95 * s, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshToonMaterial({ color: 0xe0403a, gradientMap: toonRamp }), 0, 1.2 * s, 0);
    cap.scale.y = 0.75;
    g.add(cap);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.7;
      const h = 0.35 + (i % 3) * 0.18;
      const dot = mesh(new THREE.SphereGeometry(0.12 * s, 8, 6), mat(0xfbf5ea), Math.cos(a) * Math.sin(h * 2) * 0.85 * s, (1.2 + Math.cos(h * 2) * 0.68) * s, Math.sin(a) * Math.sin(h * 2) * 0.85 * s);
      dot.scale.y = 0.5;
      g.add(dot);
    }
    add(g, x, z, Math.random() * 6);
    solid(new CANNON.Cylinder(0.38 * s, 0.38 * s, 1.3 * s, 8), x, 0.65 * s, z);
  }

  // ---------- blossom trees: a curvy trunk and puffy pink canopy (dither around the car)
  const blossomM = seeThrough(new THREE.MeshToonMaterial({ color: 0xf59ac8, gradientMap: toonRamp }));
  const blossomM2 = seeThrough(new THREE.MeshToonMaterial({ color: 0xe86fae, gradientMap: toonRamp }));
  const trunkM = seeThrough(mat(0x6e4a3a));
  const puff = new THREE.SphereGeometry(1, 18, 12);
  function blossom(x, z, s = 1) {
    const g = new THREE.Group();
    const trunk = mesh(new THREE.CylinderGeometry(0.22 * s, 0.38 * s, 3.2 * s, 10), trunkM, 0, 1.6 * s, 0);
    trunk.rotation.z = 0.08;
    g.add(trunk);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.3;
      const r = i === 0 ? 0 : 1.1 * s;
      const p = mesh(puff, i % 2 ? blossomM : blossomM2, Math.cos(a) * r, (3.6 + (i % 3) * 0.35) * s, Math.sin(a) * r);
      p.scale.setScalar((i === 0 ? 1.5 : 1.05) * s);
      g.add(p);
    }
    add(g, x, z, Math.random() * 6);
    solid(new CANNON.Cylinder(0.4 * s, 0.4 * s, 3, 8), x, 1.5, z);
  }

  // ---------- beach: umbrella and two loungers
  function beachSpot(x, z, rotY, color) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), mat(0xeeeeee), 0, 1.3, 0));
    const um = mesh(new THREE.ConeGeometry(1.6, 0.55, 10, 1, true), mat(color, { side: THREE.DoubleSide, flatShading: true }), 0, 2.6, 0);
    g.add(um);
    for (const lx of [-1, 1]) {
      const l = mesh(new THREE.BoxGeometry(0.7, 0.12, 1.9), mat(0xfbf5ea), lx * 0.9, 0.35, 0.9);
      g.add(l);
      const back = mesh(new THREE.BoxGeometry(0.7, 0.1, 0.8), mat(0xfbf5ea), lx * 0.9, 0.62, 0.05);
      back.rotation.x = -0.7;
      g.add(back);
      g.add(mesh(new THREE.BoxGeometry(0.72, 0.02, 1.5), mat(color), lx * 0.9, 0.42, 1.05));
    }
    add(g, x, z, rotY);
    // the loungers sit forward of the pole: turn that offset with the spot
    solid(new CANNON.Box(new CANNON.Vec3(1.4, 0.4, 1.2)), x + Math.sin(rotY) * 0.9, 0.4, z + Math.cos(rotY) * 0.9, rotY);
  }

  // ---------- signpost with arrows toward areas
  function signpost(x, z, signs) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.4, 8), mat(0x6e4a3a), 0, 1.7, 0));
    signs.forEach(([text, angle, color], i) => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 64;
      const cg = c.getContext("2d");
      cg.fillStyle = "#" + new THREE.Color(color).getHexString();
      cg.beginPath();
      cg.moveTo(0, 0);
      cg.lineTo(220, 0);
      cg.lineTo(256, 32);
      cg.lineTo(220, 64);
      cg.lineTo(0, 64);
      cg.fill();
      cg.fillStyle = "#fbf5ea";
      cg.font = '800 38px "Big Shoulders Display", sans-serif';
      cg.textBaseline = "middle";
      cg.fillText(text.toUpperCase(), 14, 34);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const arm = new THREE.Group();
      arm.position.y = 3.05 - i * 0.42; // the lowest board stays above the car's roof
      arm.rotation.y = angle;
      const board = mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, transparent: true, alphaTest: 0.5 }), 0.85, 0, 0);
      arm.add(board);
      g.add(arm);
    });
    add(g, x, z);
    solid(new CANNON.Cylinder(0.15, 0.15, 3, 6), x, 1.5, z);
  }

  function update(dt, t, night = 0) {
    for (const f of animated) f(t);
    for (const { flames, light } of fires) {
      flames.forEach((f, i) => {
        const k = 1 + Math.sin(t * (9 + i * 3) + i) * 0.15 + Math.sin(t * 23 + i) * 0.06;
        f.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k));
        f.rotation.y += dt * (1 + i);
      });
      light.intensity = (4 + Math.sin(t * 17) * 0.8) * (0.25 + night * 1.2);
    }
  }

  return { tubeMan, campfire, tent, lantern, picnic, fence, hay, barrel, mushroom, blossom, beachSpot, signpost, update };
}
