// A memory-only 12 second ring. Record before runway contact can brake
// the aircraft, level its wings, stop the descent or refill the tanks.
class FlightRecorder {
  constructor(){
    this.buffer=Array.from({length:121},()=>({}));
    this.reset();
  }
  reset(){
    this.total=0;
    this.due=0;
  }
  sample(sim,last=false){
    const t=sim.elapsedSec;
    const {physics:p,systems:s}=sim;
    if(!last && t+.0001<this.due)return;
    const prev=this.buffer[(this.total+120)%121];
    if(this.total&&prev.time===t)return;
    this.due=t+.1;
    const point=this.buffer[this.total++%121];
    point.time=t;
    point.alt=Math.max(0,p.radarAltFt);
    point.speed=p.iasKts;
    point.vsi=-p.velocity.y;
    point.power=p.throttle;
    point.gear=p.gearDown;
    point.ab=p.afterburner;
    point.event=p.stalling?'STALL':s.overG?'OVER G':sim.warnings.missileInbound?'MISSILE':
      p.airbrake?'BRAKE':s.engineIsolated?'ONE ENG':p.flapsDown?'FLAPS':'CLEAN';
  }
  recent(){
    const n=Math.min(this.total,this.buffer.length);
    return Array.from({length:n},(_,i)=>this.buffer[(this.total-n+i)%this.buffer.length]);
  }
}

// The graph uses separate labelled vertical scales. The thumb and traces
// share timestamps so the speed at a change of configuration can be read.
function renderFlightRecorder(recorder,crashed,box=document.getElementById('recorder')){
  const data=recorder.recent();
  box.open=false;
  box.hidden=data.length<3;
  if(box.hidden)return;
  const scrub=box.querySelector('input'),canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
  const out=box.querySelector('output'),caption=box.querySelector('summary');
  const last=data.length-1,span=data[last].time-data[0].time;
  const maxAlt=Math.max(50,Math.ceil(Math.max(...data.map(d=>d.alt))/50)*50);
  const maxKts=Math.max(100,Math.ceil(Math.max(...data.map(d=>d.speed))/50)*50);
  const px=i=>16+688*(data[i].time-data[0].time)/span;
  const series=[['alt',maxAlt,'#6af6db'],['speed',maxKts,'#ffc45c']];
  scrub.max=last;scrub.value=last;
  caption.textContent='FLIGHT DATA   /   LAST '+span.toFixed(1)+' S';
  const paint=()=>{
    const selected=Number(scrub.value),d=data[selected];
    const t=data[last].time-d.time;
    const line=(x,y,u,v,ink,width=1.5)=>{
      ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    };
    ctx.fillStyle='#04121c';ctx.fillRect(0,0,720,148);
    for(let i=0;i<=6;i++)line(16+688*i/6,39,16+688*i/6,132,'#203b4a');
    for(let i=0;i<=3;i++)line(16,42+i*30,704,42+i*30,'#264553');
    for(const [key,max,color] of series){
      ctx.beginPath();
      data.forEach((item,i)=>{
        const y=132-90*item[key]/max;
        if(!i)ctx.moveTo(px(i),y);else ctx.lineTo(px(i),y);
      });
      ctx.lineWidth=4;ctx.strokeStyle=color;ctx.stroke();
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(px(selected),132-90*d[key]/max,6,0,Math.PI*2);ctx.fill();
    }
    line(px(selected),36,px(selected),140,'#fff',2);
    ctx.font='bold 23px Consolas, monospace';
    ctx.textAlign='left';ctx.fillStyle='#6af6db';ctx.fillText('AGL '+Math.round(d.alt)+' FT',13,27);
    ctx.textAlign='center';ctx.fillStyle='#fff';ctx.fillText('−'+t.toFixed(1)+' S',360,27);
    ctx.textAlign='right';ctx.fillStyle='#ffc45c';ctx.fillText('IAS '+Math.round(d.speed)+' KT',705,27);
    out.textContent=(d.gear?'GEAR DN':'GEAR UP')+' · '+(d.ab?'AB':Math.round(100*d.power)+'% THR')+' · '+
      (d.vsi>=0?'↓':'↑')+Math.abs(d.vsi).toFixed(1)+' M/S · '+d.event;
    scrub.setAttribute('aria-valuetext',t.toFixed(1)+' seconds before contact, '+Math.round(d.alt)+' feet, '+Math.round(d.speed)+' knots, '+out.textContent);
  };
  scrub.oninput=paint;
  box.open=crashed;
  paint();
}

export { FlightRecorder, renderFlightRecorder };
