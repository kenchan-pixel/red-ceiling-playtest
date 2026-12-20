// Procedural Boreal Strait basalt fjord terrain, unified heightfield collision,
// arctic sea, CV-14 Borealis carrier, Boreal Airbase, and Red Ceiling radar net.

import * as THREE from '../vendor/three.module.min.js';
import { FT_TO_M } from './missions-data.js';

export const WORLD_BOUNDS = {
  minX: -4600,
  maxX: 4600,
  minZ: -11600,
  maxZ: 2400,
};

export const GEAR_CLEARANCE = 2.01; // Matches main wheel lowest point in aircraft-mesh.js.

const CARRIER_POS = { x: 0, y: 0, z: 700 };
const CARRIER_DECK_Y = 20.0;
const AIRBASE_POS = { x: 0, y: 14.0, z: -9800 };

// Unified arresting wire world Z coordinates (deck center z=700 + local [48, 64, 80, 96]).
export const WIRE_LOCAL_Z = [48, 64, 80, 96];
export const WIRE_WORLD_Z = WIRE_LOCAL_Z.map((lz) => CARRIER_POS.z + lz); // [748, 764, 780, 796]

const TERRAIN_WIDTH = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;   // 9200
const TERRAIN_LENGTH = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;  // 14000
const TERRAIN_CENTER_Z = (WORLD_BOUNDS.minZ + WORLD_BOUNDS.maxZ) * 0.5; // -4600
const SEG_X = 144;
const SEG_Z = 192;
const CELL_X = TERRAIN_WIDTH / SEG_X;
const CELL_Z = TERRAIN_LENGTH / SEG_Z;

function smoothstep01(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function getCarrierDeckInfo() {
  return {
    x: CARRIER_POS.x,
    z: CARRIER_POS.z,
    deckY: CARRIER_DECK_Y,
    halfWidth: 32,
    bowZ: CARRIER_POS.z - 160,    // +540
    sternZ: CARRIER_POS.z + 160,  // +860
    touchdownZ: WIRE_WORLD_Z[2],  // +780 (exact #3 wire center!)
    catapultStartZ: CARRIER_POS.z - 60, // +640
    catapultX: -7.5,
    wireZ: WIRE_WORLD_Z,
    approachHeadingDeg: 0,
    glideSlopeDeg: 3.8,
  };
}

export function getCarrierIslandBox() {
  return {
    minX: CARRIER_POS.x + 18.5,
    maxX: CARRIER_POS.x + 31.5,
    minY: CARRIER_DECK_Y,
    maxY: CARRIER_DECK_Y + 42,
    minZ: CARRIER_POS.z - 36,
    maxZ: CARRIER_POS.z + 12,
  };
}

export function getCarrierHullBox() {
  return {
    minX: CARRIER_POS.x - 24,
    maxX: CARRIER_POS.x + 24,
    minY: 0,
    maxY: CARRIER_DECK_Y - 0.6,
    minZ: CARRIER_POS.z - 148,
    maxZ: CARRIER_POS.z + 156,
  };
}

export function getAirbaseInfo() {
  return {
    x: AIRBASE_POS.x,
    z: AIRBASE_POS.z,
    elevation: AIRBASE_POS.y,
    halfWidth: 23,
    northZ: AIRBASE_POS.z - 520,   // -10320
    southZ: AIRBASE_POS.z + 520,   // -9280
    touchdownZ: AIRBASE_POS.z + 320, // -9480 when approaching northbound (RWY 36)
    approachHeadingDeg: 0,
    glideSlopeDeg: 3.5,
  };
}

export function getApproachReference(preferredSite = 'carrier', southbound = false) {
  if (preferredSite === 'airbase') {
    const base = getAirbaseInfo();
    return {
      site: 'airbase',
      label: 'BOREAL BASE',
      x: base.x,
      surfaceY: base.elevation,
      aimY: base.elevation + GEAR_CLEARANCE,
      touchdownZ: southbound ? base.z - 320 : base.touchdownZ,
      approachHeadingDeg: southbound ? 180 : base.approachHeadingDeg,
      dirZ: southbound ? 1 : -1,
      glideSlopeDeg: base.glideSlopeDeg,
    };
  }
  const deck = getCarrierDeckInfo();
  return {
    site: 'carrier',
    label: 'CV-14 BOREALIS',
    x: deck.x,
    surfaceY: deck.deckY,
    aimY: deck.deckY + GEAR_CLEARANCE,
    touchdownZ: deck.touchdownZ,
    approachHeadingDeg: deck.approachHeadingDeg,
    dirZ: -1,
    glideSlopeDeg: deck.glideSlopeDeg,
  };
}

export function getFjordCenterX(z) {
  if (z >= 300 || z <= -7600) return 0;
  // Ascending smoothstep edges only (never inverted).
  const blendIn = 1.0 - smoothstep01(-700, 300, z);
  const blendOut = smoothstep01(-7600, -5900, z);
  const sway = Math.sin(z * 0.00145) * 145 + Math.cos(z * 0.00062) * 70;
  return sway * blendIn * blendOut;
}

export function getFjordHalfWidth(z) {
  // Smooth continuous transition from southern sea into canyon (zero step cliff discontinuity!).
  const canyonBase = 340 + 95 * Math.sin(z * 0.0011 + 0.6);
  const southBlend = smoothstep01(-200, 1050, z);
  const widthWithSouth = THREE.MathUtils.lerp(canyonBase, 2400, southBlend);

  if (z < -5800 && z > -8900) {
    const basin = Math.sin(((z + 5800) / -3100) * Math.PI);
    return canyonBase + basin * 1450;
  }
  if (z <= -8900) {
    const baseBlend = 1.0 - smoothstep01(-9350, -8900, z);
    return THREE.MathUtils.lerp(460, 1150, baseBlend);
  }
  return widthWithSouth;
}

function fbmHeight(x, z) {
  const n1 = Math.sin(x * 0.0011 + 0.4) * Math.cos(z * 0.0009 - 0.3);
  const n2 = Math.sin(x * 0.0028 - z * 0.0019) * 0.48;
  const n3 = Math.cos(x * 0.0065 + z * 0.0052) * 0.24;
  const n4 = Math.abs(Math.sin(x * 0.012 - z * 0.011)) * 0.14;
  return 0.5 + (n1 * 0.55 + n2 + n3 + n4) * 0.45;
}

function rawAnalyticalHeight(x, z) {
  if (z > 480) {
    const seaFade = smoothstep01(480, 1250, z);
    const farIslands = Math.abs(x) > 1950 ? Math.min(260, (Math.abs(x) - 1950) * 0.22) * fbmHeight(x, z) : -12;
    return THREE.MathUtils.lerp(-14, farIslands, seaFade);
  }

  const dxBase = Math.abs(x - AIRBASE_POS.x);
  const dzBase = Math.abs(z - AIRBASE_POS.z);
  if (dxBase < 420 && dzBase < 760) {
    return AIRBASE_POS.y;
  }

  const centerX = getFjordCenterX(z);
  const halfW = getFjordHalfWidth(z);
  const distFromCenter = Math.abs(x - centerX);

  if (distFromCenter < halfW * 0.72) {
    return -12;
  }

  const wallT = THREE.MathUtils.clamp((distFromCenter - halfW * 0.72) / 280, 0, 1);
  const cliffProfile = Math.pow(wallT, 0.72);
  const ridgeBoost = Math.min(1.0, Math.max(0, (distFromCenter - halfW) / 1400));
  const detail = fbmHeight(x, z);
  let h = -12 + cliffProfile * (260 + detail * 380) + ridgeBoost * (180 + detail * 340);

  if (dxBase < 920 && dzBase < 1260) {
    const bx = THREE.MathUtils.clamp((dxBase - 420) / 500, 0, 1);
    const bz = THREE.MathUtils.clamp((dzBase - 760) / 500, 0, 1);
    const blend = Math.max(bx, bz);
    h = THREE.MathUtils.lerp(AIRBASE_POS.y, h, blend * blend);
  }

  return h;
}

// Single-source-of-truth heightfield grid shared identically by Three.js mesh AND collision queries!
const HEIGHT_GRID = new Float32Array((SEG_X + 1) * (SEG_Z + 1));
for (let iz = 0; iz <= SEG_Z; iz++) {
  const z = WORLD_BOUNDS.minZ + iz * CELL_Z;
  for (let ix = 0; ix <= SEG_X; ix++) {
    const x = WORLD_BOUNDS.minX + ix * CELL_X;
    HEIGHT_GRID[iz * (SEG_X + 1) + ix] = rawAnalyticalHeight(x, z);
  }
}

function sampleGrid(ix, iz) {
  return HEIGHT_GRID[iz * (SEG_X + 1) + ix];
}

// Exact PlaneGeometry two-triangle interpolation matching Three.js vertex winding.
// PlaneGeometry splits each quad (a=0,0; b=1,0; c=0,1; d=1,1) along diagonal (b - c).
export function getTerrainHeight(x, z) {
  if (x < WORLD_BOUNDS.minX || x > WORLD_BOUNDS.maxX || z < WORLD_BOUNDS.minZ || z > WORLD_BOUNDS.maxZ) {
    return -12; // Open ocean outside rendered bounds — zero invisible mountains!
  }
  const fx = (x - WORLD_BOUNDS.minX) / CELL_X;
  const fz = (z - WORLD_BOUNDS.minZ) / CELL_Z;
  const ix = Math.min(SEG_X - 1, Math.max(0, Math.floor(fx)));
  const iz = Math.min(SEG_Z - 1, Math.max(0, Math.floor(fz)));
  const u = fx - ix;
  const v = fz - iz;

  const h00 = sampleGrid(ix, iz);
  const h10 = sampleGrid(ix + 1, iz);
  const h01 = sampleGrid(ix, iz + 1);
  const h11 = sampleGrid(ix + 1, iz + 1);

  // Diagonal split matches PlaneGeometry rotated -PI/2 around X (where +v corresponds to +z).
  if (u + v <= 1.0) {
    return h00 + (h10 - h00) * u + (h01 - h00) * v;
  }
  return h11 + (h01 - h11) * (1.0 - u) + (h10 - h11) * (1.0 - v);
}

export function getSurfaceNormal(x, z, out = new THREE.Vector3()) {
  const e = 8.0;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  return out.set(hL - hR, 2 * e, hD - hU).normalize();
}

function createBasaltGrainTexture() {
  // Proper seeded 512x512 fractured basalt + horizontal sedimentary strata texture (no modulo repeat!).
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c8d4de';
  ctx.fillRect(0, 0, size, size);

  let seed = 48151623;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Sedimentary horizontal mineral bands.
  for (let y = 0; y < size; y += 3) {
    const band = 188 + Math.round(Math.sin(y * 0.08) * 18 + (rand() - 0.5) * 28);
    ctx.fillStyle = `rgb(${band},${band + 4},${band + 10})`;
    ctx.fillRect(0, y, size, 3);
  }
  // Vertical basalt joint fissures.
  ctx.strokeStyle = 'rgba(62, 74, 86, 0.28)';
  for (let i = 0; i < 140; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const h = 18 + rand() * 72;
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (rand() - 0.5) * 8, y0 + h);
    ctx.stroke();
  }
  // Fine rock micro-speckle.
  for (let i = 0; i < 7500; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = 165 + Math.floor(rand() * 82);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.48)`;
    ctx.fillRect(x, y, 1 + Math.floor(rand() * 3), 1 + Math.floor(rand() * 3));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 24);
  return tex;
}

function createShoreMaskTexture() {
  // Precompute 128x128 shoreline proximity mask from single-source-of-truth HEIGHT_GRID.
  const w = 128;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  for (let iz = 0; iz < h; iz++) {
    const z = WORLD_BOUNDS.minZ + (iz / (h - 1)) * TERRAIN_LENGTH;
    for (let ix = 0; ix < w; ix++) {
      const x = WORLD_BOUNDS.minX + (ix / (w - 1)) * TERRAIN_WIDTH;
      const th = getTerrainHeight(x, z);
      // Encode proximity: 1.0 near/above shoreline (h >= -4), fading to 0.0 in deep water (h <= -12).
      const prox = THREE.MathUtils.clamp((th + 11.8) / 14.0, 0, 1);
      // Extra sample check for surf band near actual dry banks.
      const nearLand = Math.max(
        getTerrainHeight(x + 36, z),
        getTerrainHeight(x - 36, z),
        getTerrainHeight(x, z + 36),
        getTerrainHeight(x, z - 36),
      ) > -0.5 ? 1 : 0;
      const idx = (iz * w + ix) * 4;
      data[idx] = Math.round(prox * 255);
      data[idx + 1] = nearLand * 255;
      data[idx + 2] = 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createCarrierDeckTexture() {
  const w = 1024;
  const h = 2048;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Weathered non-skid charcoal flight deck base.
  ctx.fillStyle = '#26323d';
  ctx.fillRect(0, 0, w, h);

  let seed = 771122;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Welded steel deck plates.
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y, w, 64);
    ctx.fillStyle = 'rgba(10,16,22,0.34)';
    ctx.fillRect(0, y, w, 2);
  }
  for (let x = 0; x < w; x += 128) {
    ctx.fillStyle = 'rgba(10,16,22,0.22)';
    ctx.fillRect(x, 0, 2, h);
  }
  // Subtle non-skid grain speckle & tie-down padeyes.
  for (let i = 0; i < 6500; i++) {
    const v = 30 + Math.floor(rand() * 44);
    ctx.fillStyle = `rgba(${v},${v + 8},${v + 16},0.22)`;
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
  ctx.fillStyle = 'rgba(14, 20, 26, 0.55)';
  for (let y = 120; y < h - 80; y += 96) {
    for (let x = 84; x < w - 84; x += 96) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Heavy rubber tire-skid accumulation in landing touchdown box.
  for (let i = 0; i < 42; i++) {
    const sx = w * (0.41 + rand() * 0.18);
    const sy = h * (0.46 + rand() * 0.34);
    const len = 70 + rand() * 210;
    ctx.fillStyle = `rgba(10, 12, 16, ${0.14 + rand() * 0.22})`;
    ctx.fillRect(sx, sy, 5 + rand() * 9, len);
  }

  // Pre-baked floodlight glow pools along landing area & starboard island deck apron.
  const drawPool = (px, py, rad, col) => {
    const g = ctx.createRadialGradient(px, py, 16, px, py, rad);
    g.addColorStop(0.0, col);
    g.addColorStop(1.0, 'rgba(38,50,61,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  };
  drawPool(w * 0.50, h * 0.72, 340, 'rgba(182, 224, 255, 0.22)');
  drawPool(w * 0.76, h * 0.46, 280, 'rgba(255, 224, 178, 0.18)');
  drawPool(w * 0.37, h * 0.26, 210, 'rgba(170, 226, 255, 0.16)');

  // Outer white deck boundary & crisp yellow foul lines.
  ctx.strokeStyle = '#edf3f8';
  ctx.lineWidth = 10;
  ctx.strokeRect(44, 40, w - 88, h - 80);

  ctx.strokeStyle = '#f5c74c';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(w * 0.30, 220);
  ctx.lineTo(w * 0.30, h - 60);
  ctx.moveTo(w * 0.70, 220);
  ctx.lineTo(w * 0.70, h - 60);
  ctx.stroke();

  // Dashed high-vis landing centerline.
  ctx.strokeStyle = '#f8fbff';
  ctx.setLineDash([56, 42]);
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(w * 0.50, 230);
  ctx.lineTo(w * 0.50, h - 80);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arresting wire zone stripes mapped directly from WIRE_LOCAL_Z over deck length 320m (-160..+160).
  const firstY = ((WIRE_LOCAL_Z[0] + 160) / 320) * h;
  const lastY = ((WIRE_LOCAL_Z[3] + 160) / 320) * h;
  ctx.fillStyle = 'rgba(255, 200, 72, 0.18)';
  ctx.fillRect(w * 0.31, firstY - 40, w * 0.38, lastY - firstY + 80);

  ctx.strokeStyle = '#e0eaf2';
  ctx.lineWidth = 8;
  for (const lz of WIRE_LOCAL_Z) {
    const wy = ((lz + 160) / 320) * h;
    ctx.beginPath();
    ctx.moveTo(w * 0.25, wy);
    ctx.lineTo(w * 0.75, wy);
    ctx.stroke();
  }

  // Twin bow catapult tracks.
  ctx.strokeStyle = '#aebfd0';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(w * 0.37, 56);
  ctx.lineTo(w * 0.37, 720);
  ctx.moveTo(w * 0.61, 56);
  ctx.lineTo(w * 0.61, 720);
  ctx.stroke();

  // Bold bow pennant number '14'.
  ctx.fillStyle = '#f2f7fc';
  ctx.font = 'bold 184px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('14', w * 0.5, 360);

  // Stern threshold chevrons.
  ctx.fillStyle = '#f2f7fc';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(w * 0.32 + i * 64, h - 134, 34, 76);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRunwayTexture() {
  const w = 512;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#252c34';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#e8eff5';
  ctx.fillRect(28, 0, 12, h);
  ctx.fillRect(w - 40, 0, 12, h);

  ctx.setLineDash([42, 34]);
  ctx.strokeStyle = '#f4f8fc';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(w / 2, 40);
  ctx.lineTo(w / 2, h - 40);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#e8eff5';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(62 + i * 68, 30, 38, 92);
    ctx.fillRect(62 + i * 68, h - 122, 38, 92);
  }

  ctx.fillStyle = '#eef5fb';
  ctx.font = 'bold 84px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('18', w / 2, 220);
  ctx.save();
  ctx.translate(w / 2, h - 200);
  ctx.rotate(Math.PI);
  ctx.fillText('36', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class WorldTerrain {
  constructor(scene) {
    this.scene = scene;
    this.radarCeilingFt = 900;
    this.time = 0;
    this.papiLamps = [];
    this.airbasePapiLamps = [];
    this.airbaseNorthPapiLamps = [];
    this.glideGates = [];
    this.radarSpinMesh = null;
    this.meatballLamp = null;
    this.deckHeaveM = 0;
    this.deckPitchRad = 0;
    this.seaState = 0;

    this.buildTerrainMesh();
    this.buildWaterPlane();
    this.buildIcebergs();
    this.buildCarrier();
    this.buildAirbase();
    this.buildApproachGates();
    this.buildRedCeilingNet();
  }

  buildTerrainMesh() {
    const geo = new THREE.PlaneGeometry(TERRAIN_WIDTH, TERRAIN_LENGTH, SEG_X, SEG_Z);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, TERRAIN_CENTER_Z);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const nTmp = new THREE.Vector3();

    const colBasalt = new THREE.Color('#344657');
    const colSlate = new THREE.Color('#64798b');
    const colSnow = new THREE.Color('#e3eef5');
    const colGlacier = new THREE.Color('#8ec0d6');
    const colOut = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ix = Math.round((x - WORLD_BOUNDS.minX) / CELL_X);
      const iz = Math.round((z - WORLD_BOUNDS.minZ) / CELL_Z);
      const h = sampleGrid(Math.max(0, Math.min(SEG_X, ix)), Math.max(0, Math.min(SEG_Z, iz)));
      pos.setY(i, h);

      getSurfaceNormal(x, z, nTmp);
      const flatness = nTmp.y;

      if (h < 18) {
        colOut.copy(colGlacier).lerp(colBasalt, 0.32);
      } else if (flatness < 0.72) {
        const t = THREE.MathUtils.clamp((h - 20) / 360, 0, 1);
        colOut.copy(colBasalt).lerp(colSlate, t * 0.72);
        if (flatness > 0.50 && h > 130) {
          colOut.lerp(colSnow, (flatness - 0.50) * 2.2);
        }
      } else {
        const snowMix = THREE.MathUtils.clamp((h - 32) / 140, 0.42, 1.0);
        colOut.copy(colSlate).lerp(colSnow, snowMix);
      }

      colors[i * 3] = colOut.r;
      colors[i * 3 + 1] = colOut.g;
      colors[i * 3 + 2] = colOut.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: createBasaltGrainTexture(),
      roughness: 0.86,
      metalness: 0.05,
      flatShading: false,
    });
    // World-space stratified basalt cliffs + snow-dusted ledges (keeps HEIGHT_GRID untouched!).
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWp;\nvarying vec3 vTerrainWn;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvTerrainWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerrainWn = normalize(mat3(modelMatrix) * objectNormal);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vTerrainWp;
          varying vec3 vTerrainWn;
          float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
          float tNoise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x), u.y);
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 tN = normalize(vTerrainWn);
          float nXZ = tNoise(vTerrainWp.xz * 0.0045) * 0.65 + tNoise(vTerrainWp.xz * 0.017) * 0.35;
          vec2 face = vec2(vTerrainWp.z + vTerrainWp.x * 0.71, vTerrainWp.y + vTerrainWp.x * 0.24);
          float fissure = tNoise(face * vec2(0.12,0.018) + nXZ * 4.0);
          float grain = tNoise(face * 0.16);
          float strata = sin(vTerrainWp.y * 0.16 + nXZ * 7.8 + fissure * 2.6);
          vec3 basaltCol = vec3(0.042, 0.068, 0.098);
          vec3 slateCol = vec3(0.140, 0.195, 0.258);
          vec3 snowCol = vec3(0.76, 0.85, 0.92);
          float snowMask = smoothstep(105.0, 340.0, vTerrainWp.y + (nXZ - 0.5) * 140.0) * smoothstep(0.32, 0.78, tN.y);
          float ledgeSnow = smoothstep(0.56, 0.82, tN.y) * smoothstep(26.0, 95.0, vTerrainWp.y) * 0.55;
          vec3 rockAlbedo = mix(basaltCol, slateCol, clamp(0.45 + 0.28 * strata + (nXZ - 0.5) * 0.35, 0.0, 1.0));
          rockAlbedo *= 0.44 + fissure * 0.85 + grain * 0.32;
          ledgeSnow = max(ledgeSnow, smoothstep(0.68,0.85,fissure * 0.54 + grain * 0.14 + tN.y * 0.44) * smoothstep(12.0,135.0,vTerrainWp.y));
          vec3 shelfTint = mix(vec3(0.16, 0.39, 0.46), rockAlbedo, smoothstep(-2.0, 12.0 + grain * 6.0, vTerrainWp.y));
          diffuseColor.rgb = mix(shelfTint, snowCol, clamp(max(snowMask, ledgeSnow), 0.0, 1.0));`,
        );
    };

    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);
  }

  buildWaterPlane() {
    this.shoreTex = createShoreMaskTexture();
    this.waterUniforms = {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color('#092433') },
      uShallowColor: { value: new THREE.Color('#1f5566') },
      uSunColor: { value: new THREE.Color('#ffe0b3') },
      uSunDir: { value: new THREE.Vector3(-0.42, 0.24, -0.87).normalize() },
      uFogColor: { value: new THREE.Color('#56708a') },
      uFogDensity: { value: 0.000155 },
      uShoreTex: { value: this.shoreTex },
      uWorldMin: { value: new THREE.Vector2(WORLD_BOUNDS.minX, WORLD_BOUNDS.minZ) },
      uWorldSize: { value: new THREE.Vector2(TERRAIN_WIDTH, TERRAIN_LENGTH) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(dot(wp.xz, vec2(0.019, 0.014)) + uTime * 0.85) * 0.42;
          float w2 = cos(dot(wp.xz, vec2(-0.013, 0.025)) + uTime * 0.65) * 0.30;
          wp.y += w1 + w2;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform sampler2D uShoreTex;
        uniform vec2 uWorldMin;
        uniform vec2 uWorldSize;
        varying vec3 vWorldPos;

        float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Dual scrolling noise layers (18m and 65m scales) for organic arctic swell — zero sine carpet!
          vec2 uv1 = p * 0.055 + vec2(uTime * 0.22, uTime * 0.14);
          vec2 uv2 = p * 0.015 + vec2(-uTime * 0.09, uTime * 0.16);
          float n1x = wNoise(uv1 + vec2(0.35, 0.0)) - wNoise(uv1 - vec2(0.35, 0.0));
          float n1z = wNoise(uv1 + vec2(0.0, 0.35)) - wNoise(uv1 - vec2(0.0, 0.35));
          float n2x = wNoise(uv2 + vec2(0.45, 0.0)) - wNoise(uv2 - vec2(0.45, 0.0));
          float n2z = wNoise(uv2 + vec2(0.0, 0.45)) - wNoise(uv2 - vec2(0.0, 0.45));
          vec3 N = normalize(vec3(n1x * 0.24 + n2x * 0.30, 1.0, n1z * 0.24 + n2z * 0.30));

          float ndv = max(dot(N, V), 0.0);
          float F = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
          vec3 reflSky = mix(uFogColor * 0.85, uShallowColor * 1.65, clamp(N.y, 0.0, 1.0));
          vec3 col = mix(uDeepColor, uShallowColor, clamp(0.25 + n2x * 0.6 + F * 0.45, 0.0, 1.0));
          col = mix(col, reflSky, F * 0.68);

          vec3 H = normalize(normalize(uSunDir) + V);
          float nh = max(dot(N, H), 0.0);
          float glint = 0.28 * pow(nh, 64.0) + 1.45 * pow(nh, 320.0);
          float ripple = wNoise(p * vec2(0.16,0.81) + vec2(n1z,uTime*0.68));
          col += uSunColor * glint * (0.28 + ripple * 1.5);
          col += vec3(0.13,0.26,0.32) * smoothstep(0.76,0.98,ripple) * (0.24 + n1z * 0.2);

          // Shoreline surf & thin glacial shelf ice from precomputed HEIGHT_GRID mask.
          vec2 sUv = (p - uWorldMin) / uWorldSize;
          if (sUv.x >= 0.0 && sUv.x <= 1.0 && sUv.y >= 0.0 && sUv.y <= 1.0) {
            vec4 sm = texture2D(uShoreTex, sUv);
            float surf = smoothstep(0.55, 0.92, sm.r + (n1x - 0.1) * 0.18) * sm.g;
            float iceBand = smoothstep(0.22, 0.58, sm.r) * (0.45 + 0.55 * wNoise(p * 0.032));
            col = mix(col, vec3(0.54, 0.72, 0.82), iceBand * 0.26);
            col = mix(col, vec3(0.84, 0.92, 0.97), surf * 0.52);
          }

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.95));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const waterGeo = new THREE.PlaneGeometry(34000, 34000, 48, 48);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(waterGeo, mat);
    this.waterMesh.position.set(0, 0, -4500);
    this.scene.add(this.waterMesh);
  }

  buildIcebergs() {
    // 3 distinct irregular faceted iceberg geometries batched via InstancedMesh (3 draw calls!).
    const makeBergGeo = (variant) => {
      const geo = new THREE.DodecahedronGeometry(1, variant === 2 ? 1 : 0);
      const pos = geo.attributes.position;
      const col = new Float32Array(pos.count * 3);
      const topC = new THREE.Color('#ebf4fa');
      const sideC = new THREE.Color('#9ecce0');
      const baseC = new THREE.Color('#27506a');
      const tmp = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const jag = 0.84 + 0.34 * Math.abs(Math.sin(vx * 3.1 + variant * 2.1 + vz * 2.7));
        const ny = vy > 0.35 ? 0.62 + (vy - 0.35) * 0.45 : vy * 0.95;
        pos.setXYZ(i, vx * jag, ny, vz * (0.9 + 0.25 * Math.cos(vy * 3.4 - variant)));
        if (vy > 0.32) tmp.copy(topC);
        else if (vy > -0.15) tmp.copy(sideC);
        else tmp.copy(baseC);
        col[i * 3] = tmp.r;
        col[i * 3 + 1] = tmp.g;
        col[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      return geo;
    };

    const iceMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.06,
      flatShading: true,
    });
    const buckets = [[], [], []];

    let seed = 9001;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 64; i++) {
      const z = 1900 - rand() * 9800;
      const center = getFjordCenterX(z);
      const halfW = getFjordHalfWidth(z);
      let x = center + (rand() - 0.5) * halfW * 1.15;
      if (z > 200 && z < 2600 && Math.abs(x) < 180) {
        x = Math.sign(x || 1) * (220 + rand() * 680);
      }
      const s = 10 + rand() * 34;
      dummy.position.set(x, s * 0.04, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s * (0.9 + rand() * 0.6), s * (0.19 + rand() * 0.25), s * (0.8 + rand() * 0.7));
      dummy.updateMatrix();
      buckets[i % 3].push(dummy.matrix.clone());
    }

    for (let b = 0; b < 3; b++) {
      if (buckets[b].length === 0) continue;
      const im = new THREE.InstancedMesh(makeBergGeo(b), iceMat, buckets[b].length);
      buckets[b].forEach((m, idx) => im.setMatrixAt(idx, m));
      im.instanceMatrix.needsUpdate = true;
      this.scene.add(im);
    }
  }

  buildCarrier() {
    const carrier = new THREE.Group();
    carrier.position.set(CARRIER_POS.x, 0, CARRIER_POS.z);

    const hullMat = new THREE.MeshStandardMaterial({ color: '#394654', roughness: 0.68, metalness: 0.35 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(44, 22, 290), hullMat);
    hull.position.set(0, 8, 8);
    carrier.add(hull);

    const deckSkirt = new THREE.Mesh(new THREE.BoxGeometry(64, 3.2, 320), hullMat);
    deckSkirt.position.set(0, CARRIER_DECK_Y - 1.8, 0);
    carrier.add(deckSkirt);

    const deckMat = new THREE.MeshStandardMaterial({
      map: createCarrierDeckTexture(),
      roughness: 0.72,
      metalness: 0.2,
    });
    const deckSurface = new THREE.Mesh(new THREE.PlaneGeometry(64, 320), deckMat);
    deckSurface.rotation.x = -Math.PI / 2;
    deckSurface.position.set(0, CARRIER_DECK_Y, 0);
    carrier.add(deckSurface);

    // 4 visible steel arresting wires + deck sheaves matching WIRE_LOCAL_Z & texture stripes identically!
    const wireMat = new THREE.MeshStandardMaterial({ color: '#d4e2ee', metalness: 0.88, roughness: 0.20 });
    const sheaveGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 10);
    for (const lz of WIRE_LOCAL_Z) {
      const wire = new THREE.Mesh(new THREE.BoxGeometry(35, 0.16, 0.24), wireMat);
      wire.position.set(0, CARRIER_DECK_Y + 0.09, lz);
      carrier.add(wire);
      for (const sx of [-18, 18]) {
        const sheave = new THREE.Mesh(sheaveGeo, wireMat);
        sheave.position.set(sx, CARRIER_DECK_Y + 0.16, lz);
        carrier.add(sheave);
      }
    }

    const jbdMat = new THREE.MeshStandardMaterial({ color: '#616d78', metalness: 0.45, roughness: 0.5 });
    const jbd = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 0.8), jbdMat);
    jbd.position.set(-7.5, CARRIER_DECK_Y + 0.9, -48);
    jbd.rotation.x = 0.42;
    carrier.add(jbd);

    // Upgraded stepped CV-14 island with catwalks, reflective bridge glazing, twin masts & lattice radar!
    const islandMat = new THREE.MeshStandardMaterial({ color: '#5c6e7f', roughness: 0.58, metalness: 0.28 });
    const trimDarkMat = new THREE.MeshStandardMaterial({ color: '#2b3946', roughness: 0.55, metalness: 0.4 });
    const island = new THREE.Mesh(new THREE.BoxGeometry(11.4, 14, 48), islandMat);
    island.position.set(24.5, CARRIER_DECK_Y + 7, -12);
    carrier.add(island);

    const catwalk = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.9, 50), trimDarkMat);
    catwalk.position.set(24.5, CARRIER_DECK_Y + 14.2, -12);
    carrier.add(catwalk);

    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 7.5, 32), islandMat);
    upperDeck.position.set(24.5, CARRIER_DECK_Y + 18.2, -14);
    carrier.add(upperDeck);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(13.6, 5.2, 20), islandMat);
    bridge.position.set(24.5, CARRIER_DECK_Y + 24.4, -18);
    carrier.add(bridge);

    const glassMat = new THREE.MeshBasicMaterial({ color: '#6ef2d6' });
    const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(13.9, 2.0, 15.5), glassMat);
    bridgeGlass.position.set(24.5, CARRIER_DECK_Y + 24.9, -18);
    carrier.add(bridgeGlass);

    const railPost = new THREE.Mesh(new THREE.BoxGeometry(13.9, 0.22, 18), trimDarkMat);
    railPost.position.set(24.5, CARRIER_DECK_Y + 27.2, -18);
    carrier.add(railPost);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.45, 17, 6), trimDarkMat);
    mast.position.set(24.5, CARRIER_DECK_Y + 34.5, -16);
    carrier.add(mast);

    const aftMast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, 12, 6), trimDarkMat);
    aftMast.position.set(24.5, CARRIER_DECK_Y + 26.5, -2);
    carrier.add(aftMast);

    this.radarSpinMesh = new THREE.Group();
    this.radarSpinMesh.position.set(24.5, CARRIER_DECK_Y + 42, -16);
    const radarBar = new THREE.Mesh(new THREE.BoxGeometry(11.5, 1.5, 0.9), glassMat);
    const radarSpine = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.6, 1.8), trimDarkMat);
    this.radarSpinMesh.add(radarBar, radarSpine);
    carrier.add(this.radarSpinMesh);

    const lampGeo = new THREE.BoxGeometry(0.8, 0.8, 1.6);
    for (let z = -150; z <= 150; z += 30) {
      const col = z > 40 ? '#5effc8' : '#ffb84d';
      const lMat = new THREE.MeshBasicMaterial({ color: col });
      const leftLamp = new THREE.Mesh(lampGeo, lMat);
      leftLamp.position.set(-31.2, CARRIER_DECK_Y + 0.6, z);
      carrier.add(leftLamp);
      const rightLamp = new THREE.Mesh(lampGeo, lMat);
      rightLamp.position.set(31.2, CARRIER_DECK_Y + 0.6, z);
      carrier.add(rightLamp);
    }

    // Dynamic 4-lamp PAPI array + glowing OLS Meatball aligned to WIRE_LOCAL_Z[2] (+80, world Z=+780).
    this.papiLamps = [];
    const papiBoxMat = new THREE.MeshStandardMaterial({ color: '#1b2229', roughness: 0.7 });
    const papiFrame = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.85, 1.1), papiBoxMat);
    papiFrame.position.set(-24.8, CARRIER_DECK_Y + 0.45, WIRE_LOCAL_Z[2]);
    carrier.add(papiFrame);
    for (let i = 0; i < 4; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: i < 2 ? '#ffffff' : '#ff3d4d' });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 10), pMat);
      lamp.position.set(-20.2 - i * 3.1, CARRIER_DECK_Y + 0.72, WIRE_LOCAL_Z[2] + 0.4);
      carrier.add(lamp);
      this.papiLamps.push(pMat);
    }

    // OLS "Meatball" green datum bar & vertical amber/red ball beside PAPI.
    const datumMat = new THREE.MeshBasicMaterial({ color: '#38ff9e' });
    const datumL = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.4), datumMat);
    datumL.position.set(-34.2, CARRIER_DECK_Y + 3.2, WIRE_LOCAL_Z[2] - 2);
    const datumR = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.4), datumMat);
    datumR.position.set(-28.4, CARRIER_DECK_Y + 3.2, WIRE_LOCAL_Z[2] - 2);
    const olsBack = new THREE.Mesh(new THREE.BoxGeometry(2.2, 6.2, 0.6), papiBoxMat);
    olsBack.position.set(-31.3, CARRIER_DECK_Y + 3.2, WIRE_LOCAL_Z[2] - 2.3);
    this.meatballMat = new THREE.MeshBasicMaterial({ color: '#ffb84d' });
    this.meatballLamp = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 10), this.meatballMat);
    this.meatballLamp.position.set(-31.3, CARRIER_DECK_Y + 3.2, WIRE_LOCAL_Z[2] - 1.85);
    carrier.add(datumL, datumR, olsBack, this.meatballLamp);

    const wakeMat = new THREE.MeshBasicMaterial({
      color: '#a8d6e8',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(46, 360), wakeMat);
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(0, 0.8, 330);
    carrier.add(wake);

    this.carrierGroup = carrier;
    this.scene.add(carrier);
  }

  buildAirbase() {
    const base = new THREE.Group();
    base.position.set(AIRBASE_POS.x, AIRBASE_POS.elevation, AIRBASE_POS.z);

    const rwyMat = new THREE.MeshStandardMaterial({
      map: createRunwayTexture(),
      roughness: 0.82,
      metalness: 0.08,
    });
    const rwy = new THREE.Mesh(new THREE.PlaneGeometry(46, 1040), rwyMat);
    rwy.rotation.x = -Math.PI / 2;
    rwy.position.set(0, 0.25, 0);
    base.add(rwy);

    const hangarMat = new THREE.MeshStandardMaterial({ color: '#495a69', roughness: 0.65, metalness: 0.3 });
    for (let i = 0; i < 3; i++) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 42, 12, 1, false, 0, Math.PI), hangarMat);
      h.rotation.z = Math.PI / 2;
      h.rotation.y = Math.PI / 2;
      h.position.set(95, 0, -180 + i * 95);
      base.add(h);
    }

    const tower = new THREE.Mesh(new THREE.BoxGeometry(16, 48, 16), hangarMat);
    tower.position.set(-76, 24, -40);
    base.add(tower);
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(20, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#5effc8' }),
    );
    cab.position.set(-76, 50, -40);
    base.add(cab);

    const domeMat = new THREE.MeshStandardMaterial({ color: '#dce8f2', roughness: 0.4 });
    const d1 = new THREE.Mesh(new THREE.IcosahedronGeometry(16, 1), domeMat);
    d1.position.set(-110, 14, 160);
    base.add(d1);
    const d2 = new THREE.Mesh(new THREE.IcosahedronGeometry(12, 1), domeMat);
    d2.position.set(112, 10, 210);
    base.add(d2);

    const lampGeo = new THREE.BoxGeometry(1.2, 1.2, 2.2);
    for (let z = -500; z <= 500; z += 100) {
      const mat = new THREE.MeshBasicMaterial({ color: Math.abs(z) > 400 ? '#5effc8' : '#ffe3a8' });
      const l = new THREE.Mesh(lampGeo, mat);
      l.position.set(-25, 0.9, z);
      base.add(l);
      const r = new THREE.Mesh(lampGeo, mat);
      r.position.set(25, 0.9, z);
      base.add(r);
    }

    this.airbasePapiLamps = [];
    for (let i = 0; i < 4; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: i < 2 ? '#ffffff' : '#ff3d4d' });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 10), pMat);
      lamp.position.set(-34 - i * 4.4, 1.2, 320);
      base.add(lamp);
      this.airbasePapiLamps.push(pMat);
    }

    this.airbaseNorthPapiLamps = [];
    for (let i = 0; i < 4; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: i < 2 ? '#ffffff' : '#ff3d4d' });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 10), pMat);
      lamp.position.set(34 + i * 4.4, 1.2, -320);
      base.add(lamp);
      this.airbaseNorthPapiLamps.push(pMat);
    }

    this.scene.add(base);
  }

  buildApproachGates() {
    // 4 glowing 3D green-cyan 3.8° glideslope boxes pointing directly to aimY (deckY + GEAR_CLEARANCE).
    const ref = getApproachReference('carrier');
    const slopeRad = THREE.MathUtils.degToRad(ref.glideSlopeDeg);
    const distances = [320, 680, 1060, 1460];
    this.glideGates = [];

    this.gateMat = new THREE.MeshBasicMaterial({
      color: '#4ef5b8',
      transparent: true,
      opacity: 0.72,
    });

    for (const dist of distances) {
      const gateGroup = new THREE.Group();
      const gy = ref.aimY + Math.tan(slopeRad) * dist;
      const gz = ref.touchdownZ + dist;
      gateGroup.position.set(ref.x, gy, gz);

      const w = 48 + dist * 0.015;
      const h = 24 + dist * 0.008;
      const thick = 0.85;

      const top = new THREE.Mesh(new THREE.BoxGeometry(w, thick, thick), this.gateMat);
      top.position.y = h / 2;
      const bot = new THREE.Mesh(new THREE.BoxGeometry(w, thick, thick), this.gateMat);
      bot.position.y = -h / 2;
      const left = new THREE.Mesh(new THREE.BoxGeometry(thick, h, thick), this.gateMat);
      left.position.x = -w / 2;
      const right = new THREE.Mesh(new THREE.BoxGeometry(thick, h, thick), this.gateMat);
      right.position.x = w / 2;

      gateGroup.add(top, bot, left, right);
      this.scene.add(gateGroup);
      this.glideGates.push(gateGroup);
    }
  }

  buildRedCeilingNet() {
    this.ceilingUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.35 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.ceilingUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vWp;
        void main() {
          vec2 g = vWp.xz / 140.0;
          vec2 fw = clamp(fwidth(g), vec2(0.0005), vec2(0.18));
          vec2 d = abs(fract(g - 0.5) - 0.5) / fw;
          float line = 1.0 - smoothstep(0.45, 1.45, min(d.x, d.y));
          float scan = 0.78 + 0.22 * sin(vWp.z * 0.008 - uTime * 2.2);
          float dist = length(cameraPosition.xz - vWp.xz);
          float fade = 1.0 - smoothstep(450.0, 2600.0, dist);
          float alpha = (0.03 + line * 0.44) * scan * fade * uOpacity;
          gl_FragColor = vec4(1.0, 0.16, 0.22, alpha);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(5200, 11800, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.ceilingMesh = new THREE.Mesh(geo, mat);
    this.ceilingMesh.position.set(0, this.radarCeilingFt * FT_TO_M, -4400);
    this.scene.add(this.ceilingMesh);
  }

  applyWaterTheme(preset) {
    this.waterUniforms.uDeepColor.value.set(preset.waterDeep);
    this.waterUniforms.uShallowColor.value.set(preset.waterShallow);
    this.waterUniforms.uSunColor.value.set(preset.sunColor);
    this.waterUniforms.uSunDir.value.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();
    this.waterUniforms.uFogColor.value.set(preset.fogColor);
    this.waterUniforms.uFogDensity.value = preset.fogDensity;
    this.seaState = (preset.snowIntensity ?? 0) > 0 ? 1.0 : preset.id === 'HIGH_OVERCAST' ? 0.45 : 0;
  }

  getLiveDeckY(z = CARRIER_POS.z) {
    const localZ = THREE.MathUtils.clamp(z - CARRIER_POS.z, -160, 160);
    return this.deckHeaveM + CARRIER_DECK_Y * Math.cos(this.deckPitchRad) - localZ * Math.sin(this.deckPitchRad);
  }

  resetDeckMotion() {
    this.deckHeaveM = 0;
    this.deckPitchRad = 0;
    if (this.carrierGroup) {
      this.carrierGroup.position.y = 0;
      this.carrierGroup.rotation.x = 0;
    }
  }

  updatePAPIForRef(lamps, playerPos, ref) {
    // Support both northbound (dirZ = -1) and southbound (dirZ = +1) final approach cones!
    const dirZ = ref.dirZ ?? -1;
    const alongDist = dirZ === -1 ? (playerPos.z - ref.touchdownZ) : (ref.touchdownZ - playerPos.z);
    const lateralOffset = Math.abs(playerPos.x - ref.x);
    const inSector = alongDist > 40 && alongDist < 5500 && lateralOffset < alongDist * 0.62;
    if (!inSector) {
      for (const l of lamps) l.color.set('#301619');
      return null;
    }
    const glideDeg = THREE.MathUtils.radToDeg(Math.atan2(playerPos.y - ref.aimY, alongDist));
    const nominal = ref.glideSlopeDeg;
    const thresholds = [nominal - 0.9, nominal - 0.3, nominal + 0.3, nominal + 0.9];
    for (let i = 0; i < lamps.length; i++) {
      lamps[i].color.set(glideDeg >= thresholds[i] ? '#ffffff' : '#ff2e3d');
    }
    return glideDeg - nominal;
  }

  update(dt, playerPos, ceilingFt, forceCeilingVisible = false, showGlideGates = true) {
    this.time += dt;
    this.waterUniforms.uTime.value = this.time;
    this.ceilingUniforms.uTime.value = this.time;

    if (this.radarSpinMesh) {
      this.radarSpinMesh.rotation.y += dt * 1.4;
    }
    if (this.carrierGroup) {
      if (this.seaState > 0) {
        this.deckHeaveM = Math.sin(this.time * 1.15) * 0.42 * this.seaState;
        this.deckPitchRad = Math.cos(this.time * 0.92) * 0.0085 * this.seaState;
      } else {
        this.deckHeaveM = 0;
        this.deckPitchRad = 0;
      }
      this.carrierGroup.position.y = this.deckHeaveM;
      this.carrierGroup.rotation.x = this.deckPitchRad;
    }

    if (ceilingFt && ceilingFt > 0) {
      this.ceilingMesh.visible = true;
      const ceilingY = ceilingFt * FT_TO_M;
      this.ceilingMesh.position.y = ceilingY;
      const ratio = playerPos.y / ceilingY;
      const baseOp = forceCeilingVisible ? 0.85 : THREE.MathUtils.clamp((ratio - 0.35) * 1.15, 0.14, 0.85);
      this.ceilingUniforms.uOpacity.value = baseOp;
    } else {
      this.ceilingMesh.visible = false;
    }

    const carrierRef = getApproachReference('carrier');
    const carrierGsErr = this.updatePAPIForRef(this.papiLamps, playerPos, carrierRef);
    if (this.meatballLamp && this.meatballMat) {
      if (carrierGsErr === null) {
        this.meatballMat.color.set('#302010');
        this.meatballLamp.position.y = CARRIER_DECK_Y + 3.2;
      } else {
        this.meatballLamp.position.y = CARRIER_DECK_Y + 3.2 + THREE.MathUtils.clamp(carrierGsErr * 1.1, -2.1, 2.1);
        this.meatballMat.color.set(carrierGsErr < -0.9 ? '#ff3344' : '#ffbf47');
      }
    }
    this.updatePAPIForRef(this.airbasePapiLamps, playerPos, getApproachReference('airbase', false));
    this.updatePAPIForRef(this.airbaseNorthPapiLamps, playerPos, getApproachReference('airbase', true));

    const pulse = 0.56 + 0.24 * Math.sin(this.time * 3.0);
    if (this.gateMat) this.gateMat.opacity = pulse;
    for (let i = 0; i < this.glideGates.length; i++) {
      this.glideGates[i].visible = Boolean(showGlideGates) && playerPos.z > carrierRef.touchdownZ - 2600;
    }
  }
}
