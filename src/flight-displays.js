import { getFjordCenterX, getFjordHalfWidth } from './terrain-generator.js';
import { RECOVERY_SITES } from './missions-data.js';
import { RELAYS } from './coastal-radar.js';

const mint='#66ffdf',amber='#ffc563',red='#ff5361',ice='#bde5f7',white='#f4fffd',navy='#03131c';
const rad=Math.PI/180;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const health=v=>v<40?red:v<70?amber:mint;
const two=v=>String(v).padStart(2,'0');
function line(c,x1,y1,x2,y2,color,width=1){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
}
function text(c,t,x,y,size=12,color=ice,align='left',max=260){
  c.fillStyle=color;c.font='bold '+size+'px Consolas,monospace';c.textAlign=align;
  c.fillText(t,x,y,max);
}
function circle(c,x,y,r,color,width=1,start=0,end=Math.PI*2){
  c.beginPath();c.arc(x,y,r,start,end);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function bar(c,x,y,w,h,f,color,cells=16){
  const dx=w/cells;
  for(let j=0;j<cells;j++){
    c.fillStyle=j<Math.round(f*cells)?color:'#284254';
    c.fillRect(x+j*dx,y,dx-1.5,h);
  }
}
function housing(c,w,h,side){
  c.save();
  if(side<0){c.translate(w,0);c.scale(-1,1)}
  c.beginPath();c.moveTo(0,8);c.lineTo(8,0);c.lineTo(w-32,0);
  c.lineTo(w,30);c.lineTo(w,h);c.lineTo(0,h);c.closePath();
  const metal=c.createLinearGradient(0,0,0,h);
  metal.addColorStop(0,'#26404ddc');metal.addColorStop(.12,'#0a1926f5');
  metal.addColorStop(1,'#020811f2');
  c.fillStyle=metal;c.fill();c.strokeStyle='#668593';c.lineWidth=1;c.stroke();
  line(c,12,3,w-36,3,'#99eced',1.7);
  for(const [x,y] of [[8,12],[8,h-9],[w-9,h-9],[w-9,33]]){
    circle(c,x,y,2.4,'#809bad',1.4);
    line(c,x-1,y+1,x+1,y-1,'#2f4554',1.3);
  }
  c.restore();
}

function horizon(c,p) {
  c.save();c.translate(70,70);
  circle(c,0,0,54,'#182936',7);
  circle(c,0,0,50,'#91bdd2',1.2);
  c.save();c.beginPath();c.arc(0,0,47,0,Math.PI*2);c.clip();
  c.rotate(rad*p.rollDeg);
  const y=clamp(p.pitchDeg,-35,35)*1.34;
  const tint=c.createLinearGradient(0,y-58,0,y+55);
  tint.addColorStop(0,'#104683');tint.addColorStop(.495,'#3895c0');
  tint.addColorStop(.505,'#ad6d34');tint.addColorStop(1,'#452523');
  c.fillStyle=tint;c.fillRect(-51,-51,102,102);
  line(c,-50,y,50,y,white,2);
  for(let n=-4;n<=4;n++)if(n){
    const v=y+n*12;
    line(c,n%2?-10:-16,v,n%2?10:16,v,'#ffeede',1.4);
  }
  c.restore();
  for(let i=-60;i<=60;i+=10) {
    const a=rad*i,l=i%30===0?43:47;
    line(c,Math.sin(a)*l,-Math.cos(a)*l,Math.sin(a)*52,-Math.cos(a)*52,i===0?amber:white,i%30===0?3:1);
  }
  for(const s of [-1,1]){
    line(c,s*10,0,s*34,0,navy,5);line(c,s*10,0,s*34,0,amber,3);
    line(c,s*10,0,s*10,6,amber,2.5);
  }
  circle(c,0,0,2.2,amber,2);
  text(c,Math.abs(Math.round(p.rollDeg))+'°',0,35,12,white,'center');
  c.restore();
}

function energy(c,sim){
  const p=sim.physics,s=sim.systems;
  const phase=sim.mission.getCurrentPhase();
  const fuel=s.getFuelDecision(p,phase?.requiredSite||phase?.preferredSite);
  const throttle=p.afterburner?amber:mint;
  const fuelColor=s.bingoFuel||fuel.reservePct<5?red:fuel.leaking?amber:mint;
  const isLanding=p.gearDown&&phase?.type==='RUNWAY_RECOVERY';
  const peak=sim.spec.cornerSpeedKts;
  const turn=p.computeTurnEfficiency(p.iasKts);
  const ideal=Math.abs(p.iasKts-peak)<=30;
  const turning=p.stalling?red:ideal?mint:amber;
  const x=138;
  text(c,isLanding?'APPROACH':p.stalling?'STALL':'TURN',x,25,13);
  text(c,isLanding?'150 KT':Math.round(turn*100)+'%',294,26,19,isLanding?mint:turning,'right');
  const band=isLanding?[110,140,160,200]:[180,peak-30,peak+30,500];
  const px=v=>x+155*clamp((v-band[0])/(band[3]-band[0]),0,1);
  line(c,x,37,294,37,'#447181',5);
  line(c,px(band[1]),37,px(band[2]),37,mint,6);
  line(c,px(isLanding?150:peak),33,px(isLanding?150:peak),41,white,1.5);
  const pos=px(p.iasKts);
  c.fillStyle=amber;c.beginPath();c.moveTo(pos,35);c.lineTo(pos-5,45);c.lineTo(pos+5,45);c.fill();
  text(c,isLanding?'SINK '+p.sinkRateMs.toFixed(1)+' M/S':'BEST '+peak+' KT',x,59,12,white);
  text(c,p.gLoad.toFixed(1)+' G',294,59,12,s.overG?red:amber,'right');
  line(c,x,66,294,66,'#35515c');
  text(c,p.afterburner?'AB':'THR',x,83,12,throttle);
  bar(c,x+33,74,85,9,p.throttle,throttle,12);
  text(c,Math.round(p.throttle*100)+'%',294,83,12,throttle,'right');
  text(c,'FUEL',x,102,12,fuelColor);
  bar(c,x+33,93,85,9,s.fuelPct/100,fuelColor,12);
  text(c,Math.round(s.fuelPct)+'%',294,102,12,fuelColor,'right');
  text(c,fuel.divertLabel || (fuel.leaking?'LEAK  ':fuel.siteLabel+'  ')+'RSV '+(fuel.reservePct>=0?'+':'')+fuel.reservePct+'%',x,122,13,fuelColor);
}

// Prioritise closing threats. Use closing speed along the line of sight
// instead of missile speed, so a beam pass has no spurious impact countdown.
export function incomingTrack(p,missiles) {
  let first=null;
  const v=p.groundVelocity || p.velocity;
  for(const m of missiles){
    if(!m.targetPlayer||m.decoyed||m.life<=0)continue;
    const q=m.mesh.position;
    const dx=q.x-p.position.x,dy=q.y-p.position.y,dz=q.z-p.position.z;
    const range=Math.max(.01,Math.hypot(dx,dy,dz));
    const closing=((v.x-m.velocity.x)*dx+(v.y-m.velocity.y)*dy+(v.z-m.velocity.z)*dz)/range;
    const eta=closing>1 ? range/closing : Infinity;
    if(first&&(first.eta<eta || (first.eta===eta&&first.range<=range)))continue;
    const bearing=Math.atan2(dx,-dz)-p.headingDeg*rad;
    const clock=(Math.round(bearing*6/Math.PI)+24)%12 || 12;
    first={range,eta,bearing,clock};
  }
  return first;
}

// The same heading-up plot is used in chase and cockpit. Edge-pinned symbols
// indicate bearing only. In-range hostiles carry an actual course vector.
export function plotScope(c,sim,cx,cy,radius) {
  const p=sim.physics,m=sim.mission;
  const a=p.headingDeg*rad,cs=Math.cos(a),sn=Math.sin(a);
  const distance=m.selectedTarget?.alive ? m.getTargetPos(m.selectedTarget).distanceToSquared(p.position) : Infinity;
  const range=distance<200**2?300:distance<900**2?1200:4500;
  const scale=radius/range;
  const map=(x,z)=>[(x-p.position.x)*cs*scale+(z-p.position.z)*sn*scale,
    (z-p.position.z)*cs*scale-(x-p.position.x)*sn*scale];
  c.save();c.translate(cx,cy);c.scale(radius/53,radius/53);
  c.beginPath();c.arc(0,0,53,0,Math.PI*2);c.clip();
  c.fillStyle='#031e21';c.fillRect(-53,-53,106,106);
  if(sim.currentSortie?.navOut){
    text(c,'RADAR',0,-5,14,amber,'center');
    text(c,'INOP',0,13,14,amber,'center');
    c.restore();
    return 0;
  }
  c.save();c.scale(53/radius,53/radius);
  for(const s of [-1,1]){
    c.beginPath();
    let start=true;
    for(let z=Math.max(-9700,p.position.z-range*1.5);z<Math.min(650,p.position.z+range*1.5);z+=range/42){
      const x=getFjordCenterX(z)+getFjordHalfWidth(z)*s;
      const [u,v]=map(x,z);
      if(start)c.moveTo(u,v);else c.lineTo(u,v);
      start=false;
    }
    c.lineWidth=1.3*radius/53;c.strokeStyle='#226462';c.stroke();
  }
  c.restore();
  for(const r of [17,34,52])circle(c,0,0,r,r===52?'#73dcd3':'#2a635b',r===52?2:.85);
  for(let i=0;i<12;i++){
    const d=i*Math.PI/6;
    line(c,Math.sin(d)*46,Math.cos(d)*46,Math.sin(d)*52,Math.cos(d)*52,'#72d2c5',1.2);
  }
  const t=sim.atmosphere.time*2.1;
  c.fillStyle='#67ffc21c';c.beginPath();c.moveTo(0,0);c.arc(0,0,52,t-.65,t);c.fill();
  line(c,0,0,52*Math.cos(t),52*Math.sin(t),'#77e4ce',1);
  const mark=(q,kind,color,clampEdge=true,velocity=null)=>{
    const [dx,dz]=map(q.x,q.z);
    const d=Math.hypot(dx,dz)*53/radius;
    if(!clampEdge&&d>50)return;
    const f=Math.min(1,47/Math.max(1,d))*53/radius;
    const x=dx*f,y=dz*f;
    c.fillStyle=color;
    if(kind==='pilot'){
      c.beginPath();c.moveTo(x,y-5);c.lineTo(x+3.8,y+4);c.lineTo(x,y+2);c.lineTo(x-3.8,y+4);c.fill();
    }else if(kind==='bandit'){
      c.save();c.translate(x,y);c.rotate(Math.PI*.25);c.fillRect(-3.3,-3.3,6.6,6.6);c.restore();
      if(velocity){
        const vx=velocity.x*cs+velocity.z*sn,vz=velocity.z*cs-velocity.x*sn;
        const v=Math.max(1,Math.hypot(vx,vz));line(c,x,y,x+9*vx/v,y+9*vz/v,color,1.7);
      }
    }else if(kind==='gate')circle(c,x,y,3,color,1.55);
    else c.fillRect(x-2.5,y-2.5,5,5);
  };
  for(const q of Object.values(RECOVERY_SITES))mark(q,'deck','#72b4ff',false);
  if(m.radarCeilingFt)for(const q of RELAYS)mark(q,'site',q===m.activeRelay?amber:'#b17839',false);
  for(const q of m.rings)if(!q.passed&&q.mesh.visible)mark(q.mesh.position,'gate',mint,false);
  for(const q of m.reconZones)if(!q.done)mark(q,'gate',amber);
  for(const e of m.enemies)if(e.alive){
    const q=e.mesh.root.position;
    mark(q,'bandit',red,true,e.velocity);
    const dv=q.y-p.position.y;
    if(Math.abs(dv)>65 && q.distanceToSquared(p.position)<range*range*.7){
      const [dx,dz]=map(q.x,q.z);
      text(c,dv>0?'+':'−',dx*53/radius+6,dz*53/radius-3,9,amber);
    }
  }
  for(const q of m.strikeTargets)if(q.alive)mark(q.mesh.position,'bandit',red);
  for(const q of m.escortAssets)if(q.alive)mark(q.mesh.position,'pilot',cyanBlue);
  if(m.wingman?.active)mark(m.wingman.root.position,'pilot',cyanBlue);
  if(m.rendezvous)mark(m.rendezvous.plane.position,'pilot',mint);
  if(m.rescue)for(const q of m.rescue.rafts)if(q.mesh.visible)mark(q.mesh.position,'gate',amber);
  for(const q of m.missiles)if(q.targetPlayer&&!q.decoyed)mark(q.mesh.position,'gate',red);
  mark(p.position,'pilot',white);c.restore();
  return range/1000;
}
const cyanBlue='#70d6ff';

function armament(c,sim) {
  const m=sim.mission,s=sim.systems;
  const range=plotScope(c,sim,241,70,54);
  const survey=sim.currentSortie.reconOnly;
  const safe=survey||m.rescue||m.rendezvous||m.getCurrentPhase()?.timeTrial;
  if(safe) {
    const title=survey?'PHOTO '+m.reconZones.filter(q=>q.done).length+'/'+m.reconZones.length:m.rescue?'SAR  /  '+m.rescue.saved+' OF '+m.rescue.rafts.length:m.rendezvous?'HOSE  /  TIDE-6':'GATE  '+(m.nextRingIndex+1)+' / '+m.rings.length;
    const state=survey?(m.getCurrentPhase()?.type==='RECON_HOLD'?'SURVEY':'RECOVER'):m.rescue?(m.rescue.flight?'IN FLIGHT':m.rescue.ready?'DROP NOW':'PACK READY'):
      m.rendezvous?'FUEL +'+Math.floor(m.rendezvous.credit)+'%':'−'+m.trialCredit+' S';
    text(c,title,23,30,16,white);
    text(c,state,23,48,12,mint);
    text(c,range?range+' KM':'VFR',166,48,11,mint,'right');
    line(c,22,56,167,56,'#35515c');
    text(c,'MASTER SAFE',23,75,13,ice);
  } else {
  const color=m.seekerLocked?red:s.ammoMissile?amber:ice;
  text(c,two(s.ammoMissile),166,29,23,color,'right');
  for(let i=0;i<sim.spec.ammoMissile;i++){
    const x=26+13*i;
    c.fillStyle=i<s.ammoMissile?color:'#294453';c.beginPath();
    c.moveTo(x,12);c.lineTo(x+2,16);c.lineTo(x+2,26);c.lineTo(x+4,30);
    c.lineTo(x-4,30);c.lineTo(x-2,26);c.lineTo(x-2,16);c.fill();
  }
  // Label sits in the line below the rack to keep eight stations readable.
  text(c,!s.ammoMissile?'IR  /  DRY':m.seekerLocked?'IR  /  LOCK':'IR  /  READY',23,48,12,color);
  text(c,range?range+' KM':'VFR',166,48,11,mint,'right');
  line(c,22,56,167,56,'#35515c');
  text(c,'GUN',23,75,13);text(c,s.ammoGun,78,75,14,white,'right');
  text(c,'FLR',100,75,13);text(c,two(s.ammoFlare),166,75,14,white,'right');
  }
  const part=s.subsystems;
  for(const [i,k] of ['engine','control','fuelSys','radar'].entries()) {
    const x=23+i*37;
    const value=part[k];
    text(c,['ENG','CTL','TNK','RDR'][i],x,95,12,health(value));
    bar(c,x,100,32,3,value/100,health(value),4);
  }
  text(c,'HULL',23,123,13,ice);
  bar(c,62,114,66,9,s.hullPct/100,health(s.hullPct),10);
  text(c,Math.round(s.hullPct)+'%',166,123,13,health(s.hullPct),'right');
}

// The silhouette appears after a hit, with one leader per simulated system.
// Keep the gear lamps, return reserve and threat scope visible at all times.
function damageMap(c,s) {
  const {engine,control,fuelSys,radar}=s.subsystems;
  if(Math.min(engine,control,fuelSys,radar,s.hullPct)>=90)return;
  c.save();c.translate(0,-88);
  c.fillStyle='#011321e0';c.strokeStyle='#507081';c.lineWidth=1;
  c.beginPath();c.moveTo(-142,39);c.lineTo(-142,-22);c.lineTo(-128,-36);
  c.lineTo(128,-36);c.lineTo(142,-22);c.lineTo(142,39);c.closePath();c.fill();c.stroke();
  const zone=(points,v)=>{
    const color=health(v);
    c.fillStyle=color+(v<70?'dc':'57');c.strokeStyle=color;c.lineWidth=.85;
    c.beginPath();
    for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();c.fill();c.stroke();
  };
  zone([-5,-12,-2,-27,0,-31,2,-27,5,-12],radar);
  zone([-5,-11,5,-11,7,12,-7,12],fuelSys);
  for(const d of [-1,1]) {
    c.save();c.scale(d,1);
    zone([6,-9,28,9,28,14,8,12],control);
    zone([8,16,17,21,17,26,8,23],control);
    zone([1,14,6,14,6,26,1,26],d===1&&s.engineIsolated?0:engine);
    c.restore();
  }
  const item=(side,y,x1,y1,label,v,cut=false)=>{
    const color=cut?amber:health(v);
    line(c,x1*side,y1,40*side,y-4,color);
    line(c,40*side,y-4,50*side,y-4,color,1.6);
    text(c,label,side*57,y,12,ice,side===1?'left':'right');
    text(c,cut?'OFF':Math.round(v)+'%',side*131,y,13,color,side===1?'right':'left');
  };
  item(-1,-11,2,-20,'RDR',radar);
  item(-1,19,22,11,'CTL',control);
  item(1,-11,2,1,'TNK',fuelSys);
  item(1,19,6,20,s.engineIsolated?'ENG R':'ENG',engine,s.engineIsolated);
  c.restore();
}

export function flightDeck(c,w,h,sim){
  const factor=Math.min(1.6,w/1120,h/706), width=w/factor;
  c.save();c.translate(0,h);c.scale(factor,factor);
  c.shadowBlur=0;
  c.save();c.translate(18,-150);housing(c,313,136,1);horizon(c,sim.physics);energy(c,sim);c.restore();
  c.save();c.translate(width-331,-150);housing(c,313,136,-1);armament(c,sim);c.restore();
  c.translate(width/2,-13);
  damageMap(c,sim.systems);
  const p=sim.physics,m=sim.mission;
  const label=p.gearDown?'GEAR DN':'GEAR UP';
  c.fillStyle='#04121ede';c.beginPath();c.moveTo(-181,0);c.lineTo(-181,-31);
  c.lineTo(-168,-44);c.lineTo(168,-44);c.lineTo(181,-31);c.lineTo(181,0);c.fill();
  line(c,-167,-43,167,-43,'#618896',1.1);
  for(let i=0;i<3;i++) {
    const x=-164+i*11;
    circle(c,x,-21,3.3,p.gearDown?mint:'#527183',p.gearDown?4:1.5);
  }
  text(c,label,-130,-16,13,p.gearDown?mint:ice);
  for(const [x,l,on] of [[-56,'FLAP',p.flapsDown],[-7,'HOOK',p.hookDown],[42,'BRK',p.airbrake],[85,'AB',p.afterburner]]){
    c.fillStyle=on?(l==='AB'?amber:mint):'#203541';
    c.fillRect(x,-31,37,21);text(c,l,x+18,-16,12,on?navy:'#7897a6','center');
  }
  text(c,'K '+m.kills,152,-16,14,amber,'center');
  c.restore();
}

// Exit geometry uses the leg beyond the active gate. This lets pilots set
// the bank before crossing instead of discovering the next turn afterwards.
export function drawGateRun(c,sim,w,h,layout){
  const m=sim.mission,p=sim.physics,i=m.nextRingIndex;
  const gate=m.rings[i],next=m.rings[i+1];
  if(!gate||sim.state!=='FLYING'||layout.isShort||layout.touchActive||
     m.getCurrentPhase()?.type!=='CORRIDOR_RINGS'||m.wingman?.active||
     sim.systems.canIsolate||sim.systems.engineIsolated||w<900)return;
  const peak=sim.spec.cornerSpeedKts,delta=p.iasKts-peak;
  const inBand=Math.abs(delta)<=30;
  const dir=next?Math.atan2(next.x-gate.x,gate.z-next.z)/rad:0;
  const arc=(dir-p.headingDeg+540)%360-180;
  const turn=sim.currentSortie.navOut?'VISUAL ONLY':!next?'EXIT':Math.abs(arc)<5?'STRAIGHT':(arc<0?'LEFT ':'RIGHT ')+Math.round(Math.abs(arc))+'°';
  const scale=Math.min(1,(w*.5-198)/269,(h*.24-42)/112);
  const clean=!m.radarCeilingFt||m.radarMasked||p.altitudeFt<=m.radarCeilingFt;
  const cue=!clean?'DESCEND':inBand?'HOLD SPEED':delta>0?'EASE OFF':'POWER UP';
  c.save();c.translate(15,43);c.scale(scale,scale);c.shadowBlur=0;
  c.fillStyle='#041525e8';
  c.beginPath();c.moveTo(0,0);c.lineTo(256,0);c.lineTo(269,13);c.lineTo(269,110);c.lineTo(0,110);c.closePath();c.fill();
  line(c,0,1,66,1,mint,3);
  text(c,'GATE '+two(i+1)+' / '+two(m.rings.length),12,24,17,white);
  text(c,'CLEAN ×'+m.cleanChain,255,24,16,m.cleanChain?mint:ice,'right');
  for(let j=0;j<m.rings.length;j++){
    const dx=244/m.rings.length;
    line(c,12+dx*j,35,12+dx*(j+1)-3,35,j>i?'#344c60':j===i?amber:m.rings[j].clean?mint:'#9eb4c8',4);
  }
  text(c,peak-30+'–'+(peak+30)+' KT',12,55,14,inBand?mint:ice);
  text(c,cue,255,55,14,inBand&&clean?mint:amber,'right');
  line(c,12,65,255,65,'#355164',4);
  line(c,104,65,163,65,mint,5);
  const x=133+clamp(delta,-120,120);
  line(c,x,59,x,72,white,3);
  text(c,sim.currentSortie.navOut?'NAV OFF':'AFTER GATE',12,85,12,ice);
  text(c,turn,255,85,16,amber,'right');
  const message=m.lastGate&&sim.elapsedSec-m.lastGate.at<2.1?m.lastGate.note:
    (m.bestChain>=2?'BEST ×'+m.bestChain+' / +'+Math.min(5,m.bestChain-1)+' PTS':'CENTRE + SPEED = CLEAN');
  text(c,message,12,103,12,white);
  text(c,m.radarCeilingFt?m.radarCeilingFt+' FT':'',255,103,12,m.radarMasked?mint:amber,'right');
  c.restore();
}
