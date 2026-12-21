// Sortie IDs survive the reordering from the original four- and twelve-sortie careers.
import { CAMPAIGN_SORTIES, AIRCRAFT_SPECS } from './missions-data.js';
import { campaignAwards } from './campaigns.js';

export const route = CAMPAIGN_SORTIES.filter(s=>s.campaign);
export function nextCampaignMission(id) {
  const i=route.findIndex(s=>s.id===id);
  return i>=0 ? route[i+1]?.id : undefined;
}
export function prerequisite(sortie, grades) {
  if (!sortie?.campaign || grades[sortie.id]) return null;
  const prior=route[route.findIndex(s=>s.id===sortie.id)-1];
  return prior&&!grades[prior.id] ? prior : null;
}
export const nextAssignment=grades=>route.find(s=>!grades[s.id])??route[route.length-1];

const SAVE='rc_fleet_v2';
export const ACE_KITS={
  'vx-17':{rank:3,title:'SELF-SEAL',effect:'70% less fuel lost to leaks',apply:s=>s.leakScale=.30},
  'ix-24':{rank:6,title:'FAST SEEKER',effect:'40% faster missile lock',apply:s=>s.seekerScale=1.4},
  'sx-09':{rank:9,title:'COLD SKIN',effect:'Radar exposure cut from 60% to 40%',apply:s=>s.radarStealthFactor=.40},
};
const costOf=n=>n*(n+1)/2;
export const flightCost=levels=>costOf(levels[0])+costOf(levels[1])+costOf(levels[2])+2*levels[3];
function safeBuild(src,id) {
  const values=Array.isArray(src?.[id])?src[id]:[];
  return [3,3,3,1].map((max,i)=>Number.isInteger(values[i])&&values[i]>=0&&values[i]<=max?values[i]:0);
}

// One ledger for the entire squadron. Legacy refits remain fitted. A pilot who
// spent the same credit on multiple jets can refund them or earn the difference.
export function fleetLedger(grades,session) {
  const cleared=route.filter(s=>grades[s.id]);
  const stars=cleared.filter(s=>grades[s.id]==='S').length;
  const points=cleared.length+stars;
  let saved=session;
  if(!saved)for(const key of [SAVE,'rc_mods_v1']){
    try{saved=JSON.parse(localStorage.getItem(key));if(saved&&typeof saved==='object'&&!Array.isArray(saved))break}catch{}
  }
  const builds={};
  let spent=0;
  for(const id of Object.keys(AIRCRAFT_SPECS)){
    const levels=safeBuild(saved,id);
    if(stars<ACE_KITS[id].rank)levels[3]=0;
    builds[id]=levels;
    spent+=flightCost(levels);
  }
  return {points,stars,builds,spent,left:Math.max(0,points-spent),patches:campaignAwards(grades).length};
}
export function refitPrice(ledger,id,i) {
  if(i===3)return ledger.stars>=ACE_KITS[id].rank&&!ledger.builds[id][3]?2:Infinity;
  const level=ledger.builds[id][i];
  return level<3?level+1:Infinity;
}
export function changeRefit(ledger,id,slot) {
  if(slot==='refund')ledger.builds[id]=[0,0,0,0];
  else if([0,1,2,3].includes(slot)&&refitPrice(ledger,id,slot)<=ledger.left) ledger.builds[id][slot]++;
  else return null;
  try{localStorage.setItem(SAVE,JSON.stringify(ledger.builds))}catch{}
  return ledger.builds;
}
export function outfittedJet(id,ledger) {
  const [engine,armour,tank,ace]=ledger.builds[id], base=AIRCRAFT_SPECS[id];
  const spec={...base,ammoFlare:base.ammoFlare+2*ledger.patches,acceleration:base.acceleration+engine*.08,
    armour:base.armour-armour*.06,tank:base.tank+tank*10};
  if(ace)ACE_KITS[id].apply(spec);
  return spec;
}
