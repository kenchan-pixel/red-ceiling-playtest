import * as T from '../vendor/three.module.min.js';

const mint='#69ffe2',white='#effbff',gold='#ffd070',blue='#79ccff';
function tag(c,x,y,str,color,short){
  const size=short?10:13;
  c.textAlign='center';c.font='bold '+size+'px Consolas,monospace';
  const width=c.measureText(str).width+14;
  c.fillStyle='#04131bea';c.fillRect(x-width/2,y-size-3,width,size+9);
  c.fillStyle=color;c.fillText(str,x,y);
}
function pip(c,q,r,color,bracket=false){
  c.lineWidth=bracket?3:2;c.beginPath();
  if(bracket){
    for(let i=0;i<4;i++)c.arc(q.x,q.y,r,i*Math.PI/2+.16,i*Math.PI/2+1.4);
  } else {
    c.arc(q.x,q.y,r,0,Math.PI*2);
    c.moveTo(q.x-r-7,q.y);c.lineTo(q.x-r+5,q.y);
    c.moveTo(q.x+r+7,q.y);c.lineTo(q.x+r-5,q.y);
    c.moveTo(q.x,q.y-4);c.lineTo(q.x,q.y+4);
  }
  c.strokeStyle='#04101a';c.lineWidth+=2;c.stroke();
  c.strokeStyle=color;c.lineWidth-=2;c.stroke();
}

export function missionCue(sim,touch) {
  const m=sim.mission,p=m.getCurrentPhase();
  const join=m.rendezvous,r=m.rescue;
  if(join)return 'TIDE-6  /  '+join.cmd;
  if(r){
    if(r.flight)return 'PACK AWAY   '+Math.max(0,r.flight.duration-r.elapsed).toFixed(1)+' S';
    if(r.missed)return 'OFF TARGET · CIRCLE BACK';
    const cue=r.ready?(touch?'TAP DROP':'PRESS R · DROP NOW'):r.cmd;
    return r.raft.callsign+'  /  '+cue;
  }
  if(p?.timeTrial) {
    const split=m.trialSplit;
    const clock=Math.max(0,sim.elapsedSec-m.trialCredit).toFixed(1);
    const msg=split && sim.elapsedSec-split.stamp<1.25?(split.gold?'GOLD  −2 S':'HIGH LINE'):'GOLD −2 S';
    return clock+' / '+p.par+' S   ·   '+msg;
  }
  return null;
}

// A director replaces the weapon sight for unarmed phases. Position error
// and closure are independent so a correct alignment never implies a safe join.
export function specialSight(hud,c,w,h,l,sim){
  const m=sim.mission,short=l.isShort;
  const join=m.rendezvous,r=m.rescue;
  const active=m.rings[m.nextRingIndex];
  const on=q=>q.inFront&&q.x>36&&q.x<w-36&&q.y>40&&q.y<h-25;
  const project=v=>hud.projectToScreen(v,sim.camera);
  if(join){
    const q=project(join.hose),ink=join.connected?mint:gold;
    if(on(q))pip(c,q,short?14:22,ink,true);
    else hud.drawEdgeArrow(c,w,h,q,gold,'TIDE-6');
    const x=short?w*.25:Math.min(w*.29,315),y=short?h*.37:h*.41;
    const zoom=short?.72:1;
    c.save();c.translate(x,y);c.scale(zoom,zoom);
    c.fillStyle='#03141dd8';c.fillRect(-70,-78,140,163);
    c.strokeStyle='#456978';c.lineWidth=1;c.beginPath();
    c.moveTo(-54,-15);c.lineTo(54,-15);c.moveTo(0,-65);c.lineTo(0,35);c.stroke();
    c.strokeStyle=mint;c.strokeRect(-17,-25,34,20);
    const x1=T.MathUtils.clamp(-join.side,-49,49),y1=-15+T.MathUtils.clamp(join.high,-41,41);
    pip(c,{x:x1,y:y1},6,ink);
    tag(c,0,-55,'HOSE  '+Math.round(Math.abs(join.behind))+' M',white,false);
    const d=Math.round(join.speedError);
    tag(c,0,41,(d>=0?'+':'')+d+' KT  /  225',Math.abs(d)<18?mint:gold,false);
    c.fillStyle='#2d545c';c.fillRect(-55,51,110,5);
    c.fillStyle=mint;c.fillRect(-55,51,110*join.credit/32,5);
    tag(c,0,74,'FUEL  +'+Math.floor(join.credit)+' / 32%',mint,false);
    c.restore();
  }
  if(r?.raft) {
    const pos=r.raft.mesh.position;
    const d=pos.distanceTo(sim.physics.position);
    const q=project(pos);
    const forecast=r.flight?.impact||r.splash;
    const impact=forecast&&project(forecast);
    const color=r.ready||r.flight?mint:gold;
    if(on(q)) {
      const size=short?14:24;
      pip(c,q,size,color,true);
      if(q.y>h*.23)tag(c,q.x,q.y-size-10,r.raft.callsign+'   '+Math.round(d)+' M',white,short);
    } else hud.drawEdgeArrow(c,w,h,q,blue,r.raft.callsign);
    if(impact&&on(impact)){
      if(on(q)){
        c.save();c.strokeStyle=color;c.lineWidth=1.5;c.setLineDash([4,4]);c.beginPath();
        c.moveTo(q.x,q.y);c.lineTo(impact.x,impact.y);c.stroke();c.restore();
      }
      pip(c,impact,short?10:15,color);
    }
    if(r.flight){
      const pod=project(r.pack.root.position);
      if(on(pod))pip(c,pod,9,white,true);
    }else if(forecast){
      const x=short?w*.265:w*.263,y=h*(short?.37:.43);
      tag(c,x,y,'SPLASH   '+Math.round(r.offset)+' M',color,short);
      tag(c,x,y+(short?17:22),'LIMIT  '+r.radius+' M',blue,short);
      if(r.ready)tag(c,x,y+(short?34:44),'IN RANGE',mint,short);
    }
  }
  if(active?.low){
    const q=project(active.low.mesh.position);
    if(on(q)&&q.y<h*.70){
      const d=active.low.mesh.position.distanceTo(sim.physics.position);
      if(d>180)tag(c,q.x,q.y+Math.min(72,active.low.radius*h/(2*d*Math.tan(sim.camera.fov*Math.PI/360)))+17,'−2 S',gold,short);
    }
  }
}
