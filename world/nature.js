import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// CC0 nature models (Quaternius, Stylized Nature MegaKit) loaded once and drawn as instanced
// meshes: every copy of a model costs one draw call per material, not one per copy.

const NAMES = [
  "tree1", "tree2", "tree3", "tree4", "tree5", "pine1", "pine2", "twisted1", "twisted2",
  "bush", "bush-flowers", "rock1", "rock2", "rock3", "flowers1", "flowers2", "fern", "plant",
];

export async function loadNature(base = "models/nature/") {
  const loader = new GLTFLoader();
  const out = {};
  await Promise.all(
    NAMES.map(async (name) => {
      try {
        const gltf = await loader.loadAsync(`${base}${name}.glb`);
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        // each mesh with its transform relative to the model root
        const parts = [];
        root.traverse((o) => {
          if (!o.isMesh) return;
          const mat = o.material;
          // the pack stores wind data in vertex colours; as colour it darkens the leaves
          mat.vertexColors = false;
          // leaves use alpha blending in the source; a cutout sorts and shadows correctly
          let leaves = false;
          if (mat.transparent || mat.alphaMode === "BLEND" || mat.map?.format === THREE.RGBAFormat) {
            // leaves: a cutout with alpha-to-coverage keeps edges smooth and mipmaps intact,
            // so they neither shimmer up close nor vanish in the distance
            mat.transparent = false;
            mat.alphaTest = 0.45;
            mat.side = THREE.DoubleSide;
            // mipmaps average leaf alpha down at a distance until whole crowns vanish;
            // boosting alpha before the cutout keeps them full at any distance
            mat.onBeforeCompile = (shader) => {
              shader.fragmentShader = shader.fragmentShader.replace(
                "#include <alphatest_fragment>",
                "diffuseColor.a = clamp(diffuseColor.a * 4.5, 0.0, 1.0);\n#include <alphatest_fragment>",
              );
            };
            leaves = true;
          }
          parts.push({ geometry: o.geometry, material: mat, matrix: o.matrixWorld.clone(), leaves });
        });
        out[name] = { parts, box, height: box.max.y - box.min.y, width: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) };
      } catch (err) {
        console.warn(`nature model ${name} failed`, err?.message || err);
      }
    }),
  );
  return out;
}

// place many copies of one model; `items` are { x, y, z, rotY, scale }. Copies are grouped
// into square cells of the world, one instanced mesh per cell, so the renderer can skip
// the cells that are off screen (one mesh spanning the island could never be culled).
export function instance(scene, model, items, { shadows = true, name = "", cell = 64 } = {}) {
  if (!model || !items.length) return [];
  const cells = new Map();
  for (const it of items) {
    const key = `${Math.floor(it.x / cell)},${Math.floor(it.z / cell)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const meshes = [];
  for (const group of cells.values()) {
    for (const part of model.parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, group.length);
      mesh.name = name;
      group.forEach((it, i) => {
        q.setFromAxisAngle(up, it.rotY || 0);
        s.setScalar(it.scale || 1);
        p.set(it.x, it.y || 0, it.z);
        m.compose(p, q, s).multiply(part.matrix);
        mesh.setMatrixAt(i, m);
      });
      // leaf cards make blocky, flickering shadows; only trunks and solid parts cast them
      mesh.castShadow = shadows && !part.leaves;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      meshes.push(mesh);
    }
  }
  return meshes;
}
