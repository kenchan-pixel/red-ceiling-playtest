import { drawSternPlan } from './approach-director.js';
import { renderFlightRecorder } from './flight-recorder.js';
import { touchText } from './touch-text.js';

const element=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const clock=n=>pad(Math.floor(n/60))+':'+pad(n%60);
const grades=[['C',0],['B',70],['A',82],['S',92]];

function scoreTape(r) {
  const next=grades.find(([,n])=>n>r.score);
  const gap=r.grade==='A'&&r.points.Bonus===0?'S NEEDS BONUS':next?(next[1]-r.score)+' TO '+next[0]:'TOP GRADE';
  const ticks=grades.map(([g,n])=>'<span class="'+(r.grade===g?'achieved':'')+'"><b>'+g+'</b> '+(n?n+(g==='S'&&Object.hasOwn(r.points,'Bonus')?'+ & BONUS':'+'):'&lt;70')+'</span>').join('');
  return '<div class="report-score"><strong>'+r.score+' <small>PTS</small></strong><b>'+gap+
    '</b></div><div class="score-tape">'+ticks+'</div>';
}

function pointsTable(r) {
  const rows=Object.entries(r.points).map(([label,value])=>{
    const name=label==='Wire —'?'Wire':label;
    const style=value===0?'unearned':value<0?'penalty':'earned';
    return '<div class="'+style+'"><span>'+name+'</span><b>'+(value>0?'+':'')+value+'</b></div>';
  });
  return '<div class="points-breakdown">'+rows.join('')+'</div>';
}

function actuals(r){
  const map=element('report-map');
  map.hidden=r.touchdown?.site!=='carrier';
  if(!map.hidden){
    const c=map.getContext('2d');
    c.setTransform(2,0,0,2,0,0);
    c.clearRect(0,0,86,118);
    drawSternPlan(c,0,0,118,r.touchdown,r.wire);
  }
  const records=[
    ['IAS',r.iasKts+' KT',r.iasKts>200],
    ['SINK',r.sinkRateMs+' M/S',r.sinkRateMs>=7.2],
    ['BANK',Math.abs(r.rollDeg)+'°',Math.abs(r.rollDeg)>16],
    ['GEAR',r.gearDown?'DOWN':'UP',!r.gearDown],
    ['FUEL',r.fuelPct+'%',r.fuelPct<20],['HULL',r.hullPct+'%',r.hullPct<70],
    ['GATES',r.ringsCleared],['KILLS',r.kills]
  ];
  element('debrief-stats').innerHTML=records.map(([key,val,warn])=>
    '<div><span>'+key+'</span><b class="'+(warn?'caution':'')+'">'+val+'</b></div>').join('');
}

export function drawFlightReport(sim,r,earned,waveBest) {
  const won=r.outcome==='LANDED'&&r.missionSuccess;
  const down=r.outcome==='CRASHED';
  const card=document.querySelector('.debrief-card');
  card.classList.toggle('crashed',!won);
  card.querySelector('.report-body').scrollTop=0;
  const grade=element('debrief-hero-grade');
  grade.textContent=r.grade??'—';
  grade.classList.toggle('no-grade',!won);
  const hint=sim.controls.shouldShowTouchUI()?touchText:text=>text;
  const mode=sim.trial?'TEST FLIGHT':sim.practiceFinal?'PRACTICE':down?'BLACK BOX':won?'RECOVERED':'INCOMPLETE';
  element('debrief-kicker').textContent=mode+'   /   '+sim.spec.code+'   /   '+clock(r.timeSec);
  element('debrief-title').textContent=r.title;
  const hook=r.touchdown?.site==='carrier';
  const lateral=hook?Math.abs(r.touchdown.x).toFixed(1)+' M '+(Math.abs(r.touchdown.x)<.05?'OFFSET':r.touchdown.x<0?'LEFT':'RIGHT'):'';
  element('debrief-hero-wire').textContent=r.surface+(hook?'  /  '+lateral:'');
  actuals(r);
  renderFlightRecorder(sim.recorder,down);
  const detail=element('debrief-detail');
  detail.textContent=won?'':hint(r.detail);
  detail.hidden=won;
  const note=element('debrief-coach');
  note.textContent=won&&r.touchdown?.site==='airbase'
    ? 'Runway  /  '+(Math.abs(r.touchdown.x)<=9?'8':'4')+' pts for centreline (±9 m) + '+
      (r.sinkRateMs<3.4?'8':'4')+' for descent (under 3.4 m/s).'
    : hint(r.coachTip??'');
  note.classList.toggle('hidden',!note.textContent);
  const meter=element('grade-meter');
  meter.hidden=!won;
  meter.innerHTML=won?scoreTape(r):'';
  const lines=element('score-lines');
  if (waveBest!==null) {
    lines.textContent='WAVE '+sim.mission.wave+'   /   '+sim.mission.kills+' KILLS   /   BEST '+waveBest;
  } else if(won){
    lines.innerHTML=pointsTable(r);
    const bonus=document.createElement('p');
    bonus.className=r.points.Bonus?'bonus-hit':'bonus-missed';
    bonus.textContent=sim.practiceFinal?'PRACTICE   /   No change to campaign grades':
      r.challenge?(r.points.Bonus?'✓  +10   ':'○  0/10   ')+r.challenge:'FREE FLIGHT   /   No refit points';
    lines.appendChild(bonus);
  } else {
    lines.textContent=down?'MIA   /   Recover safely to earn a grade':'INC   /   Mission requirements unmet';
  }
  const addLine=(text,className)=>{
    const line=document.createElement('p');
    line.className=className;
    line.textContent=text;
    lines.appendChild(line);
  };
  if(won&&r.aceKiller)addLine(r.aceKiller==='player'?'✦ ACE DOWN':'ACE DOWN · KITE-2','bonus-hit');
  if(sim.trial)addLine('TEST FLIGHT / Progress not saved','bonus-missed');
  const reward=element('claim-refit');
  reward.hidden=earned<=0;
  reward.textContent='+'+earned+' FLEET PT     /     OPEN HANGAR   ↗';
}
