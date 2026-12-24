// Procedural Boreal Strait basalt fjord terrain, unified heightfield collision,
// arctic sea, CV-14 Borealis carrier, Boreal Airbase, and Red Ceiling radar net.

import * as THREE from '../vendor/three.module.min.js';
import { haze, hazeUniforms } from './sun-haze.js';
import { FT_TO_M } from './missions-data.js';
import { buildRadarChain, RELAYS, sweepAzimuth } from './coastal-radar.js';
import { fitBorealis } from './fleet.js';
import { sculptRelief, volcanicPlumes, meridianCity, cityRoof } from './theatre-landscapes.js';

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
const SEG_X = 288;
const SEG_Z = 432;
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

function lattice(x, z) {
  let bits = Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801);
  bits = Math.imul(bits ^ (bits >>> 16), 2246822519);
  return ((bits ^ (bits >>> 13)) >>> 0) / 4294967296;
}

function rockNoise(x, z) {
  const i = Math.floor(x), k = Math.floor(z);
  const u = smoothstep01(0,1,x-i), v = smoothstep01(0,1,z-k);
  const a = lattice(i,k)*(1-u) + lattice(i+1,k)*u;
  const b = lattice(i,k+1)*(1-u) + lattice(i+1,k+1)*u;
  return a*(1-v)+b*v;
}

// Warped ridges make sharp arêtes and broad glacial valleys at different scales.
function fbmHeight(x, z) {
  let u = x/1240 + rockNoise(x/630,z/780)*.42, v = z/1010;
  let relief = 0, weight = .55;
  for (let i=0; i<5; i++) {
    const a = 1 - Math.abs(rockNoise(u,v)*2-1);
    relief += a*a*weight;
    const next = 1.71*u - 1.28*v + 13.8;
    v = 1.28*u + 1.71*v + 6.3;
    u = next;
    weight *= .47;
  }
  return relief;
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

  const side = Math.sign(x - centerX);
  const spur = rockNoise(side*8.3 + x/920,z/415 + side*1.4);
  const notch = rockNoise(x/430+13.8,z/144+1.6);
  const cove = 180*(1-spur)**2 + 52*notch + rockNoise(x/71,z/69)*28;
  const shore = distFromCenter - halfW*.72 - cove;
  const detail = fbmHeight(x,z);
  const apron = smoothstep01(0,80,shore);
  const face = smoothstep01(12,215+160*notch,shore);
  const ridge = smoothstep01(160,1030,shore);
  const silhouette = (.22 + .78*spur) * (70 + 340*detail + 74*notch);
  let h = -12 + apron*(15+25*notch) + face * silhouette + ridge*(105+680*detail);
  // Separate rock benches line the valley floor. The pass itself stays navigable.
  h += face*(1-ridge)*Math.max(0,rockNoise(x/125,z/83)-.45)*80;
  h = THREE.MathUtils.lerp(-12,h,1-smoothstep01(280,480,z));

  if (dxBase < 920 && dzBase < 1260) {
    const bx = THREE.MathUtils.clamp((dxBase - 420) / 500, 0, 1);
    const bz = THREE.MathUtils.clamp((dzBase - 760) / 500, 0, 1);
    const blend = Math.max(bx, bz);
    h = THREE.MathUtils.lerp(AIRBASE_POS.y, h, blend * blend);
  }

  return h;
}

// Single-source-of-truth heightfield grid shared identically by Three.js mesh AND collision queries!
let HEIGHT_GRID = new Float32Array((SEG_X + 1) * (SEG_Z + 1));
for (let iz = 0; iz <= SEG_Z; iz++) {
  const z = WORLD_BOUNDS.minZ + iz * CELL_Z;
  for (let ix = 0; ix <= SEG_X; ix++) {
    const x = WORLD_BOUNDS.minX + ix * CELL_X;
    HEIGHT_GRID[iz * (SEG_X + 1) + ix] = rawAnalyticalHeight(x, z);
  }
}

const reliefGrids=new Map([['ARCTIC',HEIGHT_GRID]]);
let activeSector='ARCTIC';
export function sectorGrid(sector='ARCTIC'){
  if(reliefGrids.has(sector))return reliefGrids.get(sector);
  const arctic=reliefGrids.get('ARCTIC');
  const grid=new Float32Array(arctic.length);
  for(let iz=0;iz<=SEG_Z;iz++){
    const z=WORLD_BOUNDS.minZ+iz*CELL_Z,axis=getFjordCenterX(z);
    for(let ix=0;ix<=SEG_X;ix++){
      const i=iz*(SEG_X+1)+ix;
      grid[i]=sculptRelief(sector,WORLD_BOUNDS.minX+ix*CELL_X,z,arctic[i],axis);
    }
  }
  reliefGrids.set(sector,grid);
  return grid;
}

// Exact PlaneGeometry two-triangle interpolation matching Three.js vertex winding.
// PlaneGeometry splits each quad (a=0,0; b=1,0; c=0,1; d=1,1) along diagonal (b - c).
export function getTerrainHeight(x,z,grid=HEIGHT_GRID) {
  const ground=heightOnGrid(x,z,grid);
  if(activeSector==='NEON' && grid===HEIGHT_GRID){
    const tower=cityRoof(x,z);
    if(tower)return Math.max(ground,tower);
  }
  return ground;
}

export function heightOnGrid(x,z,grid) {
  if (x < WORLD_BOUNDS.minX || x > WORLD_BOUNDS.maxX || z < WORLD_BOUNDS.minZ || z > WORLD_BOUNDS.maxZ) {
    return -12; // Open ocean outside rendered bounds — zero invisible mountains!
  }
  const fx = (x - WORLD_BOUNDS.minX) / CELL_X;
  const fz = (z - WORLD_BOUNDS.minZ) / CELL_Z;
  const ix = Math.min(SEG_X - 1, Math.max(0, Math.floor(fx)));
  const iz = Math.min(SEG_Z - 1, Math.max(0, Math.floor(fz)));
  const u = fx - ix;
  const v = fz - iz;

  const offset=iz*(SEG_X+1)+ix;
  const h00=grid[offset],h10=grid[offset+1];
  const h01=grid[offset+SEG_X+1],h11=grid[offset+SEG_X+2];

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

// Seamless terrain detail. R is eroded ridges, G is sediment and B is fine scree.
function createRockTexture() {
  const n = 512;
  const pixels = new Uint8Array(n*n*4);
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    let ridge=0, dust=0, weight=.47;
    for (let freq=8; freq<=256; freq*=2) {
      const u=x/n*freq, v=y/n*freq;
      const i=Math.floor(u), k=Math.floor(v);
      const a=smoothstep01(0,1,u-i), b=smoothstep01(0,1,v-k);
      const ii=(i+1)%freq, kk=(k+1)%freq;
      const val = (lattice(i,k)*(1-a)+lattice(ii,k)*a)*(1-b) +
                  (lattice(i,kk)*(1-a)+lattice(ii,kk)*a)*b;
      ridge += (1-Math.abs(2*val-1))*weight;
      dust += val*weight;
      weight *= .55;
    }
    const off=4*(y*n+x);
    pixels[off]=Math.min(255,255*ridge);
    pixels[off+1]=Math.min(255,255*dust);
    pixels[off+2]=255*lattice(x,y);
    pixels[off+3]=255;
  }
  const map = new THREE.DataTexture(pixels,n,n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function createShoreMaskTexture() {
  // Depth, breaker zone and ridge height used for distant water reflections.
  const w = (SEG_X+1)*2;
  const h = (SEG_Z+1)*2;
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
      data[idx + 2] = Math.round(THREE.MathUtils.clamp(th*.255,0,255));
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

  // Worn non-skid in the groove, with conspicuous keep-clear chevrons
  // outboard of the cable ends. Keep all cues parallel to the real approach.
  ctx.fillStyle='rgba(8,18,24,.27)';
  ctx.fillRect(w*.308,410,w*.384,h-465);
  for(const side of [-1,1]){
    ctx.save();ctx.translate(w*.5,0);ctx.scale(side,1);
    ctx.fillStyle='#121f2a';ctx.fillRect(222,1288,29,697);
    ctx.fillStyle='#ffb93d';
    for(let y=1292;y<1955;y+=42){
      ctx.beginPath();ctx.moveTo(224,y);ctx.lineTo(249,y+21);
      ctx.lineTo(249,y+40);ctx.lineTo(224,y+19);ctx.fill();
    }
    for(let y=1590;y<1991;y+=44){
      ctx.fillStyle='#e6e7d9';ctx.fillRect(206,y,10,31);
    }
    ctx.fillStyle='#efefda';
    for(const y of [1603,1653,1703])ctx.fillRect(109,y,70,26);
    for(let n=0;n<84;n++){
      const x=rand()*62+8,y=rand()*322+1445;
      ctx.fillStyle='rgba(11,15,16,'+(.055+rand()*.18)+')';
      ctx.fillRect(x,y,1+rand()*4,46+rand()*148);
    }
    ctx.restore();
  }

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
    ctx.fillStyle='#ffcf4b';ctx.font='bold 42px Consolas, monospace';ctx.textAlign='center';
    for(const x of [218,w-218])ctx.fillText(String(WIRE_LOCAL_Z.indexOf(lz)+1),x,wy+13);
  }

  for(const side of [0,1]){
    const xx=side?w-237:54;
    for(let p=0;p<16;p++){
      const yy=62+p*119;
      ctx.strokeStyle='#a1b8bc';ctx.lineWidth=1.5;
      ctx.strokeRect(xx,yy,185,112);
      for(let i=0;i<5;i++){
        ctx.fillStyle='#e7af38';ctx.fillRect(xx+8+i*34,yy+4,21,4);
        ctx.fillStyle='#0e202d';ctx.fillRect(xx+8+i*34,yy+9,14,4);
      }
      if(p%4===3){
        ctx.fillStyle='#cad2c9';ctx.font='bold 28px Consolas,monospace';
        ctx.fillText('CV-14',xx+88,yy+65);
      }
    }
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
  tex.anisotropy = 8;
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

    this.biome={value:0};
    this.bergs=new THREE.Group();
    this.scene.add(this.bergs);
    this.buildTerrainMesh();
    this.buildWaterPlane();
    this.buildIcebergs();
    this.rotateAntennas=buildRadarChain(scene);
    this.buildCarrier();
    this.buildAirbase();
    this.buildApproachGates();
    this.buildRedCeilingNet();
  }

  selectTheatre(sector='ARCTIC'){
    if(this.sector===sector)return;
    this.sector=activeSector=sector;
    this.biome.value=['ARCTIC','DESERT','PACIFIC','NEON','GLACIER','CRIMSON'].indexOf(sector);
    this.bergs.visible=['ARCTIC','GLACIER','CRIMSON'].includes(sector);
    if(sector==='NEON'&&!this.city){this.city=meridianCity(getFjordCenterX);this.scene.add(this.city)}
    if(this.city)this.city.visible=sector==='NEON';
    if(sector==='PACIFIC'&&!this.plumes){this.plumes=volcanicPlumes();this.scene.add(this.plumes)}
    if(this.plumes)this.plumes.visible=sector==='PACIFIC';
    const next=sectorGrid(sector);
    if(next===HEIGHT_GRID)return;
    HEIGHT_GRID=next;
    const geo=this.terrainMesh.geometry,positions=geo.attributes.position;
    for(let i=0;i<positions.count;i++)positions.setY(i,next[i]);
    positions.needsUpdate=true;
    geo.computeVertexNormals();geo.computeBoundingSphere();
    this.lightKey=null;
    this.shoreTex.dispose();
    this.waterUniforms.uShoreTex.value=this.shoreTex=createShoreMaskTexture();
  }

  buildTerrainMesh() {
    const geo = new THREE.PlaneGeometry(TERRAIN_WIDTH, TERRAIN_LENGTH, SEG_X, SEG_Z);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, TERRAIN_CENTER_Z);

    const pos = geo.attributes.position;
    for (let i=0; i<pos.count; i++) pos.setY(i,HEIGHT_GRID[i]);
    geo.computeVertexNormals();

    const stone = createRockTexture();
    this.rockSun = { value: new THREE.Vector3() };
    this.rockLight = { value: new THREE.Color() };
    const horizon = new THREE.BufferAttribute(new Float32Array(pos.count).fill(1),1);
    geo.setAttribute('sunAccess',horizon);
    const mat = new THREE.MeshStandardMaterial({roughness:.91, metalness:0});
    mat.onBeforeCompile = shader => {
      hazeUniforms(shader);
      shader.uniforms.uStone = { value: stone };
      shader.uniforms.uBiome = this.biome;
      shader.uniforms.uRockSun = this.rockSun;
      shader.uniforms.uRockLight = this.rockLight;
      const varyings = 'varying vec3 rockPos; varying vec3 rockNormal; varying float warmth;';
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float sunAccess; '+varyings)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nrockPos=position; rockNormal=normal; warmth=sunAccess;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uStone; uniform float uBiome; uniform vec3 uRockSun; uniform vec3 uRockLight; '+varyings)
        .replace('#include <color_fragment>', `
          vec3 slope=normalize(rockNormal);
          vec3 cliff = normalize(cross(dFdx(rockPos),dFdy(rockPos)));
          vec2 face = vec2(rockPos.z + rockPos.x*.29,rockPos.y + rockPos.x*.11);
          vec3 macro = texture2D(uStone,face*vec2(.00135,.00071)).rgb;
          vec2 warp = (macro.rg-.5)*.058;
          vec3 cuts = texture2D(uStone,face*vec2(.0081,.0036) + warp).rgb;
          vec3 sediment = texture2D(uStone,rockPos.xz*vec2(.005,.007) + warp*.72).rgb;
          vec3 split = texture2D(uStone,vec2(rockPos.x+.22*rockPos.z,rockPos.y)*vec2(.037,.020)+warp).rgb;
          float incline = mix(slope.y,cliff.y,.24) + .52*(cuts.g-.5)+.32*(sediment.r-.63)+.22*(split.r-.62);
          float dust = smoothstep(20.,180.,rockPos.y+(macro.g-.5)*145.);
          float cap = smoothstep(135.,405.,rockPos.y+(macro.r-.6)*202.);
          float cover = smoothstep(.86,.965,incline + cap*.36 + dust*.12) * dust;
          float streaks = smoothstep(.56,.77,cuts.g+.17*sediment.g+.14*macro.g);
          float fracture = mix(.32,1.5,cuts.r*sediment.r+.35*macro.g);
          vec3 basalt = mix(vec3(.023,.033,.059),vec3(.158,.168,.18),streaks);
          basalt *= fracture * (.16 + .63*macro.r + .71*split.r + .21*sediment.b);
          vec3 snow = mix(vec3(.39,.55,.7),vec3(.94,.975,1.),.24 + .66*sediment.r);
          vec3 ledge = mix(basalt,snow,cover);
          float lava=0.;
          if(uBiome==1.){
            float seam=sin(rockPos.y*.15+4.*macro.g+rockPos.x*.005);
            vec3 ore=mix(vec3(.27,.045,.018),vec3(.84,.29,.065),.5+.35*seam+.14*cuts.b);
            ledge=mix(ore*fracture,vec3(.97,.58,.246)*(.58+.49*sediment.r),smoothstep(.57,.96,incline));
          }else if(uBiome==2.){
            float forest=smoothstep(.34,.92,incline)*(1.-smoothstep(156.,405.,rockPos.y));
            ledge=mix(basalt*.73,vec3(.042,.19,.094)*fracture,forest);
            ledge=mix(vec3(.92,.69,.34),ledge,smoothstep(12.,31.,rockPos.y));
            float flow=sin(rockPos.x*.044+rockPos.z*.035+macro.g*8.+cuts.g*.63);
            lava=smoothstep(.974,.997,flow)*smoothstep(267.,526.,rockPos.y)*smoothstep(.26,.69,sediment.g);
          }else if(uBiome==3.){
            ledge=mix(vec3(.026,.037,.076),vec3(.115,.092,.155),sediment.g);
          }else if(uBiome==4.){
            ledge=mix(vec3(.054,.236,.34)*fracture,vec3(.9,.98,1.),smoothstep(.25,.89,incline));
          }else if(uBiome==5.){
            ledge=mix(basalt*vec3(1.4,.72,1.),snow,cover*.88);
          }
          diffuseColor.rgb = mix(vec3(.09,.19,.22),ledge,smoothstep(-2.,7.+cuts.g*7.,rockPos.y));
          diffuseColor.rgb *= mix(vec3(.36,.51,.72),vec3(1.),warmth);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 localDetail = vec3(cuts.r-.65, sediment.g-.5, macro.g-.5);
          normal = normalize(normal + mat3(viewMatrix) * ((cliff-slope)*.34+localDetail*(.82-.51*cover) + (split-.5)*.21));`)
        .replace('#include <opaque_fragment>', `
          outgoingLight += lava*vec3(5.,.42,.019);
          float haze = 1.0-exp(-length(vViewPosition)*.00032);
          outgoingLight += vec3(.044,.075,.123) * haze * (1.0-warmth*.65);
          outgoingLight += vec3(.011,.017,.029) * (1.-warmth) * (.45+cover);
          vec3 sight=normalize(rockPos-cameraPosition);
          float grazing=pow(max(dot(sight,uRockSun),0.),20.);
          outgoingLight += diffuseColor.rgb*uRockLight*warmth*(.18+grazing)*smoothstep(80.,360.,rockPos.y);
          #include <opaque_fragment>`);
    };

    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);
  }

  // The mountain horizon is static for a weather preset. Bake visibility into the
  // same grid as the terrain so low sunlight only catches exposed ridgelines.
  shadeRidges(dir) {
    const key = dir.join(',');
    if (this.lightKey === key) return;
    this.lightKey = key;
    const length = Math.max(.01,Math.hypot(dir[0],dir[2]));
    const sx = dir[0]/length, sz = dir[2]/length, sy = dir[1]/length;
    const {position,sunAccess} = this.terrainMesh.geometry.attributes;
    for (let i=0; i<position.count; i++) {
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
      if (y<0) continue;
      let openness=1;
      for (let d=46; d<3000 && openness>0; d*=1.38) {
        const altitude = getTerrainHeight(x+sx*d,z+sz*d);
        openness=Math.min(openness,smoothstep01(-.105,.10,sy+(y+6-altitude)/d));
      }
      sunAccess.setX(i,openness);
    }
    sunAccess.needsUpdate=true;
  }

  buildWaterPlane() {
    this.shoreTex = createShoreMaskTexture();
    this.waterUniforms = {
      uTime: { value: 0 },
      uStern: { value: new THREE.Vector2(CARRIER_POS.x,CARRIER_POS.z+153) },
      uDeepColor: { value: new THREE.Color('#092433') },
      uShallowColor: { value: new THREE.Color('#1f5566') },
      uSunColor: { value: new THREE.Color('#ffe0b3') },
      uSunDir: { value: new THREE.Vector3(-0.42, 0.24, -0.87).normalize() },
      uFogColor: { value: new THREE.Color('#56708a') },
      uFogDensity: { value: 0.000155 },
      uShoreTex: { value: this.shoreTex },
      uBiome: this.biome,
      ...haze,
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
        uniform vec2 uStern;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform sampler2D uShoreTex;
        uniform float uBiome;
        uniform vec2 uWorldMin;
        uniform vec2 uWorldSize;
        uniform float uHaze;
        uniform vec3 uHazeGlow;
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
          float ripple = wNoise(p * vec2(0.16,0.81) + vec2(n1z,uTime*0.68));
          float detail = wNoise(p * vec2(.89,.46) - vec2(uTime*.45,n2x));
          vec3 N = normalize(vec3(n1x*.073+n2x*.089+.042*(detail-.5), 1., n1z*.089+n2z*.082+.067*(ripple-.5)));

          float ndv = max(dot(N, V), 0.0);
          float F = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
          vec3 R=reflect(-V,N);
          vec2 sUv = (p - uWorldMin) / uWorldSize;
          float bank=0.;
          // Project the actual coastline into the wave normals. The lookup stays
          // independent of screen size, rear camera and any post-processing.
          if(V.y<.84 && all(greaterThan(sUv,vec2(0.))) && all(lessThan(sUv,vec2(1.)))) {
            float range=52.;
            for(int i=0;i<8;i++) {
              vec2 q=sUv+R.xz*range/uWorldSize;
              float height=texture2D(uShoreTex,q).b*1000.;
              bank=max(bank, smoothstep(1.,64.+.14*range,height-max(.02,R.y)*range)*(1.-smoothstep(600.,2400.,range)));
              range*=1.71;
            }
          }
          vec3 reflSky = mix(uFogColor*.61, uShallowColor*1.15, smoothstep(.05,.73,R.y));
          reflSky += uSunColor*pow(max(0.,dot(R,uSunDir)),34.)*.31;
          // A low sun lays one broken road of light across deep, quieter water.
          vec2 sunFlat=normalize(uSunDir.xz);
          float road=0.;
          if(uHaze>0.) {
            vec3 lowSky=mix(uFogColor,uHazeGlow,pow(max(dot(normalize(R.xz),sunFlat),0.),4.));
            reflSky=mix(reflSky,mix(lowSky,uDeepColor*1.6,smoothstep(.0,.55,R.y)),uHaze);
            float along=max(dot(normalize(-V.xz),sunFlat),0.);
            float broken=smoothstep(.36,.66,ripple*.6+detail*.12+n1z*.4+.2*pow(along,700.));
            road=uHaze*pow(along,110.)*mix(broken,.62,smoothstep(700.,2600.,length(cameraPosition-vWorldPos)))*smoothstep(.95,.3,V.y);
          }
          vec3 darkRock=mix(uDeepColor*.57,uShallowColor,.33+.35*n1z);
          vec3 col=mix(uDeepColor,uShallowColor,.28+.28*n2x+.25*n2z);
          col=mix(col,mix(reflSky,darkRock,bank),.075+F*.69);

          vec3 H = normalize(normalize(uSunDir) + V);
          float nh = max(dot(N, H), 0.0);
          float glint=.18*pow(nh,220.)+3.4*pow(nh,1600.);
          col += uSunColor*glint*(.26+ripple*1.8)*(1.-bank*.92);
          float crest=smoothstep(.735,.95,ripple*.63+detail*.32+n1z*.22);
          col += vec3(.14,.25,.29)*crest*(1.-.75*uHaze);
          col = mix(col,uHazeGlow*1.45,road*.82*(1.-bank));

          // Shoreline surf & thin glacial shelf ice from precomputed HEIGHT_GRID mask.
          if (sUv.x >= 0.0 && sUv.x <= 1.0 && sUv.y >= 0.0 && sUv.y <= 1.0) {
            vec4 sm = texture2D(uShoreTex, sUv);
            float surf = smoothstep(.47,.88,sm.r + .32*(n1x+ripple-.45) + .09*sin(sm.r*31.-uTime*2.5))*sm.g;
            float iceBand=sm.g*(.38+.35*n1z+.22*ripple);
            col=mix(col,vec3(.065,.42,.44),max(iceBand*.49,sm.r*.54));
            col=mix(col,vec3(.84,.92,.97),surf*(.44+detail*.53));
          }

          // Twin propeller streams diverge from the transom. Break the outer
          // crest and the central foam up at different scales as they drift aft.
          vec2 stern=p-uStern;
          if(stern.y>-22. && stern.y<490. && abs(stern.x)<132.){
            float aft=max(0.,stern.y);
            float lateral=abs(stern.x);
            float distanceFromHull=max(0.,lateral-22.);
            float shade=(1.-smoothstep(1.,17.,distanceFromHull))*(1.-smoothstep(1.,34.,aft))*smoothstep(-22.,-5.,stern.y);
            col*=1.-.56*shade;
            vec2 stream=vec2(stern.x,stern.y-uTime*7.);
            float wash=wNoise(stream*vec2(.26,.17)+vec2(n1x,n2z));
            float spindrift=wNoise(stream*vec2(2.2,1.65)+vec2(ripple,detail));
            float froth=.49*wash+.32*spindrift+.19*ripple;
            float edge=abs(lateral-21.-.208*aft-4.*n1z-1.2*detail);
            float bow=1.-smoothstep(.14,4.6+aft*.028,edge);
            float screw=1.-smoothstep(.3,11.+aft*.052,abs(lateral-12.-.081*aft+5.*n1x));
            float fan=1.-smoothstep(13.+.16*aft,25.+.22*aft,lateral);
            float churn=max(bow,screw*.85)+fan*.32;
            float decay=(1.-smoothstep(15.,480.,aft))*smoothstep(-22.,.1,stern.y);
            float foam=decay*smoothstep(.47,.84,froth+.19*churn)*min(1.,churn);
            col=mix(col,vec3(.075,.45,.52),.29*decay*fan);
            col=mix(col,vec3(.87,.98,1.),foam*(.36+.32*spindrift));
          }

          if(uBiome==3.){
            // Scattered window reflections run down the observed bank, broken by the chop.
            float along=p.y+R.y*87.+ripple*14.+n1x*20.;
            float stripe=wNoise(vec2((p.x+R.x*200.+n1z*29.)*.099,along*.016));
            float lamp=wNoise(vec2(floor(along/62.),floor((p.x+R.x*340.)/36.)));
            vec3 tint=mix(vec3(.025,.57,1.),vec3(1.,.035,.38),smoothstep(.24,.79,lamp));
            col+=tint*pow(stripe,4.)*(.05+bank*.97)*(.2+1.4*ripple);
          }
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          vec3 air=mix(uFogColor,uHazeGlow,uHaze*pow(max(dot(-V,normalize(uSunDir)),0.),3.));
          col = mix(col, air, clamp(fogFactor, 0.0, 0.95));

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
      this.bergs.add(im);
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
      roughness: 0.88,
      metalness: 0.06,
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

    this.updateApproachLights=fitBorealis(carrier,this.scene,CARRIER_DECK_Y,this.papiLamps);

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
      uOrigin: { value: new THREE.Vector2() },
      uPhase: { value: 0 },
      uMasked: { value: 0 },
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
        uniform vec2 uOrigin;
        uniform float uPhase, uMasked;
        varying vec3 vWp;
        void main() {
          vec2 g = vWp.xz / 140.0;
          vec2 fw = clamp(fwidth(g), vec2(0.0005), vec2(0.18));
          vec2 d = abs(fract(g - 0.5) - 0.5) / fw;
          float line = 1.0 - smoothstep(0.45, 1.45, min(d.x, d.y));
          float scan = 0.78 + 0.22 * sin(vWp.z * 0.008 - uTime * 2.2);
          float dist = length(cameraPosition.xz - vWp.xz);
          float fade = 1.0 - smoothstep(450.0, 2600.0, dist);
          vec2 offset=vWp.xz-uOrigin;
          float azimuth=atan(offset.x,offset.y);
          float sweep=smoothstep(.939,1.,cos(azimuth-uPhase));
          float relay=length(offset)/530.-uTime*.94;
          float edge=1.-smoothstep(.009,.034,abs(fract(relay+.5)-.5));
          float pulse=edge*(1.-smoothstep(520.,1400.,length(offset)));
          float nodes = (1.-smoothstep(.008,.03,length(fract(g+.5)-.5)));
          float alpha = (.006 + .035*sweep + line*(.25+.34*sweep) + .63*nodes + .114*pulse) * scan * fade * uOpacity;
          vec3 tint=mix(vec3(1.,.095,.155),vec3(.2,.84,1.),uMasked);
          gl_FragColor = vec4(tint,alpha);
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
    this.shadeRidges(preset.sunDir);
    this.rockSun.value.fromArray(preset.sunDir).normalize();
    this.rockLight.value.set(preset.sunColor).multiplyScalar(.22*preset.sunIntensity);
    this.waterUniforms.uDeepColor.value.set(preset.waterDeep);
    this.waterUniforms.uShallowColor.value.set(preset.waterShallow);
    this.waterUniforms.uSunColor.value.set(preset.sunColor);
    this.waterUniforms.uSunDir.value.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();
    this.waterUniforms.uFogColor.value.set(preset.fogColor);
    this.waterUniforms.uFogDensity.value = preset.fogDensity;
    this.seaState = preset.swell ?? ((preset.snowIntensity ?? 0) > 0 ? 1.0 : preset.id === 'HIGH_OVERCAST' ? 0.45 : 0);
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

  update(dt, playerPos, ceilingFt, mission = null, showGlideGates = true) {
    this.time += dt;
    this.waterUniforms.uTime.value = this.time;
    this.ceilingUniforms.uTime.value = this.time;
    this.rotateAntennas(this.time);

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
      const site=mission?.activeRelay || RELAYS[0];
      const masked=Boolean(mission?.radarMasked);
      this.ceilingUniforms.uOrigin.value.set(site.x,site.z);
      this.ceilingUniforms.uPhase.value=sweepAzimuth(this.time,RELAYS.indexOf(site));
      this.ceilingUniforms.uMasked.value=masked?1:0;
      this.ceilingUniforms.uOpacity.value=masked?.33:THREE.MathUtils.clamp(.34+.68*ratio,.35,.93);
    } else {
      this.ceilingMesh.visible = false;
    }

    const carrierRef = getApproachReference('carrier');
    const carrierGsErr = this.updatePAPIForRef(this.papiLamps, playerPos, carrierRef);
    this.updateApproachLights();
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
