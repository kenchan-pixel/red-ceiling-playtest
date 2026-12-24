import * as T from '../vendor/three.module.min.js';
import { createEnemyAircraftMesh } from './aircraft-mesh.js';
import { getTerrainHeight } from './terrain-generator.js';

const forward=new T.Vector3(0,0,-1);
const baseOrder='REJOIN';
export const SUPPORT_ORDERS=['COVER','ATTACK','JAM','REJOIN'];

// Kite flies a separate formation slot. The same two stores pay for either
// an offensive shot or an eight-second disruption of ground launchers.
export class SupportFlight {
  constructor(mission){
    this.root=createEnemyAircraftMesh('KITE-2','ALLY').root;
    this.root.name='KITE-2';
    this.root.visible=false;
    mission.group.add(this.root);
    this.order=baseOrder;
    this.stores=2;
    this.coverPacks=2;
    this.remaining=0;
    this.cooldown=0;
    this.active=false;
    this.desired=new T.Vector3();
    this.ahead=new T.Vector3();
    this.right=new T.Vector3();
    this.velocity=new T.Vector3();
    this.heading=new T.Quaternion();
    this.time=0;
  }

  get jamming(){return this.active&&this.order==='JAM'&&this.remaining>0}

  command(order,sim) {
    if(!this.active||!SUPPORT_ORDERS.includes(order))return false;
    const m=sim.mission;
    const call=text=>sim.pushRadio('KITE-2',text);
    if(order===baseOrder){
      this.order=order;this.remaining=0;
      call('Rejoining on your left.');return true;
    }
    if(this.cooldown>0){call('Stand by '+Math.ceil(this.cooldown)+' seconds.');return false}
    if(order==='COVER'){
      if(!this.coverPacks){call('No decoy packs left.');return false}
      this.remaining=12;
      call('Covering you for twelve seconds. Keep turning on the break.');
    }else{
      if(!this.stores){call('Winchester. Support stores empty.');return false}
      if(order==='JAM'){
        if(!m.radarCeilingFt&&!m.strikeTargets.some(t=>t.alive&&['SAM_BATTERY','NAVAL_FRIGATE'].includes(t.kind))){
          call('No ground emitters here. Use cover for air threats.');return false;
        }
        this.remaining=8;
        call('Ground launches suppressed for eight seconds. Inbound rounds still live.');
      }else{
        const target=m.selectedTarget;
        if(!target?.alive){call('Select a live target first.');return false}
        const point=m.getTargetPos(target),from=this.root.position;
        if(from.distanceToSquared(point)>2800**2){call('Target out of range. Bring us within 2.8 KM.');return false}
        if(!m.hasTerrainLineOfSight(from,point)){call('Ridge blocking my shot. Try another angle.');return false}
        const mesh=m.buildMissileMesh(true),dir=point.clone().sub(from).normalize();
        mesh.position.copy(from).addScaledVector(dir,6);mesh.position.y-=.9;
        mesh.quaternion.setFromUnitVectors(forward,dir);m.group.add(mesh);
        const trail=m.createMissileTrail('#9cdfff',1.15);
        trail.pushPoint(mesh.position);
        m.missiles.push({mesh,trail,velocity:dir.multiplyScalar(450),speed:450,turnRate:3.5,
          life:7.8,fromPlayer:true,fromWing:true,target,decoyed:false,smokeTimer:0});
        this.remaining=4;
        sim.audio?.playMissileLaunch();
        call('Fox on '+target.callsign+'. Follow it in.');
      }
      this.stores--;
    }
    this.order=order;
    this.cooldown=this.remaining+3;
    return true;
  }

  cover(sim){
    const m=sim.mission;
    const incoming=m.missiles.find(missile=>!missile.fromPlayer&&missile.targetPlayer&&!missile.decoyed&&
      missile.mesh.position.distanceToSquared(this.root.position)<900**2);
    if(!incoming)return;
    const decoys={ammoFlare:this.coverPacks};
    m.spawnFlareBurst({position:this.root.position,velocity:this.velocity,
      getRightVector:v=>v.copy(this.right),getForwardVector:v=>v.copy(this.ahead)},decoys,sim.audio);
    this.coverPacks=decoys.ammoFlare;
    this.remaining=0;
    this.order=baseOrder;
    sim.pushRadio('KITE-2','Flares out. Break right, away from the decoys!');
  }

  update(dt,sim) {
    const p=sim.physics,m=sim.mission;
    // Kite stays for as long as there is still an optional fight to cover.
    const show=(m.getCurrentPhase()?.type!=='RUNWAY_RECOVERY' || m.getOptionalAce?.()) && sim.state==='FLYING' &&
      !(p.gearDown&&p.radarAltFt<150);
    this.cooldown=Math.max(0,this.cooldown-dt);
    this.remaining=Math.max(0,this.remaining-dt);
    if(!this.remaining)this.order=baseOrder;
    if(!show){
      this.active=false;this.root.visible=false;this.order=baseOrder;this.remaining=0;
      return;
    }
    const a=p.headingDeg*Math.PI/180;
    this.time+=dt;
    this.ahead.set(Math.sin(a),0,-Math.cos(a));
    this.right.set(Math.cos(a),0,Math.sin(a));
    const offset=this.order==='COVER'?-50:this.order==='ATTACK'?128:65;
    const q=this.desired.copy(p.position).addScaledVector(this.ahead,offset)
      .addScaledVector(this.right,this.order==='COVER'?-94:-62);
    q.y+=12+2*Math.sin(this.time*1.6);
    for(const d of [0,250,550])q.y=Math.max(q.y,getTerrainHeight(q.x+this.ahead.x*d,q.z+this.ahead.z*d)+65);
    const pos=this.root.position;
    if(!this.active){
      pos.copy(q);this.root.quaternion.copy(p.quaternion);
      this.active=true;this.root.visible=true;
    }
    this.velocity.copy(q).sub(pos).multiplyScalar(2.85).add(p.groundVelocity).clampLength(0,365);
    pos.addScaledVector(this.velocity,dt);
    pos.y=Math.max(pos.y,getTerrainHeight(pos.x,pos.z)+35);
    if(this.velocity.lengthSq()>.5){
      this.heading.setFromUnitVectors(forward,this.desired.copy(this.velocity).normalize());
      this.heading.multiply(new T.Quaternion().setFromAxisAngle(forward,-p.rollDeg*.013));
      this.root.quaternion.slerp(this.heading,1-Math.exp(-dt*4));
    }
    if(this.order==='COVER')this.cover(sim);
  }
}
