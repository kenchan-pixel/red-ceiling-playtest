// High-detail sculpted VX-17 "Skua" naval strike fighter and Kestrel-7 aggressor bandit meshes.
// All control surfaces rotate cleanly about local hinge pivots; wheel contact sits at y = -2.01m.

import * as THREE from '../vendor/three.module.min.js';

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

function createLoftedFuselageGeometry() {
  // 9 elliptical Z-stations (nose transition -4.6 to twin-engine aft bulkhead +6.0), 14 radial verts.
  const stations = [
    { z: -4.6, rx: 1.18, ry: 0.56, cy: -0.02 },
    { z: -3.2, rx: 1.38, ry: 0.72, cy: 0.05 },
    { z: -1.4, rx: 1.72, ry: 0.80, cy: 0.08 },
    { z: 0.4,  rx: 1.88, ry: 0.78, cy: 0.10 },
    { z: 2.2,  rx: 1.78, ry: 0.76, cy: 0.14 },
    { z: 4.0,  rx: 1.62, ry: 0.72, cy: 0.10 },
    { z: 5.4,  rx: 1.48, ry: 0.66, cy: 0.04 },
    { z: 6.15, rx: 1.34, ry: 0.58, cy: 0.02 },
  ];
  const radial = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const v = s / (stations.length - 1);
    for (let r = 0; r <= radial; r++) {
      const ang = (r / radial) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sy = Math.sin(ang);
      // Slight dorsal chine flattening on top & crisp belly flattening underneath.
      const yShape = sy > 0 ? Math.pow(sy, 0.86) : -Math.pow(-sy, 0.72);
      positions.push(cx * st.rx, st.cy + yShape * st.ry, st.z);
      uvs.push(r / radial, v);
    }
  }
  const stride = radial + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let r = 0; r < radial; r++) {
      const a = s * stride + r;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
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
    opacity: 0.80,
  });
  canopyMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.6);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.58, 0.82, 0.96), rim * 0.52);
        #include <dithering_fragment>
      `,
    );
  };

  // Sculpted lofted fuselage spine (nose -Z, tail +Z).
  const fuse = new THREE.Mesh(createLoftedFuselageGeometry(), hullMat);
  root.add(fuse);

  const chineGeo = new THREE.BoxGeometry(0.92, 0.42, 7.6);
  const chineL = new THREE.Mesh(chineGeo, hullMat);
  chineL.position.set(-1.52, -0.06, 0.25);
  chineL.rotation.z = 0.24;
  const chineR = chineL.clone();
  chineR.position.x = 1.52;
  chineR.rotation.z = -0.24;
  root.add(chineL, chineR);

  // Ogive nose radome via LatheGeometry.
  const nosePts = [
    new THREE.Vector2(0.02, 0.0),
    new THREE.Vector2(0.35, 0.8),
    new THREE.Vector2(0.75, 2.0),
    new THREE.Vector2(1.12, 3.6),
    new THREE.Vector2(1.22, 4.4),
  ];
  const noseGeo = new THREE.LatheGeometry(nosePts, 14);
  noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, darkMetal);
  nose.scale.set(isStealth ? 1.18 : 1.06, isStealth ? 0.58 : 0.68, isSweep ? 1.24 : 1.0);
  nose.position.set(0, -0.02, isSweep ? -9.1 : -8.5);
  root.add(nose);

  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.2, 6), darkMetal);
  pitot.rotation.x = Math.PI / 2;
  pitot.position.set(0, -0.02, -9.05);
  root.add(pitot);

  const spine = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.62, 6.2), hullMat);
  spine.position.set(0, 0.85, 2.2);
  root.add(spine);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), canopyMat);
  canopy.scale.set(0.86, 0.78, 2.95);
  canopy.position.set(0, 0.86, -2.55);
  root.add(canopy);

  // Twin canted supersonic side intakes.
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 4.4), hullMat);
    intake.position.set(s * 1.48, -0.18, -1.6);
    intake.rotation.y = s * 0.06;
    root.add(intake);

    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.82, 0.4), new THREE.MeshBasicMaterial({ color: '#090e14' }));
    lip.position.set(s * 1.52, -0.18, -3.72);
    root.add(lip);

    const chevron = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.8), accentRed);
    chevron.position.set(s * 2.08, -0.12, -2.9);
    root.add(chevron);
  }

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

  // Wingtip rails + removable IR missile meshes (synced to ammoMissile count!).
  const mslMat = new THREE.MeshStandardMaterial({ color: '#e6edf4', roughness: 0.35 });
  const missileVisuals = [];
  const makeRailMissile = (x, y, z) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.5, 8), mslMat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    root.add(m);
    missileVisuals.push(m);
  };

  if (isSweep) {
    // IX-24: nav lights & tip stripes ride with the rotating wing pivots; all 6 missiles hang under fixed gloves/tunnel!
    for (const s of [-1, 1]) {
      const wp = s < 0 ? wingLPivot : wingRPivot;
      const tipStripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 1.15), accentRed);
      tipStripe.position.set(s * 5.82, 0.03, 1.32);
      wp.add(tipStripe);

      const navColor = s < 0 ? '#ff2a3c' : '#25ff8a';
      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: navColor }));
      nav.position.set(s * 6.1, 0.08, 1.35);
      wp.add(nav);

      // Fixed glove & fuselage tunnel pylons.
      for (const [px, py, pz] of [[1.95, -0.20, 0.2], [2.35, -0.20, 0.8], [0.72, -0.66, 0.4]]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 1.1), darkMetal);
        pylon.position.set(s * px, py, pz);
        root.add(pylon);
      }
    }
    makeRailMissile(-0.72, -0.82, 0.4);
    makeRailMissile(0.72, -0.82, 0.4);
    makeRailMissile(-1.95, -0.36, 0.2);
    makeRailMissile(1.95, -0.36, 0.2);
    makeRailMissile(-2.35, -0.36, 0.8);
    makeRailMissile(2.35, -0.36, 0.8);
  } else if (isStealth) {
    // SX-09: no oversized straight wingtip rails; nav lights sit flush at cranked delta tips; 4 conformal missiles!
    for (const s of [-1, 1]) {
      const navColor = s < 0 ? '#ff2a3c' : '#25ff8a';
      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: navColor }));
      nav.position.set(s * 6.85, 0.08, 2.65);
      root.add(nav);

      for (const px of [1.7, 3.2]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 1.1), darkMetal);
        pylon.position.set(s * px, -0.22, 1.3);
        root.add(pylon);
      }
    }
    makeRailMissile(-1.7, -0.36, 1.3);
    makeRailMissile(1.7, -0.36, 1.3);
    makeRailMissile(-3.2, -0.36, 1.3);
    makeRailMissile(3.2, -0.36, 1.3);
  } else {
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 2.8), darkMetal);
      rail.position.set(s * 6.95, -0.02, 2.0);
      root.add(rail);

      const tipStripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.24, 1.4), accentRed);
      tipStripe.position.set(s * 6.55, 0.01, 2.05);
      root.add(tipStripe);

      const navColor = s < 0 ? '#ff2a3c' : '#25ff8a';
      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: navColor }));
      nav.position.set(s * 7.05, 0.14, 1.25);
      root.add(nav);

      // Underwing pylons.
      for (const px of [3.5, 4.9]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 1.2), darkMetal);
        pylon.position.set(s * px, -0.22, 1.2);
        root.add(pylon);
      }
    }
    // Order matches firing consumption (outermost -> innermost).
    makeRailMissile(-3.5, -0.40, 1.25);
    makeRailMissile(3.5, -0.40, 1.25);
    makeRailMissile(-4.9, -0.40, 1.45);
    makeRailMissile(4.9, -0.40, 1.45);
    makeRailMissile(-7.12, -0.02, 1.85);
    makeRailMissile(7.12, -0.02, 1.85);
  }

  // Twin outward-canted (22°) vertical stabilizers with attached red tail caps.
  const vTailShape = [
    [0, 0],
    [0, 2.9],
    [1.65, 2.9],
    [2.55, 0.35],
  ];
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
      uv[i * 2] = n.getX(i) < 0 ? zNorm : 1.0 - zNorm;
      uv[i * 2 + 1] = (p.getY(i) - bb.min.y) / dy;
    }
    tailGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  const vTailL = new THREE.Mesh(tailGeo, tailMat);
  vTailL.position.set(-1.35, 0.55, 5.2);
  vTailL.rotation.z = THREE.MathUtils.degToRad(isStealth ? 38 : isSweep ? 14 : 22);
  const vTailR = new THREE.Mesh(tailGeo, tailMat);
  vTailR.position.set(1.52, 0.55, 5.2);
  vTailR.rotation.z = THREE.MathUtils.degToRad(isStealth ? -38 : isSweep ? -14 : -22);

  const capGeo = new THREE.BoxGeometry(0.22, 0.24, 1.65);
  const capL = new THREE.Mesh(capGeo, accentRed);
  capL.position.set(0.09, 2.86, 0.82);
  vTailL.add(capL);
  const capR = new THREE.Mesh(capGeo, accentRed);
  capR.position.set(0.09, 2.86, 0.82);
  vTailR.add(capR);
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
  airbrakePivot.position.set(0, 1.18, 1.2);
  const airbrakePanel = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 2.2), accentRed);
  airbrakePanel.position.set(0, 0, 1.1);
  airbrakePivot.add(airbrakePanel);
  root.add(airbrakePivot);

  // Twin vectoring 14-petal exhaust nozzles + radial glowing cores + additive shock-diamond afterburners.
  const afterburners = [];
  const innerRings = [];
  const petalGeo = new THREE.BoxGeometry(0.16, 0.08, 0.52);
  for (const s of [-1, 1]) {
    const nozGroup = new THREE.Group();
    nozGroup.position.set(s * 0.78, 0.02, 6.28);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.54, 1.38, 16, 1, true), darkMetal);
    shroud.rotation.x = Math.PI / 2;
    nozGroup.add(shroud);
    const cuff = new THREE.Mesh(new THREE.RingGeometry(0.40, 0.56, 16), darkMetal);
    cuff.position.z = 0.70;
    nozGroup.add(cuff);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, darkMetal);
      petal.position.set(Math.cos(a) * 0.50, Math.sin(a) * 0.50, 0.58);
      petal.rotation.z = a + Math.PI / 2;
      petal.rotation.x = 0.14;
      nozGroup.add(petal);
    }
    root.add(nozGroup);

    const ringMat = new THREE.MeshBasicMaterial({
      map: nozzleGlowTex,
      color: '#ffaa44',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.CircleGeometry(0.46, 16), ringMat);
    ring.position.set(s * 0.78, 0.02, 6.92);
    root.add(ring);
    innerRings.push(ringMat);

    const plumeGroup = new THREE.Group();
    plumeGroup.position.set(s * 0.78, 0.02, 7.0);
    const outerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 4.1, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#3ebeff',
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    outerCone.rotation.x = Math.PI / 2;
    outerCone.position.z = 2.05;

    const midCore = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 2.7, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#fff1b8',
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    midCore.rotation.x = Math.PI / 2;
    midCore.position.z = 1.35;

    const diamondGeo = new THREE.OctahedronGeometry(0.22, 0);
    const diamondMat = new THREE.MeshBasicMaterial({
      color: '#fff9e6',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let d = 0; d < 3; d++) {
      const dm = new THREE.Mesh(diamondGeo, diamondMat);
      dm.scale.set(0.85 - d * 0.2, 0.85 - d * 0.2, 2.2 - d * 0.45);
      dm.position.z = 0.75 + d * 1.02;
      plumeGroup.add(dm);
    }

    plumeGroup.add(outerCone, midCore);
    root.add(plumeGroup);
    afterburners.push(plumeGroup);
  }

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
    gearGroup.add(strut, wheel);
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
  const vortexMat = new THREE.MeshBasicMaterial({
    color: '#eef6ff',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const makeVortexRibbon = (x, y = 0.02, z = 2.8) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const geo = new THREE.PlaneGeometry(0.26, 20, 1, 6);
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
  strobe.position.set(0, 1.28, 6.2);
  root.add(strobe);

  let flickerClock = 0;

  return {
    root,
    spec,
    updateVisuals(state, dt) {
      flickerClock += dt * 42;
      const flick = 0.88 + 0.18 * Math.sin(flickerClock);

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
      airbrakePivot.rotation.x = state.airbrake ? -0.72 : 0;
      gearGroup.visible = state.gearDown;
      tailhookPivot.rotation.x = state.hookDown ? 0.48 : 0.02;

      // Sync visible wingtip & pylon IR missiles to remaining ammoMissile.
      const remaining = state.ammoMissile ?? missileVisuals.length;
      for (let i = 0; i < missileVisuals.length; i++) {
        missileVisuals[i].visible = i < remaining;
      }

      const thr = Math.max(0.08, state.throttle);
      const ab = state.afterburner;
      for (let i = 0; i < afterburners.length; i++) {
        const cone = afterburners[i];
        const ring = innerRings[i];
        const sLen = ab ? (1.28 + thr * 0.65) * flick : (0.18 + thr * 0.55) * flick;
        const sRad = ab ? 1.1 : 0.62;
        cone.scale.set(sRad, sRad, sLen);
        cone.visible = thr > 0.12 || ab;
        ring.color.set(ab ? '#78e2ff' : '#ff9836');
      }

      vortexMat.opacity = Math.min(0.46, state.wingVortex * 0.48);
      vortexL.scale.z = 0.55 + state.wingVortex * 1.15;
      vortexR.scale.z = 0.55 + state.wingVortex * 1.15;
      const rAlt = state.radarAltFt ?? 999;
      contactShadowMat.opacity = rAlt < 42 ? Math.max(0, 1 - rAlt / 42) * 0.72 : 0;
      strobe.visible = Math.sin(flickerClock * 0.18) > 0.78;
    },
    getGunMuzzleWorldPos(out = new THREE.Vector3()) {
      return out.set(0.95, 0.2, -5.2).applyMatrix4(root.matrixWorld);
    },
    getMissileWorldPos(side, out = new THREE.Vector3()) {
      return out.set(side * 6.95, -0.25, 1.5).applyMatrix4(root.matrixWorld);
    },
  };
}

export function createEnemyAircraftMesh(callsign = 'BANDIT', personality = 'PATROL') {
  const root = new THREE.Group();
  const isAce = personality === 'ACE';
  const hullMat = new THREE.MeshStandardMaterial({
    color: isAce ? '#eef4fa' : '#2e3a46',
    roughness: isAce ? 0.36 : 0.48,
    metalness: isAce ? 0.18 : 0.38,
  });
  const spineMat = new THREE.MeshStandardMaterial({
    color: isAce ? '#1f2832' : '#1f2830',
    roughness: 0.52,
    metalness: 0.32,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isAce ? '#d9283c' : '#e63946',
    roughness: 0.34,
    metalness: 0.22,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 10.2), isAce ? spineMat : hullMat);
  root.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.12, 4.6, 10), isAce ? trimMat : trimMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -7.3;
  root.add(nose);

  const wingPtsL = isAce ? [[-1.0, -3.4], [-7.4, 2.7], [-7.4, 3.6], [-1.0, 3.4]] : [[-1.1, -1.8], [-6.6, 2.8], [-1.1, 3.2]];
  const wingPtsR = isAce ? [[1.0, -3.4], [7.4, 2.7], [7.4, 3.6], [1.0, 3.4]] : [[1.1, -1.8], [6.6, 2.8], [1.1, 3.2]];
  const wingL = createExtrudedWing(wingPtsL, 0.2, hullMat);
  const wingR = createExtrudedWing(wingPtsR, 0.2, hullMat);
  root.add(wingL, wingR);

  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 1.5), trimMat);
    tip.position.set(s * (isAce ? 6.8 : 5.9), 0, 2.6);
    root.add(tip);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 2.3), isAce ? trimMat : hullMat);
    fin.position.set(s * 1.15, 1.45, 3.85);
    fin.rotation.z = s * (isAce ? -0.38 : -0.32);
    root.add(fin);
  }

  const burner = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 3.8, 10),
    new THREE.MeshBasicMaterial({
      color: isAce ? '#70e8ff' : '#ff8a38',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  burner.rotation.x = Math.PI / 2;
  burner.position.set(0, 0, 6.8);
  root.add(burner);

  return { root, callsign };
}
