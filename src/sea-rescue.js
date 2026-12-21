import * as T from '../vendor/three.module.min.js';
import { joinParts } from './airframe.js';
import { getTerrainHeight } from './terrain-generator.js';

const canopyDelay=1.1, sink=14, gravity=9.81;
const minRelease=34,maxRelease=174;

// One trajectory for both the sight and the physical pack. It carries
// air-relative forward speed into the opening parachute and drifts with wind.
export function packFlight(p) {
  const origin=p.position.clone(),v=p.velocity.clone(),wind=p.crosswindX||0;
  const deploymentHeight=origin.y+v.y*canopyDelay-.5*gravity*canopyDelay**2;
  const fall=(v.y+Math.sqrt(v.y*v.y+2*gravity*Math.max(0,origin.y)))/gravity;
  const duration=deploymentHeight>0?canopyDelay+deploymentHeight/sink:fall;
  const position=(seconds,out=new T.Vector3())=>{
    const t=Math.min(seconds,duration),open=Math.max(0,t-canopyDelay);
    const momentum=Math.min(t,canopyDelay)+1.43*(1-Math.exp(-open/1.43));
    const y=open>0?deploymentHeight-open*sink:origin.y+v.y*t-.5*gravity*t*t;
    return out.set(origin.x+v.x*momentum+wind*t,Math.max(0,y),origin.z+v.z*momentum);
  };
  return {duration,position,impact:position(duration)};
}

function rescueCraft(){
  const hull=new T.Group();
  const ring=new T.MeshStandardMaterial({color:0xff571c,emissive:0x521100});
  const fabric=new T.MeshStandardMaterial({color:0xffad30});
  const black=new T.MeshStandardMaterial({color:0x182b3c});
  const white=new T.MeshBasicMaterial({color:0xfff4cf});
  const add=(geo,m,y)=>{const part=new T.Mesh(geo,m);part.position.y=y;hull.add(part);return part};
  add(new T.TorusGeometry(4.6,.96,8,10),ring,.61).rotation.x=Math.PI/2;
  add(new T.CylinderGeometry(4.7,4.4,.43,10),black,.48);
  add(new T.SphereGeometry(3.88,10,5,0,Math.PI*2,0,Math.PI/2),fabric,.66).scale.y=.73;
  add(new T.CylinderGeometry(.12,.12,6,6),black,3.6).position.x=-4;
  add(new T.SphereGeometry(.54,8,8),white,6.7).position.x=-4;
  for(let n=0;n<8;n++){
    const a=n*Math.PI*.25;
    const belt=add(new T.BoxGeometry(.55,.15,1.92),white,1.55);
    belt.position.x=4.64*Math.sin(a);belt.position.z=4.64*Math.cos(a);belt.rotation.y=a;
  }
  return joinParts(hull);
}

function rescuePack(){
  const root=new T.Group(),sail=new T.Group();
  const orange=new T.MeshStandardMaterial({color:0xff5822,side:T.DoubleSide});
  const ivory=new T.MeshStandardMaterial({color:0xfff4cc,side:T.DoubleSide});
  root.add(new T.Mesh(new T.BoxGeometry(1.9,1.05,1.23),orange),sail);
  for(let n=0;n<12;n++){
    const a=n*Math.PI/6;
    const panel=new T.Mesh(new T.SphereGeometry(4.6,3,5,a,Math.PI/6,0,1.48),n%2?ivory:orange);
    panel.position.y=6.6;panel.scale.y=.61;sail.add(panel);
    const line=new T.Mesh(new T.CylinderGeometry(.022,.022,8.38,4),ivory);
    const end=new T.Vector3(-4.6*Math.cos(a),6.91,4.6*Math.sin(a));
    line.position.copy(end).multiplyScalar(.5);
    line.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.normalize());sail.add(line);
  }
  joinParts(sail);
  root.visible=false;
  return {root,sail};
}

export class RescueRun {
  constructor(group,phase) {
    this.rafts=phase.rafts.map(r=>{
      const mesh=rescueCraft();
      group.add(mesh);
      mesh.position.set(r.x,.27,r.z);
      return {...r,mesh};
    });
    this.pack=rescuePack();
    group.add(this.pack.root);
    this.saved=0;this.smoke=-1;this.t=0;this.flight=null;
    this.ready=false;this.canRelease=false;this.missed=0;
  }
  get raft(){return this.rafts[this.saved]}
  drift(a,t,out=new T.Vector3()){
    return out.set(a.x+10*Math.sin(t*.113),.38+.27*Math.cos(t*1.89),a.z+6*Math.sin(t*.18));
  }
  aim(sim) {
    const p=sim.physics,flight=packFlight(p);
    this.splash=flight.impact;
    this.target=this.drift(this.raft,this.t+flight.duration);
    this.radius=sim.controls.settings.flightMode==='EASY'?98:53;
    this.offset=Math.hypot(this.splash.x-this.target.x,this.splash.z-this.target.z);
    this.canRelease=p.position.y>=minRelease&&p.position.y<=maxRelease&&p.iasKts<=360;
    this.ready=this.canRelease&&this.offset<=this.radius;
    this.cmd=p.position.y<minRelease?'CLIMB ABOVE 115 FT':p.position.y>maxRelease?'DESCEND BELOW 570 FT':
      p.iasKts>360?'SLOW TO 360 KT':this.ready?'DROP NOW':'ALIGN SPLASH CIRCLE';
    return flight;
  }
  release(sim){
    if(this.flight||!this.raft)return false;
    const flight=this.aim(sim);
    if(!this.canRelease){
      sim.pushRadio('RESCUE',this.cmd);
      return false;
    }
    this.flight=flight;this.elapsed=0;this.releasedRadius=this.radius;
    this.ready=false;
    this.pack.root.visible=true;this.pack.sail.visible=false;
    this.pack.root.position.copy(sim.physics.position);
    sim.pushRadio('RESCUE','Pack away. Chute opens in one second.');
    sim.audio.playFlare?.();
    return true;
  }
  update(dt,sim) {
    this.t+=dt;
    for(let i=this.saved;i<this.rafts.length;i++){
      const a=this.rafts[i];
      this.drift(a,this.t,a.mesh.position);
      a.mesh.rotation.z=.09*Math.sin(this.t*1.17+i);
      a.mesh.rotation.x=.05*Math.sin(this.t*1.61);
    }
    const a=this.raft;
    this.smoke-=dt;
    if(this.smoke<=0){
      this.smoke=.12;
      const q=a.mesh.position.clone();q.y+=5.8;
      sim.mission.spawnSmokePuff(q,'#ff4a21',11,4.1,sim.mission.ashTex);
      const s=sim.mission.contrails.at(-1);
      if(s)s.rescueWind=sim.physics.crosswindX||1;
    }
    this.missed=Math.max(0,this.missed-dt);
    if(!this.flight){this.aim(sim);return false}
    this.elapsed+=dt;
    const {sail,root}=this.pack;
    const open=this.elapsed-canopyDelay;
    sail.visible=open>0;sail.scale.setScalar(Math.min(1,Math.max(.01,open*3.8)));
    this.flight.position(this.elapsed,root.position);
    root.rotation.z=open>0?.12*Math.sin(open*3):0;
    const land=getTerrainHeight(root.position.x,root.position.z);
    if(this.elapsed<this.flight.duration&&root.position.y>Math.max(0,land))return false;
    root.visible=false;this.flight=null;
    const offset=Math.hypot(root.position.x-a.mesh.position.x,root.position.z-a.mesh.position.z);
    if(land<=0 && offset<=this.releasedRadius){
      sim.audio.playRingPass();
      a.mesh.visible=false;
      this.saved++;
      const done=this.saved===this.rafts.length;
      if(!done){this.smoke=0;this.aim(sim)}
      sim.pushRadio(a.callsign,done?'Pack received. All crews supplied.':'Pack received. Follow the next smoke plume.');
      return done;
    }
    this.missed=2.8;sim.mission.dropMisses++;
    sim.pushRadio('RESCUE','Missed by '+Math.round(offset)+' m. Circle back for another pass.');
    return false;
  }
}
