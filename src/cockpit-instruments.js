// 3D physical illuminated cockpit with glare shield, HUD glass combiner, and 3 live CanvasTexture MFDs.

import * as THREE from '../vendor/three.module.min.js';
import { RECOVERY_SITES } from './missions-data.js';

function createMfdCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, ctx, tex };
}

export class CockpitInstruments {
  constructor(parentNode) {
    this.root = new THREE.Group();
    this.root.visible = false;
    parentNode.add(this.root);

    this.leftMfd = createMfdCanvas();
    this.centerMfd = createMfdCanvas();
    this.rightMfd = createMfdCanvas();
    this.updateTimer = 0;

    this.buildCockpitStructure();
  }

  buildCockpitStructure() {
    const dashMat = new THREE.MeshStandardMaterial({ color: '#16202b', roughness: 0.86, metalness: 0.18 });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#263646', roughness: 0.50, metalness: 0.56 });
    const boltMat = new THREE.MeshStandardMaterial({ color: '#8ca0b3', roughness: 0.32, metalness: 0.82 });
    const keyMat = new THREE.MeshStandardMaterial({ color: '#1c2834', roughness: 0.65, metalness: 0.35 });

    // Low-slung instrument console recessed behind the 3 glowing MFDs for panoramic forward view.
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.48, 0.44), dashMat);
    dash.position.set(0, 0.86, -3.06);
    this.root.add(dash);

    // Faceted anti-glare coaming (keeps horizon & carrier deck maximally unobstructed).
    const glare = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.048, 0.38), dashMat);
    glare.position.set(0, 1.13, -2.86);
    this.root.add(glare);
    const glareLip = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.018, 0.05), frameMat);
    glareLip.position.set(0, 1.155, -2.69);
    this.root.add(glareLip);

    // Wide peripheral canopy sills & slender rails (no thick bow arches in forward 10-2 o'clock).
    for (const s of [-1, 1]) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.18, 1.35), frameMat);
      sill.position.set(s * 1.14, 0.96, -2.35);
      this.root.add(sill);

      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.15, 0.025), frameMat);
      arch.position.set(s * 1.24, 1.56, -2.55);
      arch.rotation.z = s * 0.22;
      arch.rotation.x = 0.20;
      this.root.add(arch);
    }

    // Frameless holographic HUD combiner glass (no top steel bar blocking the horizon/runway).
    const hudGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, 0.24),
      new THREE.MeshBasicMaterial({
        color: '#5effc8',
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    hudGlass.position.set(0, 1.29, -2.92);
    hudGlass.rotation.x = -0.18;
    this.root.add(hudGlass);

    // Razor-thin side edge brackets for holographic combiner.
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.24, 0.016), frameMat);
      rail.position.set(s * 0.245, 1.29, -2.92);
      this.root.add(rail);
    }

    // Three prominently lit recessed MFD displays with beveled frames, corner bolts & instanced softkeys!
    const boltGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6);
    boltGeo.rotateX(Math.PI / 2);
    const softkeyGeo = new THREE.BoxGeometry(0.016, 0.018, 0.014);
    const buildScreen = (x, y, z, rotY, mfdObj) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      group.rotation.y = rotY;
      group.rotation.x = -0.18;

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.455, 0.355, 0.046), frameMat);
      group.add(bezel);

      // Raised perimeter bezel rails creating true recessed screen cavity.
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.455, 0.022, 0.018), dashMat);
      topRail.position.set(0, 0.166, 0.026);
      const botRail = topRail.clone();
      botRail.position.y = -0.166;
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.31, 0.018), dashMat);
      sideL.position.set(-0.215, 0, 0.026);
      const sideR = sideL.clone();
      sideR.position.x = 0.215;
      group.add(topRail, botRail, sideL, sideR);

      // 4 machined corner bolts.
      for (const bx of [-0.212, 0.212]) {
        for (const by of [-0.162, 0.162]) {
          const bolt = new THREE.Mesh(boltGeo, boltMat);
          bolt.position.set(bx, by, 0.036);
          group.add(bolt);
        }
      }

      // Instanced perimeter softkeys (5 top, 5 bottom, 4 left, 4 right = 18 per bezel).
      const keys = new THREE.InstancedMesh(softkeyGeo, keyMat, 18);
      const dummy = new THREE.Object3D();
      let ki = 0;
      for (let i = 0; i < 5; i++) {
        dummy.position.set(-0.14 + i * 0.07, 0.166, 0.038);
        dummy.updateMatrix();
        keys.setMatrixAt(ki++, dummy.matrix);
        dummy.position.set(-0.14 + i * 0.07, -0.166, 0.038);
        dummy.updateMatrix();
        keys.setMatrixAt(ki++, dummy.matrix);
      }
      for (let i = 0; i < 4; i++) {
        dummy.position.set(-0.215, -0.09 + i * 0.06, 0.038);
        dummy.updateMatrix();
        keys.setMatrixAt(ki++, dummy.matrix);
        dummy.position.set(0.215, -0.09 + i * 0.06, 0.038);
        dummy.updateMatrix();
        keys.setMatrixAt(ki++, dummy.matrix);
      }
      keys.instanceMatrix.needsUpdate = true;
      group.add(keys);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.40, 0.30),
        new THREE.MeshBasicMaterial({ map: mfdObj.tex }),
      );
      screen.position.set(0, 0, 0.024);
      group.add(screen);
      this.root.add(group);
    };

    buildScreen(-0.46, 0.90, -2.72, 0.14, this.leftMfd);
    buildScreen(0.0, 0.89, -2.74, 0.0, this.centerMfd);
    buildScreen(0.46, 0.90, -2.72, -0.14, this.rightMfd);

    // Physical glowing 3-green gear status LEDs with metallic collars along right glare-shield lip.
    this.gearLeds = [];
    const collarGeo = new THREE.CylinderGeometry(0.022, 0.024, 0.016, 10);
    collarGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const collar = new THREE.Mesh(collarGeo, boltMat);
      collar.position.set(0.30 + i * 0.06, 1.16, -2.79);
      this.root.add(collar);
      const lMat = new THREE.MeshBasicMaterial({ color: '#2dff8a' });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 10), lMat);
      led.position.set(0.30 + i * 0.06, 1.16, -2.78);
      this.root.add(led);
      this.gearLeds.push(lMat);
    }

    // Master caution LED with metal bezel on left glare-shield lip.
    const cautionFrame = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.044, 0.018), boltMat);
    cautionFrame.position.set(-0.36, 1.16, -2.79);
    this.root.add(cautionFrame);
    this.cautionLedMat = new THREE.MeshBasicMaterial({ color: '#2a3642' });
    const cautionLed = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.032, 0.020), this.cautionLedMat);
    cautionLed.position.set(-0.36, 1.16, -2.78);
    this.root.add(cautionLed);

    // Lower bulkhead skirt, floor tub & side knees strictly below y=0.62 to ground tall portrait cockpit views.
    const lowerBulkhead = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.94, 0.44), dashMat);
    lowerBulkhead.position.set(0, 0.16, -3.06);
    this.root.add(lowerBulkhead);

    const floorTub = new THREE.Mesh(new THREE.BoxGeometry(2.30, 0.14, 1.95), dashMat);
    floorTub.position.set(0, 0.10, -2.15);
    this.root.add(floorTub);

    for (const s of [-1, 1]) {
      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.48, 1.45), frameMat);
      knee.position.set(s * 0.92, 0.34, -2.25);
      this.root.add(knee);
    }

    // Cockpit ambient bounce light for instrument bezel realism.
    const panelGlow = new THREE.PointLight('#5effc8', 0.85, 2.2);
    panelGlow.position.set(0, 1.15, -2.42);
    this.root.add(panelGlow);
  }

  setVisible(vis) {
    this.root.visible = vis;
  }

  drawLeftPFD(sim) {
    const { ctx, tex } = this.leftMfd;
    const p = sim.physics;
    ctx.fillStyle = '#06131a';
    ctx.fillRect(0, 0, 256, 256);

    // Clipped artificial horizon.
    ctx.save();
    ctx.beginPath();
    ctx.rect(18, 18, 220, 174);
    ctx.clip();

    ctx.translate(128, 105);
    ctx.rotate(THREE.MathUtils.degToRad(p.rollDeg));
    const pitchOffset = THREE.MathUtils.clamp(p.pitchDeg, -35, 35) * 3.0;

    ctx.fillStyle = '#145a9e';
    ctx.fillRect(-240, -240 + pitchOffset, 480, 240);
    ctx.fillStyle = '#5e3d1e';
    ctx.fillRect(-240, pitchOffset, 480, 240);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-120, pitchOffset);
    ctx.lineTo(120, pitchOffset);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    for (let deg = -20; deg <= 20; deg += 10) {
      if (deg === 0) continue;
      const y = pitchOffset - deg * 3.0;
      ctx.beginPath();
      ctx.moveTo(-26, y);
      ctx.lineTo(26, y);
      ctx.stroke();
    }
    ctx.restore();

    // Fixed aircraft bore symbol.
    ctx.strokeStyle = '#ffb84d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(92, 105); ctx.lineTo(116, 105); ctx.lineTo(116, 113);
    ctx.moveTo(164, 105); ctx.lineTo(140, 105); ctx.lineTo(140, 113);
    ctx.stroke();

    // Bottom crisp digital readouts.
    ctx.fillStyle = '#071c26';
    ctx.fillRect(0, 196, 256, 60);
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillStyle = '#5effc8';
    ctx.fillText(`IAS ${Math.round(p.iasKts)}`, 14, 224);
    ctx.fillText(`ALT ${Math.round(p.altitudeFt)}`, 132, 224);
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillStyle = '#ffb84d';
    ctx.fillText(`AOA ${p.aoaDeg.toFixed(1)}`, 14, 246);
    ctx.fillText(`G ${p.gLoad.toFixed(1)}`, 132, 246);

    ctx.strokeStyle = '#38d8a8';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 250, 250);
    tex.needsUpdate = true;
  }

  drawCenterRadar(sim) {
    const { ctx, tex } = this.centerMfd;
    const p = sim.physics;
    ctx.fillStyle = '#041214';
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    ctx.strokeStyle = 'rgba(94, 255, 200, 0.34)';
    ctx.lineWidth = 1.6;
    for (const r of [36, 72, 106]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Deterministic rotating sweep beam driven by simulation atmosphere clock.
    const angle = ((sim.atmosphere?.time ?? 0) * 2.8) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(94, 255, 200, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * 106, cy + Math.sin(angle) * 106);
    ctx.stroke();

    const hdgRad = THREE.MathUtils.degToRad(p.headingDeg);
    const cosH = Math.cos(hdgRad);
    const sinH = Math.sin(hdgRad);
    const rangeScale = 104 / 6500;

    const plot = (wx, wz, color, label, shape = 'square') => {
      const dx = wx - p.position.x;
      const dz = wz - p.position.z;
      const rx = (dx * cosH + dz * sinH) * rangeScale;
      const ry = (dx * -sinH + dz * cosH) * rangeScale;
      const d = Math.hypot(rx, ry);
      const scale = d > 98 ? 98 / d : 1;
      const px = cx + rx * scale;
      const py = cy + ry * scale;

      ctx.fillStyle = color;
      if (shape === 'tri') {
        ctx.beginPath();
        ctx.moveTo(px, py - 6);
        ctx.lineTo(px - 6, py + 5);
        ctx.lineTo(px + 6, py + 5);
        ctx.closePath();
        ctx.fill();
      } else if (shape === 'circle') {
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillRect(px - 4, py - 4, 8, 8);
      }
      ctx.font = 'bold 12px Consolas, monospace';
      ctx.fillText(label, px + 8, py + 4);
    };

    plot(RECOVERY_SITES.carrier.x, RECOVERY_SITES.carrier.z, '#5effc8', 'CV14');
    plot(RECOVERY_SITES.airbase.x, RECOVERY_SITES.airbase.z, '#4db8ff', 'BASE');

    for (const enemy of sim.mission.enemies) {
      if (enemy.alive) plot(enemy.mesh.root.position.x, enemy.mesh.root.position.z, '#ff4757', 'B', 'tri');
    }
    for (const tgt of sim.mission.strikeTargets) {
      if (tgt.alive) plot(tgt.mesh.position.x, tgt.mesh.position.z, '#ffb84d', 'T', 'square');
    }
    for (const z of (sim.mission.reconZones ?? [])) {
      if (!z.done) plot(z.x, z.z, '#5effc8', 'R', 'circle');
    }
    for (const a of (sim.mission.escortAssets ?? [])) {
      if (a.alive && a.mesh) plot(a.mesh.position.x, a.mesh.position.z, '#2dff8a', 'ESC', 'square');
    }

    // Center player chevron.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx - 6, cy + 7);
    ctx.lineTo(cx + 6, cy + 7);
    ctx.closePath();
    ctx.fill();

    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillStyle = '#5effc8';
    ctx.fillText(`HDG ${String(Math.round(p.headingDeg)).padStart(3, '0')}`, 12, 22);
    ctx.fillStyle = sim.warnings.missileInbound ? '#ff4757' : '#ffb84d';
    ctx.fillText(sim.warnings.missileInbound ? 'MSL WARN' : 'RWR CLR', 150, 22);

    ctx.strokeStyle = '#38d8a8';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 250, 250);
    tex.needsUpdate = true;
  }

  drawRightEngine(sim) {
    const { ctx, tex } = this.rightMfd;
    const p = sim.physics;
    const s = sim.systems;
    ctx.fillStyle = '#07121a';
    ctx.fillRect(0, 0, 256, 256);

    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillStyle = '#5effc8';
    ctx.fillText('ENG / SYS', 16, 26);

    const n1 = Math.round(45 + p.throttle * 55 + (p.afterburner ? 12 : 0));
    ctx.fillStyle = '#d7ecf8';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText(`N1 L ${n1}%`, 16, 54);
    ctx.fillText(`N1 R ${n1}%`, 16, 78);

    // Fuel bar.
    ctx.fillStyle = s.bingoFuel || s.fuelLeakRate > 0.05 ? '#ff4757' : '#5effc8';
    ctx.fillText(`FUEL ${Math.round(s.fuelPct)}%`, 16, 108);
    ctx.strokeStyle = '#5effc8';
    ctx.strokeRect(16, 114, 224, 14);
    ctx.fillRect(18, 116, 220 * (s.fuelPct / 100), 10);

    // Hull bar.
    ctx.fillStyle = s.hullPct < 45 ? '#ff4757' : '#4db8ff';
    ctx.fillText(`HULL ${Math.round(s.hullPct)}%`, 16, 149);
    ctx.strokeStyle = '#4db8ff';
    ctx.strokeRect(16, 155, 224, 14);
    ctx.fillRect(18, 157, 220 * (s.hullPct / 100), 10);

    // 4 color-coded subsystem status pills (ENG / CTL / TNK / RDR).
    const subs = s.subsystems ?? { engine: 100, control: 100, fuelSys: 100, radar: 100 };
    const subItems = [
      ['ENG', Math.round(subs.engine)],
      ['CTL', Math.round(subs.control)],
      ['TNK', Math.round(subs.fuelSys)],
      ['RDR', Math.round(subs.radar)],
    ];
    ctx.textAlign = 'center';
    subItems.forEach(([lbl, val], idx) => {
      const px = 16 + idx * 57;
      const col = val >= 70 ? '#2dff8a' : val >= 40 ? '#ffb84d' : '#ff4757';
      ctx.fillStyle = val >= 70 ? 'rgba(45,255,138,0.14)' : val >= 40 ? 'rgba(255,184,77,0.16)' : 'rgba(255,71,87,0.22)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.fillRect(px, 180, 52, 34);
      ctx.strokeRect(px, 180, 52, 34);
      ctx.fillStyle = col;
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.fillText(lbl, px + 26, 194);
      ctx.font = 'bold 12px Consolas, monospace';
      ctx.fillText(`${val}%`, px + 26, 209);
    });
    ctx.textAlign = 'left';

    // Discrete gear / flap / hook lamps.
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillStyle = p.gearDown ? '#2dff8a' : '#44586a';
    ctx.fillText('GEAR L N R', 16, 240);
    ctx.fillStyle = p.flapsDown ? '#ffb84d' : '#44586a';
    ctx.fillText('FLAP', 142, 240);
    ctx.fillStyle = p.afterburner ? '#ff9d3b' : '#44586a';
    ctx.fillText('AB', 206, 240);

    ctx.strokeStyle = '#38d8a8';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 250, 250);
    tex.needsUpdate = true;
  }

  update(sim, dt) {
    if (!this.root.visible) return;
    this.updateTimer += dt;
    if (this.updateTimer < 0.05) return; // Crisp ~20Hz MFD refresh.
    this.updateTimer = 0;

    this.drawLeftPFD(sim);
    this.drawCenterRadar(sim);
    this.drawRightEngine(sim);

    const gColor = sim.physics.gearDown ? '#2dff8a' : '#263440';
    for (const led of this.gearLeds) led.color.set(gColor);

    const hasCrit = sim.warnings.stall || sim.warnings.missileInbound || sim.systems.hullPct < 45;
    const hasCaution = sim.warnings.redCeiling || sim.systems.overG || sim.systems.bingoFuel;
    this.cautionLedMat.color.set(hasCrit ? '#ff3b4d' : hasCaution ? '#ff9d3b' : '#24303a');
  }
}
