import * as THREE from "three";

// Short-lived particles for explosions and splashes, drawn from small pools so nothing
// is allocated mid-game. Each particle: position, velocity, life, size curve, gravity.

export function createEffects(scene) {
  const parts = [];
  const sphere = new THREE.IcosahedronGeometry(1, 0);
  const ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
  const paperGeo = new THREE.PlaneGeometry(1, 0.6);

  function spawn({ pos, vel, life, size, grow = 0, color, opacity = 1, gravity = -12, drag = 0.6, flat = false, paper = false }) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: true, side: paper ? THREE.DoubleSide : THREE.FrontSide });
    const mesh = new THREE.Mesh(paper ? paperGeo : flat ? ringGeo : sphere, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(size);
    scene.add(mesh);
    const spin = paper ? new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)) : null;
    if (paper) mesh.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    parts.push({ mesh, vel, life, age: 0, size, grow, opacity, gravity, drag, flat, spin });
  }

  const rand = (a, b) => a + Math.random() * (b - a);
  const tmp = new THREE.Vector3();

  function explosion(at) {
    const base = new THREE.Vector3(at.x, Math.max(at.y, 0.4), at.z);
    // fireball
    for (let i = 0; i < 26; i++) {
      tmp.set(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(4, 11));
      spawn({
        pos: base.clone(),
        vel: tmp.clone(),
        life: rand(0.35, 0.7),
        size: rand(0.35, 0.8),
        grow: -0.6,
        color: [0xfff1a8, 0xffc14a, 0xff7a2a, 0xe8452c][i % 4],
        gravity: -6,
        drag: 2.2,
      });
    }
    // smoke that rises and swells
    for (let i = 0; i < 16; i++) {
      tmp.set(rand(-1, 1), rand(0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1.5, 4));
      spawn({
        pos: base.clone().add(new THREE.Vector3(rand(-0.6, 0.6), rand(0, 0.8), rand(-0.6, 0.6))),
        vel: tmp.clone(),
        life: rand(1.2, 2.2),
        size: rand(0.5, 0.9),
        grow: 1.6,
        color: [0x6b5f63, 0x8a7f80, 0x4d4448][i % 3],
        opacity: 0.85,
        gravity: 2.5,
        drag: 1.4,
      });
    }
    // debris chips
    for (let i = 0; i < 12; i++) {
      tmp.set(rand(-1, 1), rand(0.6, 1.5), rand(-1, 1)).normalize().multiplyScalar(rand(6, 12));
      spawn({ pos: base.clone(), vel: tmp.clone(), life: rand(0.8, 1.3), size: rand(0.08, 0.16), color: 0x8f2418, gravity: -22, drag: 0.2 });
    }
    // shockwave on the ground
    spawn({ pos: new THREE.Vector3(at.x, 0.06, at.z), vel: new THREE.Vector3(), life: 0.55, size: 0.5, grow: 16, color: 0xfff1d0, opacity: 0.7, gravity: 0, flat: true });
  }

  function splash(at, strength = 1) {
    for (let i = 0; i < 30 * strength; i++) {
      tmp.set(rand(-1, 1), rand(1.5, 3), rand(-1, 1)).normalize().multiplyScalar(rand(4, 9));
      spawn({
        pos: new THREE.Vector3(at.x + rand(-1, 1), 0.3, at.z + rand(-1, 1)),
        vel: tmp.clone(),
        life: rand(0.6, 1.1),
        size: rand(0.12, 0.3),
        color: i % 3 ? 0xe9fbff : 0x9fe3e6,
        opacity: 0.95,
        gravity: -20,
        drag: 0.3,
      });
    }
    for (let k = 0; k < 2; k++) {
      spawn({ pos: new THREE.Vector3(at.x, 0.12, at.z), vel: new THREE.Vector3(), life: 0.9 + k * 0.3, size: 0.6, grow: 5 + k * 3, color: 0xf3ffff, opacity: 0.7, gravity: 0, flat: true });
    }
  }

  // lightning sparks where a bolt lands
  function sparks(at) {
    for (let i = 0; i < 34; i++) {
      tmp.set(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(3, 9));
      spawn({ pos: new THREE.Vector3(at.x, 0.3, at.z), vel: tmp.clone(), life: rand(0.4, 0.9), size: rand(0.06, 0.14), color: i % 2 ? 0xffe6ff : 0x9fd4ff, gravity: -14, drag: 0.8 });
    }
    spawn({ pos: new THREE.Vector3(at.x, 0.06, at.z), vel: new THREE.Vector3(), life: 0.4, size: 0.4, grow: 7, color: 0xf2e0ff, opacity: 0.8, gravity: 0, flat: true });
  }

  // a burst of paper confetti that flutters down
  function confetti(at) {
    const colors = [0xff4fd8, 0xffd04a, 0x4fd8ff, 0x7ee06a, 0xff6a3d, 0xffffff];
    for (let i = 0; i < 70; i++) {
      tmp.set(rand(-1, 1), rand(0.4, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(4, 10));
      spawn({ pos: at.clone(), vel: tmp.clone(), life: rand(2.4, 3.6), size: rand(0.18, 0.3), color: colors[i % colors.length], gravity: -5, drag: 2.4, paper: true });
    }
  }

  function update(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
        parts.splice(i, 1);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.spin) {
        p.mesh.rotation.x += p.spin.x * dt;
        p.mesh.rotation.y += p.spin.y * dt;
        p.mesh.rotation.z += p.spin.z * dt;
        p.mesh.position.x += Math.sin(p.age * 5 + p.spin.x) * dt * 0.8; // flutter
      }
      if (!p.flat && p.mesh.position.y < 0.05) {
        p.mesh.position.y = 0.05;
        p.vel.y *= -0.3;
      }
      p.mesh.scale.setScalar(Math.max(0.01, p.size * (1 + p.grow * t)));
      p.mesh.material.opacity = p.spin ? p.opacity * Math.min(1, (1 - t) * 4) : p.opacity * (1 - t * t);
    }
  }

  return { explosion, splash, sparks, confetti, update };
}
