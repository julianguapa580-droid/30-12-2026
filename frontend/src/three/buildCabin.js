import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { CABIN_DIMENSIONS } from "../utils/busLayout";
import {
  makeCarpetTexture,
  makeExteriorTexture,
  makeSignTexture,
  makeWoodFloor,
} from "./proceduralTextures";

const W = CABIN_DIMENSIONS.halfWidth;
const CEILING = 2.08;
const STAIR_X = 0.58;
const STAIR_WIDTH = 0.78;
const HOLE_X_MIN = 0.15;
const HOLE_X_MAX = 1.01;

const rbox = (w, h, d, r = 0.03, seg = 3) => new RoundedBoxGeometry(w, h, d, Math.min(seg, 4), r);

export function createCabinTextures() {
  return {
    woodFloor: makeWoodFloor(),
    carpet: makeCarpetTexture(),
    exterior: makeExteriorTexture(),
    brandSign: makeSignTexture({
      title: "LLAMBAYEC EXPRESS",
      subtitle: "TRANSPORTE INTERPROVINCIAL · PERÚ",
      width: 1024,
      height: 148,
      background: "rgba(9, 27, 46, 0.97)",
      accent: "#c8102e",
    }),
    bathSign: makeSignTexture({
      title: "BAÑO", subtitle: "SERVICIO A BORDO", width: 384, height: 132,
      background: "rgba(15, 39, 62, 0.97)", accent: "#c8102e",
    }),
    stairsLowerSign: makeSignTexture({
      title: "PISO 2",
      subtitle: "ESCALERAS",
      width: 384,
      height: 124,
      background: "rgba(9, 27, 46, 0.97)",
      accent: "#c8102e",
    }),
    stairsUpperSign: makeSignTexture({
      title: "PISO 1",
      subtitle: "ESCALERAS",
      width: 320,
      height: 112,
      background: "rgba(9, 27, 46, 0.96)",
      accent: "#c8102e",
    }),
  };
}

export function createCabinMaterials(textures) {
  const standard = (params) => new THREE.MeshStandardMaterial(params);
  const physical = (params) => new THREE.MeshPhysicalMaterial(params);

  return {
    wall: standard({ color: 0xd4d9dd, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.5 }),
    wallShade: standard({ color: 0xb9c2ca, roughness: 0.7, metalness: 0.02 }),
    navyPanel: standard({ color: 0x152b41, roughness: 0.52, metalness: 0.1, envMapIntensity: 0.65 }),
    navySoft: physical({
      color: 0x14283d,
      roughness: 0.68,
      metalness: 0.02,
      clearcoat: 0.15,
      clearcoatRoughness: 0.6,
      envMapIntensity: 0.55,
    }),
    trimWood: standard({ color: 0x5d4637, roughness: 0.46, metalness: 0.06, envMapIntensity: 0.6 }),
    trimMetal: standard({ color: 0xb9c2cb, roughness: 0.28, metalness: 0.82, envMapIntensity: 1.1 }),
    chrome: standard({ color: 0xe1e6ea, roughness: 0.16, metalness: 0.97, envMapIntensity: 1.4 }),
    darkMetal: standard({ color: 0x35404c, roughness: 0.38, metalness: 0.76, envMapIntensity: 0.85 }),
    treadMetal: standard({ color: 0x4a5562, roughness: 0.5, metalness: 0.65, envMapIntensity: 0.9 }),
    red: standard({ color: 0xb30f2a, roughness: 0.5, metalness: 0.08, envMapIntensity: 0.55 }),
    redGloss: physical({
      color: 0xc8102e,
      roughness: 0.32,
      metalness: 0.1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
    }),
    floor: standard({ map: textures.woodFloor, roughness: 0.5, metalness: 0.04, envMapIntensity: 0.6 }),
    carpet: standard({ map: textures.carpet, roughness: 0.97, metalness: 0.0, envMapIntensity: 0.2 }),
    glass: physical({
      color: 0xb9daf2,
      transparent: true,
      opacity: 0.2,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    railGlass: physical({
      color: 0xb5d5ee,
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1,
      envMapIntensity: 1.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    black: standard({ color: 0x0e141b, roughness: 0.78, metalness: 0.15 }),
    pod: standard({ color: 0xd4d9de, roughness: 0.5, metalness: 0.04, envMapIntensity: 0.55 }),
    podDoor: standard({ color: 0xf0f2f4, roughness: 0.42, metalness: 0.04, envMapIntensity: 0.6 }),
    podInset: standard({ color: 0xdde3e8, roughness: 0.5, metalness: 0.03 }),
    led: new THREE.MeshBasicMaterial({ color: 0xdcf0ff, toneMapped: false }),
    ledWarm: new THREE.MeshBasicMaterial({ color: 0xffe3ba, toneMapped: false }),
    exterior: new THREE.MeshBasicMaterial({ map: textures.exterior, toneMapped: false }),
    signs: {
      brand: new THREE.MeshBasicMaterial({ map: textures.brandSign, transparent: true, toneMapped: false, depthWrite: false }),
      bath: new THREE.MeshBasicMaterial({ map: textures.bathSign, transparent: true, toneMapped: false, depthWrite: false }),
      stairsLower: new THREE.MeshBasicMaterial({ map: textures.stairsLowerSign, transparent: true, toneMapped: false, depthWrite: false }),
      stairsUpper: new THREE.MeshBasicMaterial({ map: textures.stairsUpperSign, transparent: true, toneMapped: false, depthWrite: false }),
    },
  };
}

function addFloorRun(group, mats, { zStart, zEnd, width, x = 0, y = 0.002, withEdges = true }) {
  const depth = zStart - zEnd;
  const zCenter = (zStart + zEnd) / 2;
  const mat = mats.carpet;
  const runner = new THREE.Mesh(rbox(width, 0.012, depth, 0.004, 2), mat);
  runner.position.set(x, y, zCenter);
  runner.receiveShadow = true;
  group.add(runner);

  if (withEdges) {
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.015, depth), mats.red);
      edge.position.set(x + side * (width / 2 - 0.012), y + 0.003, zCenter);
      edge.receiveShadow = true;
      group.add(edge);
    }
  }
}

function addWindowWall(group, mats, textures, rearZ = CABIN_DIMENSIONS.rearZ) {
  const zStart = 3.88;
  const zEnd = rearZ + 0.04;
  const length = zStart - zEnd;
  const zCenter = (zStart + zEnd) / 2;

  // Panel inferior, cabecera superior y molduras
  const lower = new THREE.Mesh(rbox(0.075, 0.86, length, 0.018, 2), mats.wall);
  lower.position.set(-W, 0.43, zCenter);
  lower.receiveShadow = true;
  group.add(lower);

  const header = new THREE.Mesh(rbox(0.075, 0.36, length, 0.018, 2), mats.wall);
  header.position.set(-W, 1.9, zCenter);
  header.receiveShadow = true;
  group.add(header);

  const upperCap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, length), mats.navyPanel);
  upperCap.position.set(-W, CEILING - 0.005, zCenter);
  group.add(upperCap);

  for (const y of [0.865, 1.725]) {
    const seal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.028, length), mats.black);
    seal.position.set(-W + 0.038, y, zCenter);
    group.add(seal);
  }
  const woodTrim = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.045, length), mats.trimWood);
  woodTrim.position.set(-W + 0.058, 0.91, zCenter);
  group.add(woodTrim);

  // Ventanas panorámicas con montantes y cortinas recogidas
  const paneCount = Math.ceil(length / 1.52);
  const unit = length / paneCount;
  const paneHeight = 0.84;
  const paneY = 1.295;
  for (let i = 0; i < paneCount; i += 1) {
    const paneCenterZ = zStart - (i + 0.5) * unit;
    const paneWidth = unit - 0.15;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(paneWidth, paneHeight), mats.glass);
    glass.position.set(-W + 0.045, paneY, paneCenterZ);
    glass.rotation.y = Math.PI / 2;
    group.add(glass);

    const bottomGlint = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, paneWidth - 0.05), mats.trimMetal);
    bottomGlint.position.set(-W + 0.066, 0.89, paneCenterZ);
    group.add(bottomGlint);
  }
  for (let i = 0; i <= paneCount; i += 1) {
    const boundaryZ = zStart - i * unit;
    const pillar = new THREE.Mesh(rbox(0.1, 0.9, 0.15, 0.028, 3), mats.navyPanel);
    pillar.position.set(-W + 0.045, paneY, boundaryZ);
    group.add(pillar);

    if (i > 0 && i < paneCount) {
      for (const side of [-1, 1]) {
        const curtain = new THREE.Mesh(rbox(0.07, 0.8, 0.085, 0.04, 2), mats.navySoft);
        curtain.position.set(-W + 0.095, paneY, boundaryZ + side * 0.075);
        group.add(curtain);
      }
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.024, 0.2), mats.red);
      tie.position.set(-W + 0.1, 1.28, boundaryZ);
      group.add(tie);
    }
  }

  // Paisaje exterior detrás de las ventanas
  const exterior = new THREE.Mesh(new THREE.PlaneGeometry(length + 0.7, 5.8), mats.exterior);
  exterior.position.set(-2.95, 1.25, zCenter);
  exterior.rotation.y = Math.PI / 2;
  group.add(exterior);
}

function addLuggageRacks(group, mats, rearZ = CABIN_DIMENSIONS.rearZ) {
  const rackLength = 3.75 - rearZ - 0.19;
  const rackZ = (3.75 + rearZ + 0.19) / 2;

  // Parrilla lateral lejana (completa)
  const farRack = new THREE.Mesh(rbox(0.54, 0.18, rackLength, 0.05, 3), mats.navySoft);
  farRack.position.set(-W + 0.27, 1.82, rackZ);
  farRack.castShadow = true;
  farRack.receiveShadow = true;
  group.add(farRack);

  const farLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, rackLength - 0.35, 5, 16), mats.navyPanel);
  farLip.rotation.x = Math.PI / 2;
  farLip.position.set(-W + 0.55, 1.775, rackZ);
  group.add(farLip);

  const farChrome = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, rackLength - 0.5, 4, 10), mats.trimMetal);
  farChrome.rotation.x = Math.PI / 2;
  farChrome.position.set(-W + 0.595, 1.79, rackZ);
  group.add(farChrome);

  const farLed = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, rackLength - 0.55), mats.led);
  farLed.position.set(-W + 0.59, 1.712, rackZ);
  group.add(farLed);

  // Parrilla lado pasillo (recortada para la vista de corte)
  const nearRack = new THREE.Mesh(rbox(0.27, 0.15, rackLength, 0.045, 3), mats.navySoft);
  nearRack.position.set(W - 0.14, 1.805, rackZ);
  nearRack.castShadow = true;
  group.add(nearRack);

  const nearLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, rackLength - 0.35, 5, 14), mats.navyPanel);
  nearLip.rotation.x = Math.PI / 2;
  nearLip.position.set(W - 0.285, 1.77, rackZ);
  group.add(nearLip);

  const nearLed = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, rackLength - 0.6), mats.led);
  nearLed.position.set(W - 0.31, 1.716, rackZ);
  group.add(nearLed);

  // Difusores y luces de lectura bajo la parrilla lejana
  for (let z = 3.05; z > rearZ + 0.5; z -= 1.12) {
    const reading = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.022, 18), mats.chrome);
    reading.position.set(-W + 0.36, 1.717, z + 0.32);
    group.add(reading);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.006, 16), mats.ledWarm);
    bulb.position.set(-W + 0.36, 1.705, z + 0.32);
    group.add(bulb);
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.016, 20), mats.black);
    vent.position.set(-W + 0.36, 1.716, z + 0.62);
    group.add(vent);
  }
}

function addNearSill(group, mats, rearZ = CABIN_DIMENSIONS.rearZ) {
  const length = 3.925 - rearZ;
  const zCenter = (3.925 + rearZ) / 2;
  const sill = new THREE.Mesh(rbox(0.085, 0.42, length, 0.02, 2), mats.wall);
  sill.position.set(W, 0.21, zCenter);
  sill.castShadow = true;
  sill.receiveShadow = true;
  group.add(sill);

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, length), mats.trimWood);
  topTrim.position.set(W, 0.43, zCenter);
  group.add(topTrim);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, length), mats.redGloss);
  stripe.position.set(W + 0.045, 0.33, zCenter);
  group.add(stripe);

  const baseKick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, length), mats.navyPanel);
  baseKick.position.set(W + 0.012, 0.04, zCenter);
  group.add(baseKick);
}

function addRoofArches(group, mats, rearZ = CABIN_DIMENSIONS.rearZ) {
  const archZ = [];
  for (let z = 3.0; z > rearZ + 0.3; z -= 2.05) archZ.push(z);
  archZ.forEach((z) => {
    const points = [];
    for (let i = 0; i <= 14; i += 1) {
      const t = i / 14;
      const x = -W + t * W * 2;
      const y = 1.925 + 0.2 * Math.cos((x / W) * (Math.PI / 2));
      points.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.032, 8, false), mats.navyPanel);
    tube.castShadow = true;
    group.add(tube);
  });

  // Cabecera frontal con la marca corporativa
  const header = new THREE.Mesh(rbox(2.18, 0.17, 0.09, 0.04, 3), mats.navyPanel);
  header.position.set(0.05, 1.86, 3.92);
  header.castShadow = true;
  group.add(header);

  const brand = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.155), mats.signs.brand);
  brand.position.set(0.2, 1.86, 3.972);
  group.add(brand);

  const brandInner = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.135), mats.signs.brand);
  brandInner.position.set(0.16, 1.86, 3.868);
  brandInner.rotation.y = Math.PI;
  group.add(brandInner);

  // Remate trasero
  const rearHeader = new THREE.Mesh(rbox(2.2, 0.14, 0.09, 0.035, 3), mats.navyPanel);
  rearHeader.position.set(0.02, 1.9, rearZ + 0.04);
  group.add(rearHeader);
}

function addStairsLower(group, mats, signs, stairs) {
  const stepCount = 10;
  const run = (stairs.frontZ - stairs.rearZ) / stepCount;
  const rise = 0.19;
  const startZ = stairs.frontZ;
  const totalRun = stepCount * run;
  const totalRise = stepCount * rise;

  // Zanca / estructura inclinada
  const slopeAngle = Math.atan2(totalRise, totalRun);
  const slopeLength = Math.hypot(totalRun, totalRise);
  const centerZ = startZ - totalRun / 2;
  const centerY = totalRise / 2;

  for (const side of [-1, 1]) {
    const stringer = new THREE.Mesh(rbox(0.065, 0.24, slopeLength + 0.18, 0.02, 2), mats.navyPanel);
    stringer.position.set(STAIR_X + side * (STAIR_WIDTH / 2 + 0.035), centerY, centerZ);
    stringer.rotation.x = slopeAngle;
    stringer.castShadow = true;
    group.add(stringer);
  }

  // Escalones antideslizantes con nariz roja corporativa
  for (let i = 0; i < stepCount; i += 1) {
    const topY = (i + 1) * rise;
    const stepZ = startZ - (i + 0.5) * run;
    const tread = new THREE.Mesh(rbox(STAIR_WIDTH, 0.05, run + 0.03, 0.012, 2), mats.treadMetal);
    tread.position.set(STAIR_X, topY - 0.025, stepZ);
    tread.castShadow = true;
    tread.receiveShadow = true;
    group.add(tread);

    const nosing = new THREE.Mesh(rbox(STAIR_WIDTH, 0.022, 0.035, 0.008, 2), mats.redGloss);
    nosing.position.set(STAIR_X, topY + 0.004, stepZ + run / 2 - 0.016);
    group.add(nosing);

    const riser = new THREE.Mesh(new THREE.BoxGeometry(STAIR_WIDTH - 0.02, rise - 0.04, 0.032), mats.navyPanel);
    riser.position.set(STAIR_X, topY - rise / 2 - 0.01, stepZ + run / 2 - 0.012);
    riser.castShadow = true;
    group.add(riser);

    if (i < stepCount - 1) {
      const glow = new THREE.Mesh(new THREE.BoxGeometry(STAIR_WIDTH - 0.16, 0.012, 0.012), mats.ledWarm);
      glow.position.set(STAIR_X, topY - 0.01, stepZ + run / 2 + 0.018);
      group.add(glow);
    }
  }

  // Descanso superior y baranda de vidrio con pasamanos cromado
  const landing = new THREE.Mesh(rbox(STAIR_WIDTH + 0.04, 0.075, 0.42, 0.02, 2), mats.treadMetal);
  landing.position.set(STAIR_X, totalRise - 0.03, startZ - totalRun - 0.2);
  landing.castShadow = true;
  group.add(landing);

  const railGroup = new THREE.Group();
  railGroup.position.set(STAIR_X, centerY + 0.34, centerZ);
  railGroup.rotation.x = slopeAngle;
  group.add(railGroup);

  const railGlass = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.88, slopeLength - 0.35), mats.railGlass);
  railGlass.position.set(STAIR_WIDTH / 2 + 0.085, 0.45, 0);
  railGroup.add(railGlass);

  const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, slopeLength + 0.12, 20), mats.chrome);
  handrail.rotation.x = Math.PI / 2;
  handrail.position.set(STAIR_WIDTH / 2 + 0.085, 0.94, 0);
  handrail.castShadow = true;
  railGroup.add(handrail);

  for (const localZ of [-slopeLength / 2 + 0.08, 0, slopeLength / 2 - 0.08]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.92, 16), mats.chrome);
    post.position.set(STAIR_WIDTH / 2 + 0.085, 0.48, localZ);
    railGroup.add(post);
  }

  // Cabecera superior con letrero PISO 2
  const topHeader = new THREE.Mesh(rbox(1.02, 0.17, 0.08, 0.03, 3), mats.navyPanel);
  topHeader.position.set(STAIR_X, totalRise + 0.1, startZ - totalRun - 0.25);
  group.add(topHeader);

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.145), signs.stairsLower);
  sign.position.set(STAIR_X, totalRise + 0.095, startZ - totalRun - 0.205);
  group.add(sign);

  return { topPoint: new THREE.Vector3(STAIR_X, totalRise, startZ - totalRun) };
}

function addUpperStairwell(group, mats, signs, stairs) {
  const HOLE_Z_FRONT = stairs.frontZ;
  const HOLE_Z_REAR = stairs.rearZ;
  // Foso oscuro bajo el hueco de escaleras
  const shaftMat = mats.black;
  const shaftDepth = 1.9;
  const holeWidth = HOLE_X_MAX - HOLE_X_MIN;
  const holeDepth = HOLE_Z_FRONT - HOLE_Z_REAR;
  const holeCenterX = (HOLE_X_MIN + HOLE_X_MAX) / 2;
  const holeCenterZ = (HOLE_Z_FRONT + HOLE_Z_REAR) / 2;

  const bottom = new THREE.Mesh(new THREE.BoxGeometry(holeWidth + 0.04, 0.06, holeDepth + 0.04), shaftMat);
  bottom.position.set(holeCenterX, -shaftDepth, holeCenterZ);
  group.add(bottom);
  const shaftWallSpecs = [
    { w: 0.05, h: shaftDepth, d: holeDepth, x: HOLE_X_MIN - 0.025, z: holeCenterZ },
    { w: holeWidth, h: shaftDepth, d: 0.05, x: holeCenterX, z: HOLE_Z_REAR - 0.025 },
    { w: holeWidth, h: shaftDepth, d: 0.05, x: holeCenterX, z: HOLE_Z_FRONT + 0.025 },
  ];
  shaftWallSpecs.forEach((spec) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), mats.navyPanel);
    wall.position.set(spec.x, -shaftDepth / 2, spec.z);
    group.add(wall);
  });

  // Peldaños superiores que descienden hacia el primer piso
  const stairRun = (HOLE_Z_FRONT - HOLE_Z_REAR) / 10;
  const stairRise = 0.19;
  for (let i = 0; i < 10; i += 1) {
    const topY = -0.06 - i * stairRise;
    const stepZ = HOLE_Z_REAR + (i + 0.5) * stairRun;
    const tread = new THREE.Mesh(rbox(holeWidth - 0.09, 0.05, stairRun + 0.03, 0.012, 2), mats.treadMetal);
    tread.position.set(holeCenterX, topY - 0.025, stepZ);
    tread.castShadow = true;
    tread.receiveShadow = true;
    group.add(tread);
    const nosing = new THREE.Mesh(rbox(holeWidth - 0.1, 0.02, 0.03, 0.008, 2), mats.redGloss);
    nosing.position.set(holeCenterX, topY + 0.003, stepZ + stairRun / 2 - 0.012);
    group.add(nosing);
  }

  // Baranda de vidrio perimetral del hueco (lado pasillo y frente)
  const railHeight = 0.96;
  const glassSide = new THREE.Mesh(new THREE.BoxGeometry(0.018, railHeight, holeDepth), mats.railGlass);
  glassSide.position.set(HOLE_X_MIN - 0.015, railHeight / 2 + 0.02, holeCenterZ);
  group.add(glassSide);
  const glassFront = new THREE.Mesh(new THREE.BoxGeometry(holeWidth + 0.03, railHeight, 0.018), mats.railGlass);
  glassFront.position.set(holeCenterX, railHeight / 2 + 0.02, HOLE_Z_FRONT + 0.015);
  group.add(glassFront);

  const railTopSide = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, holeDepth + 0.04, 18), mats.chrome);
  railTopSide.rotation.x = Math.PI / 2;
  railTopSide.position.set(HOLE_X_MIN - 0.015, railHeight + 0.03, holeCenterZ);
  railTopSide.castShadow = true;
  group.add(railTopSide);

  const railTopFront = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, holeWidth + 0.06, 18), mats.chrome);
  railTopFront.rotation.z = Math.PI / 2;
  railTopFront.position.set(holeCenterX, railHeight + 0.03, HOLE_Z_FRONT + 0.015);
  railTopFront.castShadow = true;
  group.add(railTopFront);

  const postPositions = [
    [HOLE_X_MIN - 0.015, HOLE_Z_FRONT + 0.015],
    [HOLE_X_MIN - 0.015, holeCenterZ],
    [HOLE_X_MIN - 0.015, HOLE_Z_REAR],
    [HOLE_X_MAX - 0.02, HOLE_Z_FRONT + 0.015],
  ];
  postPositions.forEach(([x, z]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, railHeight + 0.04, 18), mats.chrome);
    post.position.set(x, (railHeight + 0.04) / 2, z);
    post.castShadow = true;
    group.add(post);
  });

  // Pasamanos interior siguiendo la pendiente
  const slopeAngle = Math.atan2(stairRise * 4, stairRun * 4);
  const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.65, 18), mats.chrome);
  handrail.rotation.x = Math.PI / 2 - slopeAngle;
  handrail.position.set(HOLE_X_MAX - 0.05, 0.32, holeCenterZ - 0.05);
  handrail.castShadow = true;
  group.add(handrail);

  // Letrero sobre la baranda
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.26), signs.stairsUpper);
  sign.position.set(holeCenterX, 0.66, HOLE_Z_FRONT + 0.034);
  group.add(sign);
}

function addBathroomPod(group, mats, signs) {
  const x = -0.63, z = 2.35, width = 0.86, depth = 1.58;
  const body = new THREE.Mesh(rbox(width, 2, depth, 0.055, 4), mats.pod);
  body.position.set(x, 1, z);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  for (const [height, y] of [[0.09, 0.045], [0.16, 1.95]]) {
    const trim = new THREE.Mesh(rbox(width + 0.03, height, depth + 0.03, 0.025, 3), mats.navyPanel);
    trim.position.set(x, y, z);
    group.add(trim);
  }
  const doorZ = z + depth / 2 + 0.012;
  const door = new THREE.Mesh(rbox(0.66, 1.64, 0.05, 0.04, 4), mats.podDoor);
  door.position.set(x, 1.02, doorZ);
  door.castShadow = true;
  group.add(door);
  const inset = new THREE.Mesh(rbox(0.48, 1.28, 0.018, 0.03, 3), mats.podInset);
  inset.position.set(x, 0.96, doorZ + 0.03);
  group.add(inset);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.028, 0.012), mats.redGloss);
  stripe.position.set(x, 1.655, doorZ + 0.036);
  group.add(stripe);
  const handlePlate = new THREE.Mesh(rbox(0.075, 0.27, 0.018, 0.02, 2), mats.trimMetal);
  handlePlate.position.set(x + 0.245, 1.03, doorZ + 0.04);
  group.add(handlePlate);
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.14, 4, 12), mats.chrome);
  handle.position.set(x + 0.245, 1.03, doorZ + 0.07);
  group.add(handle);
  for (let i = 0; i < 5; i++) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.014, 0.012), mats.darkMetal);
    slit.position.set(x, 0.28 + i * 0.036, doorZ + 0.034);
    group.add(slit);
  }
  for (const y of [0.48, 1.56]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 12), mats.trimMetal);
    hinge.position.set(x - 0.31, y, doorZ + 0.035);
    group.add(hinge);
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.172), signs.bath);
  sign.position.set(x, 1.55, doorZ + 0.043);
  group.add(sign);
  const indicator = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.018, 18), mats.redGloss);
  indicator.rotation.x = Math.PI / 2;
  indicator.position.set(x + 0.245, 1.48, doorZ + 0.047);
  group.add(indicator);
  const sideRail = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.5, 4, 12), mats.chrome);
  sideRail.position.set(x + width / 2 + 0.025, 1.1, z + 0.3);
  group.add(sideRail);
}

function addDeckFloor(group, mats, deck, layout) {
  const zFront = CABIN_DIMENSIONS.frontZ;
  const zRear = layout.rearZ;
  const zCenter = (zFront + zRear) / 2;
  const length = zFront - zRear;
  const deckCols = deck.xColumns;
  const seatHalf = deck.type === "vip" ? 0.29 : 0.24;
  const aisleSpan = deckCols[2] - seatHalf - (deckCols[1] + seatHalf);
  const aisleCenter = (deckCols[1] + seatHalf + (deckCols[2] - seatHalf)) / 2;
  const aisleWidth = Math.max(0.22, Math.min(0.5, aisleSpan * 0.82));

  if (deck.id === "lower") {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.1, length), mats.floor);
    floor.position.set(0, -0.05, zCenter);
    floor.receiveShadow = true;
    group.add(floor);
    addFloorRun(group, mats, {
      x: aisleCenter,
      width: aisleWidth,
      zStart: zFront - 0.18,
      zEnd: zRear + 0.16,
    });
    return;
  }

  // Segundo piso: piso con hueco para el pozo de escaleras
  const HOLE_Z_FRONT = layout.stairs.frontZ;
  const HOLE_Z_REAR = layout.stairs.rearZ;
  const holeWidth = HOLE_X_MAX - HOLE_X_MIN;
  const holeDepth = HOLE_Z_FRONT - HOLE_Z_REAR;
  const holeCenterX = (HOLE_X_MIN + HOLE_X_MAX) / 2;
  const holeCenterZ = (HOLE_Z_FRONT + HOLE_Z_REAR) / 2;

  const floorPieces = [
    // Delante del hueco (incluye casi todo el salón)
    { x: 0, z: (HOLE_Z_FRONT + zFront) / 2, w: W * 2, d: zFront - HOLE_Z_FRONT },
    // Detrás del hueco
    { x: 0, z: (zRear + HOLE_Z_REAR) / 2, w: W * 2, d: HOLE_Z_REAR - zRear },
    // Franja lateral izquierda del hueco
    { x: (-W + HOLE_X_MIN) / 2, z: holeCenterZ, w: HOLE_X_MIN + W, d: holeDepth },
    // Franja lateral derecha del hueco
    { x: (HOLE_X_MAX + W) / 2, z: holeCenterZ, w: W - HOLE_X_MAX, d: holeDepth },
  ];
  floorPieces.forEach((piece) => {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(piece.w, 0.1, piece.d), mats.floor);
    floor.position.set(piece.x, -0.05, piece.z);
    floor.receiveShadow = true;
    group.add(floor);
  });

  const frameMat = mats.trimMetal;
  const frameZ = [HOLE_Z_FRONT, HOLE_Z_REAR];
  frameZ.forEach((z) => {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(holeWidth + 0.04, 0.035, 0.045), frameMat);
    edge.position.set(holeCenterX, 0.012, z);
    group.add(edge);
  });
  [HOLE_X_MIN, HOLE_X_MAX].forEach((x) => {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, holeDepth + 0.04), frameMat);
    edge.position.set(x, 0.012, holeCenterZ);
    group.add(edge);
  });

  addFloorRun(group, mats, {
    x: aisleCenter,
    width: aisleWidth,
    zStart: zFront - 0.18,
    zEnd: zRear + 0.16,
  });
}

function addLights(group, mats, shadowMapSize) {
  const directional = new THREE.DirectionalLight(0xfff0da, 3.1);
  directional.position.set(-4.6, 5.4, 2.8);
  directional.target.position.set(0.5, 0.45, -0.9);
  directional.castShadow = true;
  directional.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  directional.shadow.camera.left = -5.4;
  directional.shadow.camera.right = 5.4;
  directional.shadow.camera.top = 4.6;
  directional.shadow.camera.bottom = -4.6;
  directional.shadow.camera.near = 0.5;
  directional.shadow.camera.far = 20;
  directional.shadow.bias = -0.0006;
  directional.shadow.normalBias = 0.035;
  directional.shadow.radius = 3;
  group.add(directional);
  group.add(directional.target);

  const fill = new THREE.DirectionalLight(0xbcd8ff, 0.75);
  fill.position.set(4.5, 3.2, 3.0);
  fill.target.position.set(0, 0.7, -1.2);
  group.add(fill);
  group.add(fill.target);

  // Franjas LED principales (luz de área para reflejos suaves en cuero y tejido)
  const rectDefs = [
    { x: -0.45, y: 1.68, z: -0.8, w: 7.6, h: 0.18, intensity: 5.4 },
    { x: 0.55, y: 1.68, z: -0.8, w: 7.4, h: 0.16, intensity: 3.6 },
  ];
  rectDefs.forEach((def) => {
    const rect = new THREE.RectAreaLight(0xe8f2ff, def.intensity, def.w, def.h);
    rect.position.set(def.x, def.y, def.z);
    rect.lookAt(def.x * 0.3, 0.15, def.z);
    group.add(rect);
  });

  // Luz cálida ambiental
  const rearWarm = new THREE.PointLight(0xffe1bd, 9, 5.5, 2);
  rearWarm.position.set(0, 1.78, 2.35);
  group.add(rearWarm);

  const rearCool = new THREE.PointLight(0xa9c9ef, 3.5, 4.5, 2);
  rearCool.position.set(0.55, 1.55, 2.1);
  group.add(rearCool);
}

export function buildDeckCabin({ deck, layout, materials, textures, shadowMapSize = 2048 }) {
  const group = new THREE.Group();
  group.name = `cabin-${deck.id}`;
  if (deck.id === "lower") layout = { ...layout, rearZ: layout.lowerRearZ };

  addDeckFloor(group, materials, deck, layout);
  addWindowWall(group, materials, textures, layout.rearZ);
  addLuggageRacks(group, materials, layout.rearZ);
  addNearSill(group, materials, layout.rearZ);
  addRoofArches(group, materials, layout.rearZ);

  if (deck.id === "lower") {
    addStairsLower(group, materials, materials.signs, layout.lowerStairs);
    addBathroomPod(group, materials, materials.signs);
  } else {
    addUpperStairwell(group, materials, materials.signs, layout.stairs);
  }

  addLights(group, materials, shadowMapSize);

  // Iluminación ambiental rellena únicamente la cabina
  const hemi = new THREE.HemisphereLight(0xdbe9fb, 0x1c2838, 0.55);
  group.add(hemi);

  return group;
}

// The enclosure is shown from inside the cabin and removed in the overview.
export function buildInteriorEnclosure(materials, textures, rearZ = CABIN_DIMENSIONS.rearZ) {
  const enclosure = new THREE.Group();
  const rightWall = new THREE.Group();
  addWindowWall(rightWall, materials, textures, rearZ);
  rightWall.traverse(object => {
    if (object.isMesh && object.material === materials.exterior) object.visible = false;
  });
  rightWall.scale.x = -1;
  enclosure.add(rightWall);

  const vertices = [];
  const indices = [];
  const segments = 24;
  for (let i = 0; i <= segments; i++) {
    const x = -W + 2 * W * i / segments;
    const y = 1.98 + 0.2 * Math.cos(x / W * Math.PI / 2);
    vertices.push(x, y, rearZ, x, y, CABIN_DIMENSIONS.frontZ);
    if (i < segments) {
      const n = i * 2;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const ceilingMaterial = materials.wall.clone();
  ceilingMaterial.side = THREE.DoubleSide;
  const ceiling = new THREE.Mesh(geometry, ceilingMaterial);
  ceiling.receiveShadow = true;
  enclosure.add(ceiling);

  for (let z = 3.35; z > rearZ + 0.4; z -= 1.1) {
    const panel = new THREE.Mesh(rbox(0.48, 0.035, 0.94, 0.015, 2), materials.wallShade);
    panel.position.set(0, 2.15, z);
    enclosure.add(panel);
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(rbox(0.055, 0.018, 0.88, 0.008, 2), materials.ledWarm);
      strip.position.set(side * 0.32, 2.115, z);
      enclosure.add(strip);
    }
    const vent = new THREE.Mesh(rbox(0.2, 0.018, 0.17, 0.025, 2), materials.navyPanel);
    vent.position.set(0, 2.123, z);
    enclosure.add(vent);
    for (let i = 0; i < 4; i++) {
      const grille = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.009, 0.008), materials.trimMetal);
      grille.position.set(0, 2.11, z - 0.045 + i * 0.03);
      enclosure.add(grille);
    }
  }
  return enclosure;
}
