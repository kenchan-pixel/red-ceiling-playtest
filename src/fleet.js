// Borealis' flight deck is modelled in local metres. Repeated fittings share
// instance buffers so the flight and rear-view render passes stay light.
import * as T from '../vendor/three.module.min.js';

const steel='#657887',shadow='#273946',navy='#162334',paint='#dadfdf',rail='#98a9ac';
const cool='#94f8ff',warm='#ffc679',red='#ff4d47';
function outfitting(parent) {
  const component=new T.Object3D(),blocks=[],lights=[],domes=[];
  function shape(bucket,x,y,z,w,h,d,color,ax=0,ay=0,az=0){
    component.position.set(x,y,z);component.scale.set(w,h,d);
    component.rotation.set(ax,ay,az);
    component.updateMatrix();
    bucket.push([component.matrix.clone(),new T.Color(color)]);
  }
  function flush(){
    for(const [bucket,geo,mat] of [
      [blocks,new T.BoxGeometry(),new T.MeshStandardMaterial({metalness:.36,roughness:.55})],
      [lights,new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false})],
      [domes,new T.SphereGeometry(1,16,10),new T.MeshStandardMaterial({metalness:.12,roughness:.68})]
    ]){
      if(!bucket.length)continue;
      const mesh=new T.InstancedMesh(geo,mat,bucket.length);
      bucket.forEach(([m,col],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,col)});
      parent.add(mesh);
    }
  }
  return {box:(...a)=>shape(blocks,...a),lamp:(...a)=>shape(lights,...a),dome:(...a)=>shape(domes,...a),flush};
}

function beaconTexture() {
  const c=document.createElement('canvas');c.width=c.height=64;
  const g=c.getContext('2d'),glow=g.createRadialGradient(32,32,1,32,32,31);
  glow.addColorStop(0,'#ffffff');glow.addColorStop(.16,'#ffffff9a');
  glow.addColorStop(.48,'#ffffff31');glow.addColorStop(1,'#ffffff00');
  g.fillStyle=glow;g.fillRect(0,0,64,64);
  return new T.CanvasTexture(c);
}

function islandStencil(parent,deck) {
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#e3ebf0';ctx.textAlign='center';ctx.font='900 176px Arial, sans-serif';
  ctx.fillText('14',128,171,238);
  ctx.fillStyle='#ffe3a7';ctx.font='bold 25px Consolas,monospace';ctx.fillText('BOREALIS',128,213);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const mark=new T.Mesh(new T.PlaneGeometry(9.5,9.5),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  mark.position.set(24.5,deck+7.8,12.025);parent.add(mark);
  const port=mark.clone();port.rotation.y=-Math.PI/2;port.position.set(18.77,deck+7.4,1);
  parent.add(port);
}

function frigate(x,z,yaw){
  const escort=new T.Group();
  escort.position.set(x,0,z);escort.rotation.y=yaw;
  const {box,lamp,dome,flush}=outfitting(escort);
  const side=new T.Shape();
  side.moveTo(-7,-60);side.lineTo(-9,13);side.lineTo(-6,43);
  side.lineTo(0,67);side.lineTo(6,43);side.lineTo(9,13);side.lineTo(7,-60);side.closePath();
  const hull=new T.Mesh(new T.ExtrudeGeometry(side,{depth:8,bevelSize:.6,bevelThickness:.8,bevelSegments:1}),
    new T.MeshStandardMaterial({color:'#324555',roughness:.7}));
  hull.rotation.x=-Math.PI/2;hull.position.y=-1;escort.add(hull);
  box(0,11,-2,14,8,66,steel);
  box(0,16,-17,12,6,22,shadow);
  box(0,20,-16,14,2,18,rail);
  box(0,16,18,10,6,14,steel);
  box(0,29,-10,2,21,2,shadow);
  for(let i=0;i<3;i++)box(0,33-i*4,-10,7+i*3,.65,1.3,steel);
  dome(0,23,8,3.5,3.5,3.5,paint);
  box(0,10,-43,6,5,6,rail);box(0,13,-51,.7,.7,13,shadow,.13);
  for(let s of [-1,1]){
    for(let i=0;i<7;i++)lamp(6.1*s,18,-25+i*2.6,.24,1,1.9,i%3?warm:cool);
    for(let i=0;i<9;i++)lamp(s*6.6,8.3,14+i*5,.4,.4,.7,cool);
  }
  lamp(0,40,-10,1,1,1,red);flush();
  return escort;
}

export function fitBorealis(group,scene,deck,papi) {
  const {box,lamp,dome,flush}=outfitting(group);
  const glow=beaconTexture(),lenses=[];
  function lens(x,y,z,d,color,material=null){
    const mat=new T.SpriteMaterial({color,map:glow,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,opacity:.84});
    const sprite=new T.Sprite(mat);sprite.position.set(x,y,z);sprite.scale.setScalar(d);group.add(sprite);
    if(material)lenses.push([mat,material]);
  }
  for(let j=0;j<4;j++)lens(-20.2-j*3.1,deck+.72,81.3,5.2,paint,papi[j]);
  // Twin bridge galleries and warm flyco windows on the approach face.
  for(const [y,z,w] of [[deck+19,2.1,11]]){
    box(24.5,y,z,w,2.4,.78,navy);
    box(24.5,y+1.38,z,w+1,.34,2,steel);
    for(let j=0;j<7;j++)lamp(24.5+(j-3)*(w/7),y,z+.41,w/7-.22,1.35,.17,j%3?warm:cool);
  }
  for(let j=0;j<6;j++){
    const x=19+j*2.2;
    box(x,deck+15.15,13,.11,1.4,.12,rail);
  }
  box(24.5,deck+15.8,13,13,.1,.1,rail);
  for(const s of [-1,1]){
    for(let j=0;j<15;j++)box(24.5+s*6.95,deck+15,10-j*3.1,.14,1.5,.14,rail);
    box(24.5+s*6.95,deck+15.7,-12,.13,.13,48,rail);
    for(let j=0;j<10;j++)box(24.5+s*7.03,deck+24.9,-25+j*1.56,.24,2.1,.23,navy);
    box(24.5+s*4.2,deck+29,-11,2.7,4,2.7,steel);
    dome(24.5+s*4.2,deck+31.2,-11,2.55,2.55,2.55,paint);
    box(24.5+s*3.3,deck+35,-24,.28,16,.28,rail);
    for(let j=0;j<3;j++){
      box(24.5+s*1.75,deck+32+3*j,-15,.3,5,.33,rail,0,0,-s*.58);
      box(24.5,deck+33+3*j,-15,9-j*1.35,.48,1.6,shadow);
    }
    box(24.5+s*3,deck+23,6,2.8,15,3.5,shadow,.115);
    box(24.5+s*3,deck+30,6.9,3.4,1.4,4,navy,.115);
    lamp(24.5+s*6,deck+27.6,-9,.7,.7,.8,red);
    lens(24.5+s*6,deck+27.6,-8,5,red);
  }
  lamp(24.5,deck+43.6,-16,.8,.8,1,red);lens(24.5,deck+44,-16,7,red);
  flightDeckDetail(group,deck,{box,lamp,dome});
  islandStencil(group,deck);

  // Ribbed stern, lowered catwalk and landing lights aligned to the usable deck.
  box(0,11.3,154.6,43,7,4,navy);
  box(0,9.1,157,44,1.1,2.7,rail);
  box(0,3.5,154,44,1,1.7,shadow);
  for(let j=-9;j<=9;j++){
    const x=j*3.35;
    box(x,deck-2,160.16,2.9,1.95,.22,shadow);
    box(x,deck-1.62,160.4,2.6,.7,.38,navy);
    lamp(x,deck-.62,160.35,2.35,.38,.42,Math.abs(j)<=2?cool:j%2?red:warm);
    if(j%3===0)lens(x,deck-.54,160.9,3.6,j===0?cool:red);
    if(Math.abs(j)<=6){
      box(x,12.4,156.8,.43,5,.45,steel);
      lamp(x+1.5,13.8,156.9,1.8,.44,.22,warm);
    }
  }
  for(const s of [-1,1]){
    box(s*31,15.7,0,4,.77,302,steel);
    box(s*32.8,17.3,0,.18,.15,302,rail);
    for(let j=-15;j<=15;j++){
      const z=j*10;
      box(s*32.8,16.5,z,.17,1.6,.17,rail);
      box(s*26.5,12.7,z,1.25,13,.96,steel,0,0,-s*.77);
      lamp(s*31,deck+.1,z,.65,.22,1.4,z>32?cool:warm);
      lamp(s*13.4,deck+.055,z,.46,.1,1.8,z<0?'#fdd486':'#97ecd0');
      if(j%5===0)lens(s*31,deck+.6,z,4.2,z>32?cool:warm);
    }
    // Tow tractors stay behind the foul line on both sides of the bow.
    for(const z of [-123,-92,39]){
      const x=s*24;
      box(x,deck+.8,z,3.45,.98,5.4,'#d79735');
      box(x,deck+1.5,z-.55,3.2,1.26,1.55,shadow);
      for(const w of [-1,1])for(const h of [-1,1]){
        box(x+w*1.53,deck+.48,z+h*1.7,.75,.92,1.03,navy);
        if(h===1)lamp(x+w*1.14,deck+1,z+2.73,.48,.26,.15,warm);
      }
    }
  }
  flush();
  scene.add(frigate(-305,180,.43),frigate(404,385,-.27));
  return ()=>{for(const [mat,source] of lenses)mat.color.copy(source.color)};
}

// One vertex-coloured mesh for the sloped flight control gallery, folded wings
// and the stern. Local +Z faces the pilot coming up the groove.
function flightDeckDetail(group,deck,{box,lamp,dome}) {
  const xyz=[],rgb=[];
  const face=(colour,...poly)=>{
    const ink=new T.Color(colour);
    for(let i=2;i<poly.length;i++)for(const v of [poly[0],poly[i-1],poly[i]]){
      xyz.push(...v);rgb.push(ink.r,ink.g,ink.b);
    }
  };
  // Port and starboard bridge wings wrap around a raked, glazed centre bay.
  const bridge=(y,w,depth,accent)=>{
    const xl=24.5-w,xr=24.5+w;
    const border=[ [xl,depth-4.3],[xl,depth-1.8],[xl+2,depth],[xr-2,depth],[xr,depth-1.8],[xr,depth-4.3] ];
    const pt=(j,h,r=0)=>[border[j][0]+Math.sign(j-2.5)*r,deck+y+h,border[j][1]+r];
    for(let j=0;j<5;j++){
      face(steel,pt(j,-2,-1.6),pt(j+1,-2,-1.6),pt(j+1,-.62),pt(j,-.62));
      face('#1a3448',pt(j,-.62),pt(j+1,-.62),pt(j+1,1.1,.38),pt(j,1.1,.38));
      face(rail,pt(j,1.1,.38),pt(j+1,1.1,.38),pt(j+1,1.48,.5),pt(j,1.48,.5));
    }
    face(steel,...border.map((_,j)=>pt(j,1.46,.49)));
    box(24.5,deck+y-.69,depth-1.8,w*2,.3,3.6,shadow);
    const pane=(2*w-4)/8;
    for(let n=0;n<8;n++){
      lamp(xl+2+pane*(n+.5),deck+y+.21,depth+.24,pane-.19,1.13,.16,n%5===2?cool:accent,.21);
    }
    for(const s of [-1,1]){
      lamp(24.5+s*(w-.82),deck+y+.21,depth-.67,2,1.08,.16,accent,.21,s*.72);
      box(24.5+s*(w-.4),deck+y-1.56,depth-1.91,.24,1.9,2.35,shadow,.12,0,s*-.55);
      lamp(24.5+s*(w-.12),deck+y+1.61,depth-1.45,.35,.28,.35,s>0?red:cool);
    }
  };
  bridge(13,7.35,13.2,warm);
  bridge(24.76,7.15,-6.26,'#92dfff');
  for(const s of [-1,1]){
    // Platform supports and ladders frame the ship number and exhaust louvres.
    const x=24.5+s*5.31;
    box(x,deck+6.2,12.22,.48,11.8,.64,rail);
    box(x-s*.68,deck+3.28,12.14,.41,5.4,.23,shadow);
    for(let j=0;j<5;j++)box(x-s*.64,deck+1.15+j*.61,12.3,.69,.16,.23,steel);
    box(24.5+s*4,deck+17.9,8.3,.27,5.2,.3,rail);
    for(const y of [16.1,21.3]){
      if(s<0)box(24.5,deck+y,6.2,10.8,.44,7.34,steel);
      box(x,deck+y+.95,8.2,.2,2,.28,shadow);
    }
    for(let i=0;i<5;i++)box(24.5+s*3.0,deck+23.4+i*.91,8.18+i*.105,2.76,.32,.27,steel);
    box(24.5+s*5.72,deck+18.95,3.2,2.08,2.4,2.54,steel);
    dome(24.5+s*5.72,deck+20.36,3.2,1.7,1.81,1.7,paint);
    // Flaring stern quarter and a narrow rescue platform below the overhang.
    face('#425567',[s*21,2,153.1],[s*22,15.4,153.1],[s*31.6,15.8,157.1],[s*26.9,10.1,156.4]);
    box(25.8*s,14.8,154.1,9,1.18,9,steel);
    box(26.1*s,15.1,158.7,8.65,.42,.36,'#be9748');
    for(let j=0;j<4;j++)box(s*(23.33+j*1.72),15.87,158.75,.1,1.42,.14,rail);
    box(26.1*s,16.55,158.75,7.5,.15,.13,rail);
    box(20.5*s,6.8,156,.75,11,.58,steel,.2);
    box(17.7*s,8.44,157.74,4,.96,.5,shadow);
    for(let j=0;j<3;j++)lamp(s*(16.4+j*1.2),8.42,158.03,.64,.26,.12,warm);
  }
  box(24.5,deck+1.35,12.11,8.1,2.64,.4,shadow);
  box(24.5,deck+1.36,12.45,6.25,2.62,.39,steel);
  for(let i=-2;i<=2;i++)lamp(24.5+i*1.04,deck+2.07,12.67,.77,.47,.16,warm);
  box(0,1.27,153.4,43.8,1.12,1.4,'#9a3832');

  // Folded outer wings leave the landing strip and catapult lanes clear.
  for(const [px,pz,yaw,tip] of [[-24.75,12,.28,'#f55331'],[-24.75,-11,.28,'#e4b33d'],[-24.75,-34,.28,'#e4b33d'],[24.75,-59,-.28,'#f55331']]){
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const position=(x,h,z)=>[px+cs*x+sn*z,deck+h,pz+cs*z-sn*x];
    const panel=(col,...points)=>face(col,...points.map(v=>position(...v)));
    const slate='#86a2af',top='#c9d3d7';
    panel('#172531',[-2,.05,-6],[2,.05,-6],[5.1,.05,3.3],[2,.05,6.9],[-2,.05,6.9],[-5.1,.05,3.3]);
    const stations=[[-8.7,.05,1.87,1.8],[-3.1,1.07,2.98,1.14],[.5,1.84,2.66,1.24],[6.3,1.48,2.38,1.01]];
    for(const s of [-1,1]){
      for(let i=1;i<stations.length;i++){
        const [z,w,y,b]=stations[i-1],[Z,W,Y,B]=stations[i];
        panel(top,[0,y,z],[w*s,2,z],[W*s,2,Z],[0,Y,Z]);
        panel(steel,[w*s,2,z],[0,b,z],[0,B,Z],[W*s,2,Z]);
      }
      panel(slate,[s,1.95,-3.8],[4.3*s,1.87,1.3],[4.3*s,1.87,3.75],[s,2.05,3]);
      panel(top,[s*4.3,1.87,1.3],[s*5.1,4.62,2.94],[s*5.1,4.62,4.12],[s*4.3,1.87,3.75]);
      panel(tip,[s*5.1,4.62,2.94],[s*5.21,5.04,3.18],[s*5.21,5.04,4.1],[s*5.1,4.62,4.12]);
      panel(shadow,[s*1.1,2.22,2.3],[s*2.18,5.22,5.1],[s*2.18,5.22,6.5],[s*1.1,2.22,6.5]);
      panel(tip,[s*2.18,5.22,5.1],[s*2.33,5.77,5.54],[s*2.33,5.77,6.46],[s*2.18,5.22,6.5]);
      panel(rail,[s,1.85,4.1],[3.77*s,1.7,6.04],[3.77*s,1.7,7.25],[s,1.89,6.75]);
      dome(...position(s*.81,1.68,6.28),.72,.68,.49,navy);
      dome(...position(s*1.52,.48,2.2),.26,.5,.52,navy);
      box(...position(s*1.52,1.04,2.2),.19,1.18,.22,rail);
    }
    dome(...position(0,2.66,-3.14),.79,.94,2.44,'#214059',0,yaw);
    box(...position(0,.81,-4.76),.32,1.56,.34,shadow);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.computeVertexNormals();
  group.add(new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.69,metalness:.15,side:T.DoubleSide})));
}
