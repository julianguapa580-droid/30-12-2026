/**
 * Genera los modelos GLB de los asientos del bus (VIP 180° y reclinable estándar).
 *
 * Uso:
 *   npm run generate:models
 *
 * Los archivos resultantes se publican en `public/models/` y el visor 3D los carga
 * con GLTFLoader. Cada asiento se exporta como un nodo con una malla PBR por material
 * (cuero, tejido, concha, metales, cinturón y costuras) para mantener pocas llamadas
 * de dibujo aun con 32 asientos en escena.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "..", "public", "models");

// GLTFExporter usa FileReader para ensamblar el contenedor GLB; Node no lo trae.
if (typeof globalThis.FileReader === "undefined") {
  globalThis.FileReader = class FileReader {
    constructor() {
      this.result = null;
      this.onloadend = null;
    }

    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buffer) => {
        this.result = buffer;
        this.onloadend?.();
      });
    }

    readAsDataURL(blob) {
      blob.arrayBuffer().then((buffer) => {
        const type = blob.type || "application/octet-stream";
        this.result = `data:${type};base64,${Buffer.from(buffer).toString("base64")}`;
        this.onloadend?.();
      });
    }
  };
}

function createSeatBuilder() {
  const parts = new Map();

  function add(geometry, materialKey, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
    let g = geometry.clone();
    g.deleteAttribute("tangent");
    g.deleteAttribute("uv1");
    g.deleteAttribute("color");
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], "XYZ")),
      new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))
    );
    g.applyMatrix4(matrix);
    g = mergeVertices(g, 1e-4);
    if (!parts.has(materialKey)) parts.set(materialKey, []);
    parts.get(materialKey).push(g);
    geometry.dispose();
  }

  const rbox = (w, h, d, radius = 0.03, segments = 3) => {
    const capped = Math.min(Math.max(segments, 2), 4);
    return new RoundedBoxGeometry(w, h, d, capped, radius);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, seg = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 28), 1, open);
  const capsule = (radius, length, capSeg = 5, radialSeg = 16) =>
    new THREE.CapsuleGeometry(radius, length, Math.min(capSeg, 6), Math.min(radialSeg, 18));
  const sphere = (radius, ws = 16, hs = 12) => new THREE.SphereGeometry(radius, Math.min(ws, 18), Math.min(hs, 12));
  const torus = (radius, tube, radialSeg = 10, tubularSeg = 24, arc = Math.PI * 2) =>
    new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg, arc);

  function build(name, materials) {
    const root = new THREE.Group();
    root.name = name;

    for (const [key, geometries] of parts.entries()) {
      const merged = mergeGeometries(geometries, false);
      if (!merged) throw new Error(`No se pudo fusionar el material ${key}`);
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.name = `${name}_${key}`;
      mesh.userData.materialKey = key;
      root.add(mesh);
      geometries.forEach((g) => g.dispose());
    }

    return root;
  }

  return { add, rbox, box, cyl, capsule, sphere, torus, build };
}

function leather(color, options = {}) {
  return new THREE.MeshPhysicalMaterial({
    name: options.name,
    color,
    roughness: options.roughness ?? 0.48,
    metalness: 0.02,
    clearcoat: options.clearcoat ?? 0.22,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.42,
    sheen: options.sheen ?? 0.25,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(options.sheenColor ?? 0x93a6bb),
  });
}

function fabric(color, options = {}) {
  return new THREE.MeshPhysicalMaterial({
    name: options.name,
    color,
    roughness: options.roughness ?? 0.9,
    metalness: 0.0,
    sheen: options.sheen ?? 0.55,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color(options.sheenColor ?? 0x7b96b3),
  });
}

function standard(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    name: options.name,
    color,
    roughness: options.roughness ?? 0.5,
    metalness: options.metalness ?? 0,
  });
}

/* -------------------------------------------------------------------------- */
/*  Asiento VIP 180° (primer piso, butaca ancha con apoyapiernas y cabecera)   */
/* -------------------------------------------------------------------------- */

function buildVipSeat() {
  const b = createSeatBuilder();
  const { add, rbox, box, cyl, capsule, sphere, torus } = b;
  const w = 0.58;

  const materials = {
    vip_leather: leather(0x122a45, { name: "vip_leather", roughness: 0.44, clearcoat: 0.3 }),
    vip_insert: leather(0xe4d9c7, { name: "vip_insert", roughness: 0.54, clearcoat: 0.12, sheenColor: 0xfff4e2 }),
    trim_red: leather(0xb20f2a, { name: "trim_red", roughness: 0.42, clearcoat: 0.28 }),
    shell_graphite: standard(0x1a212b, { name: "shell_graphite", roughness: 0.36, metalness: 0.18 }),
    metal_chrome: standard(0xd3d9df, { name: "metal_chrome", roughness: 0.2, metalness: 0.95 }),
    metal_dark: standard(0x303945, { name: "metal_dark", roughness: 0.38, metalness: 0.65 }),
    belt_webbing: standard(0x171b21, { name: "belt_webbing", roughness: 0.86, metalness: 0.0 }),
    stitch: standard(0x9e9586, { name: "stitch", roughness: 0.72, metalness: 0.0 }),
  };

  // --- Anclaje al piso: rieles, pernos, placa giratoria y pedestal ---
  for (const side of [-1, 1]) {
    add(box(0.036, 0.026, 0.5), "metal_dark", { p: [side * 0.19, 0.014, 0.03] });
    add(rbox(0.04, 0.02, 0.07, 0.008, 2), "metal_chrome", { p: [side * 0.19, 0.034, 0.25] });
    add(rbox(0.04, 0.02, 0.07, 0.008, 2), "metal_chrome", { p: [side * 0.19, 0.034, -0.19] });
  }
  add(cyl(0.175, 0.19, 0.055, 40), "metal_dark", { p: [0, 0.056, -0.01] });
  add(cyl(0.13, 0.13, 0.022, 36), "metal_chrome", { p: [0, 0.092, -0.01] });
  for (const side of [-1, 1]) {
    add(rbox(0.07, 0.26, 0.3, 0.035, 4), "shell_graphite", { p: [side * 0.19, 0.2, -0.02] });
    add(rbox(0.026, 0.17, 0.18, 0.02, 2), "metal_dark", { p: [side * 0.205, 0.21, -0.02] });
    add(sphere(0.025, 16, 12), "metal_chrome", { p: [side * 0.22, 0.2, 0.11] });
  }
  add(rbox(0.46, 0.07, 0.22, 0.03, 3), "metal_dark", { p: [0, 0.33, -0.02] });
  add(rbox(0.16, 0.08, 0.12, 0.025, 3), "metal_chrome", { p: [0, 0.25, 0.2] });

  // --- Base del cojín ---
  add(rbox(w * 0.86, 0.09, 0.52, 0.05, 4), "shell_graphite", { p: [0, 0.385, 0.08] });

  // --- Cojín principal con mullido lateral, inserto acolchado y puntilla roja ---
  add(rbox(w * 0.9, 0.155, 0.56, 0.062, 6), "vip_leather", { p: [0, 0.5, 0.1] });
  for (const side of [-1, 1]) {
    add(rbox(w * 0.17, 0.19, 0.5, 0.065, 5), "vip_leather", {
      p: [side * w * 0.39, 0.535, 0.09],
      r: [0, 0, side * 0.09],
    });
  }
  add(rbox(w * 0.52, 0.042, 0.43, 0.04, 5), "vip_insert", { p: [0, 0.582, 0.125] });
  add(capsule(0.072, w * 0.72, 10, 28), "vip_leather", { p: [0, 0.56, 0.375], r: [0, 0, Math.PI / 2] });
  add(capsule(0.012, w * 0.68, 6, 14), "trim_red", { p: [0, 0.494, 0.438], r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 5; i += 1) {
    const z = -0.035 + i * 0.082;
    add(rbox(w * 0.45, 0.006, 0.007, 0.002, 1), "stitch", { p: [0, 0.606, z] });
  }
  for (const side of [-1, 1]) {
    add(capsule(0.008, 0.41, 5, 12), "trim_red", {
      p: [side * w * 0.315, 0.603, 0.125],
      r: [Math.PI / 2, 0, 0],
    });
    add(rbox(0.026, 0.03, 0.43, 0.012, 2), "vip_leather", { p: [side * w * 0.435, 0.565, 0.11] });
  }

  // --- Respaldo reclinable (grupo inclinado 13°) ---
  const back = { x: 0, y: 0.565, z: -0.105 };
  const tilt = -0.225;
  const backPoint = (lx, ly, lz) => {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    return [back.x + lx, back.y + ly * c - lz * s, back.z + ly * s + lz * c];
  };
  const addBack = (geom, key, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) => {
    // Rotación local alrededor de X + inclinación del respaldo.
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, "XYZ")),
      new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))
    );
    const tiltM = new THREE.Matrix4().makeRotationX(tilt);
    const baseM = new THREE.Matrix4().makeTranslation(back.x, back.y, back.z);
    const worldM = baseM.multiply(tiltM).multiply(local);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    worldM.decompose(pos, quat, scl);
    const euler = new THREE.Euler().setFromQuaternion(quat, "XYZ");
    add(geom, key, { p: pos.toArray(), r: [euler.x, euler.y, euler.z], s: scl.toArray() });
  };

  // Concha trasera rígida con refuerzo vertical y asidero superior cromado.
  addBack(rbox(w * 0.94, 0.9, 0.085, 0.052, 6), "shell_graphite", { p: [0, 0.455, -0.06] });
  addBack(rbox(w * 0.38, 0.77, 0.045, 0.025, 4), "shell_graphite", { p: [0, 0.42, -0.11] });
  addBack(rbox(w * 0.7, 0.05, 0.09, 0.025, 3), "shell_graphite", { p: [0, 0.82, -0.075] });
  addBack(capsule(0.017, w * 0.36, 8, 20), "metal_chrome", { p: [0, 0.985, -0.1], r: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) {
    addBack(rbox(0.026, 0.08, 0.05, 0.014, 2), "metal_chrome", { p: [side * w * 0.2, 0.95, -0.095] });
    addBack(sphere(0.024, 16, 12), "metal_dark", { p: [side * w * 0.42, 0.26, -0.11] });
  }

  // Mullido del respaldo, inserto perforado y bolsters laterales.
  addBack(rbox(w * 0.84, 0.82, 0.14, 0.058, 6), "vip_leather", { p: [0, 0.44, 0.02] });
  addBack(rbox(w * 0.5, 0.66, 0.046, 0.04, 5), "vip_insert", { p: [0, 0.42, 0.092] });
  for (const side of [-1, 1]) {
    addBack(rbox(w * 0.155, 0.75, 0.2, 0.062, 5), "vip_leather", {
      p: [side * w * 0.39, 0.42, 0.052],
      r: [0, side * -0.2, side * 0.035],
    });
    addBack(capsule(0.0085, 0.66, 6, 14), "trim_red", { p: [side * w * 0.284, 0.42, 0.117] });
  }
  for (let i = 0; i < 9; i += 1) {
    const y = 0.13 + i * 0.073;
    addBack(box(w * 0.43, 0.006, 0.007), "stitch", { p: [0, y, 0.117] });
  }

  // Cabecera ergonómica con alas laterales, funda crema y banda roja.
  addBack(rbox(w * 0.6, 0.255, 0.16, 0.07, 6), "vip_leather", { p: [0, 0.94, 0.035] });
  addBack(rbox(w * 0.49, 0.175, 0.165, 0.058, 5), "vip_insert", { p: [0, 0.948, 0.058] });
  for (const side of [-1, 1]) {
    addBack(rbox(w * 0.115, 0.235, 0.165, 0.052, 5), "vip_leather", {
      p: [side * w * 0.355, 0.935, 0.055],
      r: [0, side * 0.38, 0],
    });
    addBack(capsule(0.007, 0.17, 6, 12), "trim_red", { p: [side * w * 0.23, 0.945, 0.145] });
  }
  addBack(rbox(w * 0.49, 0.022, 0.012, 0.006, 2), "trim_red", { p: [0, 0.875, 0.143] });

  // Cinturón de seguridad de tres puntos con hebilla metálica.
  addBack(rbox(0.058, 0.88, 0.014, 0.006, 2), "belt_webbing", { p: [0.015, 0.43, 0.136], r: [0, 0, -0.42] });
  addBack(rbox(0.078, 0.052, 0.028, 0.012, 3), "metal_chrome", { p: [-0.095, 0.165, 0.148], r: [0, 0, 0.1] });
  addBack(rbox(0.046, 0.06, 0.02, 0.01, 2), "metal_dark", { p: [-0.095, 0.165, 0.158], r: [0, 0, 0.1] });
  addBack(rbox(0.058, 0.11, 0.018, 0.008, 2), "metal_chrome", { p: [0.19, 0.79, 0.132], r: [0, 0, -0.42] });

  // --- Apoyabrazos con bisagra, almohadilla y mandos ---
  for (const side of [-1, 1]) {
    const x = side * w * 0.455;
    add(cyl(0.048, 0.048, 0.06, 28), "metal_dark", { p: [x, 0.71, -0.02], r: [0, 0, Math.PI / 2] });
    add(rbox(0.055, 0.052, 0.36, 0.022, 4), "shell_graphite", { p: [x, 0.735, 0.14] });
    add(rbox(0.078, 0.05, 0.3, 0.024, 5), "vip_insert", { p: [x, 0.778, 0.155] });
    add(cyl(0.026, 0.026, 0.014, 24), "metal_dark", { p: [x, 0.808, 0.25] });
    add(cyl(0.012, 0.012, 0.018, 18), "trim_red", { p: [x, 0.814, 0.25] });
  }

  // --- Apoyapiernas abatible (modo cama 180°) con barra cromada ---
  const legTilt = -0.66;
  const leg = (geom, key, { p = [0, 0, 0], r = [0, 0, 0] } = {}) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, "XYZ")),
      new THREE.Vector3(1, 1, 1)
    );
    const base = new THREE.Matrix4().makeTranslation(0, 0.295, 0.45).multiply(new THREE.Matrix4().makeRotationX(legTilt));
    const world = base.multiply(local);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    world.decompose(pos, quat, scl);
    const euler = new THREE.Euler().setFromQuaternion(quat, "XYZ");
    add(geom, key, { p: pos.toArray(), r: [euler.x, euler.y, euler.z] });
  };
  leg(rbox(w * 0.66, 0.31, 0.09, 0.045, 5), "vip_leather", { p: [0, 0, 0] });
  leg(rbox(w * 0.42, 0.23, 0.038, 0.035, 4), "vip_insert", { p: [0, 0.005, 0.052] });
  leg(capsule(0.013, w * 0.62, 8, 18), "metal_chrome", { p: [0, -0.155, 0.015], r: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) {
    leg(rbox(0.028, 0.2, 0.025, 0.01, 2), "metal_dark", { p: [side * w * 0.36, -0.02, -0.015] });
  }
  add(capsule(0.024, w * 0.68, 8, 20), "metal_dark", { p: [0, 0.38, 0.385], r: [0, 0, Math.PI / 2] });

  // Costuras delanteras y remates del cojín.
  for (const side of [-1, 1]) {
    add(capsule(0.008, 0.47, 6, 12), "vip_leather", { p: [side * w * 0.47, 0.49, 0.1], r: [Math.PI / 2, 0, 0] });
  }

  return b.build("SeatVIP", materials);
}

/* -------------------------------------------------------------------------- */
/*  Asiento estándar reclinable (segundo piso, butaca 2+2 en tejido técnico)   */
/* -------------------------------------------------------------------------- */

function buildStandardSeat() {
  const b = createSeatBuilder();
  const { add, rbox, box, cyl, capsule, sphere } = b;
  const w = 0.47;

  const materials = {
    fabric_primary: fabric(0x183049, { name: "fabric_primary", roughness: 0.88 }),
    fabric_insert: fabric(0x3b526a, { name: "fabric_insert", roughness: 0.93, sheenColor: 0x9db6cc }),
    trim_red: fabric(0xb5102b, { name: "trim_red", roughness: 0.82, sheen: 0.4, sheenColor: 0xff8a99 }),
    shell_graphite: standard(0x1a212b, { name: "shell_graphite", roughness: 0.4, metalness: 0.16 }),
    metal_chrome: standard(0xd3d9df, { name: "metal_chrome", roughness: 0.22, metalness: 0.95 }),
    metal_dark: standard(0x303945, { name: "metal_dark", roughness: 0.4, metalness: 0.62 }),
    belt_webbing: standard(0x171b21, { name: "belt_webbing", roughness: 0.86, metalness: 0.0 }),
    stitch: standard(0x8b9caf, { name: "stitch", roughness: 0.8, metalness: 0.0 }),
  };

  // --- Anclaje y pedestal ---
  for (const side of [-1, 1]) {
    add(box(0.03, 0.024, 0.44), "metal_dark", { p: [side * 0.155, 0.013, 0.02] });
    add(rbox(0.034, 0.018, 0.06, 0.006, 2), "metal_chrome", { p: [side * 0.155, 0.031, 0.2] });
    add(rbox(0.034, 0.018, 0.06, 0.006, 2), "metal_chrome", { p: [side * 0.155, 0.031, -0.16] });
    add(rbox(0.052, 0.27, 0.25, 0.03, 4), "shell_graphite", { p: [side * 0.155, 0.19, -0.02] });
    add(sphere(0.02, 14, 10), "metal_chrome", { p: [side * 0.18, 0.185, 0.1] });
  }
  add(cyl(0.14, 0.155, 0.05, 32), "metal_dark", { p: [0, 0.05, -0.01] });
  add(rbox(0.36, 0.06, 0.18, 0.025, 3), "metal_dark", { p: [0, 0.31, -0.02] });
  add(rbox(0.31, 0.085, 0.46, 0.045, 4), "shell_graphite", { p: [0, 0.375, 0.08] });

  // --- Cojín ---
  add(rbox(w * 0.9, 0.14, 0.49, 0.055, 6), "fabric_primary", { p: [0, 0.49, 0.095] });
  for (const side of [-1, 1]) {
    add(rbox(w * 0.16, 0.165, 0.44, 0.056, 5), "fabric_primary", {
      p: [side * w * 0.4, 0.52, 0.085],
      r: [0, 0, side * 0.08],
    });
  }
  add(rbox(w * 0.54, 0.034, 0.37, 0.034, 5), "fabric_insert", { p: [0, 0.56, 0.125] });
  add(capsule(0.062, w * 0.72, 8, 24), "fabric_primary", { p: [0, 0.545, 0.33], r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 4; i += 1) {
    add(box(w * 0.47, 0.005, 0.006), "stitch", { p: [0, 0.579, -0.01 + i * 0.075] });
  }
  add(rbox(w * 0.52, 0.016, 0.014, 0.005, 2), "trim_red", { p: [0, 0.574, 0.305] });

  // --- Respaldo con concha, tejido bitono y cabecera ---
  const back = { x: 0, y: 0.555, z: -0.1 };
  const tilt = -0.2;
  const addBack = (geom, key, { p = [0, 0, 0], r = [0, 0, 0] } = {}) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, "XYZ")),
      new THREE.Vector3(1, 1, 1)
    );
    const world = new THREE.Matrix4().makeTranslation(back.x, back.y, back.z)
      .multiply(new THREE.Matrix4().makeRotationX(tilt))
      .multiply(local);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    world.decompose(pos, quat, scl);
    const euler = new THREE.Euler().setFromQuaternion(quat, "XYZ");
    add(geom, key, { p: pos.toArray(), r: [euler.x, euler.y, euler.z] });
  };

  addBack(rbox(w * 0.94, 0.82, 0.075, 0.045, 6), "shell_graphite", { p: [0, 0.42, -0.058] });
  addBack(rbox(w * 0.36, 0.68, 0.04, 0.022, 4), "shell_graphite", { p: [0, 0.39, -0.102] });
  addBack(capsule(0.014, w * 0.34, 6, 16), "metal_chrome", { p: [0, 0.86, -0.088], r: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) {
    addBack(rbox(0.022, 0.07, 0.04, 0.012, 2), "metal_chrome", { p: [side * w * 0.18, 0.835, -0.084] });
  }

  addBack(rbox(w * 0.84, 0.76, 0.13, 0.052, 6), "fabric_primary", { p: [0, 0.41, 0.02] });
  addBack(rbox(w * 0.52, 0.6, 0.042, 0.034, 5), "fabric_insert", { p: [0, 0.39, 0.087] });
  for (const side of [-1, 1]) {
    addBack(rbox(w * 0.15, 0.7, 0.18, 0.055, 5), "fabric_primary", {
      p: [side * w * 0.4, 0.39, 0.048],
      r: [0, side * -0.18, side * 0.03],
    });
    addBack(capsule(0.007, 0.6, 5, 12), "trim_red", { p: [side * w * 0.292, 0.39, 0.108] });
  }
  for (let i = 0; i < 8; i += 1) {
    addBack(box(w * 0.45, 0.005, 0.006), "stitch", { p: [0, 0.115 + i * 0.073, 0.109] });
  }

  // Cabecera con banda roja corporativa y refuerzo acolchado.
  addBack(rbox(w * 0.62, 0.25, 0.145, 0.06, 6), "fabric_primary", { p: [0, 0.9, 0.035] });
  addBack(rbox(w * 0.5, 0.16, 0.15, 0.05, 5), "fabric_insert", { p: [0, 0.91, 0.055] });
  addBack(rbox(w * 0.52, 0.034, 0.022, 0.01, 3), "trim_red", { p: [0, 0.912, 0.132] });
  for (const side of [-1, 1]) {
    addBack(rbox(w * 0.1, 0.22, 0.15, 0.046, 4), "fabric_primary", {
      p: [side * w * 0.36, 0.895, 0.052],
      r: [0, side * 0.28, 0],
    });
  }

  // Cinturón de seguridad.
  addBack(rbox(0.05, 0.8, 0.012, 0.005, 2), "belt_webbing", { p: [0.01, 0.4, 0.126], r: [0, 0, -0.4] });
  addBack(rbox(0.068, 0.048, 0.024, 0.01, 3), "metal_chrome", { p: [-0.082, 0.15, 0.136], r: [0, 0, 0.1] });
  addBack(rbox(0.04, 0.052, 0.018, 0.008, 2), "metal_dark", { p: [-0.082, 0.15, 0.145], r: [0, 0, 0.1] });

  // --- Apoyabrazos ---
  for (const side of [-1, 1]) {
    const x = side * w * 0.455;
    add(cyl(0.038, 0.038, 0.048, 24), "metal_dark", { p: [x, 0.7, -0.02], r: [0, 0, Math.PI / 2] });
    add(rbox(0.046, 0.046, 0.3, 0.02, 4), "shell_graphite", { p: [x, 0.722, 0.12] });
    add(rbox(0.06, 0.042, 0.26, 0.02, 5), "fabric_primary", { p: [x, 0.758, 0.135] });
  }

  // --- Reposapiés metálico abatible ---
  for (const side of [-1, 1]) {
    add(rbox(0.024, 0.23, 0.022, 0.008, 2), "metal_dark", { p: [side * w * 0.3, 0.23, 0.345], r: [-0.3, 0, 0] });
  }
  add(capsule(0.015, w * 0.6, 6, 16), "metal_chrome", { p: [0, 0.125, 0.39], r: [0, 0, Math.PI / 2] });
  add(rbox(w * 0.55, 0.028, 0.07, 0.012, 3), "metal_dark", { p: [0, 0.125, 0.39] });

  return b.build("SeatStandard", materials);
}

async function exportGlb(scene, fileName) {
  const exporter = new GLTFExporter();
  const arrayBuffer = await exporter.parseAsync(scene, {
    binary: true,
    onlyVisible: true,
    trs: false,
  });
  const target = path.join(OUT_DIR, fileName);
  fs.writeFileSync(target, Buffer.from(arrayBuffer));
  return { target, bytes: arrayBuffer.byteLength };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const models = [
    { scene: buildVipSeat(), fileName: "seat-vip.glb" },
    { scene: buildStandardSeat(), fileName: "seat-standard.glb" },
  ];

  for (const { scene, fileName } of models) {
    scene.updateMatrixWorld(true);
    let triangles = 0;
    scene.traverse((object) => {
      if (object.isMesh) triangles += object.geometry.attributes.position.count / 3;
    });
    const { target, bytes } = await exportGlb(scene, fileName);
    console.log(
      `${path.basename(target)}: ${(bytes / 1024).toFixed(1)} KB, ${Math.round(triangles).toLocaleString("es-PE")} triángulos, ${scene.children.length} materiales`
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
