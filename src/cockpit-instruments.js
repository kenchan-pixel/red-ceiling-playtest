// 3D physical illuminated cockpit with glare shield, HUD glass combiner, and 3 live CanvasTexture MFDs.

import * as THREE from '../vendor/three.module.min.js';
import { plotScope } from './flight-displays.js';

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

const polar=(a,r)=>[Math.sin(a)*r,-Math.cos(a)*r];
function line(ctx,x,y,u,v,color,w=2) {
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke();
}

// Electromechanical reserve instrument with a calibrated 270-degree sweep.
function standbyGauge({ctx,tex},value,label,unit,lo,hi,caution,danger,readout,caption,hot) {
  ctx.fillStyle='#13212a';ctx.fillRect(0,0,256,256);
  ctx.save();ctx.translate(128,108);
  const theta=v=>-2.34+4.68*THREE.MathUtils.clamp((v-lo)/(hi-lo),0,1);
  const rim=ctx.createLinearGradient(0,-105,0,105);
  rim.addColorStop(0,'#76878a');rim.addColorStop(.32,'#29363e');
  rim.addColorStop(.64,'#0f171a');rim.addColorStop(1,'#455661');
  ctx.fillStyle=rim;ctx.beginPath();ctx.arc(0,0,105,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#06121b';ctx.beginPath();ctx.arc(0,0,96,0,Math.PI*2);ctx.fill();
  ctx.textAlign='center';
  for(let i=0;i<=40;i++){
    const v=lo+(hi-lo)*i/40,a=theta(v),major=!(i%5);
    const color=v>=danger?'#ff5347':v>=caution?'#ffbe4a':'#c3e0d9';
    line(ctx,...polar(a,major?73:83),...polar(a,91),color,major?3.8:2.2);
    if(major){
      ctx.font='bold 16px Consolas,monospace';ctx.fillStyle=color;
      const [x,y]=polar(a,62);ctx.fillText(String(Math.round(v)),x,y+5,36);
    }
  }
  ctx.fillStyle='#8db4c7';ctx.font='bold 15px Consolas,monospace';
  ctx.fillText(label,0,-29);
  ctx.fillStyle='#c9e4eb';ctx.fillText(unit,0,34);
  ctx.fillStyle='#012531';ctx.fillRect(-38,45,76,28);
  ctx.font='bold 25px Consolas,monospace';ctx.fillStyle=hot?'#ffad55':'#61ffd1';
  ctx.fillText(readout,0,67,70);
  const a=theta(value);line(ctx,...polar(a,-18),...polar(a,82),'#ffbd58',5);
  ctx.fillStyle='#9eb6ba';ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#20272b';ctx.beginPath();ctx.arc(0,0,6,0,Math.PI*2);ctx.fill();
  ctx.restore();
  ctx.fillStyle=hot?'#ffb952':'#82e5c5';ctx.font='bold 22px Consolas,monospace';ctx.textAlign='center';
  ctx.fillText(caption,128,244,230);tex.needsUpdate=true;
}

export class CockpitInstruments {
  constructor(parentNode) {
    this.root = new THREE.Group();
    this.root.visible = false;
    parentNode.add(this.root);

    this.leftMfd = createMfdCanvas();
    this.centerMfd = createMfdCanvas();
    this.rightMfd = createMfdCanvas();
    this.gauges = [createMfdCanvas(),createMfdCanvas()];
    this.updateTimer = 0;

    this.buildCockpitStructure();
  }

  buildCockpitStructure() {
    const dashMat = new THREE.MeshStandardMaterial({ color: '#20303d', emissive: '#0e141c', roughness: 0.86, metalness: 0.18 });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#3c4c5c', emissive:'#17232d', roughness: 0.50, metalness: 0.56 });
    const boltMat = new THREE.MeshStandardMaterial({ color: '#8ca0b3', roughness: 0.32, metalness: 0.82 });
    const keyMat = new THREE.MeshStandardMaterial({ color: '#79868c', emissive:'#30444b', roughness: 0.65, metalness: 0.35 });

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

      const bow = new THREE.Group();
      bow.position.set(s*1.116,1.53,-2.745);
      bow.rotation.z=s*.19;bow.rotation.x=-.05;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(.056,1.35,.062),dashMat);
      const lip=new THREE.Mesh(new THREE.BoxGeometry(.009,1.35,.017),frameMat);
      lip.position.set(-s*.03,0,.02);
      bow.add(rail,lip);
      for(const y of [-.39,-.31,.26,.34]){
        const fastener=new THREE.Mesh(new THREE.CylinderGeometry(.009,.008,.014,6),boltMat);
        fastener.rotation.x=Math.PI/2;fastener.position.set(0,y,.033);
        bow.add(fastener);
      }
      this.root.add(bow);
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

    // Independent standby dials and ribbed side consoles, with lit panel lines.
    const seam=new THREE.MeshBasicMaterial({color:'#547579'});
    const caution=new THREE.MeshBasicMaterial({color:'#f8b345'});
    for(const s of [-1,1]){
      const wing=new THREE.Group();
      wing.position.set(.86*s,.899,-2.716);wing.rotation.y=-s*.195;
      const bed=new THREE.Mesh(new THREE.BoxGeometry(.315,.346,.044),frameMat);
      wing.add(bed);
      const dial=new THREE.Mesh(new THREE.PlaneGeometry(.282,.303),
        new THREE.MeshBasicMaterial({map:this.gauges[s<0?0:1].tex}));
      dial.position.z=.025;wing.add(dial);
      for(const x of [-.147,.147])for(const y of [-.161,.161]){
        const screw=new THREE.Mesh(boltGeo,boltMat);
        screw.position.set(x,y,.025);wing.add(screw);
      }
      const rib=new THREE.Mesh(new THREE.BoxGeometry(.006,.335,.006),seam);
      rib.position.set(-s*.16,0,.02);wing.add(rib);
      for(let i=0;i<7;i++){
        const rib=new THREE.Mesh(new THREE.BoxGeometry(.052,.018,.022),i===0?caution:keyMat);
        rib.position.set(s*.2,.126-.041*i,.025);wing.add(rib);
      }
      this.root.add(wing);
      const seamLine=new THREE.Mesh(new THREE.BoxGeometry(.72,.003,.009),seam);
      seamLine.position.set(s*.58,1.16,-2.656);this.root.add(seamLine);
      for(let i=0;i<5;i++){
        const hatch=new THREE.Mesh(new THREE.BoxGeometry(.022,.009,.04),caution);
        hatch.position.set(s*(.887+i*.032),1.155,-2.706);hatch.rotation.y=s*.29;
        this.root.add(hatch);
      }
    }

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

    const sky = ctx.createLinearGradient(0,-118+pitchOffset,0,pitchOffset);
    sky.addColorStop(0,'#073266');sky.addColorStop(1,'#308dc0');ctx.fillStyle = sky;
    ctx.fillRect(-240, -240 + pitchOffset, 480, 240);
    const earth = ctx.createLinearGradient(0,pitchOffset,0,115+pitchOffset);
    earth.addColorStop(0,'#a96e32');earth.addColorStop(1,'#452927');ctx.fillStyle = earth;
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
      ctx.fillStyle='#dbf0f6';ctx.font='bold 13px Consolas,monospace';
      ctx.fillText(String(Math.abs(deg)),32,y+4);
    }
    ctx.restore();

    for(let n=-60;n<=60;n+=10){
      const a=n*Math.PI/180;
      const [x1,y1]=polar(a,n%30?75:69),[x2,y2]=polar(a,83);
      line(ctx,128+x1,105+y1,128+x2,105+y2,'#e2edfa',n%30?1.5:3);
    }
    ctx.save();ctx.translate(128,105);ctx.rotate(p.rollDeg*Math.PI/180);
    ctx.beginPath();ctx.moveTo(-6,-63);ctx.lineTo(6,-63);ctx.lineTo(0,-73);
    ctx.fillStyle='#ffcf64';ctx.fill();ctx.restore();
    ctx.fillStyle='#032135e8';ctx.fillRect(13,74,44,62);ctx.fillRect(199,74,44,62);
    for(let n=0;n<10;n++){
      const y=79+6*n;
      line(ctx,17,y,17+(n%3===0?11:5),y,'#77d7ed',1.5);
      line(ctx,238,y,238-(n%3===0?11:5),y,'#77d7ed',1.5);
    }
    ctx.fillStyle='#cfeaf9';ctx.font='bold 16px Consolas,monospace';
    ctx.fillText(Math.round(p.iasKts),23,110,33);
    ctx.fillText(Math.round(p.altitudeFt),200,110,34);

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
    const {ctx,tex}=this.centerMfd;
    const m=sim.mission,s=sim.systems;
    ctx.fillStyle='#03161b';ctx.fillRect(0,0,256,256);
    const range=plotScope(ctx,sim,116,127,97);
    const threat=sim.warnings.missileInbound;
    ctx.font='bold 18px Consolas,monospace';
    ctx.fillStyle='#8cffe1';ctx.fillText(range?'TAC   '+range+' KM':'VISUAL NAV',12,23);
    ctx.fillStyle=threat?'#ff5464':m.seekerLocked?'#ffc76a':'#9ddefd';
    ctx.fillText(!range?'NO DATA':threat?'MSL WARN':m.seekerLocked?'IR LOCK':'RWR CLR',155,23,92);
    // Stores ladder reads the actual pylons and gun magazine.
    for(let i=0;i<sim.spec.ammoMissile;i++){
      ctx.fillStyle=s.ammoMissile>i?'#ffca66':'#27505b';
      ctx.fillRect(224,203-i*21,16,15);
    }
    ctx.font='bold 17px Consolas,monospace';
    ctx.fillStyle='#ffcf81';ctx.fillText('IR '+s.ammoMissile,11,244);
    ctx.fillStyle='#d4f5fb';ctx.fillText('GUN '+s.ammoGun,78,244);
    ctx.fillStyle='#72f6db';ctx.fillText('FLR '+s.ammoFlare,181,244,66);
    ctx.lineWidth=3;ctx.strokeStyle='#38d8a8';ctx.strokeRect(3,3,250,250);
    tex.needsUpdate=true;
  }

  drawRightEngine(sim) {
    const { ctx, tex } = this.rightMfd;
    const p = sim.physics;
    const s = sim.systems;
    ctx.fillStyle = '#07121a';
    ctx.fillRect(0, 0, 256, 256);

    const n1=Math.round(45+p.throttle*55+(p.afterburner?12:0));
    for(const i of [0,1]){
      const rpm=i&&s.engineIsolated?0:i?Math.round(n1*s.getPerformanceFactors().thrustScale):n1;
      const x=68+i*120;
      ctx.lineWidth=8;
      for(const [part,color] of [[1,'#193d4c'],[rpm/115,rpm>100?'#ffb43d':'#60ffe0']]){
        ctx.strokeStyle=color;ctx.beginPath();
        ctx.arc(x,64,43,2.56,2.56+4.31*part);ctx.stroke();
      }
      ctx.textAlign='center';ctx.font='bold 17px Consolas,monospace';
      ctx.fillStyle='#a5d4e6';ctx.fillText(i?'R N1':'L N1',x,56);
      ctx.fillStyle=rpm?'#f0fffb':'#ff6550';ctx.font='bold 25px Consolas,monospace';
      ctx.fillText(rpm?rpm+'%':'CUT',x,83);
    }
    ctx.textAlign='left';ctx.font='bold 19px Consolas,monospace';
    const rows=[['FUEL',s.fuelPct,s.bingoFuel||s.fuelLeakRate>.05?'#ff784d':'#5effc8'],
      ['HULL',s.hullPct,s.hullPct<45?'#ff4757':'#64bdff']];
    rows.forEach(([label,value,color],row)=>{
      const y=115+34*row;
      ctx.fillStyle=color;ctx.fillText(label+' '+Math.round(value)+'%',16,y);
      for(let i=0;i<26;i++){
        ctx.fillStyle=i<Math.round(value*.26)?color:'#193d4d';
        ctx.fillRect(16+8.7*i,y+5,7.4,9);
      }
    });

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
    const p=sim.physics,s=sim.systems;
    standbyGauge(this.gauges[0],p.iasKts,'IAS','KTS',0,800,520,680,Math.round(p.iasKts),
      'M '+p.mach.toFixed(2)+'   '+p.gLoad.toFixed(1)+' G',p.stalling||s.overG);
    standbyGauge(this.gauges[1],p.vsiFpm/1000,'VSI','FT/M ×1K',-8,8,6,8,(p.vsiFpm/1000).toFixed(1),
      'RALT '+Math.round(p.radarAltFt)+' FT',p.radarAltFt<100&&!p.gearDown);

    const gColor = sim.physics.gearDown ? '#2dff8a' : '#263440';
    for (const led of this.gearLeds) led.color.set(gColor);

    const hasCrit = sim.warnings.stall || sim.warnings.missileInbound || sim.systems.hullPct < 45;
    const hasCaution = sim.warnings.redCeiling || sim.systems.overG || sim.systems.bingoFuel;
    this.cautionLedMat.color.set(hasCrit ? '#ff3b4d' : hasCaution ? '#ff9d3b' : '#24303a');
  }
}
