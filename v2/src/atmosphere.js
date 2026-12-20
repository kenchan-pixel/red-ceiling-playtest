// Custom GLSL sky dome with arctic aurora curtains, sun disc halo, fog, lighting, and volumetric clouds.

import * as THREE from '../vendor/three.module.min.js';

function hash2D(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(u, v, freq, seed) {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrap = (k) => ((k % freq) + freq) % freq;
  const a = hash2D(wrap(ix), wrap(iy), seed);
  const b = hash2D(wrap(ix + 1), wrap(iy), seed);
  const c = hash2D(wrap(ix), wrap(iy + 1), seed);
  const d = hash2D(wrap(ix + 1), wrap(iy + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function createCloudPuffTexture() {
  // Seeded 4-octave tileable FBM sculpted cloud puff: warm sunlit crown, cool shaded base.
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const ny = (v - 0.5) * 2.0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nx = (u - 0.5) * 2.0;
      const rad = Math.hypot(nx * 0.92, ny * 1.18);
      const n =
        tileNoise(u, v, 4, 11) * 0.52 +
        tileNoise(u, v, 8, 23) * 0.28 +
        tileNoise(u, v, 16, 41) * 0.14 +
        tileNoise(u, v, 32, 67) * 0.06;
      const mask = Math.max(0, Math.min(1, (1.02 - rad + (n - 0.48) * 0.62) * 1.55));
      const alpha = Math.pow(mask, 1.35);
      const sunShade = Math.max(0, Math.min(1, 0.72 - ny * 0.38 + (n - 0.5) * 0.25));
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(182 + sunShade * 70);
      d[idx + 1] = Math.round(198 + sunShade * 54);
      d[idx + 2] = Math.round(218 + sunShade * 36);
      d[idx + 3] = Math.round(alpha * 226);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class AtmosphereSystem {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;

    this.sunLight = new THREE.DirectionalLight('#ffe0b3', 2.2);
    this.sunLight.position.set(-1600, 1200, -3200);
    scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight('#8cb8de', '#1a2733', 0.95);
    scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight('#4ac8ff', 0.65);
    this.rimLight.position.set(1400, 480, 1800);
    scene.add(this.rimLight);

    this.skyUniforms = {
      uZenith: { value: new THREE.Color('#0e223d') },
      uMid: { value: new THREE.Color('#2c547a') },
      uHorizon: { value: new THREE.Color('#d89b72') },
      uSunColor: { value: new THREE.Color('#ffe0b3') },
      uSunDir: { value: new THREE.Vector3(-0.42, 0.24, -0.87).normalize() },
      uAurora: { value: 0.42 },
      uTime: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uAurora;
        uniform float uTime;
        varying vec3 vWorldDir;

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenith, smoothstep(0.24, 0.88, h));

          // Below-horizon reflection tint using ascending smoothstep edges only.
          if (d.y < 0.0) {
            col = mix(uHorizon * 0.72, uZenith * 0.45, smoothstep(0.0, 0.35, -d.y));
          }

          // Sun halo and crisp disc.
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 8.0) * 0.28;
          col += uSunColor * pow(sunDot, 120.0) * 0.72;
          col += uSunColor * smoothstep(0.9965, 0.9988, sunDot) * 1.45;

          // Striated vertical polar aurora curtains (high-frequency filaments).
          if (uAurora > 0.01 && d.y > 0.05) {
            float sway = sin(d.z * 5.2 + uTime * 0.12) * 0.8 + sin(d.x * 4.5 - uTime * 0.08) * 0.5;
            float curtain = smoothstep(0.25, 0.94, sin(d.x * 16.0 + sway * 3.0) * 0.65 + sin(d.x * 31.0 - d.z * 12.0 + uTime * 0.14) * 0.35);
            float ray = 0.65 + 0.35 * sin(d.x * 84.0 + d.z * 48.0);
            float band = smoothstep(0.08, 0.26, d.y) * (1.0 - smoothstep(0.32, 0.72, d.y));
            vec3 auroraCol = mix(vec3(0.18, 0.96, 0.72), vec3(0.36, 0.56, 1.0), clamp((d.y - 0.12) * 2.2, 0.0, 1.0));
            col += auroraCol * curtain * ray * band * uAurora * 0.38;
          }

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(22000, 32, 20), skyMat);
    this.skyDome.frustumCulled = false;
    scene.add(this.skyDome);

    this.cloudTex = createCloudPuffTexture();
    this.cloudGroup = new THREE.Group();
    scene.add(this.cloudGroup);
    this.currentPresetId = null;

    this.snowIntensity = 0;
    this.crosswindX = 0;
    this.buildSnowSystem();
  }

  buildSnowSystem() {
    // 720 wind-streaked snow LineSegments angled by crosswindX & fall velocity for crisp blizzard motion!
    const count = 720;
    this.snowBase = new Float32Array(count * 3);
    this.snowLen = new Float32Array(count);
    const linePos = new Float32Array(count * 2 * 3);
    let seed = 90421;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      this.snowBase[i * 3] = (rand() - 0.5) * 140;
      this.snowBase[i * 3 + 1] = (rand() - 0.5) * 78;
      this.snowBase[i * 3 + 2] = (rand() - 0.5) * 140;
      this.snowLen[i] = 0.9 + rand() * 1.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#eaf4ff',
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    });
    this.snowPoints = new THREE.LineSegments(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  applyWeather(preset) {
    this.skyUniforms.uZenith.value.set(preset.zenith);
    this.skyUniforms.uMid.value.set(preset.mid);
    this.skyUniforms.uHorizon.value.set(preset.horizon);
    this.skyUniforms.uSunColor.value.set(preset.sunColor);
    this.skyUniforms.uSunDir.value.set(preset.sunDir[0], preset.sunDir[1], preset.sunDir[2]).normalize();
    this.skyUniforms.uAurora.value = preset.auroraIntensity ?? 0;

    this.sunLight.color.set(preset.sunColor);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLight.position.set(preset.sunDir[0] * 4000, Math.max(450, preset.sunDir[1] * 4000), preset.sunDir[2] * 4000);

    this.hemiLight.color.set(preset.hemiSky);
    this.hemiLight.groundColor.set(preset.hemiGround);
    this.rimLight.color.set(preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity;

    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
    this.scene.background = new THREE.Color(preset.fogColor);

    this.snowIntensity = preset.snowIntensity ?? 0;
    this.crosswindX = preset.crosswindX ?? 0;
    if (this.snowPoints) {
      this.snowPoints.visible = this.snowIntensity > 0;
    }

    if (this.currentPresetId !== preset.id) {
      this.rebuildClouds(preset);
      this.currentPresetId = preset.id;
    }
  }

  rebuildClouds(preset) {
    while (this.cloudGroup.children.length > 0) {
      const child = this.cloudGroup.children.pop();
      child.material?.dispose();
    }

    let seed = preset.id.length * 1337 + 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const count = preset.cloudCount ?? 36;
    for (let i = 0; i < count; i++) {
      const clusterX = (rand() - 0.5) * 9000;
      const clusterZ = 1800 - rand() * 13200;
      const clusterY = preset.cloudBaseY + rand() * preset.cloudSpreadY;
      const puffs = 3 + Math.floor(rand() * 3);
      for (let p = 0; p < puffs; p++) {
        const mat = new THREE.SpriteMaterial({
          map: this.cloudTex,
          color: preset.id === 'DUSK_STRIKE' ? '#f0c4a8' : preset.id === 'POLAR_NIGHT' ? '#36586e' : '#e4eef7',
          transparent: true,
          opacity: (preset.cloudOpacity ?? 0.55) * (0.65 + rand() * 0.35),
          depthWrite: false,
          fog: true,
        });
        const sprite = new THREE.Sprite(mat);
        const w = 520 + rand() * 680;
        sprite.scale.set(w, w * (0.34 + rand() * 0.14), 1);
        sprite.position.set(
          clusterX + (rand() - 0.5) * 520,
          clusterY + (rand() - 0.5) * 55,
          clusterZ + (rand() - 0.5) * 520,
        );
        this.cloudGroup.add(sprite);
      }
    }
  }

  update(dt, cameraPos) {
    this.time += dt;
    this.skyUniforms.uTime.value = this.time;
    this.skyDome.position.copy(cameraPos);

    if (this.snowPoints && this.snowIntensity > 0) {
      const attr = this.snowPoints.geometry.getAttribute('position');
      const arr = attr.array;
      const halfX = 70;
      const halfY = 39;
      const halfZ = 70;
      const vx = this.crosswindX * 2.4;
      const vy = -19.5;
      const vz = 8.0;
      const base = this.snowBase;
      const lens = this.snowLen;
      const count = lens.length;
      for (let i = 0; i < count; i++) {
        let x = base[i * 3] + vx * dt;
        let y = base[i * 3 + 1] + vy * dt;
        let z = base[i * 3 + 2] + vz * dt;
        while (x < cameraPos.x - halfX) x += halfX * 2;
        while (x > cameraPos.x + halfX) x -= halfX * 2;
        while (y < cameraPos.y - halfY) y += halfY * 2;
        while (y > cameraPos.y + halfY) y -= halfY * 2;
        while (z < cameraPos.z - halfZ) z += halfZ * 2;
        while (z > cameraPos.z + halfZ) z -= halfZ * 2;
        base[i * 3] = x;
        base[i * 3 + 1] = y;
        base[i * 3 + 2] = z;

        const li = i * 6;
        const streakScale = lens[i] * 0.08;
        arr[li] = x;
        arr[li + 1] = y;
        arr[li + 2] = z;
        arr[li + 3] = x - vx * streakScale;
        arr[li + 4] = y - vy * streakScale;
        arr[li + 5] = z - vz * streakScale;
      }
      attr.needsUpdate = true;
    }
  }
}
