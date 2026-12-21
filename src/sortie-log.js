// Keep real telemetry from the most recent clear of each mission. Never
// manufacture a flight trace for an imported medal or a practice landing.
import { route } from './pilot-career.js';
import { renderFlightRecorder } from './flight-recorder.js';

const ledgerKey='rc_flight_log_v1';
let memory;
function readLog(){
  if(memory)return memory;
  try{
    const data=JSON.parse(localStorage.getItem(ledgerKey));
    if(data&&typeof data==='object'&&data.flights&&typeof data.flights==='object'&&!Array.isArray(data.flights))return data;
  }catch{}
  return {flights:{}};
}

export function storeSortie(sim,report,earned) {
  if(!sim.currentSortie.campaign||sim.isStagedShot||sim.practiceFinal||report.outcome!=='LANDED'||!report.missionSuccess)return;
  const book=readLog(),id=sim.currentSortie.id;
  const trace=sim.recorder.recent().map(p=>[Math.round(p.time*1000),Math.round(p.alt),Math.round(p.speed),
    Math.round(p.vsi*10),Math.round(p.power*100),Number(p.gear),Number(p.ab),p.event]);
  book.flights[id]={jet:sim.spec.code,wire:report.wire,grade:report.grade,score:report.score,
    approach:report.touchdown?.site,ias:report.iasKts,sink:report.sinkRateMs,points:report.points,
    earned,fuel:report.fuelPct,hull:report.hullPct,trace};
  book.last=id;memory=book;
  try{localStorage.setItem(ledgerKey,JSON.stringify(book))}catch{}
}

function sparkline(canvas,trace){
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,342,84);
  for(let n=0;n<9;n++){ctx.fillStyle='#265167';ctx.fillRect(2+42*n,2,1,80)}
  for(let n=0;n<4;n++)ctx.fillRect(1,3+n*26,338,1);
  for(const [field,color] of [['speed','#ffbe61'],['alt','#60ffe0']]){
    const values=trace.map(point=>point[field]);
    const high=Math.max(1,...values),low=Math.min(...values);
    const dif=Math.max(high-low,field==='speed'?40:20);
    const y=v=>42-(v-(low+high)*.5)*68/dif;
    ctx.strokeStyle=color;ctx.lineWidth=4;ctx.beginPath();
    for(const [i,num] of values.entries())ctx.lineTo(3+330*i/(values.length-1),y(num));
    ctx.stroke();
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(333,y(values.at(-1)),6,0,Math.PI*2);ctx.fill();
  }
}

// The strip leads to the full recorder. Use textContent for every saved value.
export function showSortieLog(sortie,grades){
  const strip=document.getElementById('ops-log'),panel=document.getElementById('logged-flight');
  const book=readLog();
  const id=book.flights[sortie.id]?sortie.id:book.last;
  const entry=book.flights[id],source=route.find(s=>s.id===id);
  strip.hidden=true;panel.hidden=true;strip.setAttribute('aria-expanded','false');
  if(!source||!grades[id]||!entry||!Number.isFinite(entry.score)||!entry.points||
      !Array.isArray(entry.trace)||entry.trace.length<3||entry.trace.length>121||
      !entry.trace.every(v=>Array.isArray(v)&&v.length===8&&v.slice(0,7).every(Number.isFinite)))return;
  const trace=entry.trace.map(([t,alt,speed,vsi,power,gear,ab,event])=>({time:t/1000,alt,speed,vsi:vsi/10,power:power/100,gear,ab,event}));
  if(trace.at(-1).time<=trace[0].time)return;
  strip.hidden=false;
  strip.dataset.grade=entry.grade==='S'?'S':'other';
  const title=entry.wire?entry.wire+'-WIRE':entry.approach==='carrier'?'NO WIRE':'RUNWAY';
  const set=(selector,value)=>strip.querySelector(selector).textContent=value;
  set('strong',entry.grade);
  set('.log-name',(id===book.last?'LAST':'LOG')+'  /  '+source.code+' '+source.title);
  set('.log-stats',entry.score+' PTS  ·  '+entry.jet+'  ·  '+entry.fuel+'% FUEL');
  set('.log-trap',title);
  set('.log-sink',entry.ias+' KT  /  '+entry.sink+' M/S');
  sparkline(strip.querySelector('canvas'),trace);
  const detail=document.getElementById('log-detail');
  const values=Object.entries(entry.points).map(([label,n])=>label+' '+(n>0?'+':'')+n);
  detail.textContent=values.join('   ·   ')+'  =  '+entry.score+' PTS';
  const view=visible=>{
    panel.hidden=!visible;strip.setAttribute('aria-expanded',String(visible));
    if(visible)renderFlightRecorder({recent:()=>trace},true,panel.querySelector('details'));
  };
  strip.onclick=()=>view(panel.hidden);
  panel.querySelector('button').onclick=()=>{view(false);strip.focus()};
}
