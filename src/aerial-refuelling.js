import * as T from '../vendor/three.module.min.js';
import { KTS_TO_MS } from './missions-data.js';
import { orbitAt, tankerMesh } from './tanker.js';

export class TankerJoin {
  constructor(group,route) {
    this.plane=tankerMesh(true);
    this.route=route;
    this.hose=new T.Vector3();
    this.station=new T.Vector3();
    this.path=0;this.credit=0;this.hold=0;this.connected=false;
    this.band='JOIN';this.cmd='CLOSE TO 110 M';
    group.add(this.plane);
    this.fly(0);
  }

  fly(dt){
    this.path+=this.route.speedKts*KTS_TO_MS*dt;
    const {x,z,h}=orbitAt(this.path);
    this.plane.position.set(x+this.route.x,this.route.y,z+this.route.z+995);
    this.plane.rotation.y=-h;
    this.hose.set(0,-8,35).applyQuaternion(this.plane.quaternion).add(this.plane.position);
    this.station.set(0,-8,44).applyQuaternion(this.plane.quaternion).add(this.plane.position);
    this.s=Math.sin(h);this.c=Math.cos(h);
  }

  update(dt,sim) {
    this.fly(dt);
    const p=sim.physics;
    const dx=p.position.x-this.station.x,dz=p.position.z-this.station.z;
    this.behind=dz*this.c-dx*this.s;
    this.side=dx*this.c+dz*this.s;
    this.high=p.position.y-this.station.y;
    this.speedError=p.iasKts-this.route.speedKts;
    const easy=sim.controls.settings.flightMode==='EASY';
    const along=easy?26:12, lateral=easy?17:6, vertical=easy?10:4;
    const speed=easy?18:9;
    const headingOK=(p.groundVelocity.x*this.s-p.groundVelocity.z*this.c)>p.speedMs*(easy?.95:.985);
    const inBox=Math.abs(this.behind)<along&&Math.abs(this.side)<lateral&&Math.abs(this.high)<vertical;
    const matched=inBox&&Math.abs(this.speedError)<=speed&&headingOK;
    this.hold=matched?this.hold+dt:0;
    if(!matched && this.connected){
      sim.mission.contactBreaks++;
      sim.pushRadio('TIDE-6','Breakaway. Fall astern and match 225 KT to reconnect.');
    }
    this.connected=matched&&this.hold>.38;
    if(this.connected) {
      const flow=Math.min(32-this.credit,8*dt);
      this.credit+=flow;
      sim.systems.fuelPct=Math.min(100,sim.systems.fuelPct+flow);
      if(this.credit>=32) {
        sim.audio.playRingPass();
        sim.pushRadio('TIDE-6','Transfer complete. 32% aboard. Clear to descend for recovery.');
        this.plane.visible=false;
        return true;
      }
    }
    this.cmd=this.connected?'PUMPING · HOLD FORMATION':
      this.behind < -along?'AHEAD · EASE THROTTLE':
      Math.abs(this.side)>lateral?(this.side>0?'MOVE LEFT':'MOVE RIGHT'):
      Math.abs(this.high)>vertical?(this.high>0?'DESCEND':'CLIMB'):
      this.behind>110?'CLOSE AT 290 KT':
      this.behind>along&&this.speedError<5?'CLOSE AT 250 KT':
      this.speedError>speed?'BRAKE TO 225 KT':
      this.speedError< -speed?'SPEED UP · 225 KT':!headingOK?'MATCH HEADING':'HOLD · 225 KT';
    return false;
  }
}
