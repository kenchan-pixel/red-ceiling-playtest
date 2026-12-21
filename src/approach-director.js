// Carrier plan view shared by the flight director and the trap report.
import { ORDERS } from './missions-data.js';
import { WIRE_WORLD_Z, getCarrierDeckInfo } from './terrain-generator.js';
import { HOOK_OFFSET, WIRE_HALF_SPAN } from './runway-landing.js';

const mint='#65ffcf', amber='#ffc264', ice='#e0f9ff', dim='#93b7c9', red='#ff6d65';
function label(c, str, x, y, size, color = ice, align = 'left', width = 190) {
  c.fillStyle=color;
  c.font='bold '+size+'px Consolas,monospace';
  c.textAlign=align;
  c.fillText(str,x,y,width);
}
function trace(c,points,color,weight=1,fill=null) {
  c.strokeStyle=color;
  c.lineWidth=weight;
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  if(fill){c.closePath();c.fillStyle=fill;c.fill()}
  c.stroke();
}

// Zoomed stern, looking forward. Cable labels are in the same order as
// the actual deck. The diamond marks the tailhook, 7.25 m behind the wheels.
export function drawSternPlan(c,x,y,height,point,wire) {
  const deck=getCarrierDeckInfo();
  const z0=WIRE_WORLD_Z[0]-33, z1=deck.sternZ;
  const sy=z=>Math.max(3,Math.min(115,(z-z0)*108/(z1-z0)+3));
  c.save();c.translate(x,y);c.scale(height/118,height/118);
  c.fillStyle='#071924';c.fillRect(0,0,86,118);
  c.translate(39,0);
  trace(c,[[-30,1],[-30,79],[-26,85],[-26,104],[-21,111],[22,111],[27,104],[27,87],[31,84],[31,1]],'#6a93a7',1,'#1b3645');
  c.fillStyle='#4c927638';c.fillRect(-WIRE_HALF_SPAN,sy(737),WIRE_HALF_SPAN*2,sy(805)-sy(737));
  c.setLineDash([4,3]);trace(c,[[0,2],[0,109]],'#82bfc9');c.setLineDash([]);
  c.fillStyle='#dffaff';
  for(let n=-4;n<=4;n++)c.fillRect(n*5-1,101,2.2,7);
  for(let i=0;i<4;i++){
    const y=sy(WIRE_WORLD_Z[i]),highlight=wire===i+1;
    const color=highlight?mint:i===2?amber:'#8da9bd';
    trace(c,[[-WIRE_HALF_SPAN,y],[WIRE_HALF_SPAN,y]],color,highlight?3:1.5);
    label(c,String(i+1),35,y+3.5,10,color);
  }
  if(point){
    const rx=Math.max(-32,Math.min(32,point.x-deck.x)),ry=sy(point.z+HOOK_OFFSET);
    const col=wire?mint:point.issue?red:amber;
    if(wire){
      const targetY=sy(WIRE_WORLD_Z[wire-1]);
      trace(c,[[rx,ry],[rx,targetY]],col,2);
    }
    trace(c,[[rx,ry-6],[rx+6,ry],[rx,ry+6],[rx-6,ry]],col,1.8,'#061019');
    c.fillStyle=ice;c.fillRect(rx-1.4,ry-1.4,2.8,2.8);
  }
  c.restore();
}


// Only show a grade for eligible traps, with the real kill count, bonus,
// configuration, damage and estimated fuel remaining when the wheels touch.
export function recoveryForecast(sim,forecast) {
  const s=sim.systems,p=sim.physics;
  const fuel=s.recoveryFuel(p,forecast.seconds);
  const order=ORDERS[sim.currentSortie.id];
  const canGrade=forecast.wire&&order&&!sim.practiceFinal&&fuel.trap>0&&sim.mission.isReadyForRecovery();
  if(!canGrade)return {fuel};
  const stats={wire:forecast.wire,kills:sim.mission.kills,rollDeg:p.rollDeg,chain:sim.mission.bestChain};
  const meets=order[3]({mission:sim.mission,spec:sim.spec,systems:{...s,fuelPct:fuel.trap}},stats);
  return {fuel,...sim.landing.scoreRecovery(stats.wire,stats,s,meets)};
}

function drawReserve(c,sim,forecast,wide,scale){
  const {fuel,grade,score,points}=recoveryForecast(sim,forecast);
  const tint=fuel.second<0?red:fuel.second<10?amber:mint;
  const p=sim.physics, ready=p.afterburner||p.throttle>=.72;
  const pct=v=>v<=0?'DRY':v.toFixed(1)+'%';
  c.save();
  c.translate(wide-15-scale*277,43);c.scale(scale,scale);c.shadowBlur=0;
  trace(c,[[0,11],[11,0],[277,0],[277,135],[0,135],[0,11]],'#6e8d9d',1,'#04121eeb');
  c.fillStyle=amber;c.fillRect(206,0,71,3);
  label(c,'RECOVERY  /  EST.',13,20,13,dim);
  label(c,sim.systems.engineIsolated?'ONE ENGINE':sim.systems.canIsolate?'FUEL LEAK':'FUEL LEFT',264,20,12,amber,'right');
  const good=Boolean(forecast.wire)&&fuel.trap>0;
  label(c,good?'TRAP NOW':fuel.trap<=0?'OUT OF FUEL':'NO WIRE',grade?60:13,44,19,good?mint:red);
  label(c,pct(fuel.trap),264,44,20,good?mint:red,'right',87);
  if(grade){
    const edge=grade==='S'?amber:ice;
    trace(c,[[13,27],[52,27],[52,58],[46,65],[13,65],[13,27]],edge,1.4,'#182d37');
    c.fillStyle=edge;c.font='italic 1000 32px Arial';c.textAlign='center';
    c.fillText(grade,31,57);
    label(c,score+' PTS  /  WIRE +'+points['Wire '+forecast.wire],60,62,14,ice,'left',143);
    label(c,points.Bonus?'+10 OBJ':'0 OBJ',264,62,12,points.Bonus?mint:amber,'right',54);
  }else label(c,forecast.issue||(sim.practiceFinal?'CARRIER PRACTICE':!good?'CHECK APPROACH':'DECK RECOVERY'),13,62,14);
  trace(c,[[13,71],[264,71]],'#426071');
  label(c,'GO AROUND',13,93,17,amber);
  label(c,'+45 S',130,93,13,dim);
  label(c,pct(fuel.second),264,93,18,tint,'right',84);
  const unit=250/Math.max(25,Math.ceil(fuel.trap/5)*5);
  c.fillStyle='#1c3647';c.fillRect(13,100,250,5);
  c.fillStyle='#d99847';c.fillRect(13,100,Math.max(0,fuel.trap)*unit,5);
  c.fillStyle=tint;c.fillRect(13,100,Math.max(0,fuel.second)*unit,5);
  label(c,ready?'BOLTER POWER SET':'ON MISS  /  72% POWER',13,124,12,ready?mint:ice,'left',180);
  label(c,'−'+fuel.circuit.toFixed(1)+'%',264,124,13,amber,'right',68);
  c.restore();
}

export function drawDirector(c,sim,app,w,h,forecast,align,wind) {
  const p=sim.physics;
  const carrier=app.site==='carrier', scale=Math.min(1,(w*.5-200)/301,(h*.27-42)/134);
  c.save();
  c.translate(15,43);c.scale(scale,scale);c.shadowBlur=0;
  const accent=app.wrongSide||forecast?.issue?amber:mint;
  trace(c,[[0,0],[290,0],[301,11],[301,135],[0,135]],'#638293',1,'#04121eeb');
  c.fillStyle=accent;c.fillRect(0,0,69,3);
  const left=carrier?103:13;
  if(carrier){
    drawSternPlan(c,7,9,118,forecast,forecast?.wire);
    if(!app.wrongSide&&!forecast?.rolling){
      // Same fly-to indications as the long-final needles. Keep them on the
      // edges of the plan when the physical deck fills the forward view.
      c.fillStyle='#93b7c9';
      for(let i=-2;i<=2;i++){
        c.fillRect(45+14*i,5,2,i?3:6);
        c.fillRect(5,66+20*i,i?3:6,2);
      }
      const x=46+28*app.locNorm,y=67-40*app.gsNorm;
      const loc=Math.abs(app.locNorm)<.25?mint:amber;
      const glide=Math.abs(app.gsNorm)<.25?mint:amber;
      trace(c,[[x-4,3],[x+4,3],[x,10],[x-4,3]],loc,1,loc);
      trace(c,[[3,y-4],[3,y+4],[10,y],[3,y-4]],glide,1,glide);
    }
  }
  label(c,carrier?'CV-14 / PAPI':'BOREAL   /   RWY '+(app.dirZ===1?'18':'36'),left,19,12,dim);
  label(c,app.distKm<1?Math.round(app.distKm*1000)+' M':app.distKm.toFixed(1)+' KM',290,19,12,ice,'right');
  if(carrier){
    sim.terrain.papiLamps.forEach((lamp,i)=>{
      c.fillStyle='#'+lamp.color.getHexString();
      c.beginPath();c.arc(left+94+11*i,15,4.15,0,Math.PI*2);c.fill();
    });
  }
  const high=app.altErrM>0;
  const path=Math.abs(app.altErrM)<1.5?'ON PATH':Math.round(Math.abs(app.altErrM))+' M '+(high?'HIGH':'LOW');
  const aim=app.wrongSide?'TURN SOUTH':(forecast?.issue || (forecast?.wire?'WIRE '+forecast.wire:align));
  label(c,aim,left,42,20,accent,'left',128);
  label(c,forecast?(forecast.rolling?'ROLL':'~'+forecast.seconds.toFixed(1)+' S'):String(app.targetHeadingDeg).padStart(3,'0')+'°',290,42,14,accent,'right',65);
  trace(c,[[left,50],[290,50]],'#345263');
  label(c,forecast?align:path,left,65,12,app.alignOk?mint:amber,'left',105);
  label(c,wind||((carrier?'DECK ':'AGL ')+app.relAltFt+' FT'),290,65,12,ice,'right',96);
  const rows=[
    [app.speedOk,Math.round(p.iasKts)+' KT',(app.gearOk?'GEAR DN':'GEAR UP'),app.gearOk],
    [app.sinkOk,p.sinkRateMs.toFixed(1)+' M/S',app.flapsOk?'FLAPS DN':'FLAPS UP',app.flapsOk],
    [app.bankOk,Math.abs(p.rollDeg).toFixed(1)+'° BANK',forecast?path:'AGL '+app.relAltFt+' FT',Math.abs(app.altErrM)<6]
  ];
  for(const [i,[ok,t,config,set]] of rows.entries()){
    const y=86+i*19;
    c.fillStyle=ok?mint:red;c.fillRect(left,y-8,4,8);
    label(c,t,left+10,y,12,ok?ice:red,'left',86);
    label(c,config,290,y,12,set?mint:amber,'right',91);
  }
  c.restore();
  if(!carrier||app.wrongSide||!forecast||sim.shouldRenderRearMirror()||app.distKm>1.8)return false;
  // Leave room for the crew order or emergency controls on final.
  if (sim.systems.canIsolate || sim.mission.wingman?.active) return false;
  drawReserve(c,sim,forecast,w,scale);
  return true;
}
