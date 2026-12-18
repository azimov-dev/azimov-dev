import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Loads a glTF car and fits it to the physics car: long axis along z, nose toward -z,
// `length` units long, wheel centres at `wheelY` below the chassis origin.
// Wheels must be separate nodes named wheel_* with their pivot at the wheel centre.
// Returns null if the file can't be loaded, so the procedural car stays.
export async function loadCarModel(url, { length = 4.0, wheelY = -0.28, materials = () => null, frontMaterial = null } = {}) {
  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync(url);
  } catch (err) {
    console.warn("Car model not loaded, keeping the built-in 911:", err?.message || err);
    return null;
  }
  const model = gltf.scene;
  const pivot = new THREE.Group();
  pivot.add(model);

  // swap the exported materials for ones that suit this scene's lighting
  let paint = null;
  model.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => {
      const next = materials(m.name);
      if (next?.userData.isPaint) paint = next;
      return next || m;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    o.castShadow = true;
    o.receiveShadow = true;
  });

  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const fit = () => {
    pivot.updateMatrixWorld(true);
    box.setFromObject(model);
    box.getSize(size);
  };
  fit();
  if (size.x > size.z) model.rotation.y += Math.PI / 2; // long axis to z
  fit();

  // the headlights mark the nose; turn the car so they face -z
  if (frontMaterial) {
    const front = new THREE.Box3();
    model.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m.userData.source === frontMaterial)) front.expandByObject(o);
    });
    if (!front.isEmpty() && front.getCenter(new THREE.Vector3()).z > box.getCenter(new THREE.Vector3()).z) {
      model.rotation.y += Math.PI;
      fit();
    }
  }

  model.scale.multiplyScalar(length / size.z);
  fit();
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  fit();

  // wheels: where they sit in car space, and how big they are
  const wheels = [];
  model.traverse((o) => {
    if (/^wheel/i.test(o.name)) wheels.push(o);
  });
  const info = wheels.map((node) => {
    const b = new THREE.Box3().setFromObject(node);
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    return { node, center: c, radius: s.y / 2 };
  });
  const avgY = info.length ? info.reduce((a, w) => a + w.center.y, 0) / info.length : box.min.y + 0.4;
  model.position.y += wheelY - avgY;
  fit();
  for (const w of info) {
    w.center = new THREE.Box3().setFromObject(w.node).getCenter(new THREE.Vector3());
    w.base = w.node.quaternion.clone();
  }
  return { group: pivot, model, paint, wheels: info };
}
