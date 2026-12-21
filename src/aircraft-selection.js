import { ACE_KITS, flightCost, refitPrice, route } from './pilot-career.js';
import { campaignAwards } from './campaigns.js';
import { AIRCRAFT_SPECS } from './missions-data.js';

// Planform silhouettes double as quick recognition marks on the flight board.
const outlines = {
  'vx-17':'M0 -47 Q5 -40 6 -27 L11 -18 12 -8 36 9 36 5 38 5 38 25 36 26 36 21 12 18 11 25 22 31 22 37 8 34 7 39 2 39 0 36',
  'ix-24':'M0 -48 Q5 -38 6 -22 L10 -15 12 -6 42 1 42 9 13 8 9 22 22 29 22 36 8 33 7 38 2 38 0 33',
  'sx-09':'M0 -47 L6 -28 18 -21 17 -17 8 -18 10 -14 33 7 40 20 29 25 15 23 22 33 10 36 6 32 3 38 0 35',
};

export function planform(id) {
  const line=outlines[id];
  return '<svg class="jet-plan" viewBox="-47 -49 94 90" aria-hidden="true"><g fill="currentColor">'+
    '<path d="'+line+'Z"/><path transform="scale(-1,1)" d="'+line+'Z"/></g>'+
    '<path stroke="#001925" stroke-width="2" opacity=".6" fill="none" d="M-7 29l-3 -15m17 15l3 -15M0 -31Q-6 -18 0 -11Q6 -18 0 -31"/></svg>';
}

const format = a => [a.abMaxKts,Math.round(a.maxRollRate*180/Math.PI),a.ammoMissile,
  a.tank,Math.round(a.acceleration*100),Math.round(100/a.armour)];
const ratings = [['SPEED',710,'KT'],['ROLL',192,'°/s'],['MISSILES',8,'IR'],
  ['TANK',155,'%'],['THRUST',148,'%'],['ARMOUR',150,'%']];

export function performanceBars(spec,compare=AIRCRAFT_SPECS[spec.id]) {
  const scores=format(spec), reference=format(compare);
  document.getElementById('bars').innerHTML=ratings.map(([key,max,units],i)=>{
    const v=scores[i], marker=Math.min(reference[i]*100/max,100);
    const delta=v-reference[i];
    return '<label>'+key+'<span style="--factory:'+marker+'%;--now:'+Math.min(100,v*100/max)+'%">'+
      '<meter min="0" max="'+max+'" value="'+v+'"></meter></span><b>'+v+
      '<small>'+units+'</small></b><i class="'+(delta<0?'loss':'gain')+'">'+(delta ? (delta>0?'+':'')+delta : '')+'</i></label>';
  }).join('');
  document.getElementById('bay-comparison').textContent=compare.id===spec.id
    ? 'FACTORY MARK' : 'VS  '+compare.code;
}

const kitIcons=[
  '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/>'+
    Array.from({length:8},(_,i)=>'<path d="M12 10q4 -3 1 -7" transform="rotate('+45*i+' 12 12)"/>').join(''),
  '<path d="M3 5l9 -3 9 3v7q0 6 -9 10q-9 -4 -9 -10zM7 13l5 -5 5 5M7 17l5 -5 5 5"/>',
  '<path d="M4 22V4q0 -2 2 -2h7q2 0 2 2v18M3 22h14M5 10h9M15 12q3 0 3 3v3q0 3 3 1V8l-3 -3"/>',
];

export function moduleSymbol(index) {
  return '<svg class="module-mark" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">'+kitIcons[index]+'</svg>';
}

export function inventory(spec) {
  const missiles=Array.from({length:8},(_,i)=>'<path class="'+(i<spec.ammoMissile?'loaded':'empty')+
    '" transform="translate('+(i*16)+' 0)" d="M6 0L9 6V20L12 28H0L3 20V6Z"/>').join('');
  return '<div class="bay-tally"><svg viewBox="0 0 126 28" aria-hidden="true">'+missiles+
    '</svg><b>'+String(spec.ammoMissile).padStart(2,'0')+' <small>IR</small></b></div>'+
    '<div class="bay-ammo"><b>'+spec.ammoGun+'</b> GUN &nbsp; <b>'+spec.ammoFlare+'</b> FLR</div>';
}

// The small loadout in the briefing and the hangar share the same aircraft,
// available points, price curve and pilot record.
export function displayRefits(spec,grades,fleet,openHangar,refitJet) {
  const {left,stars}=fleet,id=spec.id,levels=fleet.builds[id];
  const el = key => document.getElementById('ops-'+key);
  document.getElementById('bay-id').innerHTML='<small>CV–14 &nbsp; / &nbsp; HANGAR &nbsp; ◢◢◢</small><strong>'+spec.code+'</strong><b>'+spec.name+'</b><em>'+spec.role+'</em>';
  const patches=campaignAwards(grades);
  const career=route;
  const cleared=career.filter(v=>grades[v.id]).length;
  document.getElementById('bay-loadout').innerHTML=inventory(spec)+
    '<div class="service-record"><b>'+cleared+' / '+career.length+' CLEARED</b> &nbsp; '+patches.length+' / 6 PATCHES · +2 FLARES EACH'+
    '<div>'+career.map(v=>'<i class="'+(grades[v.id]?'earned':'')+'">'+(grades[v.id]||'')+'</i>').join('')+'</div></div>';
  const partNames=['ENGINE','ARMOUR','TANK'];
  const kit=ACE_KITS[id];
  const refit=document.getElementById('quick-refit');
  refit.innerHTML='<strong>HANGAR <em>/</em> UPGRADES ↗</strong>'+planform(spec.id)+
    '<small class="ace-state'+(levels[3]?' fitted':'')+'">'+(levels[3]?kit.title:stars<kit.rank?stars+'/'+kit.rank+' S':'ACE READY')+'</small>'+
    '<b>'+spec.code+' &nbsp; · &nbsp; '+left+' PT FREE</b>'+
    levels.slice(0,3).map((level,i)=>'<span>'+partNames[i]+'<i data-lv="'+level+'"></i>'+level+'/3</span>').join('');
  refit.onclick=openHangar;
  const cost=flightCost(levels);
  const deficit=Math.max(0,fleet.spent-fleet.points);
  document.getElementById('bay-refit').innerHTML='<b>FLEET</b> '+left+' PT &nbsp; <span>'+
    (deficit?'LEGACY · '+deficit+' PT OVER':'+1 CLEAR · +1 FIRST S')+'</span>';
  const refund=document.getElementById('refit-refund');
  refund.disabled=!cost;
  refund.textContent='REFUND '+spec.code+' / '+cost+' PT';
  refund.onclick=()=>refitJet('refund');
  const ace=document.getElementById('refit-ace');
  ace.disabled=refitPrice(fleet,id,3)>left;
  ace.classList.toggle('installed',!!levels[3]);
  ace.innerHTML='<b>✦ '+kit.title+'</b><span>'+kit.effect+'</span><strong>'+
    (levels[3]?'FITTED':stars<kit.rank?stars+' / '+kit.rank+' S MEDALS':'INSTALL · 2 PT')+'</strong>';
  ace.onclick=()=>refitJet(3);
  el('spec').textContent = spec.specialty+'  /  '+spec.missileSpeed+' m/s missile · '+Math.round(spec.maxRollRate*180/Math.PI)+'°/s roll';
  el('points').textContent = 'REFIT  /  '+left+' PT FREE  ·  Shared across the fleet. +1 per first clear and +1 per first S.';
  el('mods').replaceChildren(...['Accel '+Math.round(spec.acceleration*100)+'%', 'Damage taken '+Math.round(spec.armour*100)+'%', 'Tank '+spec.tank+'%'].map((label,i)=>{
    const b = document.createElement('button');
    const change = ['+8% ACCEL','−6% DMG','+10% TANK'][i];
    const price=refitPrice(fleet,id,i);
    const action=levels[i]===3?'MAX':change+' · '+price+' PT';
    b.innerHTML=moduleSymbol(i)+'<div><span>'+label+'</span><strong>'+partNames[i]+'</strong><i>'+('▰'.repeat(levels[i])+'▱'.repeat(3-levels[i]))+'</i> '+levels[i]+'/3<small>'+action+'</small></div>';
    b.title=label+' · '+action;
    b.disabled=price>left;
    b.onclick = ()=>refitJet(i);
    return b;
  }));
}
