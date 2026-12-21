import { CAMPAIGNS, missionId, stationX } from './campaigns.js';
import { prerequisite, route as career } from './pilot-career.js';
import { sectorGrid, heightOnGrid, getFjordCenterX } from './terrain-generator.js';
import { RECOVERY_SITES, CAMPAIGN_SORTIES } from './missions-data.js';

// Orthographic relief of the same height field that drives the flight model.
// Work backwards from a screen column, fill from distant ground to near, and
// cache the shaded plate. Switching sorties only draws the new flight plan.
const W=1320,H=980,CX=696,CY=501;
const east=.046,north=.088,rise=.091,grade=.055,scale=.157;
const determinant=north*rise+grade*east;
const cyan='#72ffea', white='#edfcff', red='#ff654f', gold='#ffcc5b';
const plates=new Map();
let mapGrid;

function project({x,z}){
  const dist=-z-4530;
  const elevation=Math.max(0,heightOnGrid(x,z,mapGrid));
  return [CX+dist*north+x*east,CY-dist*grade+x*rise-elevation*scale];
}

function terrainPlate(sector='ARCTIC'){
  mapGrid=sectorGrid(sector);
  if(plates.has(sector))return plates.get(sector);
  const relief=document.createElement('canvas');
  plates.set(sector,relief);
  relief.width=W;relief.height=H;
  const ctx=relief.getContext('2d');
  const plate=ctx.createImageData(W,H);
  const pixels=plate.data;
  const rows=H+234;
  const heights=new Float32Array(W*rows);
  for(let y=0;y<rows;y++)for(let x=0;x<W;x++) {
    const u=x-CX,v=y-CY;
    const sx=(north*v+grade*u)/determinant;
    const sz=-4530-(rise*u-east*v)/determinant;
    heights[y*W+x]=heightOnGrid(sx,sz,mapGrid);
  }
  for(let x=0;x<W;x++){
    let previous=-1;
    for(let y=0;y<rows;y++) {
      const offset=y*W+x;
      const h=heights[offset],level=Math.max(0,h);
      const row=Math.floor(y-level*scale);
      const left=x>0?heights[offset-1]:h;
      const back=y>0?heights[offset-W]:h;
      const light=Math.max(0,Math.min(1,.48+(left-h)*.023+(back-h)*.058));
      const tracery=Math.floor(back/60)!==Math.floor(h/60)||Math.floor(left/60)!==Math.floor(h/60);
      const contour=tracery?(Math.floor(level/60)%4===0?34:16):0;
      const altitude=Math.min(1,level/630);
      const lit=light*(.38+altitude*.59);
      const a=Math.max(0,Math.min(1,(h+12)/15));
      let r=6+lit*64+contour*.63,g=20+lit*105+contour,b=29+lit*115+contour;
      if(sector==='DESERT'){r+=lit*152;g+=lit*20;b*=.57}
      else if(sector==='PACIFIC'){g+=lit*37;b*=.67}
      else if(sector==='CRIMSON'){
        const ridge=Math.max(0,altitude-.54)*lit;
        r=10+lit*39+ridge*58+contour*.6;g=19+lit*56+contour*.68;b=34+lit*86+contour;
      }
      else if(sector==='NEON'){r+=lit*74;b+=lit*90}
      else if(sector==='GLACIER'){r+=lit*48;g+=lit*36;b+=lit*35}
      if(h<4) {
        r=4+a*16;
        g=31+a*87;
        b=49+a*102;
        if(Math.abs(h)<1.6){r+=43;g+=55;b+=52}
      }
      const margin=Math.max(0,Math.min(1,(y-58)/156+(x-650)/300));
      const fade=Math.min(1,.45+Math.min(x,W-x,y,rows-y)*.0037)*(.59+.41*margin);
      for(let yy=Math.max(0,Math.min(row,previous+1));yy<=row && yy<H;yy++) {
        const i=(yy*W+x)*4;
        pixels[i]=r*fade;pixels[i+1]=g*fade;pixels[i+2]=b*fade;pixels[i+3]=255;
      }
      previous=row;
    }
  }
  ctx.putImageData(plate,0,0);
  ctx.strokeStyle='#b0e9ff25';ctx.lineWidth=1;
  for(let x=0;x<W;x+=80)for(let y=0;y<H;y+=80){
    ctx.strokeRect(x+.5,y+.5,80,80);
    ctx.fillStyle='#bbecffa0';ctx.fillRect(x-2,y,5,1);ctx.fillRect(x,y-2,1,5);
  }
  if(sector==='NEON'){
    ctx.fillStyle='#b7b6ed80';ctx.strokeStyle='#6dcfff77';ctx.lineWidth=1;
    for(let j=7;j<74;j+=2)for(const side of [-1,1])for(let i=0;i<7;i++){
      const z=-110*j;
      const [px,py]=project({z,x:getFjordCenterX(z)+side*(290+104*i)});
      ctx.fillStyle=(i+j)%3===0?'#db80ff90':'#7cdaff80';
      ctx.fillRect(px,py-3,4,6);if(i===0)ctx.strokeRect(px,py-4,6,8);
    }
  }
  const shade=ctx.createRadialGradient(CX,CY,213,CX,CY,789);
  shade.addColorStop(0,'#03121b00');shade.addColorStop(.66,'#03121b1c');shade.addColorStop(1,'#03121bd9');
  ctx.fillStyle=shade;ctx.fillRect(0,0,W,H);
  return relief;
}

const icon = {
  TANKER_JOIN:'M12 2v13l-5 5m5-5 5 5M2 13l10-8 10 8M7 2h10',
  RESCUE_DROP:'M2 12a10 10 0 0 1 20 0H2l9 7m11-7-9 7M7 12l4 7m6-7-4 7M10 19h4v3h-4z',
  TIME_TRIAL:'M4 14a8 8 0 1 1 16 0a8 8 0 1 1-16 0M12 14l4-4M9 2h6M12 2v4M19 7l2-2',
  CORRIDOR_RINGS:'M4 12a8 8 0 1 1 16 0a8 8 0 1 1 -16 0M9 13l3 -4 3 4M12 10v10',
  AIR_INTERCEPT:'M12 2v20M2 12h20M5 12a7 7 0 1 1 14 0a7 7 0 1 1 -14 0',
  STRIKE_TARGET:'M3 20l7 -6 -2 -2 11 -9 2 2 -9 11 -2 -2M14 17l6 3M13 19l2 3M2 12l4 -1',
  RECON_HOLD:'M1 12q11 -16 22 0q-11 16 -22 0M9 12a3 3 0 1 1 6 0a3 3 0 1 1 -6 0',
  ESCORT_ASSET:'M4 5l8 -3 8 3v7q0 5 -8 10q-8 -5 -8 -10zM8 13l4 -5 4 5',
  RUNWAY_RECOVERY:'M9 3h6l5 18H4zM12 5v3m0 3v3m0 3v3',
};

function sortieSymbol(s) {
  const type=s.phases[0].timeTrial?'TIME_TRIAL':s.damaged||s.gusts||s.id==='sortie-04'?'RUNWAY_RECOVERY':s.phases.find(p=>p.type==='STRIKE_TARGET')?.type || s.phases[0].type;
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="'+icon[type]+'"/></svg>';
}

function drawChart(sortie,focus,onFocus) {
  const canvas=document.getElementById('chart');
  if(canvas.width!==W){canvas.width=W;canvas.height=H}
  const c=canvas.getContext('2d');
  c.drawImage(terrainPlate(sortie.campaign?.sector),0,0);
  const marks=[];
  const start=sortie.startState ?? RECOVERY_SITES.carrier;
  const land=sortie.phases.at(-1);
  const carrierOnly=land.requiredSite==='carrier';
  const base=RECOVERY_SITES.airbase, carrier=RECOVERY_SITES.carrier;
  const route=[start];
  function marker(position,kind,label,phase){
    const [x,y]=project(position);
    marks.push({x,y,kind,label,phase});
  }
  const range=(x,y,r,color,solid=false)=>{
    c.beginPath();c.ellipse(x,y,r,r*.82,-.52,0,2*Math.PI);
    c.fillStyle=color+'1c';c.fill();c.lineWidth=2;c.strokeStyle=color+'a1';
    c.setLineDash(solid?[]:[9,7]);c.stroke();c.setLineDash([]);
  };
  function glyph(x,y,kind,r,tint) {
    c.save();c.translate(x,y);c.fillStyle=tint;c.strokeStyle=tint;c.lineWidth=4;
    if(kind==='gate'||kind==='recon'){
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
      c.fillRect(-4,-4,8,8);
    }else if(kind==='hostile'||kind==='wall'||kind==='strike'){
      c.rotate(Math.PI/4);c.fillRect(-r,-r,r*2,r*2);
      c.fillStyle='#280e0a';c.fillRect(-r*.58,-r*.58,r*1.16,r*1.16);
      if(kind==='wall'){c.rotate(-Math.PI/4);c.fillStyle=white;c.fillRect(-3,-4,6,8)}
    }else if(kind==='start'||kind==='ally'){
      c.rotate(1.01);
      c.lineWidth=4;c.strokeStyle='#0b1d30';
      c.beginPath();c.moveTo(0,-r*1.4);c.lineTo(r,r);c.lineTo(0,r*.52);c.lineTo(-r,r);c.closePath();c.stroke();c.fill();
    }else{
      c.rotate(-.55);c.fillStyle='#0f1d2c';c.fillRect(-31,-12,62,24);
      c.strokeRect(-31,-12,62,24);c.fillStyle=tint;
      for(let i=-22;i<28;i+=11)c.fillRect(i,-2,8,4);
    }
    c.restore();
  }
  sortie.phases.forEach((p,k)=>{
    if(p.type==='RUNWAY_RECOVERY')return;
    const coords=p.rings || p.zones || p.targets || p.enemies || p.rafts || [];
    if(p.tanker){
      marker(p.tanker,'ally','TIDE-6',k);
      route.push(p.tanker,{x:p.tanker.x,z:-6050});
    }
    if(p.assets)for(const v of p.assets){
      marker(v,'ally',v.callsign,k);route.push(v);
      marker({x:v.x,z:v.targetZ},'gate','SAFE',k);
    }
    for(const [i,src] of coords.entries()){
      const span=p.rings?140:180;
      const v=p.rings||p.zones?{...src,x:stationX(src,getFjordCenterX(src.z),span)}:src;
      const kind=p.rings?'gate':p.zones||p.rafts?'recon':p.enemies?'hostile':v.kind==='RADAR_DOME'?'wall':'strike';
      const label=p.rings?(i===0||i===coords.length-1?'GATE '+(i+1):''):v.callsign || v.id || ('TGT '+(i+1));
      marker(v,kind,label,k);
      if(!p.enemies)route.push(v);
    }
    if(p.enemies?.length) {
      const mid={x:0,z:0};
      for(const v of p.enemies){mid.x+=v.x/p.enemies.length;mid.z+=v.z/p.enemies.length}
      route.push(mid);
      if(p.assets)route.push({x:p.assets[0].x,z:p.assets[0].targetZ});
    }
  });
  if(land.type==='RUNWAY_RECOVERY')route.push(carrierOnly?carrier:base);
  const last=sortie.phases.length-1;
  marker(carrier,'deck','CV-14',carrierOnly?last:0);
  marker(base,'base','BOREAL AB',last);
  // In a catapult start the deck itself is the start marker. Put the
  // heading cue on the first leg so the landing strip remains recognisable.
  if(sortie.startState)marker(start,'start','INGRESS',0);
  else if(route[1])marker({x:route[1].x*.60,z:carrier.z*.4+route[1].z*.60},'start','',0);
  const tint=kind=>['hostile','wall','strike'].includes(kind)?red:kind==='start'?gold:cyan;
  for(const q of marks) {
    const color=tint(q.kind);
    if(['wall','hostile','strike','recon'].includes(q.kind)) {
      const r=q.kind==='wall'?114:q.kind==='recon'?53:q.kind==='hostile'?66:48;
      range(q.x,q.y,r,color,q.kind==='wall');
      if(q.kind==='wall') {
        range(q.x,q.y,r*.62,color);
        c.fillStyle='#ff63482d';c.beginPath();c.moveTo(q.x,q.y);
        c.ellipse(q.x,q.y,r,r*.82,-.52,2.68,3.38);c.fill();
      }
    }
  }
  c.lineJoin='round';
  c.beginPath();
  route.forEach((p,i)=>{
    const [x,y]=project(p);if(!i)c.moveTo(x,y);else c.lineTo(x,y);
  });
  c.lineWidth=13;c.strokeStyle='#081627d9';c.stroke();
  c.setLineDash([19,7]);c.strokeStyle=gold;c.lineWidth=6.5;c.stroke();c.setLineDash([]);
  for(let i=1;i<route.length;i++){
    const [x,y]=project(route[i-1]),[xx,yy]=project(route[i]);
    if((i===1&&!sortie.startState)||Math.hypot(xx-x,yy-y)<100)continue;
    c.save();c.translate((x+xx)*.5,(y+yy)*.5);c.rotate(Math.atan2(yy-y,xx-x));
    c.fillStyle=gold;c.beginPath();c.moveTo(12,0);c.lineTo(-7,10);c.lineTo(-7,-10);c.fill();c.restore();
  }
  // Label placement keeps the map usable for dense waves and avoids
  // drawing names over other markers, switches, scale or the compass.
  const occupied=marks.map(q=>[q.x-22,q.y-22,44,44]);
  occupied.push([0,0,850,170],[0,190,420,483],[0,H-126,W,126],[W-178,0,178,165],[790,627,530,255]);
  const close=(x,y,w,h)=>occupied.some(([a,b,d,e])=>a<x+w+6&&x<a+d+6&&b<y+h+6&&y<b+e+6);
  for(const q of marks){
    const {x,y,kind,label,phase}=q;
    const color=tint(kind), strong=focus===null||phase===focus;
    c.globalAlpha=strong?1:.49;
    if(focus===phase)range(x,y,37,white);
    glyph(x,y,kind,kind==='start'?24:kind==='gate'?12:17,color);
    if(!label)continue;
    c.font='800 24px Consolas,monospace';
    const w=c.measureText(label).width+26, h=39;
    const right=kind==='strike'||kind==='base'||kind==='recon' || phase%2!==0;
    const shifts=[[47,39],[-w-41,-75],[28,-87],[-w-52,35],[64,-33],[-w-68,-18],[22,87],[-w-29,-124]];
    for (const [dx,dy] of shifts) {
      const xx=x+(right?dx:-dx-w),yy=y+dy;
      if(xx<8||xx+w>W-8||yy<8||yy+h>H-8||close(xx,yy,w,h))continue;
      c.strokeStyle=color;c.lineWidth=1.8;c.beginPath();c.moveTo(x,y);
      c.lineTo(xx+w*.5,yy+h*.5);c.stroke();
      c.fillStyle='#04111df2';c.fillRect(xx,yy,w,h);c.fillStyle=color;
      c.fillRect(xx,yy,5,h);c.fillText(label,xx+14,yy+28);
      occupied.push([xx,yy,w,h]);break;
    }
  }
  c.globalAlpha=1;
  c.fillStyle='#02101ce3';c.fillRect(0,H-93,W,93);
  c.font='800 22px Consolas,monospace';
  for(const [i,txt] of ['INGRESS','ROUTE','HOSTILE','LANDING'].entries()) {
    const x=66+i*251;
    const color=[gold,gold,red,cyan][i];
    if(i===1){c.fillStyle=gold;c.fillRect(x-22,H-50,21,5);c.fillRect(x+7,H-50,17,5)}
    else glyph(x,H-48,['start','','hostile','deck'][i],13,color);
    c.fillStyle=white;c.fillText(txt,x+40,H-39);
  }
  c.fillStyle=white;c.fillText('1 KM',1122,H-54);c.fillRect(1120,H-39,104,5);
  c.fillRect(1120,H-47,4,8);c.fillRect(1220,H-47,4,8);
  c.save();c.translate(W-95,86);c.rotate(1.01);
  c.strokeStyle=white;c.lineWidth=2;c.beginPath();c.arc(0,0,42,0,Math.PI*2);c.stroke();
  c.fillStyle=white;c.beginPath();c.moveTo(0,-42);c.lineTo(13,24);c.lineTo(0,12);c.lineTo(-13,24);c.fill();c.restore();
  c.fillStyle=white;c.font='900 26px Arial';c.fillText('N',W-52,65);
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect();
    const x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height;
    const d=q=>Math.hypot(q.x-x,q.y-y);
    const near=marks.reduce((a,b)=>d(a)<d(b)?a:b);
    onFocus(d(near)<65?near.phase:null);
  };
}

const directives={
  TANKER_JOIN:'Match the hose using the cross and the closure tape. Hold 225 KT for four seconds.',
  RESCUE_DROP:'Fly 115–570 FT below 360 KT. Line up the splash circle, then press R or DROP.',
  CORRIDOR_RINGS:'Fly the centre 60% in the green speed band and avoid radar. Each clean gate after the first adds 1 point to your best chain, up to 5.',
  RECON_HOLD:'Stay within each scan zone. Watch speed and the searchlight sweep.',
  AIR_INTERCEPT:'Keep the target in the seeker circle. Fire on a solid lock.',
  STRIKE_TARGET:'Lock before firing. Use the ridges to break missile tracking.',
  ESCORT_ASSET:'Intercept the nearest threat to the tanker first.',
  RUNWAY_RECOVERY:'Gear and flaps down. Keep two reds and two whites on final.',
};

// Each theatre has a distinct squadron insignia. The five service stripes share
// the saved medal keys with the hangar, including campaigns started in v2.
const insignia=[
  'M2 6l11 3 3-6 3 6 11-3-6 9-6 4-2 9-2-9-6-4z M5 18l11 8 11-8',
  'M3 25l9-16 7 12 4-8 7 12z M18 5a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M9 22l3-6 3 6',
  'M3 22l9-12h7l10 12-13-5z M2 27q5-4 10-1t10 0t8 0 M11 3l2 4m8-5-3 5m9 0-4 3',
  'M2 26h28 M5 23V11h6v12m3 0V6h6v17m3 0V13h5v10M17 2v4m-1 5h2m-2 5h2',
  'M16 1v30 M3 8l26 16M3 24L29 8M10 5l6 5 6-5M10 27l6-5 6 5M3 15l6-2-1-7M24 26l-1-7 6-2',
  'M2 3l9 9 5-9 5 9 9-9-4 13-7 5-3 8-3-8-7-5z M2 20l10 5m18-5-10 5M16 11v7',
];
const roles=['LAUNCH','RACE','DUEL','BOMB','TRAP','EVADE','PHOTO','SEAD','ESCORT','RAID',
  'FLEET','DEFEND','REFUEL','BOMBER','STRIKE','SLALOM','RECON','JAMMER','DEFEND','EVAC',
  'RESCUE','DIVERT','CROSSWIND','VISUAL','RESCUE','ALERT','ACES','BREACH','CORE','RETURN'];
function showTheatres(arc,grades,onSelect) {
  const tabs=document.getElementById('ops-theatres');
  tabs.replaceChildren(...CAMPAIGNS.map((a,i)=>{
    const b=document.createElement('button'),ids=a.missions.map(missionId);
    b.type='button';b.style.setProperty('--signal',a.colour);
    b.setAttribute('aria-pressed',String(arc===i));
    b.title=a.region+' · '+ids.filter(id=>grades[id]).length+'/5 · '+ids.filter(id=>grades[id]==='S').length+' S · '+a.crest+' squadron';
    b.innerHTML='<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="'+insignia[i]+'"/></svg>'+
      '<span>'+a.name+'</span><div>'+ids.map(id=>'<i class="'+(grades[id]?'filled':'')+'" data-grade="'+(grades[id]==='S'?'S':'')+'"></i>').join('')+'</div>'+
      '<b>'+ids.filter(id=>grades[id]).length+'/5</b>';
    b.onclick=()=>onSelect(ids.find(id=>!grades[id])??ids[0]);
    return b;
  }));
}

export function plotOperations(sortie,grades,onSelect) {
  const support=document.getElementById('ops-support');
  support.hidden=!sortie.wingSupport&&!sortie.damaged&&!sortie.special;
  support.innerHTML=sortie.wingSupport
    ? '<b>KITE-2 &nbsp; / &nbsp; SUPPORT FLIGHT</b><span>2 decoys for cover. Spend either of two stores on a strike or 8 seconds of SAM suppression.</span>'
    : '<b>RIGHT FEED LEAK &nbsp; / &nbsp; H</b><span>Cut the right engine to save fuel. Fly home on one engine without afterburner.</span>';
  if(support.hidden&&sortie.campaign&&sortie.radioIntro?.text){
    support.hidden=false;
    const radio=document.createElement('b'),line=document.createElement('span');
    radio.textContent=sortie.radioIntro.callsign+'   /   INTEL';
    line.textContent=sortie.radioIntro.text;
    support.replaceChildren(radio,line);
  }
  if(sortie.code==='01'){
    support.hidden=false;
    support.innerHTML=document.body.classList.contains('touch-ui')
      ? '<b>FLIGHT SCHOOL &nbsp; / &nbsp; TAP PAUSE FOR HELP</b><span>Slide right throttle to 85%, tap CATAPULT and pull left stick down. Level at 10°, then tap GEAR and FLAP.</span>'
      : '<b>FLIGHT SCHOOL &nbsp; / &nbsp; P FOR KEYS</b><span>Hold Shift to 85% and press Space. Pull S as you leave the deck. Level off and retract gear (G) and flaps (F).</span>';
  }
  if(sortie.special){
    const trial=sortie.phases[0].timeTrial;
    let best=0;
    if(trial)try{best=Number(localStorage.getItem('rc_razor_pb_v1'))||0}catch{}
    const help=trial?['RAZOR RUN   /   '+(best?'BEST '+best.toFixed(2)+' S':'PAR 35 S'),'Fly one gate per pair. Take the low gold line for −2 s. Land to save your time.']:
      sortie.phases[0].tanker?['HOSE   /   225 KT','Close at 290 KT, brake inside 110 m. Hold the pip inside the green box to transfer 32% fuel.']:
        ['R   /   DROP',directives.RESCUE_DROP];
    if(sortie.damaged)help[1]='Cut the leaking feed with H. Stay below 500 FT and drop on the green cue.';
    support.innerHTML='<b>'+help[0]+'</b><span>'+help[1]+'</span>';
  }
  const select=document.getElementById('ops-sorties');
  const arc=sortie.arc??0;
  const campaign=CAMPAIGN_SORTIES.filter(v=>v.arc===arc);
  const others=CAMPAIGN_SORTIES.filter(v=>!v.campaign);
  showTheatres(arc,grades,onSelect);
  select.replaceChildren(...[...campaign,...others].map(s=>{
    const b=document.createElement('button');
    const prior=prerequisite(s,grades);
    b.type='button';b.title=s.title+(prior?' · Clear '+prior.code+' first':'');
    b.setAttribute('aria-label',s.code+' '+b.title);
    b.classList.toggle('preview-only',!!prior);
    b.setAttribute('aria-pressed',String(s.id===sortie.id));
    const role=roles[Number(s.code)-1]??(s.id==='endless'?'ENDLESS':'FREE');
    b.innerHTML=sortieSymbol(s)+'<b>'+s.code+'</b><small>'+role+'</small>'+(grades[s.id]?'<i>'+grades[s.id]+'</i>':prior?'<i class="lock-glyph"></i>':'');
    b.onclick=()=>onSelect(s.id);
    return b;
  }));
  const heading=document.getElementById('ops-chart-title');
  const cleared=career.filter(s=>grades[s.id]),stars=cleared.filter(s=>grades[s.id]==='S').length;
  const replays=cleared.filter(s=>grades[s.id]!=='S');
  const resume=career.find(s=>!grades[s.id]);
  const chasing=replays.some(s=>s.id===sortie.id);
  const target=chasing&&resume ? resume : replays.find(s=>s.id!==sortie.id);
  heading.innerHTML='<small>WIRE THREE &nbsp; // &nbsp; AIR OPERATIONS</small><b>6 CAMPAIGNS <em>/</em> 30 MISSIONS</b>'+
    '<strong>'+cleared.length+'/30 CLEARED <span>★ '+stars+' S-RANK</span> ∞ ENDLESS</strong>';
  if(target){
    const shortcut=document.createElement('button');
    const continuing=target===resume;
    shortcut.type='button';
    shortcut.textContent=(continuing?'RESUME ':'CHASE S / ')+target.code+' ↗';
    shortcut.title=continuing?'Return to '+target.title:'Earn one more fleet point with an S in '+target.title;
    shortcut.onclick=()=>onSelect(target.id);
    heading.querySelector('strong').append(shortcut);
  }
  const index=document.getElementById('ops-index');
  index.innerHTML='<b>'+sortie.code+'</b> '+(grades[sortie.id]?'BEST '+grades[sortie.id]:prerequisite(sortie,grades)?'PREVIEW':sortie.final?'FINALE':'BRIEFING')+
    (sortie.threat?'<span title="Threat '+sortie.threat+' out of five">THREAT '+[1,2,3,4,5].map(n=>'<i class="'+(sortie.threat>=n?'hot':'')+'"></i>').join('')+'</span>':'');
  const list=document.getElementById('ops-route');
  let focus=null;
  const choose=i=>{
    focus=focus===i?null:i;
    for(const [j,b] of [...list.querySelectorAll('button')].entries())b.setAttribute('aria-pressed',String(j===focus));
    drawChart(sortie,focus,choose);
    document.getElementById('ops-hint').textContent=focus===null?sortie.subtitle:directives[sortie.phases[focus].type];
  };
  list.replaceChildren(...sortie.phases.map((p,i)=>{
    const li=document.createElement('li'),b=document.createElement('button');
    b.type='button';b.innerHTML='<b>0'+(i+1)+'</b><span>'+p.label+'</span>';
    b.onclick=()=>choose(i);
    li.appendChild(b);return li;
  }));
  choose(null);
}
