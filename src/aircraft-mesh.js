// High-detail sculpted VX-17 "Skua" naval strike fighter and Kestrel-7 aggressor bandit meshes.
// All control surfaces rotate cleanly about local hinge pivots; wheel contact sits at y = -2.01m.

import * as THREE from '../vendor/three.module.min.js';
import { buildCentreBody, buildRailStore, joinParts, loft } from './airframe.js';
import { installEngines, condensationMaterial, installVapour, weatherEngineCover } from './jet-power.js';

function createNavalLiveryTexture(theme = 'vx-17') {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const palettes = {
    'vx-17': { base: '#a5b6c4', mid: '#526879', hi: '#b9c9d6', dark: '#263846', stripe: '#ef394b', trim: '#f4f7f5', dash: '#ffb84d' },
    'ix-24': { base: '#dce7f2', mid: '#2f5d8f', hi: '#eef5fc', dark: '#1a2f4a', stripe: '#228be6', trim: '#f7fbff', dash: '#ffd43b' },
    'sx-09': { base: '#34414e', mid: '#232c36', hi: '#4b5c6d', dark: '#141a21', stripe: '#f59f00', trim: '#dde6ee', dash: '#5effc8' },
  };
  const pal = palettes[theme] ?? palettes['vx-17'];

  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = pal.mid;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(310, 0);
  ctx.lineTo(190, 250);
  ctx.lineTo(0, 175);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.hi;
  ctx.beginPath();
  ctx.moveTo(230, 80);
  ctx.lineTo(512, 40);
  ctx.lineTo(512, 330);
  ctx.lineTo(185, 360);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.dark;
  ctx.beginPath();
  ctx.moveTo(0, 410);
  ctx.lineTo(320, 355);
  ctx.lineTo(512, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(20, 30, 40, 0.34)';
  ctx.lineWidth = 2;
  for (let i = 64; i < size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(22, 34, 46, 0.28)';
  for (let y = 72; y < size; y += 64) {
    for (let x = 16; x < size; x += 32) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  ctx.fillStyle = pal.stripe;
  ctx.fillRect(0, 32, size, 28);
  ctx.fillStyle = pal.trim;
  ctx.fillRect(0, 62, size, 12);
  ctx.fillStyle = pal.dark;
  ctx.fillRect(0, 76, size, 8);

  ctx.strokeStyle = pal.dash;
  ctx.setLineDash([12, 8]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(28, 304);
  ctx.lineTo(484, 304);
  ctx.stroke();

  ctx.setLineDash([]);
  for(let i=32;i<512;i+=64){
    ctx.fillStyle='rgba(8,18,28,.55)';
    for(let j=4;j<512;j+=12)ctx.fillRect(j,i,2,2);
  }
  ctx.fillStyle=pal.dark;
  ctx.font='900 35px monospace';
  ctx.fillText(theme.toUpperCase(),260,274);
  for(let i=0;i<8;i++)ctx.fillRect(84+i*8,208,4,36);
  ctx.strokeStyle=pal.dash;
  ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(174,244);ctx.lineTo(192,208);ctx.lineTo(210,244);ctx.closePath();ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createTailDecalTexture(theme = 'vx-17') {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const cfg = theme === 'ix-24'
    ? { top: '#c6d6e6', bot: '#264d7a', band: '#228be6', text: '24' }
    : theme === 'sx-09'
      ? { top: '#3c4a58', bot: '#1e2630', band: '#f59f00', text: '09' }
      : { top: '#8fa3b4', bot: '#526879', band: '#ef394b', text: '17' };

  ctx.fillStyle = cfg.top;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = cfg.bot;
  ctx.fillRect(0, h * 0.45, w, h * 0.55);

  ctx.fillStyle = cfg.band;
  ctx.fillRect(0, 0, w, 62);
  ctx.fillStyle = '#f6f8fa';
  ctx.fillRect(0, 62, w, 12);

  ctx.fillStyle = '#f4f7fa';
  ctx.font = 'bold 116px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.text, w * 0.5, h * 0.62);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createNozzleGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 250, 224, 1.0)');
  g.addColorStop(0.32, 'rgba(255, 180, 72, 0.92)');
  g.addColorStop(0.68, 'rgba(255, 92, 34, 0.45)');
  g.addColorStop(1.0, 'rgba(30, 12, 8, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(4, 10, 16, 0.62)');
  g.addColorStop(0.55, 'rgba(4, 10, 16, 0.30)');
  g.addColorStop(1.0, 'rgba(4, 10, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizePlanarUVs(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const dx = Math.max(0.001, bb.max.x - bb.min.x);
  const dz = Math.max(0.001, bb.max.z - bb.min.z);
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - bb.min.x) / dx;
    uv[i * 2 + 1] = (pos.getZ(i) - bb.min.z) / dz;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function createExtrudedWing(points, depth, material) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.06,
    bevelThickness: 0.06,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, depth * 0.5, 0);
  normalizePlanarUVs(geo);
  return new THREE.Mesh(geo, material);
}

export function createPlayerAircraftMesh(spec) {
  const root = new THREE.Group();
  const variant = spec?.id ?? 'vx-17';
  const isSweep = variant === 'ix-24';
  const isStealth = variant === 'sx-09';
  const liveryTex = createNavalLiveryTexture(variant);
  const tailTex = createTailDecalTexture(variant);
  const nozzleGlowTex = createNozzleGlowTexture();

  const hullMat = new THREE.MeshStandardMaterial({
    map: liveryTex,
    roughness: isStealth ? 0.58 : 0.48,
    metalness: isStealth ? 0.28 : 0.18,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    map: tailTex,
    roughness: isStealth ? 0.52 : 0.44,
    metalness: 0.18,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: isStealth ? '#1b222a' : '#2c3c4a',
    roughness: 0.36,
    metalness: 0.68,
  });
  const accentRed = new THREE.MeshStandardMaterial({
    color: isSweep ? '#228be6' : isStealth ? '#f59f00' : '#ef394b',
    roughness: 0.38,
    metalness: 0.22,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: '#1b3e56',
    metalness: 0.24,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.92,
    transparent: true,
    opacity: 0.51,
    depthWrite: false,
  });
  canopyMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.6);
        vec3 reflection=reflect(-normalize(vViewPosition),normalize(vNormal));
        float sky=smoothstep(-.07,.08,reflection.y);
        float ribbon=pow(max(0.,1.-abs(reflection.y-.48)),22.);
        gl_FragColor.rgb += vec3(.13,.27,.39)*sky+vec3(.73,.83,.91)*(ribbon+rim*.63);
        gl_FragColor.a += .39*rim+.17*ribbon;
        #include <dithering_fragment>
      `,
    );
  };

  const centre=buildCentreBody(variant, hullMat, accentRed, darkMetal, canopyMat);
  root.add(centre);
  const updateCover=weatherEngineCover(centre);
  const updateVapour=installVapour(root,variant);

  // Main wings: variable-sweep pivots for IX-24, cranked stealth delta + canards for SX-09, swept Skua for VX-17!
  let wingLPivot = null;
  let wingRPivot = null;
  let canardLPivot = null;
  let canardRPivot = null;
  if (isSweep) {
    // Fixed glove roots + rotating outer sweep panels (20 deg forward -> 64 deg swept back!).
    const gloveL = createExtrudedWing([[-1.35, -2.6], [-2.55, -0.9], [-2.55, 1.8], [-1.35, 2.3]], 0.24, hullMat);
    const gloveR = createExtrudedWing([[1.35, -2.6], [2.55, -0.9], [2.55, 1.8], [1.35, 2.3]], 0.24, hullMat);
    root.add(gloveL, gloveR);

    wingLPivot = new THREE.Group();
    wingLPivot.position.set(-2.0, -0.03, -0.4);
    wingLPivot.add(createExtrudedWing([[0.2, -0.55], [-6.1, 0.75], [-6.1, 1.9], [0.2, 1.4]], 0.20, hullMat));
    wingRPivot = new THREE.Group();
    wingRPivot.position.set(2.0, -0.03, -0.4);
    wingRPivot.add(createExtrudedWing([[-0.2, -0.55], [6.1, 0.75], [6.1, 1.9], [-0.2, 1.4]], 0.20, hullMat));
    root.add(wingLPivot, wingRPivot);
    // Ventral twin strake fins on IX-24.
    for (const s of [-1, 1]) {
      const vf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 2.1), accentRed);
      vf.position.set(s * 1.15, -0.78, 5.2);
      vf.rotation.z = s * -0.35;
      root.add(vf);
    }
  } else if (isStealth) {
    const wingL = createExtrudedWing([[-1.25, -2.5], [-4.8, 0.4], [-6.8, 2.6], [-5.2, 3.6], [-1.25, 3.3]], 0.22, hullMat);
    const wingR = createExtrudedWing([[1.25, -2.5], [4.8, 0.4], [6.8, 2.6], [5.2, 3.6], [1.25, 3.3]], 0.22, hullMat);
    root.add(wingL, wingR);
    canardLPivot = new THREE.Group();
    canardLPivot.position.set(-1.35, 0.14, -4.3);
    canardLPivot.add(createExtrudedWing([[0, -0.65], [-2.15, 0.5], [-2.15, 1.05], [0, 0.75]], 0.12, accentRed));
    canardRPivot = new THREE.Group();
    canardRPivot.position.set(1.35, 0.14, -4.3);
    canardRPivot.add(createExtrudedWing([[0, -0.65], [2.15, 0.5], [2.15, 1.05], [0, 0.75]], 0.12, accentRed));
    root.add(canardLPivot, canardRPivot);
  } else {
    const wingL = createExtrudedWing([[-1.4, -2.2], [-6.9, 1.35], [-6.9, 2.85], [-1.4, 2.6]], 0.22, hullMat);
    wingL.position.y = -0.04;
    const wingR = createExtrudedWing([[1.4, -2.2], [6.9, 1.35], [6.9, 2.85], [1.4, 2.6]], 0.22, hullMat);
    wingR.position.y = -0.04;
    root.add(wingL, wingR);
  }

  // Ailerons & flaps mounted on leading-edge hinge pivots so surfaces stay attached.
  const makeControlPivot = (x, y, z, width, height, depth, mat, parent = root) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
    panel.position.set(0, 0, depth * 0.5);
    pivot.add(panel);
    parent.add(pivot);
    return pivot;
  };
  let aileronLPivot;
  let aileronRPivot;
  let flapLPivot;
  let flapRPivot;
  if (isSweep) {
    // Mount moving control surfaces directly onto wingLPivot / wingRPivot so they sweep cleanly 20° -> 64°!
    aileronLPivot = makeControlPivot(-4.5, -0.02, 1.65, 1.9, 0.14, 0.62, darkMetal, wingLPivot);
    aileronRPivot = makeControlPivot(4.5, -0.02, 1.65, 1.9, 0.14, 0.62, darkMetal, wingRPivot);
    flapLPivot = makeControlPivot(-2.1, -0.04, 1.45, 2.0, 0.16, 0.68, hullMat, wingLPivot);
    flapRPivot = makeControlPivot(2.1, -0.04, 1.45, 2.0, 0.16, 0.68, hullMat, wingRPivot);
  } else {
    aileronLPivot = makeControlPivot(-5.3, -0.04, 2.34, 2.1, 0.14, 0.72, darkMetal);
    aileronRPivot = makeControlPivot(5.3, -0.04, 2.34, 2.1, 0.14, 0.72, darkMetal);
    flapLPivot = makeControlPivot(-2.9, -0.06, 2.32, 2.2, 0.16, 0.82, hullMat);
    flapRPivot = makeControlPivot(2.9, -0.06, 2.32, 2.2, 0.16, 0.82, hullMat);
  }

  // Stations are consumed in reverse pairs. Every launch uses the position
  // of the same store which disappears from the wing on the next frame.
  const paint = new THREE.MeshStandardMaterial({color:0xe2e8e5,roughness:.44});
  const band = new THREE.MeshStandardMaterial({color:0xeea524,roughness:.4});
  const store = buildRailStore(paint, band, darkMetal);
  const missileVisuals = [];
  const stations = isSweep
    ? [[.66,-.93,.2],[1.62,-.88,-.3],[2.38,-.53,.38]]
    : isStealth ? [[1.76,-.80,1.28],[3.2,-.41,1.52]]
      : [[.68,-.91,.27],[3.5,-.49,1.25],[4.9,-.49,1.72],[7.12,-.02,1.98]];
  for (const [x,y,z] of stations) for (const s of [-1,1]) {
    const m = store.clone();
    m.position.set(s*x,y,z);
    m.name = 'Station ' + (missileVisuals.length+1);
    missileVisuals.push(m);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.14,x>6?.13:.34,x>6?2.46:1.58),darkMetal);
    rail.position.set(s*(x>6?6.97:x),y+(x>6?0:.24),z);
    root.add(rail,m);
  }
  for (const s of [-1,1]){
    const parent = isSweep ? (s<0?wingLPivot:wingRPivot) : root;
    const tip = isSweep?6.1:isStealth?6.78:6.9;
    const station = isSweep?1.29:isStealth?2.62:2.11;
    const nav = new THREE.Mesh(new THREE.SphereGeometry(.093,8,8),
      new THREE.MeshBasicMaterial({color:s<0?0xff3038:0x39ff98}));
    nav.position.set(s*tip,.13,station-.27);
    parent.add(nav);
    if (!isStealth) {
      const paint = createExtrudedWing([[0,-.59],[s*.43,-.44],[s*.43,.52],[0,.51]],.018,accentRed);
      paint.position.set(s*(tip-.48),.087,station);
      parent.add(paint);
    }
  }

  // Twin outward-canted (22°) vertical stabilizers with attached red tail caps.
  const vTailShape = [[0,0],[.36,.67],[1.86,2.87],[3.25,2.87],[3.08,1.17],[3.25,.17],[2.93,0]];
  const tailGeo = new THREE.ExtrudeGeometry(
    new THREE.Shape(vTailShape.map(([x, y]) => new THREE.Vector2(x, y))),
    { depth: 0.18, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.03, bevelThickness: 0.03 },
  );
  tailGeo.rotateY(-Math.PI / 2);
  tailGeo.computeVertexNormals();
  tailGeo.computeBoundingBox();
  {
    const bb = tailGeo.boundingBox;
    const dy = Math.max(0.001, bb.max.y - bb.min.y);
    const dz = Math.max(0.001, bb.max.z - bb.min.z);
    const p = tailGeo.attributes.position;
    const n = tailGeo.attributes.normal;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const zNorm = (p.getZ(i) - bb.min.z) / dz;
      // -X face (viewed from port) uses zNorm directly; +X face mirrors U so '17' reads forward on ALL 4 faces!
      const u = (zNorm - .40 * Math.max(0,p.getY(i)/dy)) / .74;
      uv[i * 2] = n.getX(i) < 0 ? u : 1.0 - u;
      uv[i * 2 + 1] = (p.getY(i) - bb.min.y) / dy;
    }
    tailGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  const vTailL = new THREE.Mesh(tailGeo, tailMat);
  vTailL.position.set(-1.27, .46, 2.98);
  vTailL.rotation.z = THREE.MathUtils.degToRad(isStealth ? 38 : isSweep ? 14 : 22);
  const vTailR = new THREE.Mesh(tailGeo, tailMat);
  vTailR.position.set(1.45, .46, 2.98);
  vTailR.rotation.z = THREE.MathUtils.degToRad(isStealth ? -38 : isSweep ? -14 : -22);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(.205,.061,1.42),accentRed);
  cap.position.set(-.09,2.895,2.55);
  vTailL.add(cap);
  vTailR.add(cap.clone());
  root.add(vTailL, vTailR);

  // Twin all-moving horizontal stabilators mounted on local hinge pivots at z = 5.45.
  const stabLPivot = new THREE.Group();
  stabLPivot.position.set(-1.1, 0.0, 5.45);
  const stabLMesh = createExtrudedWing([[0, -1.05], [-3.2, 0.35], [-3.2, 1.25], [0, 1.05]], 0.16, hullMat);
  stabLPivot.add(stabLMesh);

  const stabRPivot = new THREE.Group();
  stabRPivot.position.set(1.1, 0.0, 5.45);
  const stabRMesh = createExtrudedWing([[0, -1.05], [3.2, 0.35], [3.2, 1.25], [0, 1.05]], 0.16, hullMat);
  stabRPivot.add(stabRMesh);
  root.add(stabLPivot, stabRPivot);

  // Dorsal red-trimmed airbrake pivoting UPWARD into the airstream (negative X rotation!).
  const airbrakePivot = new THREE.Group();
  airbrakePivot.position.set(0, 1.16, 1.23);
  const airbrakePanel = createExtrudedWing([[-.53,0],[.53,0],[.41,1.87],[0,2.04],[-.41,1.87]],.048,darkMetal);
  const stripe = createExtrudedWing([[-.39,1.61],[.39,1.61],[.35,1.76],[0,1.92],[-.35,1.76]],.016,accentRed);
  stripe.position.y=.036;
  airbrakePivot.add(airbrakePanel,stripe);
  root.add(airbrakePivot);

  const updateEngines = installEngines(root,darkMetal,nozzleGlowTex);

  // Retractable tricycle landing gear — bottom of main tires sits exactly at y = -2.01m (GEAR_CLEARANCE).
  const gearGroup = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: '#b4c2cf', metalness: 0.7, roughness: 0.35 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#141920', roughness: 0.9 });

  const makeWheel = (x, y, z, r = 0.36) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.35, 8), strutMat);
    strut.position.set(x, y + 0.65, z);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.24, 12), wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r*.57,r*.57,.255,14),strutMat);
    hub.rotation.z=Math.PI/2;
    hub.position.copy(wheel.position);
    const brace=new THREE.Mesh(new THREE.CylinderGeometry(.057,.057,1.35,8),darkMetal);
    brace.position.set(x*.88,y+.66,z+.29);
    brace.rotation.z=x*.21;
    brace.rotation.x=.44;
    const damper=new THREE.Mesh(new THREE.CylinderGeometry(.113,.113,.47,10),darkMetal);
    damper.position.set(x,y+.81,z);
    gearGroup.add(strut, wheel, hub, brace, damper);
  };
  makeWheel(0, -1.73, -4.4, 0.28);   // -1.73 - 0.28 = -2.01m
  makeWheel(-2.1, -1.65, 1.4, 0.36); // -1.65 - 0.36 = -2.01m
  makeWheel(2.1, -1.65, 1.4, 0.36);  // -1.65 - 0.36 = -2.01m
  root.add(gearGroup);

  // Retractable arresting tailhook.
  const tailhookPivot = new THREE.Group();
  tailhookPivot.position.set(0, -0.58, 4.9);
  const hookBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.7), accentRed);
  hookBar.position.set(0, 0, 1.35);
  const hookTip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.22), darkMetal);
  hookTip.position.set(0, -0.1, 2.7);
  tailhookPivot.add(hookBar, hookTip);
  root.add(tailhookPivot);

  // High-G wingtip condensation vortex dual-crossed tapered ribbons.
  const vortexMat = condensationMaterial();
  const makeVortexRibbon = (x, y = 0.02, z = 2.8) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const geo = new THREE.PlaneGeometry(0.52, 20, 1, 10);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 10);
    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const zt = Math.max(0, Math.min(1, posAttr.getZ(i) / 20));
      posAttr.setX(i, posAttr.getX(i) * (1.0 - zt * 0.78));
      posAttr.setY(i, Math.sin(zt * Math.PI) * 0.16);
    }
    posAttr.needsUpdate = true;
    const hMesh = new THREE.Mesh(geo, vortexMat);
    const vMesh = new THREE.Mesh(geo, vortexMat);
    vMesh.rotation.z = Math.PI / 2;
    g.add(hMesh, vMesh);
    return g;
  };
  let vortexL;
  let vortexR;
  if (isSweep) {
    vortexL = makeVortexRibbon(-6.1, 0.05, 1.35);
    vortexR = makeVortexRibbon(6.1, 0.05, 1.35);
    wingLPivot.add(vortexL);
    wingRPivot.add(vortexR);
  } else if (isStealth) {
    vortexL = makeVortexRibbon(-6.85, 0.08, 2.65);
    vortexR = makeVortexRibbon(6.85, 0.08, 2.65);
    root.add(vortexL, vortexR);
  } else {
    vortexL = makeVortexRibbon(-6.95, 0.02, 2.8);
    vortexR = makeVortexRibbon(6.95, 0.02, 2.8);
    root.add(vortexL, vortexR);
  }

  // Subtle ground/deck contact shadow projected beneath fuselage near landing/parking.
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 17.5), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, -1.94, 0.4);
  root.add(contactShadow);

  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  strobe.position.set(0, .88, 4.71);
  root.add(strobe);

  let flickerClock = 0;

  return {
    root,
    spec,
    updateVisuals(state, dt) {
      flickerClock += dt * 42;

      // Control surfaces rotating around exact local hinge pivots.
      aileronLPivot.rotation.x = state.rollCmd * 0.42;
      aileronRPivot.rotation.x = -state.rollCmd * 0.42;
      stabLPivot.rotation.x = -state.pitchCmd * 0.25;
      stabRPivot.rotation.x = -state.pitchCmd * 0.25;
      flapLPivot.rotation.x = state.flapsDown ? 0.55 : 0;
      flapRPivot.rotation.x = state.flapsDown ? 0.55 : 0;
      if (wingLPivot && wingRPivot) {
        const sw = THREE.MathUtils.degToRad(Math.max(0, (state.wingSweepDeg ?? 20) - 20));
        wingLPivot.rotation.y = sw;
        wingRPivot.rotation.y = -sw;
        // Counter-rotate wingtip vortex ribbons so condensation trails stream straight aft at high sweep!
        vortexL.rotation.y = -sw;
        vortexR.rotation.y = sw;
      }
      if (canardLPivot && canardRPivot) {
        canardLPivot.rotation.x = state.pitchCmd * 0.28;
        canardRPivot.rotation.x = state.pitchCmd * 0.28;
      }
      // Negative X rotation opens dorsal airbrake UPWARD into the airflow!
      airbrakePivot.rotation.x = state.airbrake ? -0.72 : .087;
      gearGroup.visible = state.gearDown;
      tailhookPivot.rotation.x = state.hookDown ? 0.48 : 0.02;

      // Sync visible wingtip & pylon IR missiles to remaining ammoMissile.
      const remaining = state.ammoMissile ?? missileVisuals.length;
      for (let i = 0; i < missileVisuals.length; i++) {
        missileVisuals[i].visible = i < remaining;
      }

      updateEngines(state,flickerClock);
      updateVapour(state,flickerClock);
      updateCover(state,flickerClock);
      vortexMat.opacity = Math.min(0.74, state.wingVortex * 0.70);
      vortexL.visible = vortexR.visible = vortexMat.opacity > .015;
      vortexL.scale.z = 0.55 + state.wingVortex * 1.15;
      vortexR.scale.z = 0.55 + state.wingVortex * 1.15;
      const rAlt = state.radarAltFt ?? 999;
      contactShadowMat.opacity = rAlt < 42 ? Math.max(0, 1 - rAlt / 42) * 0.72 : 0;
      strobe.visible = Math.sin(flickerClock * 0.18) > 0.78;
    },
    getGunMuzzleWorldPos(out = new THREE.Vector3()) {
      return out.set(0.95, 0.2, -5.2).applyMatrix4(root.matrixWorld);
    },
    getMissileWorldPos(station, out = new THREE.Vector3()) {
      return missileVisuals[station].getWorldPosition(out);
    },
  };
}

// Maritime bombers are identifiable from below, by the arrowhead planform
// and two white anti-ship stores outboard of the engines.
function fleetBomber(callsign) {
  const root=new THREE.Group();
  const skin=new THREE.MeshStandardMaterial({color:'#9eafbc',roughness:.52,metalness:.29});
  const stripe=new THREE.MeshStandardMaterial({color:'#c8362e',roughness:.61});
  const carbon=new THREE.MeshStandardMaterial({color:'#283646',roughness:.44});
  const store=new THREE.MeshStandardMaterial({color:'#ebede5',roughness:.5});
  const glass=new THREE.MeshPhongMaterial({color:'#20354e',specular:'#faf3c2',shininess:45});
  const core=new THREE.MeshBasicMaterial({color:'#ffbd74',toneMapped:false});
  const body=new THREE.Mesh(loft([[-14,.05,.03,0],[-9,1.37,1.07,.25],[-5,2.18,1.68,.29],
    [1,3.33,1.64,.14],[7,2.51,1.07,.26],[11,.44,.48,.41]],.77,16),skin);
  const cabin=new THREE.Mesh(loft([[-10.7,.19,.08,1],[-8,.98,.55,1.52],[-5.5,1.04,.5,1.69],[-4,.34,.12,1.77]],.8,14),glass);
  root.add(body,cabin);
  for(const sign of [-1,1]){
    const plate=(points,y,t,mat)=>{
      const wing=createExtrudedWing(points.map(([x,z])=>[x*sign,z]),t,mat);
      wing.position.y=y;root.add(wing);
    };
    plate([[.93,-9],[5,-5],[18.3,6.18],[18.2,7.95],[10.2,6.3],[5,8],[1,8.1]],0,.47,skin);
    plate([[11,.17],[16.92,5.08],[15.6,7.65],[13.85,7.24],[15.12,4.92]],.018,.54,stripe);
    plate([[5,6.86],[10.24,5.41],[14.03,6.32],[13.62,7.16],[10.25,6.44],[5.3,7.91]],.02,.55,carbon);
    const fin=createExtrudedWing([[0,0],[2.92,4.8],[4.48,4.8],[5.9,0]],.28,carbon);
    fin.geometry.rotateX(-Math.PI/2);fin.geometry.rotateY(-Math.PI/2);
    fin.position.set(sign*3.68,.2,2.77);fin.rotation.z=-sign*.43;root.add(fin);
    const pod=new THREE.Mesh(loft([[-3.2,.58,.64,0],[-1.5,1.17,1.21,0],[5.87,.96,.93,0],[8.16,.72,.7,0]],.8,14),carbon);
    pod.position.set(sign*4.19,-.35,0);
    const light=new THREE.Mesh(new THREE.CircleGeometry(.56,12),core);
    light.position.set(sign*4.19,-.35,8.19);
    const dart=new THREE.Mesh(loft([[-4.2,.02,.02,0],[-2.4,.48,.45,0],[2.58,.48,.45,0],[3.3,.34,.35,0]],.94,12),store);
    dart.position.set(sign*8.55,-.64,2.84);root.add(pod,dart,light);
    plate([[8.55,4.39],[9.7,6],[7.44,6]],-.64,.11,stripe);
  }
  return {root:joinParts(root),callsign};
}

export function createEnemyAircraftMesh(callsign = 'BANDIT', personality = 'PATROL') {
  if(personality==='BOMBER')return fleetBomber(callsign);
  const root = new THREE.Group();
  const isAce = personality === 'ACE';
  const ally = personality === 'ALLY';
  const hullMat = new THREE.MeshStandardMaterial({
    color: ally ? '#bddbea' : isAce ? '#eef4fa' : personality==='PATROL' ? '#9aaec0' : '#566577',
    roughness: isAce ? 0.36 : 0.48,
    metalness: isAce ? 0.18 : 0.38,
  });
  const spineMat = new THREE.MeshStandardMaterial({
    color: isAce ? '#1f2832' : '#1f2830',
    roughness: 0.52,
    metalness: 0.32,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: ally ? '#15eddd' : isAce ? '#d9283c' : '#e63946',
    roughness: 0.34,
    metalness: 0.22,
  });

  const body = new THREE.Mesh(loft([[-6.1,1,.54,0],[-4.1,1.16,.72,.15],[-.5,1.61,1,.18],
    [2.3,1.43,.92,.13],[4.34,1.15,.79,0],[5.4,.98,.72,0]],.77,18),hullMat);
  root.add(body);
  const nose = new THREE.Mesh(loft([[-9.9,.02,.02,-.18],[-8.1,.57,.33,-.1],[-6.09,1,.54,0]],.92,16),trimMat);
  const glass=new THREE.MeshPhongMaterial({color:'#13263b',specular:'#ffe0b8',shininess:24,emissive:'#16293c'});
  const canopy=new THREE.Mesh(loft([[-5.6,.08,.12,.49],[-3.84,.65,.76,.82],[-2.54,.68,.7,.95],[-.1,.48,.24,1.01]],.96,14),glass);
  root.add(nose,canopy);

  const wingPtsL = isAce ? [[-1.0, -3.4], [-7.4, 2.7], [-7.4, 3.6], [-1.0, 3.4]] : [[-1.1, -1.8], [-6.6, 2.8], [-1.1, 3.2]];
  const wingPtsR = isAce ? [[1.0, -3.4], [7.4, 2.7], [7.4, 3.6], [1.0, 3.4]] : [[1.1, -1.8], [6.6, 2.8], [1.1, 3.2]];
  const wingL = createExtrudedWing(wingPtsL, 0.2, hullMat);
  const wingR = createExtrudedWing(wingPtsR, 0.2, hullMat);
  root.add(wingL, wingR);

  for (const s of [-1, 1]) {
    const tip = createExtrudedWing([[s*2.37,.96],[s*5.47,2.21],[s*6.7,2.82],[s*6.45,3.12],[s*2.02,1.67]],.058,trimMat);
    tip.position.y=.114;
    root.add(tip);
    const fin = createExtrudedWing([[0,0],[1.12,2.85],[2.19,2.85],[2.84,0]],.12,trimMat);
    fin.geometry.rotateX(-Math.PI/2);fin.geometry.rotateY(-Math.PI/2);
    fin.position.set(s*.99,.35,2.19);
    fin.rotation.z = -s * (isAce?.49:.29);
    const elevator=createExtrudedWing([[s*.76,3.36],[s*3.75,5.12],[s*3.31,5.89],[s*.75,5.42]],.12,hullMat);
    const nacelle=new THREE.Mesh(loft([[-2.8,.2,.38,-.19,1.2*s],[0,.73,.75,-.04,1.14*s],
      [3.71,.66,.69,0,.79*s],[5.51,.59,.58,0,.67*s]],.7,14),spineMat);
    const exhaust=new THREE.Mesh(new THREE.CircleGeometry(.49,16),new THREE.MeshBasicMaterial({color:0xffbb58,toneMapped:false}));
    exhaust.position.set(s*.67,0,5.53);
    const shoulder=createExtrudedWing([[s*.57,-5.6],[s*2.02,-.67],[s*4.13,1.26],[s*1.16,2.22]],.19,hullMat);
    shoulder.position.y=.07;
    const comb=createExtrudedWing([[s*1.05,-5.2],[s*1.03,-2.1],[s*1.94,-.6]],.062,trimMat);
    comb.position.y=.21;
    const slat=createExtrudedWing([[s*5.63,2.11],[s*6.58,2.72],[s*6.53,2.97],[s*5.48,2.98]],.14,trimMat);
    slat.position.y=.094;
    const stripe=createExtrudedWing([[s*4.55,1.32],[s*5.08,1.68],[s*4.3,3.04],[s*3.73,3.1]],.14,spineMat);
    stripe.position.y=.1;
    const nozzle=new THREE.Mesh(new THREE.CylinderGeometry(.5,.63,.74,14,1,true),spineMat);
    nozzle.rotation.x=Math.PI/2;nozzle.position.set(s*.67,0,5.22);
    exhaust.position.z=5.6;
    root.add(fin,elevator,nacelle,exhaust,shoulder,comb,slat,stripe,nozzle);
  }

  const burner = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 3.8, 10),
    new THREE.MeshBasicMaterial({
      color: (isAce||ally) ? '#70e8ff' : '#ff8a38',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  burner.rotation.x = Math.PI / 2;
  burner.position.set(.67, 0, 7.4);
  const port=burner.clone();port.position.x=-.67;
  root.add(burner,port);

  return { root:joinParts(root), callsign };
}
