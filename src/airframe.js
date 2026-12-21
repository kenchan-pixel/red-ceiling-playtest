import * as T from '../vendor/three.module.min.js';

// Sections are [station along Z, half width, half height, centre Y, centre X].
// The leading and trailing edges may follow different offsets on either side.
export function loft(sections, exponent=.9, radial=28) {
  const p=[], uv=[], index=[];
  const front=sections[0][0], length=sections.at(-1)[0]-front;
  const shape=t=>Math.sign(t)*Math.pow(Math.abs(t),exponent);
  sections.forEach(([z,w,h,y,x=0],row)=>{
    for(let i=0;i<=radial;i++){
      const a=i*2*Math.PI/radial-Math.PI/2;
      p.push(x+w*shape(Math.cos(a)),y+h*shape(Math.sin(a)),z);
      uv.push(i/radial,(z-front)/length);
      if(row && i){
        const d=p.length/3-1,c=d-1,b=d-radial-1,a0=b-1;
        index.push(a0,b,c,b,d,c);
      }
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Consolidate rigid parts by surface. Keep gear, control surfaces, weapons,
// strobes and nav lights outside this batch so they can move independently.
export function joinParts(parts) {
  const groups=new Map();
  for(const m of parts.children){
    m.updateMatrix();
    const src=m.geometry;
    const g=(src.index ? src.toNonIndexed() : src.clone()).applyMatrix4(m.matrix);
    if(!groups.has(m.material)) groups.set(m.material,{position:[],normal:[],uv:[]});
    const bucket=groups.get(m.material);
    for(const attr of Object.keys(bucket)) {
      const list=g.attributes[attr]?.array;
      if(list) for(const value of list) bucket[attr].push(value);
      else for(let i=0;i<g.attributes.position.count*2;i++) bucket[attr].push(0);
    }
  }
  parts.clear();
  for(const [mat,attrs] of groups) {
    const g=new T.BufferGeometry();
    for(const [name,data] of Object.entries(attrs)) g.setAttribute(name,new T.Float32BufferAttribute(data,name==='uv'?2:3));
    parts.add(new T.Mesh(g,mat));
  }
  return parts;
}

export function buildCentreBody(variant,hull,trim,graphite,glass) {
  const sweep=variant==='ix-24', delta=variant==='sx-09';
  const group=new T.Group();
  const metal=(color,roughness=.44,metalness=.27)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const skin=metal(delta ? '#384553' : sweep ? '#b6ccde' : '#869bae');
  const black=metal('#070d16',.7,0);
  const steel=metal('#8a919a',.3,.61);
  const ivory=metal('#dfebee');
  const visor=metal('#d69b48',.12,.5);
  const add=(geo,mat,x=0,y=0,z=0)=>{
    const m=new T.Mesh(geo,mat); m.position.set(x,y,z);group.add(m);return m;
  };
  const build=(stations,mat,exp)=>add(loft(stations,exp),mat);
  const tip=sweep?-9.6:-8.75;
  const section=delta?.61:.88;
  // Continuous radome, shoulder, spine and tail fairing.
  build([[tip,.015,.018,-.22],[tip+.75,.24,.17,-.17],[-6.9,.54,.35,-.1],
    [-5.88,.79,.49,-.06],[-5.45,.88,.54,-.04]],delta?graphite:skin,section);
  build([[-5.47,.88,.54,-.04],[-5.39,.9,.55,-.03]],graphite,section);
  build([[-5.4,.89,.55,-.03],[-4.75,.98,.67,.03],[-3.65,1.13,.78,.10],
    [-2.05,1.29,.87,.15],[-.5,1.77,.91,.19],[1.2,1.93,.87,.18],
    [2.75,1.82,.74,.14],[4.92,1.54,.64,.045],[5.82,1.34,.52,.01],
    [6.06,.03,.03,.0]],hull,section);
  build([[-2.8,.59,.22,.88],[-1.14,.82,.51,.88],[.12,.78,.45,.84],
    [1.3,.68,.34,.82],[3.95,.55,.22,.70],[5.0,.34,.12,.59],[5.9,.03,.03,.48]],skin);
  add(new T.CylinderGeometry(.018,.038,.71,8),steel,0,-.22,tip-.28).rotation.x=Math.PI/2;

  // Double curvature canopy with a sill, a framed forward windscreen,
  // ejection seat, pilot, visor and headrest under the transparent shell.
  const hood=[[-5.17,.035,.04,.48],[-4.63,.39,.33,.70],[-3.86,.60,.54,.94],
    [-3.12,.687,.62,1.04],[-2.4,.71,.61,1.07],[-1.6,.68,.53,1.07],
    [-.86,.59,.38,1.02],[-.28,.32,.16,1.03],[-.18,.05,.03,1.03]];
  build(hood,glass);
  build(hood.map(([z,r,,y])=>[z,r*1.04,.067,y-.024]),graphite);
  for(const i of [2,5]){
    const [z,w,h,y]=hood[i];
    const hoop=add(new T.TorusGeometry(1,.045,6,36,Math.PI),graphite,0,y,z);
    hoop.scale.set(w*1.014,h*1.014,1);
    hoop.rotation.x=-.26;
  }
  add(new T.BoxGeometry(.62,.63,.26),black,0,1.16,-2.13).rotation.x=.25;
  add(new T.SphereGeometry(.29,16,12),ivory,0,1.32,-2.68);
  add(new T.SphereGeometry(.255,16,8),visor,0,1.34,-2.8).scale.set(1,.56,.74);
  add(new T.BoxGeometry(.48,.13,.22),trim,0,1.48,-2.13);

  for(const s of [-1,1]){
    // Lateral bevels and paired inlet lips, narrowing into cylindrical turbines.
    const mirrored=(rows,mat,exp)=>build(rows.map(([z,w,h,y,x])=>[z,w,h,y,s*x]),mat,exp);
    mirrored([[-4.78,.08,.025,.09,.81],[-3.9,.43,.085,.15,1.22],
      [-2.1,.94,.16,.17,1.58],[-.42,1.29,.235,.13,1.76],
      [1.8,.93,.24,.08,1.72],[4.4,.67,.19,.06,1.31],[5.98,.2,.04,.03,1.23]],hull,.64);
    mirrored([[-3.52,.52,.40,-.22,1.48],[-3.28,.62,.52,-.21,1.52],
      [-1.5,.69,.66,-.12,1.56],[.64,.79,.71,-.045,1.33],
      [2.32,.82,.77,.0,1.14],[4.62,.81,.785,.02,.92],
      [5.74,.705,.705,.02,.78],[6.0,.61,.61,.02,.78]],skin,delta?.53:.78);
    mirrored([[-3.545,.01,.01,-.22,1.48],[-3.54,.49,.38,-.22,1.48],
      [-3.48,.535,.403,-.22,1.48]],black,.48);
    mirrored([[-3.56,.04,.017,.18,1.53],[-3.40,.61,.041,.215,1.53],
      [-2.13,.77,.036,.36,1.54]],trim,.6);
    for(let j=0;j<6;j++) {
      const rib=add(new T.BoxGeometry(.045,.16,.04),graphite,s*2.196,.1,-1.96+j*.123);
      rib.rotation.x=.43;
    }
    // Canted roots tie the swept vertical fins into the engine covers.
    mirrored([[2.03,.11,.08,.24,1.48],[3.4,.36,.35,.35,1.36],
      [4.72,.31,.46,.37,1.37],[5.68,.23,.26,.33,1.35],[6.52,.04,.027,.28,1.29]],hull,.9);
    for(const [z,r] of [[4.83,.794],[5.36,.741],[5.76,.7]]) {
      add(new T.TorusGeometry(r,.023,5,24),steel,s*(.92-(z-4.62)*.12),.02,z);
    }
    for(let j=0;j<8;j++) {
      const vent=add(new T.BoxGeometry(.36,.028,.057),graphite,s*.99,.797-j*.006,2.88+j*.12);
      vent.rotation.y=s*.26;
    }
  }
  return joinParts(group);
}

export function buildRailStore(body,band,metal) {
  const rack=new T.Group();
  const shell=new T.Mesh(loft([[-1.79,.012,.012,0],[-1.48,.09,.09,0],[-1.18,.11,.11,0],
    [1.38,.11,.11,0],[1.48,.08,.08,0]],1,10),body);
  rack.add(shell);
  for(const z of [-1.28,.94,1.37]) {
    const ring=new T.Mesh(new T.CylinderGeometry(.113,.113,.10,12),z>1 ? metal : band);
    ring.rotation.x=Math.PI/2;ring.position.z=z;rack.add(ring);
  }
  for(let i=0;i<4;i++){
    const fin=new T.Mesh(new T.BoxGeometry(.035,.24,.43),body);
    const a=Math.PI*.25+i*Math.PI*.5;
    fin.position.set(-Math.sin(a)*.18,Math.cos(a)*.18,1.18);
    fin.rotation.z=a;fin.rotateX(.47);rack.add(fin);
  }
  return joinParts(rack);
}
