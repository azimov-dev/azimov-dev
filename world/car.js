import * as THREE from "three";

// A low-poly classic 911: long sloping fastback, round headlights on the front wings,
// a ducktail and a full-width rear light bar. Built in car space: nose toward -z, y up,
// y = 0 at the physics chassis origin (wheel centres sit about 0.3 below it).

const flat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

// side profile as (forward, up) pairs, nose first; extruded across the car's width
function profileShape(points) {
  const s = new THREE.Shape();
  points.forEach(([f, u], i) => (i ? s.lineTo(f, u) : s.moveTo(f, u)));
  return s;
}

// shape x is "forward"; rotating by +90° about y turns +x into -z, the car's nose
function extrudeSide(points, width, bevel, material) {
  const geo = new THREE.ExtrudeGeometry(profileShape(points), {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

// half-circle wheel arch cut into the sill line, as points from `from` to `to`
function arch(center, radius, from, to, steps = 8) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    pts.push([center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius]);
  }
  return pts;
}

export function buildPorsche(paintColor = 0xc8102e) {
  const paint = flat(paintColor);
  const glass = flat(0x22304a);
  const trim = flat(0x1d1a22);
  const chrome = flat(0xd8d6d0);
  const group = new THREE.Group();

  // wheel centres in "forward" coordinates: front +1.15, rear -1.2; centre height -0.3
  const fw = [1.15, -0.3];
  const rw = [-1.2, -0.3];
  const body = [
    [1.95, 0.02], // under the nose
    [2.02, 0.22],
    [1.96, 0.4], // bumper top
    [1.72, 0.5], // front of the bonnet
    [1.1, 0.6],
    [0.5, 0.66], // scuttle, foot of the windscreen
    [-0.6, 0.68], // beltline under the side windows
    [-1.25, 0.66],
    [-1.7, 0.6], // engine lid
    [-1.92, 0.56], // ducktail lip
    [-2.0, 0.42],
    [-1.98, 0.04], // rear valance
    // along the sill toward the nose, lifting over each wheel; the arcs start and end
    // where the 0.5 arch circle meets the sill line (sin a ≈ 0.64)
    ...arch(rw, 0.5, 2.45, 0.69),
    ...arch(fw, 0.5, 2.45, 0.69),
  ];
  const shell = extrudeSide(body, 1.84, 0.16, paint);
  group.add(shell);

  // wide rear haunches, the 911's hips
  for (const side of [-1, 1]) {
    const hip = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), paint);
    hip.scale.set(0.2, 0.36, 0.95);
    hip.position.set(side * 0.86, 0.34, 1.15);
    group.add(hip);
    const wing = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), paint);
    wing.scale.set(0.16, 0.3, 0.78);
    wing.position.set(side * 0.84, 0.36, -1.2);
    group.add(wing);
  }

  // greenhouse: windscreen, roof and the long fastback glass
  const cabinPts = [
    [0.52, 0.64],
    [-0.02, 1.02],
    [-0.45, 1.08],
    [-0.95, 1.0],
    [-1.55, 0.7],
    [-1.4, 0.64],
  ];
  group.add(extrudeSide(cabinPts, 1.44, 0.06, glass));
  // body-coloured roof panel and C-pillars over the glass
  const roof = extrudeSide(
    [
      [0.0, 1.0],
      [-0.42, 1.06],
      [-0.9, 0.99],
      [-1.42, 0.72],
      [-1.5, 0.68],
      [-0.95, 1.035],
      [-0.42, 1.1],
      [-0.02, 1.04],
    ],
    1.5,
    0.05,
    paint,
  );
  group.add(roof);
  // B-pillar between the side windows
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.1), paint);
    pillar.position.set(side * 0.73, 0.86, 0.15);
    pillar.rotation.x = 0.35;
    group.add(pillar);
  }

  // round headlights on the front wings, with chrome rings
  const lamp = flat(0xfff3c4, { emissive: 0xffe7a0, emissiveIntensity: 0.9 });
  for (const side of [-1, 1]) {
    // the "frog eyes": round lamps standing proud of the front wings
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 18), chrome);
    ring.rotation.x = Math.PI / 2 - 0.3;
    ring.position.set(side * 0.6, 0.56, -1.7);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.23, 18), lamp);
    lens.rotation.copy(ring.rotation);
    lens.position.copy(ring.position);
    lens.position.z -= 0.01;
    group.add(ring, lens);
    // indicator under the headlight
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.05), flat(0xffa640, { emissive: 0xff8a20, emissiveIntensity: 0.4 }));
    ind.position.set(side * 0.6, 0.28, -2.0);
    group.add(ind);
    // door mirror
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.12), paint);
    mirror.position.set(side * 0.98, 0.78, -0.42);
    group.add(mirror);
    // door handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 0.18), chrome);
    handle.position.set(side * 0.93, 0.6, 0.15);
    group.add(handle);
  }

  // rear: full-width light bar, ducktail and engine grille
  const tail = flat(0xff3b30, { emissive: 0xff2a1a, emissiveIntensity: 0.7 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.09, 0.06), tail);
  bar.position.set(0, 0.47, 2.0);
  group.add(bar);
  const duck = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 0.36), paint);
  duck.position.set(0, 0.64, 1.82);
  duck.rotation.x = -0.22;
  group.add(duck);
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.05), trim);
    slat.position.set(0, 0.645, 1.22 + i * 0.07);
    group.add(slat);
  }

  // bumpers and sills in dark trim
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.14), trim);
  frontLip.position.set(0, 0.1, -1.98);
  const rearLip = frontLip.clone();
  rearLip.position.z = 1.98;
  group.add(frontLip, rearLip);

  // twin exhausts
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), chrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 0.28, 0.12, 2.02);
    group.add(pipe);
  }

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { group, paint };
}

// Five-spoke "Fuchs" style wheel, axle along x
export function buildWheel(radius = 0.42) {
  const wheel = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.3, 18).rotateZ(Math.PI / 2), flat(0x24212a));
  wheel.add(tyre);
  const rimMat = flat(0xcfccc4);
  const hubMat = flat(0x2e2b33);
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.66, 0.035, 6, 18).rotateY(Math.PI / 2), rimMat);
    lip.position.x = side * 0.151;
    wheel.add(lip);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10).rotateZ(Math.PI / 2), hubMat);
    hub.position.x = side * 0.155;
    wheel.add(hub);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, radius * 0.62, 0.09), rimMat);
      const a = (i / 5) * Math.PI * 2;
      spoke.position.set(side * 0.152, Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
      spoke.rotation.x = -a;
      wheel.add(spoke);
    }
  }
  wheel.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return wheel;
}
