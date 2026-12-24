// Stable mission IDs are save keys. Flight order can change without reassigning earned medals.
const CAMPAIGNS = [
  {name:'ARCTIC WINGS',region:'Boreal Strait',sector:'ARCTIC',colour:'#69ffda',missions:[1,15,2,3,4],crest:'WINGS',risk:[1,2,2,3,4]},
  {name:'DESERT STORMFRONT',region:'Sirocco Canyon',sector:'DESERT',colour:'#ffb158',missions:[17,18,6,7,19],crest:'JACKAL',risk:[2,2,3,3,4]},
  {name:'PACIFIC INFERNO',region:'Koru Caldera',sector:'PACIFIC',colour:'#ff7756',missions:[8,20,13,21,22],crest:'MANTA',risk:[3,3,2,4,5]},
  {name:'NEON SIEGE',region:'Meridian City',sector:'NEON',colour:'#dd94ff',missions:[23,5,24,25,26],crest:'GHOST',risk:[3,3,4,4,5]},
  {name:'WHITE SILENCE',region:'Hush Glacier',sector:'GLACIER',colour:'#a8e4ff',missions:[14,27,28,29,16],crest:'BEACON',risk:[2,3,4,4,5]},
  {name:'CRIMSON HORIZON',region:'Solstice Rift',sector:'CRIMSON',colour:'#ff5062',missions:[9,11,30,10,12],crest:'PHOENIX',risk:[4,5,5,5,5]},
];

const missionId = n=>'sortie-'+String(n).padStart(2,'0');

function assembleCampaigns(legacy, added) {
  const byId=new Map([...legacy,...added].map(s=>[s.id,s]));
  const line=CAMPAIGNS.flatMap((campaign,arc)=>campaign.missions.map((key,index)=>{
    const sortie=byId.get(missionId(key));
    const code=String(1+arc*5+index).padStart(2,'0');
    return {...sortie,code,campaign,arc,index,act:'OPS '+(arc+1),threat:campaign.risk[index],
      damaged:key===12 || key===27 || key===16, final:index===4};
  }));
  return [...line,byId.get('free-flight'),byId.get('endless')];
}

function campaignAwards(grades) {
  return CAMPAIGNS.filter(c=>c.missions.every(n=>['S','A','B','C'].includes(grades[missionId(n)])));
}

// Surveyed lines in metres. The terrain, flight chart and actual scoring gates
// share these stations. Each pass branches away from the original centreline.
const passes={
  SIROCCO:[[0,-430],[315,-1350],[795,-2450],[553,-3580],[-150,-4760],[-720,-5960],[-354,-7210],[0,-8410]],
  RIFT:[[0,-350],[-390,-1540],[-684,-2670],[-212,-3990],[8,-5310]],
  ICEFALL:[[0,-415],[-345,-1510],[-705,-2700],[-255,-4030],[447,-5270],[155,-6660],[0,-8100]],
  SPILLWAY:[[0,-555],[499,-2110],[710,-4050],[-95,-6160],[0,-8100]],
};
function stationX(def,axis,span){
  return def.easting??axis+Math.max(-span,Math.min(span,def.x??0));
}
function expeditionSorties({flight,trap,recover}) {
  const gateLine=(label,radarCeilingFt,points,opts={})=>({
    type:'CORRIDOR_RINGS',label,radarCeilingFt,...opts,
    rings:points.map(([x,y,z,radius=84])=>({x,y,z,radius})),
  });
  const pass=(name,label,cap,profile,opts)=>{
    const line=gateLine(label,cap,[],opts);
    line.rings=profile.map(([y,radius],i)=>{
      const [easting,z]=passes[name][i+1];
      return {easting,y,z,radius};
    });
    return line;
  };
  const recon=(label,radarCeilingFt,maxKts,locations)=>({
    type:'RECON_HOLD',label,radarCeilingFt,maxKts,
    zones:locations.map(([x,z,radius,holdSec],i)=>({id:'CAM-'+(i+1),x,y:105,z,radius,holdSec})),
  });
  const strike=(label,targets,ft=null)=>({type:'STRIKE_TARGET',label,radarCeilingFt:ft,
    targets:targets.map(([callsign,kind,x,z,hp=100])=>({callsign,kind,x,z,hp}))});
  const raid=(label,tag,threats,speedKts=440)=>{
    const p=flight(label,tag,threats);
    p.enemies.forEach((e,i)=>{
      const type=threats[i][4];
      if(type==='missile')Object.assign(e,{inbound:true,speedKts,hp:55});
      if(type==='bomber')Object.assign(e,{bomber:true,speedKts:260,hp:130});
      if(type==='optional')e.optional=true;
    });
    return p;
  };
  const base={...recover,requiredSite:'airbase',preferredSite:'airbase',label:'LAND ON THE NORTHERN RUNWAY'};
  const ops=[];
  function add(key,title,subtitle,weather,[y,z,speedKts,fuelStart,headingDeg=0],brief,phases,extra={}){
    ops.push({id:missionId(key),title,subtitle,weather,description:brief,locked:false,
      startMode:'AIRBORNE',startState:{x:0,y,z,headingDeg,speedKts},fuelStart,
      radioIntro:{callsign:extra.callsign||'CONTROL',text:brief},phases,...extra});
  }
  add(17,'DUST VEIL','Terrain masking · Descending radar line','DUSK_STRIKE',[145,-430,313,47],
    'Bank right into the sandstone fork. Turn left at gate two. The radar line drops 60 FT per gate.',
    [pass('SIROCCO','DESCEND SIX FENCES · EAST FORK',620,[
      [142,89],[118,87],[109,91],[94,85],[85,78],[70,69]],{stepFt:60}),base],{stealth:true});
  add(18,'GLASS NEGATIVE','Survey photography · Throttle control','HIGH_OVERCAST',[120,-520,260,49],
    'Read the east well then cross the canyon for the west well. Shoot below 550 FT and 240 KT.',
    [{...recon('SCAN BOTH WELLS · ≤240 KT',550,240,[]),zones:[
      {id:'EAST',easting:694,y:105,z:-2420,radius:329,holdSec:4},
      {id:'WEST',easting:-500,y:105,z:-5660,radius:355,holdSec:4.5}]},recover],
    {reconOnly:true,callsign:'SURVEY'});
  add(19,'SAND HAMMER','Find the relay · Bunker raid · Intercept','DUSK_STRIKE',[123,-610,261,64],
    'Scan the relay to expose the buried command post. Hold two missiles for the sentries.',
    [recon('DECODE RELAY · ≤270 KT',640,270,[[0,-2040,310,3]]),
      strike('SILENCE RADAR AND COMMAND', [['EYE','RADAR_DOME',130,-4200],['VAULT','CMD_BUNKER',-95,-5540,150]],670),
      {...flight('SPLASH BOTH SENTRIES','SAND',[[240,410,-8220],[-310,385,-8510,'ACE']]),radarCeilingFt:null},base],
    {wingSupport:true});
  add(20,'BREAKWATER','Fleet defence · Sea-skimming raid','ARCTIC_DAWN',[210,-910,362,53],
    'Three sea skimmers are racing for the carrier. Engage the lead missile first. No leaks.',
    [raid('STOP THREE ANTI-SHIP MISSILES','WAVE',[
      [-90,150,-4090,'PATROL','missile'],[210,204,-5920,'PATROL','missile'],[-205,171,-8090,'PATROL','missile']],390),trap],
    {wingSupport:true,callsign:'CV-14'});
  add(21,'HIGH TIDE','Stop both bombers · Ace optional','HIGH_OVERCAST',[775,-890,390,61],
    'The escort is a decoy. Stop both bombers before they reach the fleet. After that the choice is yours.',
    [raid('STOP BOTH BOMBERS · ACE OPTIONAL','MAUL',[
      [-210,780,-5250,'PATROL','bomber'],[370,1020,-7940,'PATROL','bomber'],[670,510,-4290,'ACE','optional']]),recover],
    {wingSupport:true,callsign:'FLEET'});
  add(22,'FIRELINE','Fleet counterstrike · Return to carrier','DUSK_STRIKE',[97,-600,349,54],
    'Hit both frigates low and stop their final missile salvo. Bring the jet back aboard.',
    [strike('SINK BOTH PICKET SHIPS <450 FT',[['REEF','NAVAL_FRIGATE',-65,-3270,125],['LAVA','NAVAL_FRIGATE',80,-4910,125]],450),
     {...raid('BREAK THE SALVO + ACE','RIPTIDE',[[-150,228,-8370,'PATROL','missile'],[155,240,-9340,'PATROL','missile'],[300,440,-7310,'ACE']],380),radarCeilingFt:null},trap],
    {wingSupport:true});
  add(23,'SKYLINE','Night slalom · River of lights','POLAR_NIGHT',[141,-515,285,55],
    'Trace the floodlit river. Cut power before the second turn. The towers are solid.',
    [gateLine('THREAD THE SIX SKY GATES',710,[
      [92,138,-1520,87],[-85,120,-2520],[-100,142,-3510],[92,163,-4640],[80,135,-5690],[-86,125,-7000]]),base],{stealth:true});
  add(24,'PINPOINT','Infiltration · Harbour relay','POLAR_NIGHT',[115,-630,281,56],
    'Photograph the jammer below the beams. Follow the river left past the towers to strike both uplinks.',
    [{...recon('MARK THE JAMMER · ≤260 KT',565,260,[[55,-2570,370,3.5]]),
      searchlights:[{x:300,z:-2250,speed:.48},{x:-310,z:-3070,speed:-.53}]},
      strike('CUT THE TWO UPLINKS',[['JAM','RADAR_DOME',-105,-4210],['LINK','RADAR_DOME',146,-6390]],520),recover],
    {stealth:true});
  add(25,'VECTOR ZERO','Two-wave missile defence · Night watch','POLAR_NIGHT',[255,-870,376,58],
    'Four incoming missiles in two pairs. Keep your nose north. Use the gun inside 600 metres.',
    [raid('STOP THE FIRST TWO SKIMMERS','PULSE',[[-135,210,-4540,'PATROL','missile'],[200,210,-6380,'PATROL','missile']],425),
     raid('STOP THE HIGH PAIR','ARC',[[-235,510,-8450,'PATROL','missile'],[345,605,-9400,'PATROL','missile']],475),trap],
    {wingSupport:true});
  add(26,'LAST LIGHT','Two transports · Blackout evacuation','POLAR_NIGHT',[480,-880,337,62],
    'Guard both evacuation flights. The lead transport is fast. Watch the slower wing over the city.',
    [{...flight('ESCORT BOTH TRANSPORTS','HUNTER',[[-490,490,-3550],[505,590,-4120],[60,690,-6330,'ACE']]),
       type:'ESCORT_ASSET',assets:[-1,1].map((d,i)=>({callsign:'LIFT-'+(i+1),x:d*120,y:425+i*55,z:-1690+i*240,targetZ:-8240,speedKts:235-i*16,hp:165}))},
     {...flight('COVER THE EXIT · TURN SOUTH','CUTLASS',[[-245,420,780,'ACE']],0)},trap],
    {wingSupport:true,callsign:'LIFT-2'});
  add(27,'DRY FEED','Ruptured fuel line · Single-engine divert','BLIZZARD',[235,-555,298,19],
    'Cut the right feed with H. Take the long east arm on one engine. Turn west at beacon two.',
    [pass('SPILLWAY','TAKE THE EASTERN SPILLWAY',null,[[200,125],[170,112],[151,109]]),base],
    {callsign:'ENGINEER'});
  add(28,'CROSSCUT','Gusting crosswind · Short carrier final','BLIZZARD',[123,2290,155,25],
    'Gusts cross the bow. Crab into the wind and ease out the drift over the wires. Use Q or E for yaw.',
    [trap],{gusts:true,configured:true,callsign:'MARSHAL'});
  add(29,'DEAD RECKONING','Navigation failure · Visual beacons only','BLIZZARD',[158,-415,288,43],
    'Radar dark. Start on 343°. Follow the west icefall, turn right at beacon two and left at four.',
    [pass('ICEFALL','NAV DARK · CROSS THE ICEFALL',null,[[165,97],[152,99],[159,96],[164,102],[164,94]]),base],
    {navOut:true,callsign:'BEACON'});
  add(30,'RED SHIFT','Three radar fences · Breakout strike','DUSK_STRIKE',[156,-350,335,60],
    'Descend through the western rift. Swing right at the second gate to line up the battery.',
    [pass('RIFT','BREAK WEST · DESCEND 100 FT PER GATE',690,[[142,90],[121,86],[102,83]],{stepFt:100}),
      strike('DESTROY THE RADAR AND BATTERY',[['FIRE','RADAR_DOME',-148,-5690],['ICE','SAM_BATTERY',95,-7030]],470),
      {...flight('DEFEAT THE RESPONSE PAIR','RED',[[-330,506,-9090,'ACE'],[385,375,-9680]]),radarCeilingFt:null},trap],
    {stealth:true,wingSupport:true});
  return ops;
}

const expeditionOrders={
  'sortie-17':['sx-09','Low signature between fences','Avoid radar exposure',g=>!g.mission.bonusLost],
  'sortie-18':['vx-17','Stable at camera speed','Photograph both wells in 55 s',g=>g.mission.scanTime<=55],
  'sortie-19':['vx-17','Heavy rounds for the vault','Keep at least 75% hull',g=>g.systems.hullPct>=75],
  'sortie-20':['ix-24','Catch the lead skimmer','Stop the salvo in 23 seconds',g=>g.mission.clearTime<=23],
  'sortie-21':['ix-24','Climb to the high bomber','Save two missiles',g=>g.systems.ammoMissile>=2],
  'sortie-22':['vx-17','Eight shots for five threats','Return on wire 3',(_,r)=>r.wire===3],
  'sortie-23':['sx-09','Fast roll through the towers','No radar exposure',g=>!g.mission.bonusLost],
  'sortie-24':['sx-09','Stay dark under the beams','Avoid radar and searchlights',g=>!g.mission.bonusLost],
  'sortie-25':['ix-24','Fast closure on high targets','Hold all flares and 90% hull',g=>g.systems.ammoFlare===g.spec.ammoFlare&&g.systems.hullPct>=90],
  'sortie-26':['vx-17','Extra rounds to cover both jets','Both transports at 75% health',g=>g.mission.escortAssets.every(a=>a.hp>=a.maxHp*.75)],
  'sortie-27':['vx-17','Efficient on one engine','Cut the leak and keep 8% fuel',g=>g.systems.engineIsolated&&g.systems.fuelPct>=8],
  'sortie-28':['vx-17','Stable at approach speed','Catch wire 3 with bank below 5°',(_,r)=>r.wire===3&&Math.abs(r.rollDeg)<5],
  'sortie-29':['ix-24','Fast transit between beacons','Clear the route in 45 s',g=>g.mission.routeTime<=45],
  'sortie-30':['vx-17','Eight shots for the battery and ace','Cross the fences undetected',g=>!g.mission.bonusLost],
};

export {
  CAMPAIGNS, missionId, assembleCampaigns, campaignAwards,
  passes, stationX, expeditionSorties, expeditionOrders,
};
