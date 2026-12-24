// Mission controller: modular objectives, strict plane-crossing rings,
// true IR seeker lock, quadratic gun lead, per-missile flare decoys, terrain-blocked projectiles,
// shared projectile geometries/materials for zero GPU leaks, and dual-lookahead terrain-avoiding AI.

import * as THREE from '../vendor/three.module.min.js';
import { createEnemyAircraftMesh } from './aircraft-mesh.js';
import { KTS_TO_MS, RECOVERY_SITES } from './missions-data.js';
import { RELAYS } from './coastal-radar.js';
import { SupportFlight } from './wingman.js';
import { tankerMesh } from './tanker.js';
import { TankerJoin } from './aerial-refuelling.js';
import { RescueRun } from './sea-rescue.js';
import { burst, fallingAirframe, plumeTexture, defensiveFan } from './impact-effects.js';
import { stationX } from './campaigns.js';
import { getAirbaseInfo, getApproachReference, getFjordCenterX, getTerrainHeight } from './terrain-generator.js';

export const BULLET_SPEED = 780;
export const BULLET_LIFETIME = 1.5;
const MAX_SMOKE_PUFFS = 160;
const RIBBON_POINTS = 18;

function createRibbonTrail(colorHex = '#eef6ff', width = 1.35, maxPts = RIBBON_POINTS) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(maxPts * 2 * 3);
  const colors = new Float32Array(maxPts * 2 * 4);
  const indices = [];
  for (let i = 0; i < maxPts - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  const baseColor = new THREE.Color(colorHex);
  const tailColor = new THREE.Color('#dbe7ee');
  const tmpCol = new THREE.Color();
  const pts = [];

  return {
    mesh,
    pushPoint(p) {
      pts.unshift(p.clone());
      if (pts.length > maxPts) pts.length = maxPts;
      this.rebuild();
    },
    seedPoints(pointList) {
      pts.length = 0;
      for (const p of pointList.slice(0, maxPts)) pts.push(p.clone());
      this.rebuild();
    },
    rebuild() {
      const n = pts.length;
      if (n < 2) {
        geo.setDrawRange(0, 0);
        return;
      }
      const posArr = geo.attributes.position.array;
      const colArr = geo.attributes.color.array;
      const side = new THREE.Vector3();
      const tangent = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);

      for (let i = 0; i < n; i++) {
        const cur = pts[i];
        const prev = i > 0 ? pts[i - 1] : cur;
        const next = i < n - 1 ? pts[i + 1] : cur;
        tangent.copy(prev).sub(next);
        if (tangent.lengthSq() < 1e-6) tangent.set(0, 0, -1);
        else tangent.normalize();
        side.crossVectors(tangent, up);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        else side.normalize();

        const t = i / (n - 1);
        const hw = width * (0.28 + t * 0.95);
        const vi = i * 6;
        posArr[vi] = cur.x + side.x * hw;
        posArr[vi + 1] = cur.y + side.y * hw;
        posArr[vi + 2] = cur.z + side.z * hw;
        posArr[vi + 3] = cur.x - side.x * hw;
        posArr[vi + 4] = cur.y - side.y * hw;
        posArr[vi + 5] = cur.z - side.z * hw;

        const fade = Math.pow(1 - t, 1.35);
        tmpCol.copy(baseColor).lerp(tailColor, t * .89);
        for (let j=i*8;j<i*8+8;j+=4){
          colArr[j]=tmpCol.r;colArr[j+1]=tmpCol.g;
          colArr[j+2]=tmpCol.b;colArr[j+3]=Math.sqrt(fade);
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.setDrawRange(0, (n - 1) * 6);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export class MissionController {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.sortie = null;
    this.phaseIndex = 0;
    this.radarMasked = false;
    this.activeRelay = null;
    this.radarCeilingFt = null;
    this.radarAlert = 0;
    this.samCooldown = 0;
    this.missionComplete = false;

    this.rings = [];
    this.nextRingIndex = 0;
    this.enemies = [];
    this.strikeTargets = [];
    this.reconZones = [];
    this.reconMeshes = [];
    this.searchlights = [];
    this.escortAssets = [];
    this.escortMeshes = [];
    this.searchlightWarnCd = 0;

    this.bullets = [];
    this.missiles = [];
    this.flares = [];
    this.explosions = [];
    this.contrails = [];

    this.selectedTarget = null;
    this.manualSelectSec=0;
    this.lockedTarget = null; // Kept as alias to selectedTarget for compatibility.
    this.lockProgress = 0;
    this.seekerLocked = false;
    this.gunCooldown = 0;
    this.ringsCleared = 0;
    this.cleanChain=this.bestChain=0;
    this.lastGate=null;
    this.kills = 0;
    this.missileInbound = false;

    this.prevPlayerPos = new THREE.Vector3();
    this.hasPrevPlayerPos = false;

    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpFwd = new THREE.Vector3();
    this._upVec = new THREE.Vector3(0, 1, 0);

    // Shared immutable geometries & materials — zero per-shot GPU leaks!
    this.smokeTex = this.createSoftSmokeTexture();
    this.fireTex=plumeTexture(true);
    this.ashTex=plumeTexture(false);
    this.wrecks=[];
    this.lastSplash=null;
    this.sharedAssets = {
      ringArcGeo: new THREE.TorusGeometry(46, 1.85, 8, 32, Math.PI * 0.36),
      ringTickGeo: new THREE.BoxGeometry(1.1, 6.0, 1.1),
      chevronGeo: new THREE.ConeGeometry(3.8, 7.6, 4),
      bulletGeo: new THREE.CylinderGeometry(0.18, 0.18, 12, 5),
      playerBulletMat: new THREE.MeshBasicMaterial({ color: '#ffea80' }),
      enemyBulletMat: new THREE.MeshBasicMaterial({ color: '#ff5252' }),
      flareGeo: new THREE.SphereGeometry(1.1, 8, 8),
      flareMat: new THREE.MeshBasicMaterial({ color: '#fff3b0' }),
      shardGeo:new THREE.TetrahedronGeometry(1.38),
      shardMat:new THREE.MeshStandardMaterial({color:0x272934,roughness:.47}),
      flareGlow:new THREE.SpriteMaterial({map:this.smokeTex,transparent:true,opacity:.88,blending:THREE.AdditiveBlending,depthWrite:false,color:0xff9b38,toneMapped:false}),
      missileBodyGeo: new THREE.CylinderGeometry(0.28, 0.28, 4.2, 8),
      missilePlumeGeo: new THREE.ConeGeometry(0.45, 2.8, 8),
      playerMslBodyMat: new THREE.MeshBasicMaterial({ color: '#eef6ff' }),
      playerMslPlumeMat: new THREE.MeshBasicMaterial({ color: '#ff9d3b' }),
      enemyMslBodyMat: new THREE.MeshBasicMaterial({ color: '#ff3d4d' }),
      enemyMslPlumeMat: new THREE.MeshBasicMaterial({ color: '#ffda79' }),
    };
    this.sharedGeometries = new Set(Object.values(this.sharedAssets).filter((v) => v.isBufferGeometry));
    this.sharedMaterials = new Set(Object.values(this.sharedAssets).filter((v) => v.isMaterial));
  }

  createSoftSmokeTexture() {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.45, 'rgba(240,246,252,0.45)');
    g.addColorStop(1.0, 'rgba(240,246,252,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  clearAll() {
    this.wingman=null;
    this.rendezvous=null;
    this.rescue=null;
    this.trialTime=null;
    this.trialCredit=0;
    this.trialSplit=null;
    this.dropMisses=0;
    this.contactBreaks=0;
    for(const fx of this.explosions) fx.dispose();
    this.wrecks=[];
    this.lastSplash=null;
    for (const m of this.missiles) {
      if (m.trail) {
        this.group.remove(m.trail.mesh);
        m.trail.dispose?.();
      }
    }
    const disposedGeos = new Set();
    const disposedMats = new Set();
    while (this.group.children.length > 0) {
      const obj = this.group.children.pop();
      obj.traverse?.((child) => {
        if (child.geometry && !this.sharedGeometries.has(child.geometry) && !disposedGeos.has(child.geometry)) {
          disposedGeos.add(child.geometry);
          child.geometry.dispose?.();
        }
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            if (mat && !this.sharedMaterials.has(mat) && !disposedMats.has(mat)) {
              disposedMats.add(mat);
              mat.dispose?.();
            }
          }
        }
      });
    }
    this.rings = [];
    this.enemies = [];
    this.strikeTargets = [];
    this.reconZones = [];
    this.reconMeshes = [];
    this.searchlights = [];
    this.escortAssets = [];
    this.escortMeshes = [];
    this.searchlightWarnCd = 0;
    this.bullets = [];
    this.missiles = [];
    this.flares = [];
    this.explosions = [];
    this.contrails = [];
    this.selectedTarget = null;
    this.manualSelectSec = 0;
    this.lockedTarget = null;
    this.lockProgress = 0;
    this.seekerLocked = false;
    this.gunCooldown = 0;
    this.radarAlert = 0;
    this.samCooldown = 0;
    this.missileInbound = false;
    this.ringsCleared = 0;
    this.cleanChain=this.bestChain=0;
    this.lastGate=null;
    this.kills = 0;
    this.aceKiller = null;
    this.nextRingIndex = 0;
    this.phaseIndex = 0;
    this.hasPrevPlayerPos = false;
  }

  loadSortie(sortie) {
    this.radarMasked = false;
    this.activeRelay = null;
    this.radarSampleTime = 0;
    this.maskHintCooldown = 0;
    this.clearAll();
    this.sortie = sortie;
    this.wave = 1;
    this.phaseIndex = 0;
    this.bonusLost = false;
    this.interceptTime = null;
    this.scanTime=this.routeTime=this.clearTime=Infinity;
    this.radarCeilingFt = sortie.radarCeilingFt ?? null;
    if(sortie.wingSupport)this.wingman=new SupportFlight(this);
    this.startCurrentPhase();
  }

  getCurrentPhase() {
    if (!this.sortie || !this.sortie.phases) return null;
    return this.sortie.phases[Math.min(this.phaseIndex, this.sortie.phases.length - 1)] ?? null;
  }

  isReadyForRecovery() {
    if (!this.sortie) return false;
    if (this.sortie.id === 'free-flight') return true;
    const phase = this.getCurrentPhase();
    return Boolean(this.missionComplete || (phase && phase.type === 'RUNWAY_RECOVERY'));
  }

  getRemainingObjectivesText() {
    const phase = this.getCurrentPhase();
    if (!phase) return 'Sortie incomplete.';
    if (phase.type === 'CORRIDOR_RINGS') {
      return 'Remaining: '+(this.rings.length-this.nextRingIndex)+' gates'+(phase.timeTrial?' on the clock.':' in the corridor.');
    }
    if (phase.type === 'AIR_INTERCEPT') {
      const alive = this.enemies.filter((e) => e.alive && !e.optional).length;
      return `Remaining: ${alive} hostile aircraft in active wave.`;
    }
    if (phase.type === 'STRIKE_TARGET') {
      const alive = this.strikeTargets.filter((t) => t.alive).length;
      return `Remaining: ${alive} fortified strike targets.`;
    }
    if (phase.type === 'RECON_HOLD') {
      const rem = this.reconZones.filter((z) => !z.done).length;
      return `Remaining: ${rem} recon zones.`;
    }
    if (phase.type === 'ESCORT_ASSET') {
      const alive = this.enemies.filter((e) => e.alive).length;
      return 'Protect '+this.escortAssets.filter(a=>a.alive).map(a=>a.callsign).join(' and ')+' · '+alive+' threats.';
    }
    return `Remaining: ${phase.label}`;
  }

  startCurrentPhase() {
    this.manualSelectSec=0;
    const phase = this.getCurrentPhase();
    if (!phase) {
      this.missionComplete = true;
      return;
    }

    if (phase.radarCeilingFt !== undefined) {
      this.radarCeilingFt = phase.radarCeilingFt;
    }

    if (phase.type === 'CORRIDOR_RINGS') {
      this.spawnRings(phase.rings);
      if(phase.timeTrial)this.addLowLine();
    } else if (phase.type === 'TANKER_JOIN') {
      this.rendezvous=new TankerJoin(this.group,phase.tanker);
    } else if (phase.type === 'RESCUE_DROP') {
      this.rescue=new RescueRun(this.group,phase);
    } else if (phase.type === 'AIR_INTERCEPT') {
      this.spawnEnemies(phase.enemies);
    } else if (phase.type === 'STRIKE_TARGET') {
      this.spawnStrikeTargets(phase.targets ?? []);
    } else if (phase.type === 'RECON_HOLD') {
      this.spawnReconZones(phase.zones ?? []);
      this.spawnSearchlights(phase.searchlights ?? []);
    } else if (phase.type === 'ESCORT_ASSET') {
      this.spawnEscortAssets(phase.assets ?? []);
      this.spawnEnemies(phase.enemies ?? []);
    }
  }

  spawnReconZones(defs) {
    defs.forEach((def) => {
      const cx = stationX(def,getFjordCenterX(def.z),180);
      const radius = def.radius ?? 220;
      const grp = new THREE.Group();
      grp.position.set(cx, def.y ?? 130, def.z);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#5effc8',
        transparent: true,
        opacity: 0.72,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 3.2, 8, 40), ringMat);
      ring.rotation.x = Math.PI / 2;
      grp.add(ring);

      const colMat = new THREE.MeshBasicMaterial({
        color: '#5effc8',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const col = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 220, 28, 1, true), colMat);
      grp.add(col);

      this.group.add(grp);
      this.reconMeshes.push(grp);
      this.reconZones.push({
        ...def,
        x: cx,
        y: def.y ?? 130,
        radius,
        holdSec: def.holdSec ?? 3.5,
        progress: 0,
        done: false,
        mesh: grp,
        ringMat,
        colMat,
      });
    });
  }

  spawnSearchlights(defs) {
    defs.forEach((def, idx) => {
      const sx = getFjordCenterX(def.z) + (def.x ?? 0);
      const sy = Math.max(12, getTerrainHeight(sx, def.z));
      const root = new THREE.Group();
      root.position.set(sx, sy, def.z);

      const steelMat = new THREE.MeshStandardMaterial({ color: '#263340', roughness: 0.6, metalness: 0.4 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(16, 22, 16), steelMat);
      plinth.position.set(0, -1, 0);
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 6, 8), steelMat);
      lampBase.position.set(0, 13, 0);
      root.add(plinth, lampBase);

      const pivot = new THREE.Group();
      pivot.position.set(0, 16, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 8), new THREE.MeshBasicMaterial({ color: '#fff8d4' }));
      pivot.add(head);

      const beamLen = 520;
      const beamRadius = 88;
      const beamGeo = new THREE.ConeGeometry(beamRadius, beamLen, 14, 1, true);
      // Orient cone from origin outward along -Z (apex at tower lamp, opening outward).
      beamGeo.translate(0, -beamLen * 0.5, 0);
      beamGeo.rotateX(Math.PI * 0.5);
      const beamMat = new THREE.MeshBasicMaterial({
        color: '#fff2b2',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      // Tilt beam slightly skyward toward the fjord corridor centerline (cone opens along -Z).
      beam.rotation.x = 0.34;
      pivot.add(beam);

      const baseYaw = def.x < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
      pivot.rotation.y = baseYaw;
      root.add(pivot);
      this.group.add(root);

      this.searchlights.push({
        x: sx,
        y: sy + 16,
        z: def.z,
        speed: def.speed ?? 0.42,
        phase: idx * 1.4,
        baseYaw,
        beamLen,
        beamRadius,
        pivot,
        beam,
      });
    });
  }

  buildEscortTankerMesh() {
    return tankerMesh();
  }

  spawnEscortAssets(defs) {
    for (const def of defs) {
      const mesh = this.buildEscortTankerMesh();
      mesh.position.set(def.x ?? 0, def.y ?? 460, def.z ?? -1650);
      this.group.add(mesh);
      this.escortMeshes.push(mesh);
      const speedMs = (def.speedKts ?? 220) * KTS_TO_MS;
      this.escortAssets.push({
        ...def,
        callsign: def.callsign ?? 'LIFELINE-1',
        mesh,
        targetZ: def.targetZ ?? -8600,
        speedMs,
        velocity: new THREE.Vector3(0, 0, -speedMs),
        maxHp: def.hp ?? 180,
        hp: def.hp ?? 180,
        alive: true,
        trailTimer: 0,
      });
    }
  }

  spawnRings(defs) {
    defs.forEach((def, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: idx === 0 ? '#5effc8' : '#ffb84d',
        transparent: true,
        opacity: idx === 0 ? 0.98 : 0.34, toneMapped:false,
      });
      const mesh = new THREE.Group();
      for (let a = 0; a < 4; a++) {
        const arc = new THREE.Mesh(this.sharedAssets.ringArcGeo, mat);
        arc.rotation.z = a * (Math.PI * 0.5) + Math.PI * 0.07;
        mesh.add(arc);
      }
      for (let k = 0; k < 4; k++) {
        const tick = new THREE.Mesh(this.sharedAssets.ringTickGeo, mat);
        const ang = k * (Math.PI * 0.5);
        tick.position.set(Math.cos(ang) * 43.2, Math.sin(ang) * 43.2, 0);
        tick.rotation.z = ang + Math.PI * 0.5;
        mesh.add(tick);
      }
      const scale = (def.radius ?? 46) / 46;
      mesh.scale.setScalar(scale);

      // Anchor each corridor ring safely relative to the actual winding fjord centerline!
      const centerX = getFjordCenterX(def.z);
      const rx = stationX(def,centerX,140);
      mesh.position.set(rx, def.y, def.z);
      this.group.add(mesh);

      const chevron = new THREE.Mesh(this.sharedAssets.chevronGeo, mat);
      chevron.position.set(0, 52, 0);
      chevron.rotation.x = Math.PI;
      mesh.add(chevron);

      this.rings.push({
        index: idx,
        x: rx,
        y: def.y,
        z: def.z,
        radius: def.radius ?? 46,
        passed: false,
        mesh,
        mat,
      });
    });
    this.nextRingIndex = 0;
  }

  addLowLine(){
    for(const r of this.rings){
      const mesh=r.mesh.clone();
      const mat=r.mat.clone();
      mat.color.set('#ffc451');mat.opacity=r.index===0?.98:.36;
      mesh.traverse(o=>{if(o.isMesh)o.material=mat});
      const x=r.x+(r.index%2?-48:48),y=52,radius=34;
      mesh.position.set(x,y,r.z);mesh.scale.setScalar(radius/46);
      this.group.add(mesh);r.low={x,y,radius,mesh,mat};
      r.mat.color.set('#60efff');
    }
  }

  getTargetPos(target) {
    return target.isGround ? target.mesh.position : target.mesh.root.position;
  }

  getSelectableTargets() {
    const phase = this.getCurrentPhase();
    const aliveAir = this.enemies.filter((e) => e.alive && !e.disengaged);
    const aliveGnd = this.strikeTargets.filter((t) => t.alive);
    if (phase?.type === 'AIR_INTERCEPT') return aliveAir;
    if (phase?.type === 'STRIKE_TARGET') return aliveGnd;
    return [...aliveAir, ...aliveGnd];
  }

  spawnEnemies(defs) {
    for (const def of defs) {
      const inbound = def.inbound || (this.sortie.id === 'sortie-09' && def.callsign.startsWith('SPEAR') && def.personality !== 'ACE');
      const bomber = def.bomber || (this.sortie.id==='sortie-09' && def.personality==='PATROL');
      const visual = inbound ? { root:this.buildMissileMesh(false) } : createEnemyAircraftMesh(def.callsign, bomber?'BOMBER':def.personality ?? 'PATROL');
      if (inbound) visual.root.scale.setScalar(2);
      visual.root.position.set(def.x, def.y, def.z);
      const hdgRad = THREE.MathUtils.degToRad(-(def.headingDeg ?? 180));
      visual.root.rotation.set(0, hdgRad, 0);
      this.group.add(visual.root);

      const fwd = new THREE.Vector3(0, 0, -1).applyEuler(visual.root.rotation).normalize();
      const speedMs = (def.speedKts ?? 290) * KTS_TO_MS;
      this.enemies.push({
        inbound,bomber,
        optional: Boolean(def.optional),
        callsign: def.callsign,
        personality: def.personality ?? 'PATROL',
        isGround: false,
        mesh: visual,
        velocity: fwd.multiplyScalar(speedMs),
        speedMs,
        hp: def.hp ?? (def.personality === 'ACE' ? 140 : 100),
        alive: true,
        fireCooldown: 2.2 + Math.random() * 2.0,
        missileCooldown: 8.0 + Math.random() * 4.0,
        countermeasures: inbound?0:def.personality==='ACE'?2:1,
        evading:0, defenceCooldown:0, passCooldown:0,
        trailTimer: 0,
      });
    }
    this.autoSelectTarget();
  }

  buildStrikeTargetMesh(kind = 'CMD_BUNKER') {
    const root = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#4c5864', roughness: 0.85, metalness: 0.15 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#2e3a46', roughness: 0.55, metalness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#ff5252', emissive: '#551010', roughness: 0.4 });
    const amberBeaconMat = new THREE.MeshBasicMaterial({ color: '#ffb84d' });
    const redBeaconMat = new THREE.MeshBasicMaterial({ color: '#ff3b4d' });

    // Solid armored sea-fort / ridge foundation plinth extending 30m downward (never floats!).
    // Warships sit cleanly at sea level with a submerged keel instead of a square concrete block.
    if (kind !== 'NAVAL_FRIGATE') {
      const foundation = new THREE.Mesh(new THREE.BoxGeometry(30, 30, 30), concreteMat);
      foundation.position.set(0, -15, 0);
      root.add(foundation);
    }

    let spinPart = null;

    if (kind === 'NAVAL_FRIGATE') {
      const hullMat = new THREE.MeshStandardMaterial({ color: '#5c6b78', roughness: 0.62, metalness: 0.42 });
      const deckMat = new THREE.MeshStandardMaterial({ color: '#384652', roughness: 0.78, metalness: 0.25 });
      const wakeMat = new THREE.MeshBasicMaterial({
        color: '#e6f5ff',
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const keel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 5, 58), hullMat);
      keel.position.set(0, -2.5, 0);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(11.4, 5.4, 56), hullMat);
      hull.position.set(0, 2.7, 2);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.5, 56), deckMat);
      deck.position.set(0, 5.5, 2);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(7.9, 18, 4), hullMat);
      bow.rotation.x = -Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1.0, 1.0, 0.48);
      bow.position.set(0, 2.7, -33.5);

      const bridge1 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 6.2, 16), steelMat);
      bridge1.position.set(0, 8.6, -4);
      const bridge2 = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.8, 10), hullMat);
      bridge2.position.set(0, 14.0, -5);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.2, 9, 6), steelMat);
      mast.position.set(0, 20.6, -4.5);

      const samBox = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 5.2), accentMat);
      samBox.position.set(0, 6.8, -19);
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 2.2, 8), concreteMat);
      turret.position.set(0, 6.6, -24.5);
      const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 6.5, 6), steelMat);
      gunBarrel.rotation.x = Math.PI * 0.42;
      gunBarrel.position.set(0, 7.6, -27.5);

      const helipad = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 11.5), new THREE.MeshBasicMaterial({ color: '#465460' }));
      helipad.rotation.x = -Math.PI / 2;
      helipad.position.set(0, 5.82, 22);
      const hRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 18), amberBeaconMat);
      hRing.rotation.x = -Math.PI / 2;
      hRing.position.set(0, 5.86, 22);

      const wake = new THREE.Mesh(new THREE.PlaneGeometry(14, 54), wakeMat);
      wake.rotation.x = -Math.PI / 2;
      wake.position.set(0, 0.35, 56);

      spinPart = new THREE.Group();
      spinPart.position.set(0, 25.0, -4.5);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.2, 0.9), concreteMat);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), redBeaconMat);
      beacon.position.set(0, 1.5, 0);
      spinPart.add(bar, beacon);

      root.add(keel, hull, deck, bow, bridge1, bridge2, mast, samBox, turret, gunBarrel, helipad, hRing, wake, spinPart);
      return { root, spinPart };
    }

    if (kind === 'RADAR_DOME') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 8, 8), steelMat);
      base.position.set(0, 4, 0);
      root.add(base);

      const domeMat = new THREE.MeshStandardMaterial({ color: '#e6eff7', roughness: 0.35, metalness: 0.1 });
      const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(11, 2), domeMat);
      dome.position.set(0, 14, 0);
      root.add(dome);

      spinPart = new THREE.Group();
      spinPart.position.set(0, 26, 0);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 1.4), accentMat);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8), redBeaconMat);
      beacon.position.set(0, 2.2, 0);
      spinPart.add(bar, beacon);
      root.add(spinPart);
    } else if (kind === 'SAM_BATTERY') {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(24, 4, 24), steelMat);
      pad.position.set(0, 2, 0);
      root.add(pad);

      spinPart = new THREE.Group();
      spinPart.position.set(0, 6, 0);
      const turret = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 12), concreteMat);
      spinPart.add(turret);

      const tubeGeo = new THREE.CylinderGeometry(1.1, 1.1, 9, 8);
      for (const sx of [-2.8, 2.8]) {
        for (const sy of [3.5, 6.2]) {
          const tube = new THREE.Mesh(tubeGeo, accentMat);
          tube.position.set(sx, sy, -2);
          tube.rotation.x = Math.PI * 0.28;
          spinPart.add(tube);
        }
      }
      const sensor = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 10), redBeaconMat);
      sensor.position.set(0, 8.8, 2.2);
      spinPart.add(sensor);
      root.add(spinPart);
    } else {
      const vault = new THREE.Mesh(new THREE.BoxGeometry(34, 13, 26), concreteMat);
      vault.position.set(0, 6.5, 0);
      root.add(vault);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(28, 3, 20), steelMat);
      roof.position.set(0, 14.5, 0);
      root.add(roof);

      const door = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 2), accentMat);
      door.position.set(0, 3.5, 13.2);
      door.rotation.x = -0.22;
      root.add(door);

      const mastGeo = new THREE.CylinderGeometry(0.45, 0.7, 18, 6);
      for (const mx of [-9, 9]) {
        const mast = new THREE.Mesh(mastGeo, steelMat);
        mast.position.set(mx, 23, -3);
        root.add(mast);
        const topLight = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 8), amberBeaconMat);
        topLight.position.set(mx, 32, -3);
        root.add(topLight);
      }

      for (const bx of [-15, 15]) {
        for (const bz of [-11, 11]) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), amberBeaconMat);
          b.position.set(bx, 13.5, bz);
          root.add(b);
        }
      }
    }

    return { root, spinPart };
  }

  spawnStrikeTargets(defs) {
    for (const def of defs) {
      const kind = def.kind ?? 'CMD_BUNKER';
      const built = this.buildStrikeTargetMesh(kind);
      const y = def.y ?? Math.max(6, getTerrainHeight(def.x, def.z));
      built.root.position.set(def.x, y, def.z);
      this.group.add(built.root);
      this.strikeTargets.push({
        ...def,
        kind,
        isGround: true,
        mesh: built.root,
        spinPart: built.spinPart,
        maxHp: def.hp ?? 120,
        hp: def.hp ?? 120,
        alive: true,
        samCooldown: 6 + Math.random() * 4,
        velocity: new THREE.Vector3(0, 0, 0),
      });
    }
    this.autoSelectTarget();
  }

  autoSelectTarget() {
    const alive = this.getSelectableTargets();
    if (alive.length === 0) {
      this.selectedTarget = null;
      this.lockedTarget = null;
      this.lockProgress = 0;
      this.seekerLocked = false;
      return;
    }
    if (!this.selectedTarget || !this.selectedTarget.alive || !alive.includes(this.selectedTarget)) {
      this.selectedTarget = alive[0];
      this.lockedTarget = this.selectedTarget;
      this.lockProgress = 0;
      this.seekerLocked = false;
    }
  }

  hasTerrainLineOfSight(posA, posB, steps = 0) {
    steps ||= Math.min(192,Math.max(2,Math.ceil(Math.hypot(posA.x-posB.x,posA.z-posB.z)/24)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = posA.x + (posB.x - posA.x) * t;
      const sy = posA.y + (posB.y - posA.y) * t;
      const sz = posA.z + (posB.z - posA.z) * t;
      const th = getTerrainHeight(sx, sz);
      if (sy < th + 4.0) return false;
    }
    return true;
  }

  updateTargetSelection(sim) {
    const alive = this.getSelectableTargets();
    if (alive.length === 0) {
      this.selectedTarget = null;
      this.lockedTarget = null;
      this.lockProgress = 0;
      this.seekerLocked = false;
      return;
    }

    // Keep a deliberate T/LOCK selection stable long enough to acquire IR.
    if(this.manualSelectSec>0&&this.selectedTarget?.alive&&alive.includes(this.selectedTarget))return;
    if (sim.controls.settings.autoLock) {
      const p = sim.physics;
      p.getForwardVector(this._tmpFwd);
      let bestCone = null;
      let bestConeScore = -Infinity;
      let bestView = null;
      let bestViewScore = -Infinity;
      for (const e of alive) {
        const tgtPos = this.getTargetPos(e);
        const toE = this._tmpV1.copy(tgtPos).sub(p.position);
        const dist = toE.length();
        if (dist > 6500 || dist < 1) continue;
        const dot = toE.multiplyScalar(1 / dist).dot(this._tmpFwd);
        // A fleet-killer closing on the deck takes priority over its escort.
        // Cycle manually to deliberately engage the escort first.
        const fleetThreat=e.inbound||e.bomber;
        const score = dot - dist / 22000 + (e === this.selectedTarget ? 0.18 : 0) + (fleetThreat ? .48 : 0);
        // Tier 1: inside IR seeker cone with clear terrain LOS always beats out-of-cone candidates.
        if (dot > 0.86 && dist < 3800 && this.hasTerrainLineOfSight(p.position, tgtPos)) {
          if (score > bestConeScore) {
            bestConeScore = score;
            bestCone = e;
          }
        }
        // Tier 2: wider visual auto-selection fallback.
        if (dot > 0.45 && score > bestViewScore) {
          bestViewScore = score;
          bestView = e;
        }
      }
      const incomingInView=(bestView?.bomber||bestView?.inbound)&&bestViewScore>1.03;
      const best = incomingInView&&!bestCone?.bomber&&!bestCone?.inbound?bestView:bestCone??bestView;
      if (best) {
        if (best !== this.selectedTarget) {
          this.selectedTarget = best;
          this.lockedTarget = best;
          this.lockProgress = 0;
          this.seekerLocked = false;
        }
        return;
      }
    }

    this.autoSelectTarget();
  }

  cycleTarget() {
    const alive = this.getSelectableTargets();
    if (alive.length === 0) {
      this.selectedTarget = null;
      this.lockedTarget = null;
      this.seekerLocked = false;
      return null;
    }
    const cur = alive.indexOf(this.selectedTarget);
    this.selectedTarget = alive[(cur + 1) % alive.length];
    this.manualSelectSec=2.4;
    this.lockedTarget = this.selectedTarget;
    this.lockProgress = 0;
    this.seekerLocked = false;
    return this.selectedTarget;
  }

  getActiveWaypoint(playerPos = null) {
    const phase = this.getCurrentPhase();
    if (!phase) return null;
    if (phase.type === 'CORRIDOR_RINGS' && this.nextRingIndex < this.rings.length) {
      const r = this.rings[this.nextRingIndex];
      return { x: r.x, y: r.y, z: r.z, label: `GATE ${this.nextRingIndex + 1}/${this.rings.length}`, color: '#5effc8' };
    }
    if (phase.type === 'AIR_INTERCEPT' && this.selectedTarget && this.selectedTarget.alive) {
      const p = this.getTargetPos(this.selectedTarget);
      return { x: p.x, y: p.y, z: p.z, label: this.selectedTarget.callsign, color: '#ff4757' };
    }
    if (phase.type === 'STRIKE_TARGET') {
      const tgt = (this.selectedTarget && this.selectedTarget.alive && this.selectedTarget.isGround)
        ? this.selectedTarget
        : this.strikeTargets.find((t) => t.alive);
      if (tgt) {
        const p = tgt.mesh.position;
        return { x: p.x, y: p.y + 18, z: p.z, label: tgt.callsign, color: '#ffb84d' };
      }
    }
    if (phase.type === 'RECON_HOLD') {
      const z = this.reconZones.find((item) => !item.done);
      if (z) {
        const pct = Math.round((z.progress / Math.max(0.1, z.holdSec)) * 100);
        return { x: z.x, y: z.y + 20, z: z.z, label: `${z.id} ${pct}%`, color: '#5effc8' };
      }
    }
    if (phase.type === 'ESCORT_ASSET') {
      const a = this.escortAssets.find((item) => item.alive);
      if (a) {
        const p = a.mesh.position;
        return { x: p.x, y: p.y + 18, z: p.z, label: a.callsign, color: '#2dff8a' };
      }
    }
    if (phase.type === 'RUNWAY_RECOVERY') {
      const site = phase.preferredSite ?? 'carrier';
      const southbound = site === 'airbase' && playerPos ? playerPos.z < getAirbaseInfo().z : false;
      const ref = getApproachReference(site, southbound);
      return {
        x: ref.x,
        y: ref.aimY,
        z: ref.touchdownZ,
        label: ref.label,
        color: ref.site === 'airbase' ? '#4db8ff' : '#5effc8',
      };
    }
    return null;
  }

  computeGunLeadPoint(shooterPos, shooterVel, targetPos, targetVel, out = new THREE.Vector3()) {
    // Exact quadratic intercept accounting for shooter velocity inheritance & projectile lifetime.
    const r = targetPos.clone().sub(shooterPos);
    const vRel = targetVel.clone().sub(shooterVel.clone().multiplyScalar(0.5));
    const a = vRel.lengthSq() - BULLET_SPEED * BULLET_SPEED;
    const b = 2 * r.dot(vRel);
    const c = r.lengthSq();

    let t = -1;
    if (Math.abs(a) < 1e-4) {
      t = b !== 0 ? -c / b : -1;
    } else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        const t1 = (-b - sq) / (2 * a);
        const t2 = (-b + sq) / (2 * a);
        if (t1 > 0.05 && t2 > 0.05) t = Math.min(t1, t2);
        else if (t1 > 0.05) t = t1;
        else if (t2 > 0.05) t = t2;
      }
    }
    if (t <= 0 || t > BULLET_LIFETIME) return null;
    return out.copy(targetPos).addScaledVector(vRel, t);
  }

  fireGun(playerMesh, physics, systems, audio) {
    if(this.rescue||this.rendezvous||this.getCurrentPhase()?.timeTrial)return false;
    if (this.gunCooldown > 0 || systems.ammoGun <= 0) return;
    this.gunCooldown = 0.075;
    systems.ammoGun -= 1;

    const pos = playerMesh.getGunMuzzleWorldPos(new THREE.Vector3());
    const dir = physics.getForwardVector(new THREE.Vector3());
    dir.x += (Math.random() - 0.5) * 0.01;
    dir.y += (Math.random() - 0.5) * 0.01;
    dir.normalize();

    const mesh = new THREE.Mesh(this.sharedAssets.bulletGeo, this.sharedAssets.playerBulletMat);
    mesh.quaternion.setFromUnitVectors(this._upVec, dir);
    mesh.position.copy(pos);
    this.group.add(mesh);

    this.bullets.push({
      mesh,
      velocity: dir.multiplyScalar(BULLET_SPEED).add(physics.velocity.clone().multiplyScalar(0.5)),
      life: BULLET_LIFETIME,
      fromPlayer: true,
    });
    audio?.playGunShot();
  }

  fireMissile(playerMesh, physics, systems, audio, sim) {
    if(this.rescue)return this.rescue.release(sim);
    if(this.rendezvous||this.getCurrentPhase()?.timeTrial)return false;
    if (systems.ammoMissile <= 0) return false;
    systems.ammoMissile -= 1;

    const pos = playerMesh.getMissileWorldPos(systems.ammoMissile, new THREE.Vector3());
    const dir = physics.getForwardVector(new THREE.Vector3());

    const mslMesh = this.buildMissileMesh(true);
    mslMesh.position.copy(pos);
    mslMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    this.group.add(mslMesh);

    // Only track if IR seeker actually completed lock! Otherwise fire unguided straight ahead.
    const hasLock = this.seekerLocked && this.selectedTarget && this.selectedTarget.alive;
    if (!hasLock) {
      sim?.pushRadio('WEAPONS', 'No IR seeker lock — missile launched unguided.');
    }

    const trail = this.createMissileTrail('#fff4d5', 1.12);
    trail.pushPoint(pos);
    const ignition=pos.clone().addScaledVector(dir,-1.9);
    this.spawnSmokePuff(ignition,'#ffe3b5',.98,.23,this.fireTex);
    this.spawnSmokePuff(ignition,'#e1e5e5',1.5,.55);

    this.missiles.push({
      mesh: mslMesh,
      trail,
      velocity: dir.multiplyScalar(Math.max(360, physics.speedMs + 220)),
      speed: systems.spec.missileSpeed,
      turnRate: 3.1,
      life: 8.5,
      fromPlayer: true,
      target: hasLock ? this.selectedTarget : null,
      decoyed: false,
      smokeTimer: 0,
    });
    audio?.playMissileLaunch();
    return true;
  }

  spawnFlareBurst(physics, systems, audio) {
    if (systems.ammoFlare <= 0) return false;
    systems.ammoFlare -= 1;
    audio?.playFlare();

    const right = physics.getRightVector(new THREE.Vector3());
    for (let i = 0; i < 3; i++) {
      const orb = new THREE.Mesh(this.sharedAssets.flareGeo, this.sharedAssets.flareMat);
      const glow=new THREE.Sprite(this.sharedAssets.flareGlow);
      glow.scale.setScalar(14);orb.add(glow);
      orb.position.copy(physics.position).addScaledVector(right,(i-1)*2.3).addScaledVector(physics.getForwardVector(new THREE.Vector3()),-3.5);
      this.group.add(orb);

      const spread = (i - 1) * 37;
      const trail=this.createMissileTrail('#ffdb81',.77);
      trail.pushPoint(orb.position);
      this.flares.push({
        mesh: orb,trail,smokeTime:0,
        velocity: physics.velocity.clone().multiplyScalar(0.32).addScaledVector(right, spread).add(new THREE.Vector3(0, -12 - i * 4, 0)),
        life: 3.4,
      });
    }
    return true;
  }

  buildMissileMesh(isPlayer = true) {
    const g = new THREE.Group();
    const bodyMat = isPlayer ? this.sharedAssets.playerMslBodyMat : this.sharedAssets.enemyMslBodyMat;
    const plumeMat = isPlayer ? this.sharedAssets.playerMslPlumeMat : this.sharedAssets.enemyMslPlumeMat;

    const body = new THREE.Mesh(this.sharedAssets.missileBodyGeo, bodyMat);
    body.rotation.x = Math.PI / 2;
    const plume = new THREE.Mesh(this.sharedAssets.missilePlumeGeo, plumeMat);
    plume.rotation.x = Math.PI / 2;
    plume.position.z = 3.2;
    const ignition=new THREE.Sprite(this.sharedAssets.flareGlow);
    ignition.scale.set(7,7,1);
    ignition.position.z=2.6;
    g.add(body, plume, ignition);
    return g;
  }

  createMissileTrail(colorHex = '#fff1cc', width = 1.25) {
    const trail = createRibbonTrail(colorHex, width, RIBBON_POINTS);
    this.group.add(trail.mesh);
    return trail;
  }

  spawnSmokePuff(pos, color = '#dce6ef', size = 2.6, life = 2.2, map=this.smokeTex) {
    while (this.contrails.length >= MAX_SMOKE_PUFFS) {
      const oldest = this.contrails.shift();
      this.group.remove(oldest.mesh);
      oldest.mat.dispose();
    }
    const mat = new THREE.SpriteMaterial({
      map,
      color,
      transparent: true,
      toneMapped:map!==this.fireTex,
      opacity: 0.56,
      depthWrite: false,
    });
    const puff = new THREE.Sprite(mat);
    if(map!==this.smokeTex)mat.rotation=pos.x*.42+pos.z*.71;
    puff.scale.setScalar(size * 2.1);
    puff.position.copy(pos);
    this.group.add(puff);
    this.contrails.push({ mesh: puff, mat, life, maxLife: life, baseScale: size * 2.1, grow: 1.6 });
  }

  spawnExplosion(pos, scale = 1) {
    this.explosions.push(burst(this,pos,scale));
  }

  spawnSamFromOrigin(origin, playerPos) {
    const dir = playerPos.clone().sub(origin).normalize();
    const mslMesh = this.buildMissileMesh(false);
    mslMesh.position.copy(origin);
    this.group.add(mslMesh);

    const trail = this.createMissileTrail('#ffd4be', 1.35);
    trail.pushPoint(origin);

    this.missiles.push({
      mesh: mslMesh,
      trail,
      velocity: dir.multiplyScalar(320),
      speed: 380,
      turnRate: 2.35,
      life: 9.0,
      fromPlayer: false,
      targetPlayer: true,
      decoyedFlare: null,
      decoyed: false,
      smokeTimer: 0,
    });
  }

  sampleRadarCoverage(dt,sim) {
    this.maskHintCooldown=Math.max(0,this.maskHintCooldown-dt);
    this.radarSampleTime-=dt;
    if (!this.radarCeilingFt) {
      this.activeRelay=null;
      this.radarMasked=false;
      return;
    }
    if (this.radarSampleTime>0) return;
    this.radarSampleTime=.10;
    const p=sim.physics.position;
    let nearest=null, range=Infinity;
    for (const site of RELAYS) {
      const d=Math.hypot(p.x-site.x,p.z-site.z);
      if(d<range){nearest=site;range=d}
    }
    // The nearest station owns this sector. A second overlapping beam can
    // retain the track even if the pilot gets behind a ridge.
    let emitter=this.hasTerrainLineOfSight(nearest,p) ? nearest : null;
    if (!emitter) {
      emitter=RELAYS.find(site=>site!==nearest &&
        Math.hypot(p.x-site.x,p.z-site.z)<2100 && this.hasTerrainLineOfSight(site,p));
    }
    this.activeRelay=emitter || nearest;
    if (!emitter && !this.radarMasked && this.radarAlert>15 && this.maskHintCooldown<=0) {
      sim.pushRadio('RWR','Terrain mask. Stay behind the ridge to shed the track.');
      this.maskHintCooldown=12;
    }
    this.radarMasked=!emitter;
  }

  update(dt, sim, isActiveFlight) {
    this.gunCooldown = Math.max(0, this.gunCooldown - dt);
    this.samCooldown = Math.max(0, this.samCooldown - dt);

    this.updateEffects(dt);
    if (!isActiveFlight) return;
    this.wingman?.update(dt,sim);

    const p = sim.physics;
    const phase = this.getCurrentPhase();

    // Red Ceiling + Searchlight radar threat detection (unified so searchlights trigger SAMs and skip decay!).
    this.searchlightWarnCd = Math.max(0, this.searchlightWarnCd - dt);
    const aboveCeiling = Boolean(this.radarCeilingFt && p.altitudeFt > this.radarCeilingFt);
    this.sampleRadarCoverage(dt,sim);
    const exposed=aboveCeiling && !this.radarMasked;
    if (aboveCeiling && this.sortie.id === 'sortie-01' && this.phaseIndex === 0) this.bonusLost = true;
    if(exposed && (this.rescue || this.sortie.stealth))this.bonusLost=true;
    if (exposed) {
      const rate = (18 + (p.altitudeFt - this.radarCeilingFt) * 0.08) * sim.spec.radarStealthFactor;
      this.radarAlert = Math.min(100, this.radarAlert + rate * dt);
    }

    let litBySearchlight = null;
    if (this.searchlights.length > 0) {
      const tNow = sim.atmosphere?.time ?? sim.elapsedSec ?? 0;
      const toP = new THREE.Vector3();
      const beamQ = new THREE.Quaternion();
      const axis = new THREE.Vector3();
      for (const sl of this.searchlights) {
        sl.pivot.rotation.y = sl.baseYaw + Math.sin(tNow * sl.speed + sl.phase) * 0.72;
        sl.pivot.updateMatrixWorld(true);
        toP.set(p.position.x - sl.x, p.position.y - sl.y, p.position.z - sl.z);
        const d = toP.length();
        axis.set(0, 0, -1).applyQuaternion(sl.beam.getWorldQuaternion(beamQ)).normalize();
        const along = toP.dot(axis);
        if (along > 20 && along < sl.beamLen && p.position.y > sl.y - 40) {
          // Exact analytical cone radius test matching visible ConeGeometry (+6m wing radius).
          const perpSq = Math.max(0, d * d - along * along);
          const coneR = (along / sl.beamLen) * (sl.beamRadius ?? 88) + 6;
          if (perpSq <= coneR * coneR) {
            litBySearchlight = sl;
            if(this.sortie.stealth)this.bonusLost=true;
            this.radarAlert = Math.min(100, this.radarAlert + 38 * dt);
            if (this.searchlightWarnCd <= 0) {
              this.searchlightWarnCd = 3.2;
              sim.pushRadio('RWR ALERT', 'Caught in searchlight beam — break away immediately!');
            }
          }
        }
      }
    }

    if (exposed || litBySearchlight) {
      if (this.radarAlert >= 100 && this.samCooldown <= 0 && !this.wingman?.jamming) {
        const site=exposed ? this.activeRelay : litBySearchlight;
        this.spawnSamFromOrigin(new THREE.Vector3(site.x,site.y+5,site.z),p.position);
        this.samCooldown = 8.5;
        this.radarAlert = 62;
        sim.pushRadio('RWR ALERT', litBySearchlight && !exposed
          ? 'SEARCHLIGHT SAM LAUNCH — BREAK AWAY AND POP FLARES (X)!'
          : 'RADAR SAM LAUNCH — BREAK LOW AND POP FLARES (X)!');
      }
    } else {
      this.radarAlert = Math.max(0, this.radarAlert - (this.radarMasked ? 46 : 22) * dt);
    }

    if(this.rendezvous?.update(dt,sim)){
      this.rendezvous=null;
      this.phaseIndex++;
      this.startCurrentPhase();
    }
    if(this.rescue?.update(dt,sim)){
      this.rescue=null;
      this.phaseIndex++;
      this.startCurrentPhase();
      if(this.getCurrentPhase()?.type==='AIR_INTERCEPT')
        sim.pushRadio('LANTERN','Hunters inbound from the south. Switch to IR.');
    }
    // Strict plane-crossing gate check (prevents scoring 59m before entering the ring!).
    if (phase && phase.type === 'CORRIDOR_RINGS') {
      const curRing = this.rings[this.nextRingIndex];
      if (curRing && !curRing.passed) {
        curRing.mesh.rotation.z += dt * 0.7;
        const prevZ = this.hasPrevPlayerPos ? this.prevPlayerPos.z : p.position.z;
        const crossedPlane = (prevZ >= curRing.z && p.position.z <= curRing.z) || (prevZ <= curRing.z && p.position.z >= curRing.z);
        if (crossedPlane && this.hasPrevPlayerPos) {
          const dz = p.position.z - prevZ;
          const t = Math.abs(dz) > 1e-4 ? THREE.MathUtils.clamp((curRing.z - prevZ) / dz, 0, 1) : 1;
          const crossX = THREE.MathUtils.lerp(this.prevPlayerPos.x, p.position.x, t);
          const crossY = THREE.MathUtils.lerp(this.prevPlayerPos.y, p.position.y, t);
          const radialDist = Math.hypot(crossX - curRing.x, crossY - curRing.y);

          const low=curRing.low;
          const gold=low && Math.hypot(crossX-low.x,crossY-low.y)<=low.radius;
          if (gold || radialDist <= curRing.radius * (low?1:1.08)) {
            if(low){
              low.mesh.visible=false;
              if(gold)this.trialCredit+=2;
              const time=Math.max(0,sim.elapsedSec-dt*(1-t)-this.trialCredit);
              this.trialSplit={time,gold,stamp:sim.elapsedSec};
              if(this.nextRingIndex===this.rings.length-1)this.trialTime=time;
            }
            const centered=gold?Math.hypot(crossX-low.x,crossY-low.y)<=low.radius*.6:radialDist<=curRing.radius*.6;
            const inBand=Math.abs(p.iasKts-sim.spec.cornerSpeedKts)<=30;
            const masked=!this.radarCeilingFt||this.radarMasked||p.altitudeFt<=this.radarCeilingFt;
            curRing.clean=Boolean(centered&&inBand&&masked);
            this.cleanChain=curRing.clean?this.cleanChain+1:0;
            this.bestChain=Math.max(this.bestChain,this.cleanChain);
            this.lastGate={at:sim.elapsedSec,note:curRing.clean?'CLEAN PASS  ×'+this.cleanChain:
              !masked?'EXPOSED · LOWER':!centered?'WIDE · AIM CENTRE':p.iasKts>sim.spec.cornerSpeedKts?'FAST · EASE OFF':'SLOW · ADD POWER'};
            curRing.passed = true;
            curRing.mesh.visible = false;
            this.ringsCleared += 1;
            this.nextRingIndex += 1;
            sim.audio.playRingPass();

            if (this.nextRingIndex < this.rings.length) {
              if(phase.stepFt){
                this.radarCeilingFt=phase.radarCeilingFt-phase.stepFt*this.nextRingIndex;
                sim.pushRadio('VECTOR','Next ceiling '+this.radarCeilingFt+' FT. Descend now.');
              }
              this.rings[this.nextRingIndex].mat.color.set('#5effc8');
              this.rings[this.nextRingIndex].mat.opacity = 0.98;
              if(low)this.rings[this.nextRingIndex].low.mat.opacity=.98;
            } else {
              this.routeTime=sim.elapsedSec;
              this.phaseIndex += 1;
              const nextPhase = this.getCurrentPhase();
              if (low) {
                sim.pushRadio('MARSHAL','Finish '+this.trialTime.toFixed(2)+' s. Recover to log this run.');
              } else if (nextPhase?.type === 'AIR_INTERCEPT') {
                sim.pushRadio('AWACS HALCYON', 'Fjord corridor cleared! Hostile Kestrel-7 pair ahead in basin.');
              } else if (nextPhase?.type === 'STRIKE_TARGET') {
                sim.pushRadio('AWACS HALCYON', 'Valley corridor cleared! Pop up over the basin and strike the fortified radar and SAM sites.');
              } else {
                sim.pushRadio('TOWER',nextPhase?.requiredSite==='airbase'?'Route clear. Continue north for a runway landing.':'Gates clear. Recover to CV-14 or Boreal Airbase.');
              }
              this.startCurrentPhase();
            }
          }
        }
      }
    }

    this.prevPlayerPos.copy(p.position);
    this.hasPrevPlayerPos = true;

    this.updateEnemies(dt, sim);
    if (sim.state === "CRASHED") return;
    this.updateStrikeTargets(dt, sim);

    if (phase && phase.type === 'RECON_HOLD') {
      const altLimitFt = this.radarCeilingFt || 900;
      for (const z of this.reconZones) {
        if (z.done) continue;
        const hDist = Math.hypot(p.position.x - z.x, p.position.z - z.z);
        if (hDist <= z.radius && p.altitudeFt <= altLimitFt && p.iasKts <= (phase.maxKts ?? Infinity)) {
          z.progress = Math.min(z.holdSec, z.progress + dt);
          z.ringMat.color.set('#2dff8a');
          z.colMat.opacity = 0.24;
          if (z.progress >= z.holdSec) {
            z.done = true;
            z.mesh.visible = false;
            this.ringsCleared += 1;
            sim.audio?.playReconComplete?.();
            sim.pushRadio('AWACS HALCYON', `${z.id} recon complete!`);
          }
        } else {
          z.ringMat.color.set('#5effc8');
          z.colMat.opacity = 0.14;
        }
      }
      if (this.reconZones.length > 0 && this.reconZones.every((z) => z.done)) {
        this.phaseIndex += 1;
        this.scanTime=sim.elapsedSec;
        const next=this.getCurrentPhase();
        sim.pushRadio('CONTROL',next.type==='STRIKE_TARGET'?'Coordinates received. Targets exposed. Switch to weapons.':next.requiredSite==='carrier'?'Film secured. Recover on CV-14.':'Survey complete. Choose your recovery field.');
        this.startCurrentPhase();
      }
    }

    // Escort tanker progression & win/loss check (Sortie 07).
    if (phase && phase.type === 'ESCORT_ASSET') {
      let anyAlive = false;
      let reachedGoal = true;
      for (const a of this.escortAssets) {
        if (!a.alive) continue;
        if (a.hp <= 0) {
          a.alive = false;
          a.mesh.visible = false;
          this.spawnExplosion(a.mesh.position, 2.8);
          sim.finishEndedState({
            outcome: 'CRASHED',
            missionSuccess: false,
            title: `ESCORT LOST — ${a.callsign} DESTROYED`,
            assetLost:true,
            detail: `Allied flight ${a.callsign} was shot down before reaching safe airspace.`,
            grade: 'MIA',
            surface: 'ESCORT FAILED',
            iasKts: Math.round(p.iasKts),
            sinkRateMs: Number(p.sinkRateMs.toFixed(1)),
            rollDeg: Number(p.rollDeg.toFixed(1)),
            altFt: Math.round(p.altitudeFt),
            gearDown: p.gearDown,
            fuelPct: Math.round(sim.systems.fuelPct),
            hullPct: Math.round(sim.systems.hullPct),
            ringsCleared: this.ringsCleared,
            kills: this.kills,
            timeSec: Math.round(sim.elapsedSec),
            coachTip: 'Prioritize flanking raiders with IR missiles before they close on the transports.',
          });
          return;
        }
        anyAlive = true;
        a.mesh.position.z -= a.speedMs * dt;
        a.trailTimer += dt;
        if (a.trailTimer >= 0.14) {
          a.trailTimer = 0;
          this.spawnSmokePuff(a.mesh.position.clone().add(new THREE.Vector3(-6.8, 0.3, 4)), '#d8f0ff', 1.6, 2.0);
          this.spawnSmokePuff(a.mesh.position.clone().add(new THREE.Vector3(6.8, 0.3, 4)), '#d8f0ff', 1.6, 2.0);
        }
        if (a.mesh.position.z > a.targetZ) reachedGoal = false;
      }
      const allRaidersDown = this.enemies.length > 0 && this.enemies.every((e) => !e.alive);
      if (anyAlive && (reachedGoal || allRaidersDown)) {
        // Removing the last raider also secures the corridor for both flights.
        for (const a of this.escortAssets) {
          a.safe = true;
          a.alive = false;
          if (a.mesh) a.mesh.visible = false;
        }
        if (reachedGoal && !allRaidersDown) {
          for (const e of this.enemies) {
            e.alive = false;
            if (e.mesh?.root) e.mesh.root.visible = false;
          }
        }
        this.phaseIndex += 1;
        this.startCurrentPhase();
        sim.pushRadio(this.escortAssets[0].callsign,this.getCurrentPhase()?.type==='AIR_INTERCEPT'
          ?'Both flights are clear. Turn south, one pursuer remains.':'Clear air. Thank you for the escort. Recover at base or CV-14.');
      }
    }

    // Separate target selection (auto-lock in view or manual T/LOCK) vs IR seeker lock acquisition.
    this.manualSelectSec=Math.max(0,this.manualSelectSec-dt);
    this.updateTargetSelection(sim);
    if (this.selectedTarget && this.selectedTarget.alive) {
      const tgtPos = this.getTargetPos(this.selectedTarget);
      const toTgt = this._tmpV1.copy(tgtPos).sub(p.position);
      const dist = toTgt.length();
      p.getForwardVector(this._tmpFwd);
      const dot = toTgt.normalize().dot(this._tmpFwd);
      const lockScale = sim.systems.getPerformanceFactors?.().lockRateScale ?? 1.0;
      if (dot > 0.86 && dist < 3800 && this.hasTerrainLineOfSight(p.position, tgtPos)) {
        this.lockProgress = Math.min(1.0, this.lockProgress + dt * 1.45 * lockScale);
      } else {
        this.lockProgress = Math.max(0.0, this.lockProgress - dt * 0.9);
      }
      this.seekerLocked = this.lockProgress >= 0.99;
    } else {
      this.lockProgress = 0;
      this.seekerLocked = false;
    }

    if (phase && phase.type === 'AIR_INTERCEPT' && this.enemies.every((e) => !e.alive || e.optional)) {
      if (this.sortie.id === 'endless') {
        const kills = this.kills;
        this.clearAll();
        this.kills = kills;
        this.wave++;
        const n = Math.min(5,1+Math.floor(this.wave/2));
        const p = sim.physics.position;
        const north = p.z > -4900;
        this.spawnEnemies(Array.from({length:n},(_,i)=>({
          callsign:'WOLF-'+this.wave+'-'+(i+1),personality:i<this.wave/3?'ACE':'AGGRESSIVE',
          x:p.x+(i-(n-1)/2)*440, y:Math.max(660,p.y+80*i), z:p.z+(north?-1:1)*(3000+i*220),
          headingDeg:north?180:0,speedKts:Math.min(460,300+this.wave*12)
        })));
        const sys = sim.systems;
        sys.fuelPct=Math.min(100,sys.fuelPct+22);
        for(const key of ['ammoGun','ammoMissile','ammoFlare']) sys[key]=sim.spec[key];
        sim.pushRadio('SUPPLY','Wave '+this.wave+' · Weapons replenished · Fuel +22%');
        return;
      }
      this.phaseIndex += 1;
      const next = this.getCurrentPhase();
      this.clearTime=sim.elapsedSec;
      if (this.sortie.id === 'sortie-12') sim.breakStorm();
      if (next && next.type === 'AIR_INTERCEPT') {
        sim.pushRadio('AWACS HALCYON', 'Second wave inbound. Check your radar and turn to intercept.');
      } else if (next && next.type === 'RUNWAY_RECOVERY' && this.getOptionalAce()) {
        sim.pushRadio('FLEET', 'Both bombers are down. The fleet is safe. Land now or chase the ace.');
      } else if (next && next.type === 'RUNWAY_RECOVERY') {
        sim.pushRadio('BOREALIS TOWER', next.requiredSite === 'carrier'
          ? 'Airspace clear! Return to CV-14 Borealis. Gear and hook down — catch a wire.'
          : next.requiredSite==='airbase'?'Airspace clear. Land on the northern runway. Gear down and flaps set.':
            'Airspace clear! Return to CV-14 Borealis or Boreal Airbase for recovery.');
      }
      this.startCurrentPhase();
    }

    if (phase && phase.type === 'STRIKE_TARGET' && this.strikeTargets.every((t) => !t.alive)) {
      this.phaseIndex += 1;
      const next = this.getCurrentPhase();
      if (next?.type === 'AIR_INTERCEPT') {
        sim.pushRadio('AWACS HALCYON', 'All radar & SAM sites down! Hostile interceptors scrambling ahead — clear them!');
      } else if (next?.requiredSite === 'carrier') {
        sim.pushRadio('AWACS HALCYON', 'All strike targets neutralized! Return south to CV-14 Borealis for carrier arrestment.');
      } else {
        sim.pushRadio('AWACS HALCYON', next?.type==='STRIKE_TARGET' ? 'Radar line down. Both reactor cores exposed.' : 'All fortified targets neutralized! Egress north to Boreal Airbase or return to CV-14.');
      }
      this.startCurrentPhase();
    }

    this.updateBreakOff(dt, sim);
    this.updateProjectiles(dt, sim);
  }

  // The live optional target that may still be fought, if any.
  getOptionalAce() {
    return this.enemies.find((e) => e.optional && e.alive && !e.disengaged) ?? null;
  }

  // Going home ends the optional fight for good: gear down near a recovery site,
  // or six steady seconds towards one with the ace behind.
  updateBreakOff(dt, sim) {
    const ace = this.getOptionalAce();
    if (!ace || this.getCurrentPhase()?.type !== 'RUNWAY_RECOVERY') return;
    const { position: pos, velocity: vel, gearDown } = sim.physics;
    const acePos = ace.mesh.root.position;
    const speed = Math.hypot(vel.x, vel.z);
    const aceBehind = (acePos.x - pos.x) * vel.x + (acePos.z - pos.z) * vel.z < 0;
    let near = false, homing = false;
    for (const s of Object.values(RECOVERY_SITES)) {
      const dx = s.x - pos.x, dz = s.z - pos.z, dist = Math.hypot(dx, dz);
      near ||= dist <= 3500;
      homing ||= aceBehind && dx * vel.x + dz * vel.z > 0.87 * dist * speed;
    }
    ace.homeSec = homing ? (ace.homeSec ?? 0) + dt : 0;
    if (!(near && gearDown) && ace.homeSec < 6) return;
    ace.disengaged = true;
    ace.leaveSec = 12;
    if (this.selectedTarget === ace) {
      this.selectedTarget = this.lockedTarget = null;
      this.lockProgress = 0;
      this.seekerLocked = false;
    }
    sim.pushRadio('FLEET', 'The ace is breaking off north. Bring her home.');
  }

  updateStrikeTargets(dt, sim) {
    const playerPos = sim.physics.position;
    for (const t of this.strikeTargets) {
      if (!t.alive) continue;
      if (t.spinPart) {
        t.spinPart.rotation.y += dt * (t.kind === 'RADAR_DOME' ? 1.5 : 0.6);
      }
      if (t.kind === 'SAM_BATTERY' || t.kind === 'NAVAL_FRIGATE') {
        t.samCooldown -= dt;
        const dist = t.mesh.position.distanceTo(playerPos);
        const minAlt = t.kind === 'NAVAL_FRIGATE' ? 22 : t.mesh.position.y + 45;
        if (t.samCooldown <= 0 && dist < 4400 && playerPos.y > minAlt && !this.wingman?.jamming) {
          const origin = t.mesh.position.clone().add(new THREE.Vector3(0, t.kind === 'NAVAL_FRIGATE' ? 12 : 14, t.kind === 'NAVAL_FRIGATE' ? -18 : 0));
          if (this.hasTerrainLineOfSight(origin, playerPos)) {
            this.spawnSamFromOrigin(origin, playerPos);
            this.spawnSmokePuff(origin, '#dfe8f0', 3.4, 2.8);
            t.samCooldown = 12 + Math.random() * 4;
            sim.pushRadio('RWR WARNING', `SAM launch from ${t.callsign}! Deploy flares (X) and break!`);
          } else {
            t.samCooldown = 1.5;
          }
        }
      }
    }
  }

  updateEnemies(dt, sim) {
    const playerPos = sim.physics.position;
    const convoy = this.escortAssets.filter(a=>a.alive);

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const pos = enemy.mesh.root.position;
      if (enemy.disengaged && (enemy.leaveSec -= dt) <= 0) {
        // Out of the fight: no explosion and no kill credit.
        enemy.alive = false;
        this.group.remove(enemy.mesh.root);
        continue;
      }
      const fwd = this._tmpFwd.copy(enemy.velocity).normalize();

      let targetPos = playerPos;
      let targetingEscort = false;
      const escort=convoy.reduce((near,a)=>!near || pos.distanceToSquared(a.mesh.position)<pos.distanceToSquared(near.mesh.position)?a:near,null);
      if (escort) {
        const dPlayer = pos.distanceTo(playerPos);
        const dEscort = pos.distanceTo(escort.mesh.position);
        if (dEscort < 2600 && dPlayer >= dEscort * 0.85) {
          targetPos = escort.mesh.position;
          targetingEscort = true;
        }
      }

      const bomber = enemy.bomber;
      enemy.passCooldown-=dt;
      enemy.defenceCooldown-=dt;
      enemy.evading=Math.max(0,enemy.evading-dt);
      const rangeSq=pos.distanceToSquared(playerPos);
      if(rangeSq<115**2 && enemy.passCooldown<=0 && enemy.velocity.distanceToSquared(sim.physics.velocity)>145**2) {
        enemy.passCooldown=3;
        const relative=this._tmpV2.copy(pos).sub(playerPos);
        const right=sim.physics.getRightVector(this._tmpV1);
        sim.audio.playFlyby?.(relative.dot(right),Math.sqrt(rangeSq),enemy.inbound);
      }
      if(enemy.countermeasures && enemy.defenceCooldown<=0 && !bomber && !enemy.disengaged) {
        const threat=this.missiles.find(m=>m.fromPlayer&&m.target===enemy&&
          !m.seducedBy&&m.mesh.position.distanceToSquared(pos)<920**2);
        // A close gun pass can also panic a pilot into spending a pack.
        if(threat || (enemy===this.selectedTarget && this.seekerLocked && rangeSq<280**2)) {
          defensiveFan(this,enemy,threat);
        }
      }
      if (enemy.inbound || bomber) {
        targetPos = new THREE.Vector3(0,100,700);
        if (Math.hypot(pos.x,pos.z-700)<160) { sim.triggerAirframeDestroyed(true); return; }
      }
      const toTarget = this._tmpV1.copy(targetPos).sub(pos);
      if (this.sortie.id==='sortie-11' && toTarget.length()>1250) {
        const side = enemy.callsign.endsWith('1') ? -1 : enemy.callsign.endsWith('2') ? 1 : 0;
        toTarget.x += side*760;
        toTarget.y += side ? -160 : 430;
      }
      const dist = Math.max(1, toTarget.length());
      const desired = toTarget.normalize();

      if (!bomber && !enemy.inbound && enemy.personality === 'PATROL' && dist < 520) {
        desired.set(-fwd.z, 0.08, fwd.x).normalize();
      } else if (enemy.personality === 'ACE' && dist < 380) {
        desired.set(fwd.z, 0.25, -fwd.x).normalize();
      }
      if(enemy.evading>0) {
        const side=enemy.evadeSide;
        desired.set(-fwd.z*side,.28,fwd.x*side).normalize();
      }
      if(enemy.disengaged) desired.set(0,.3,-1).normalize();

      // Dual-distance forward terrain-height lookahead (250m and 550m).
      const maxAheadTerrain = Math.max(
        getTerrainHeight(pos.x + fwd.x * 250, pos.z + fwd.z * 250),
        getTerrainHeight(pos.x + fwd.x * 550, pos.z + fwd.z * 550),
        0,
      );
      const safeFloor = maxAheadTerrain + 115;
      if (pos.y < safeFloor) {
        desired.y = Math.max(desired.y, THREE.MathUtils.clamp((safeFloor - pos.y) / 95, 0.45, 1.0));
        desired.normalize();
      }

      const turnRate = enemy.personality === 'ACE' ? 1.85 : enemy.personality === 'AGGRESSIVE' ? 1.45 : 1.05;
      const blended = fwd.lerp(desired, 1 - Math.exp(-dt * turnRate)).normalize();
      enemy.velocity.copy(blended).multiplyScalar(enemy.speedMs);
      pos.addScaledVector(enemy.velocity, dt);

      const localFloor = Math.max(0, getTerrainHeight(pos.x, pos.z)) + 65;
      if (pos.y < localFloor) {
        pos.y = localFloor;
        enemy.velocity.y = Math.max(enemy.velocity.y, 18);
      }

      const lookAtPos = this._tmpV2.copy(pos).add(blended);
      enemy.mesh.root.lookAt(lookAtPos);
      enemy.mesh.root.rotateY(Math.PI);
      const bank=THREE.MathUtils.clamp((desired.x*blended.z-desired.z*blended.x)*1.52,-1.16,1.16);
      enemy.bank=THREE.MathUtils.lerp(enemy.bank||0,bank,1-Math.exp(-dt*3.5));
      enemy.mesh.root.rotateZ(enemy.bank);

      enemy.trailTimer += dt;
      if (enemy.trailTimer >= 0.09) {
        enemy.trailTimer = 0;
        this.spawnSmokePuff(pos, '#ebf3fa', 2.2, 2.6);
      }

      if (enemy.inbound || bomber || enemy.disengaged) continue;
      enemy.fireCooldown -= dt;
      enemy.missileCooldown -= dt;
      const aimDot = blended.dot(targetPos.clone().sub(pos).normalize());
      if (aimDot > 0.90 && dist < 1100 && enemy.fireCooldown <= 0) {
        enemy.fireCooldown = enemy.personality === 'ACE' ? 0.55 : 0.95;
        const bMesh = new THREE.Mesh(this.sharedAssets.bulletGeo, this.sharedAssets.enemyBulletMat);
        bMesh.position.copy(pos);
        bMesh.quaternion.setFromUnitVectors(this._upVec, blended);
        this.group.add(bMesh);
        this.bullets.push({
          mesh: bMesh,
          velocity: blended.clone().multiplyScalar(560),
          life: 1.8,
          fromPlayer: false,
        });
      }
      if (aimDot > 0.84 && dist > 600 && dist < 2400 && enemy.missileCooldown <= 0) {
        enemy.missileCooldown = enemy.personality === 'ACE' ? 11 : 16;
        const mMesh = this.buildMissileMesh(false);
        mMesh.position.copy(pos);
        this.group.add(mMesh);
        const trail = this.createMissileTrail('#ffd4be', 1.25);
        trail.pushPoint(pos);
        this.missiles.push({
          mesh: mMesh,
          trail,
          velocity: blended.clone().multiplyScalar(320),
          speed: 375,
          turnRate: 2.1,
          life: 8.0,
          fromPlayer: false,
          targetPlayer: !targetingEscort,
          targetEscort: targetingEscort ? escort : null,
          decoyedFlare: null,
          decoyed: false,
          smokeTimer: 0,
        });
      }
    }
  }

  updateProjectiles(dt, sim) {
    const p = sim.physics;

    // Bullets with terrain collision blocking (no shooting through mountains!).
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      b.mesh.position.addScaledVector(b.velocity, dt);
      let remove = b.life <= 0;

      if (!remove) {
        const th = Math.max(0, getTerrainHeight(b.mesh.position.x, b.mesh.position.z));
        if (b.mesh.position.y <= th) {
          remove = true;
        }
      }

      if (!remove && b.fromPlayer) {
        for (const e of this.enemies) {
          if (!e.alive || e.disengaged) continue;
          if (b.mesh.position.distanceTo(e.mesh.root.position) < 22) {
            e.hp -= 24;
            this.spawnExplosion(b.mesh.position, 0.35);
            remove = true;
            if (e.hp <= 0) this.destroyEnemy(e, sim);
            break;
          }
        }
        if (!remove) {
          for (const t of this.strikeTargets) {
            if (!t.alive) continue;
            const hitR = t.kind === 'NAVAL_FRIGATE' ? 38 : 26;
            if (b.mesh.position.distanceTo(t.mesh.position) < hitR) {
              t.hp -= 26;
              this.spawnExplosion(b.mesh.position, 0.45);
              remove = true;
              if (t.hp <= 0) this.destroyStrikeTarget(t, sim);
              break;
            }
          }
        }
      } else if (!remove && !b.fromPlayer) {
        if (b.mesh.position.distanceTo(p.position) < 12) {
          sim.systems.applyDamage(6, 'ENEMY CANNON FIRE');
          sim.cameraRig.addShake(0.45);
          this.spawnExplosion(b.mesh.position, 0.4);
          remove = true;
        } else {
          for (const a of this.escortAssets) {
            if (!a.alive) continue;
            if (b.mesh.position.distanceTo(a.mesh.position) < 24) {
              a.hp = Math.max(0, a.hp - 10);
              this.spawnExplosion(b.mesh.position, 0.5);
              remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        this.group.remove(b.mesh);
        this.bullets.splice(i, 1);
      }
    }

    // Missiles: independent per-missile seeker/flare decoy state + terrain collision!
    this.missileInbound = false;
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      let targetPos = null;

      if (m.fromPlayer) {
        if (m.target && m.target.alive && !m.target.disengaged) {
          targetPos = this.getTargetPos(m.target);
          if(m.seducedBy && m.spoofTime>0 && m.seducedBy.life>0){
            m.spoofTime-=dt;
            targetPos=m.seducedBy.mesh.position;
          }
        }
      } else if (m.targetPlayer) {
        if (m.decoyed) {
          // Once spoofed onto a flare, stay lost (never magically re-acquire player!).
          if (m.decoyedFlare && m.decoyedFlare.life > 0) {
            targetPos = m.decoyedFlare.mesh.position;
          }
        } else if (!this.hasTerrainLineOfSight(m.mesh.position,p.position)) {
          // Losing sight behind a ridge breaks guidance but leaves a live warhead.
          m.decoyed=true;
          m.masked=true;
        } else {
          // Search ALL active flares within seeker decoy cone (< 950m).
          let nearestFlare = null;
          let bestDist = 950;
          for (const fl of this.flares) {
            if (fl.hostile || fl.life<=0) continue;
            const fd = fl.mesh.position.distanceTo(m.mesh.position);
            if (fd < bestDist) {
              bestDist = fd;
              nearestFlare = fl;
            }
          }
          if (nearestFlare) {
            m.decoyed = true;
            m.decoyedFlare = nearestFlare;
            targetPos = nearestFlare.mesh.position;
          } else {
            targetPos = p.position;
            this.missileInbound = true;
          }
        }
      } else if (m.targetEscort && m.targetEscort.alive) {
        targetPos = m.targetEscort.mesh.position;
      }

      const dir = m.velocity.clone().normalize();
      if (targetPos) {
        const desired = targetPos.clone().sub(m.mesh.position).normalize();
        dir.lerp(desired, 1 - Math.exp(-dt * m.turnRate)).normalize();
      }
      m.velocity.copy(dir).multiplyScalar(m.speed);
      m.mesh.position.addScaledVector(m.velocity, dt);
      m.mesh.lookAt(m.mesh.position.clone().add(dir));
      m.mesh.rotateY(Math.PI);

      m.smokeTimer += dt;
      if (m.smokeTimer >= 0.03) {
        m.smokeTimer = 0;
        if (m.trail) {
          m.trail.pushPoint(m.mesh.position);
        } else {
          this.spawnSmokePuff(m.mesh.position, m.fromPlayer ? '#eaf2f8' : '#ffd2c4', 1.6, 1.4);
        }
      }

      let remove = m.life <= 0;
      if (!remove) {
        const th = Math.max(0, getTerrainHeight(m.mesh.position.x, m.mesh.position.z));
        if (m.mesh.position.y <= th) {
          this.spawnExplosion(m.mesh.position, 0.85);
          remove = true;
        }
      }

      if (!remove && m.fromPlayer) {
        for (const e of this.enemies) {
          if (!e.alive || e.disengaged) continue;
          if (m.mesh.position.distanceTo(e.mesh.root.position) < 30) {
            e.hp -= m.fromWing ? 70 : sim.spec.id === 'ix-24' ? 150 : 120;
            this.spawnExplosion(e.mesh.root.position, 1.4);
            remove = true;
            if (e.hp <= 0) this.destroyEnemy(e, sim, m.fromWing ? 'wing' : 'player');
            break;
          }
        }
        if (!remove) {
          for (const t of this.strikeTargets) {
            if (!t.alive) continue;
            const hitR = t.kind === 'NAVAL_FRIGATE' ? 44 : 34;
            if (m.mesh.position.distanceTo(t.mesh.position) < hitR) {
              t.hp -= m.fromWing ? 70 : sim.spec.strikeDamage;
              this.spawnExplosion(t.mesh.position, 1.6);
              remove = true;
              if (t.hp <= 0) this.destroyStrikeTarget(t, sim);
              break;
            }
          }
        }
      } else if (!remove && !m.fromPlayer) {
        // Check impact regardless of decoy flag (prevents disappearing RWR while still hitting!).
        if (m.mesh.position.distanceTo(p.position) < 22) {
          sim.systems.applyDamage(28, 'ENEMY MISSILE IMPACT');
          sim.cameraRig.addShake(0.9);
          this.spawnExplosion(p.position, 1.1);
          sim.audio.playExplosion();
          remove = true;
        } else {
          for (const a of this.escortAssets) {
            if (!a.alive) continue;
            if (m.mesh.position.distanceTo(a.mesh.position) < 30) {
              a.hp = Math.max(0, a.hp - 32);
              this.spawnExplosion(a.mesh.position, 1.3);
              sim.audio.playExplosion();
              remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        this.group.remove(m.mesh);
        if (m.trail) {
          this.group.remove(m.trail.mesh);
          m.trail.dispose();
        }
        this.missiles.splice(i, 1);
      }
    }
  }

  destroyEnemy(enemy, sim, by = 'player') {
    if (!enemy.alive) return;
    enemy.alive = false;
    if (enemy.optional) this.aceKiller = by;
    if(enemy.inbound) enemy.mesh.root.visible=false;
    else {
      this.lastSplash=fallingAirframe(this,enemy);
      this.wrecks.push(this.lastSplash);
    }
    this.kills += 1;
    if (['sortie-02','sortie-09'].includes(this.sortie.id) && this.kills === 5) this.interceptTime = sim.elapsedSec;
    this.spawnExplosion(enemy.mesh.root.position, 2.1);
    sim.audio.playExplosion();
    sim.pushRadio('SKUA-1', `Splash one! ${enemy.callsign} destroyed.`);
    this.autoSelectTarget();
  }

  destroyStrikeTarget(target, sim) {
    if (!target.alive) return;
    if (this.sortie.id === 'sortie-03' && this.kills === 0) {
      this.bonusLost = target.kind !== 'RADAR_DOME';
      if (!this.bonusLost) {
        for (const site of this.strikeTargets) site.samCooldown += 20;
        sim.pushRadio('AWACS', 'Radar offline. Battery launches delayed 20 seconds.');
      }
    }
    target.alive = false;
    target.mesh.visible = false;
    this.kills += 1;
    this.spawnExplosion(target.mesh.position.clone().add(new THREE.Vector3(0, 8, 0)), 2.5);
    this.spawnExplosion(target.mesh.position.clone().add(new THREE.Vector3(10, 14, -6)), 1.7);
    for (let i = 0; i < 4; i++) {
      this.spawnSmokePuff(
        target.mesh.position.clone().add(new THREE.Vector3((i - 1.5) * 8, 12 + i * 7, 0)),
        '#3f4750',
        4.2,
        4.2,
      );
    }
    sim.audio.playExplosion();
    sim.pushRadio('SKUA-1', `Target destroyed: ${target.callsign}.`);
    const phase = this.getCurrentPhase();
    if (target.kind === 'RADAR_DOME' && phase?.raiseCeilingPerRadarFt && this.radarCeilingFt) {
      this.radarCeilingFt += phase.raiseCeilingPerRadarFt;
      sim.audio?.playCeilingRaise?.();
      sim.pushRadio('AWACS HALCYON', `Radar tower down! Red Ceiling raised to ${this.radarCeilingFt} FT!`);
    }
    this.autoSelectTarget();
  }

  updateEffects(dt) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      if(f.hostile){
        f.velocity.multiplyScalar(Math.exp(-dt*1.18));
        f.mesh.scale.setScalar(.32*Math.min(1,Math.max(0,f.life)*3.5));
        f.trail.mesh.material.opacity=Math.min(.86,Math.max(0,f.life)*2);
      }
      f.velocity.y -= 10 * dt;
      f.mesh.position.addScaledVector(f.velocity, dt);
      f.smokeTime-=dt;
      if(f.smokeTime<=0){
        f.smokeTime=f.hostile?.03:.05;
        f.trail?.pushPoint(f.mesh.position);
        this.spawnSmokePuff(f.mesh.position, '#fff6d1', f.hostile?.67:1.4, f.hostile?.58:.9);
      }
      if (f.life <= 0) {
        this.group.remove(f.mesh);
        if(f.trail){this.group.remove(f.trail.mesh);f.trail.dispose()}
        this.flares.splice(i, 1);
      }
    }

    for (let i = this.contrails.length - 1; i >= 0; i--) {
      const c = this.contrails[i];
      c.life -= dt;
      if(c.rescueWind!==undefined){
        c.mesh.position.y+=17*dt;
        c.mesh.position.x+=c.rescueWind*dt;
      }
      const t = 1 - c.life / c.maxLife;
      const sc = (c.baseScale ?? 4.0) * (1 + t * c.grow);
      c.mesh.scale.setScalar(sc);
      c.mat.opacity = 0.58 * (1 - t);
      if (c.life <= 0) {
        this.group.remove(c.mesh);
        c.mat.dispose();
        this.contrails.splice(i, 1);
      }
    }

    for (const objects of [this.explosions,this.wrecks]) {
      for(let i=objects.length-1;i>=0;i--)if(!objects[i].tick(dt))objects.splice(i,1);
    }
  }
}
