import * as T from '../vendor/three.module.min.js';
import { passes } from './campaigns.js';

const HIGH_TIDE={zenith:'#16356f',mid:'#5f5fa6',horizon:'#dc8178',sunDir:[-.115,.135,-.97],sunColor:'#ffa155',sunIntensity:5,
  hemiSky:'#8ea4e6',hemiGround:'#3b3159',rimColor:'#7fa6ff',rimIntensity:1.05,
  fogColor:'#8583b4',fogDensity:.000185,haze:.92,hazeColor:'#ff9a52',
  cloudCount:16,cloudBaseY:960,cloudOpacity:.34,cloudTint:'#f3b3a4',
  waterDeep:'#052a52',waterShallow:'#12789a',crosswindX:1.1,swell:.4};

// Every sector uses the same nautical datum and carrier approach. Inland relief,
// horizon, coastal geometry and the strike corridor belong to each theatre.
export function weatherForSortie(sortie,preset){
  const sector=sortie.campaign?.sector;
  const daylight=sortie.weather==='HIGH_OVERCAST'||sortie.weather==='ARCTIC_DAWN';
  const front=sortie.weather==='BLIZZARD';
  if(!sector||sector==='ARCTIC')return preset;
  const theme={
    DESERT:{zenith:'#193d65',mid:daylight?'#65a7c9':'#885d76',horizon:daylight?'#ffde9a':'#ff9853',
      sunDir:daylight?[-.61,.65,-.55]:[.21,.15,-.96],sunColor:'#ffcf89',sunIntensity:4.15,
      hemiSky:'#ffe3bd',hemiGround:'#913819',rimColor:'#ffc157',rimIntensity:.81,
      fogColor:daylight?'#d6ac82':'#ce8869',fogDensity:.000272,cloudCount:10,cloudOpacity:.17,
      waterDeep:'#0b4a56',waterShallow:'#3e9282',crosswindX:1.3},
    PACIFIC:{zenith:front?'#082b47':'#06346e',mid:daylight?'#1d96c1':'#c55043',
      horizon:daylight?'#f7f9cf':'#ffbd55',sunColor:daylight?'#ffedca':'#ffab6f',sunIntensity:daylight?4:3.7,
      sunDir:daylight?[-.45,.49,-.78]:[-.29,.12,-.97],hemiSky:'#a9dfff',hemiGround:'#34414e',
      fogColor:daylight?'#83c1ca':'#d88568',fogDensity:.000206,cloudBaseY:810,cloudOpacity:front?.6:.37,
      waterDeep:'#034464',waterShallow:'#04bc9e',crosswindX:front?4:1.1,swell:front?.9:.4},
    NEON:{zenith:'#070722',mid:'#30204f',horizon:'#e05b8c',sunColor:'#ff7497',sunIntensity:1.14,
      sunDir:[.09,.055,-.98],fogColor:'#412958',fogDensity:.00030,hemiSky:'#a1aeff',hemiGround:'#292859',
      rimColor:'#38dfff',rimIntensity:2.9,cloudBaseY:750,cloudOpacity:.35,waterDeep:'#090e2a',waterShallow:'#344784',crosswindX:.6},
    GLACIER:{zenith:'#183f65',mid:'#75badd',horizon:'#f0fbff',sunColor:'#e9faff',sunIntensity:front?1.94:2.85,
      fogColor:front?'#accbda':'#91bed5',fogDensity:front?.00048:.00024,rimColor:'#7ddaff',hemiSky:'#d7eeff',
      waterDeep:'#164868',waterShallow:'#4acbda',cloudBaseY:front?504:1150,cloudOpacity:front?.74:.32,
      crosswindX:sortie.gusts?5.2:front?2.1:.35,snowIntensity:front?.79:.18,auroraIntensity:.3},
    CRIMSON:{zenith:'#120c28',mid:'#5c1a42',horizon:front?'#e56856':'#ff885a',sunColor:'#ffb282',
      sunIntensity:2.5,fogColor:'#8d5261',fogDensity:front?.00032:.000225,hemiSky:'#c1bde4',hemiGround:'#392435',
      waterDeep:'#151f37',waterShallow:'#4b4963',rimColor:'#ff6b61',rimIntensity:1.36,
      auroraIntensity:1.82,crimson:true,cloudOpacity:front?.58:.23,snowIntensity:front?.49:0,crosswindX:front?3.4:0},
  }[sector];
  if(sector==='GLACIER'&&sortie.weather==='POLAR_NIGHT'){
    Object.assign(theme,{zenith:'#061332',mid:'#163867',horizon:'#519ba7',sunColor:'#8db6ed',sunIntensity:1.35,
      fogColor:'#345b7d',hemiSky:'#a3b8eb',hemiGround:'#132038',waterDeep:'#081933',waterShallow:'#186274',
      auroraIntensity:1.55,rimIntensity:1.28,snowIntensity:.22});
  }
  // HIGH TIDE is flown home into the last hour of light.
  if(sortie.id==='sortie-21')return {...preset,...theme,...HIGH_TIDE,auroraIntensity:0,snowIntensity:0,id:'HIGH_TIDE'};
  return {...preset,auroraIntensity:0,snowIntensity:0,...theme,id:sector+'-'+preset.id};
}

const peaks=[[-1450,-2860,1230,760],[1690,-4690,1360,860],[-2370,-7240,1720,1030],[1970,-8350,1260,729],[-2720,620,1250,760],[2640,-745,1050,570]];
const clamp=n=>Math.max(0,Math.min(1,n));
// Lower a continuous valley through the source height field. The sloping sides
// leave a full turn radius at each bend without flattening the ridges between
// the two channels. Only the common height mesh is changed, including collision.
function passDepth(points,x,z,halfWidth){
  if(z>points[0][1]||z<points.at(-1)[1])return 1;
  for(let i=1;i<points.length;i++){
    const [bx,bz]=points[i];
    if(z<bz)continue;
    const [ax,az]=points[i-1];
    const bank=ax+(bx-ax)*(z-az)/(bz-az);
    const f=clamp((Math.abs(x-bank)-halfWidth)/193);
    return f*f*(3-2*f);
  }
  return 1;
}
export function sculptRelief(type,x,z,h,axis){
  if(Math.abs(x)<560&&Math.abs(z+9800)<850)return h;
  if(type==='DESERT'){
    const wall=passDepth(passes.SIROCCO,x,z,212);
    if(h<0)return h;
    // The pale sandstone floor stays dry in the side arm. The harbour and
    // the central channel remain at their original nautical datum.
    h=Math.min(h,12+wall*h);
    const terrace=h/98;
    const bed=98*(Math.floor(terrace)+clamp(((terrace%1)-.12)*1.4)**.33);
    return 1.05*(.74*bed+.26*h)+clamp(h/115)*8*Math.sin(z*.074+x*.02);
  }
  if(type==='PACIFIC'){
    let top=-20;
    for(const [px,pz,r,elev] of peaks){
      const u=(x-px)/r,v=(z-pz)/r,dist=Math.sqrt(u*u+v*v);
      const radius=dist+.044*Math.sin(x*.012+z*.005)*Math.cos(z*.009);
      top=Math.max(top,Math.min(1-radius,.55+radius*1.86)*elev);
    }
    const reef=clamp((Math.abs(x-axis)-300)/260);
    return Math.max(-12,reef*(Math.max(h*.27-53,top+Math.max(h,0)*.066)+12)-12);
  }
  if(type==='NEON'){
    const shore=Math.abs(x-axis);
    const district=clamp((shore-239)/46)*clamp((-z-350)/340)*clamp((z+8500)/285);
    return Math.max(Math.min(h,12)+.45*Math.max(0,h-280)*clamp((shore-1050)/840),district*24-12);
  }
  if(h<=0)return h;
  if(type==='GLACIER')h*=Math.min(passDepth(passes.ICEFALL,x,z,204),passDepth(passes.SPILLWAY,x,z,200));
  if(type==='CRIMSON')h*=passDepth(passes.RIFT,x,z,215);
  if(type==='GLACIER')return h*(1.16+.65*Math.abs(Math.sin(z*.003+x*.006)))+Math.min(1,h/120)*Math.abs(Math.sin((z-x)*.038))*33;
  if(type==='CRIMSON')return h*(.86+.52*Math.abs(Math.sin(x*.007-z*.003)))+Math.min(h/100,1)*18*Math.sin(.052*z);
  return h;
}

function random(seed){
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
}
function batch(group,boxes,material){
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,boxes.length);
  const dummy=new T.Object3D();
  boxes.forEach(([x,y,z,w,h,d,color],i)=>{
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
    if(color)mesh.setColorAt(i,new T.Color(color));
  });
  group.add(mesh);
}

// Height and footprint are shared by the city batches and collision queries.
const blocks=new Map();
export function cityRoof(x,z){
  const row=blocks.get(Math.round(-z/110));
  let highest=0;
  if(row)for(const b of row)if(Math.abs(x-b.x)<b.w*.5&&Math.abs(z-b.z)<b.d*.5)highest=Math.max(highest,b.y);
  return highest;
}

export function meridianCity(center){
  const root=new T.Group(),rand=random(4317);
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=512;
  const p=canvas.getContext('2d');
  p.fillStyle='#061125';p.fillRect(0,0,128,512);
  for(let i=0;i<8;i++)for(let y=4;y<512;y+=12){
    const f=rand();
    p.fillStyle=f<.39?'#101731':f<.76?'#48638b':f<.92?'#9dc9ff':'#ffcc85';
    p.fillRect(i*16+2,y,10,6);
  }
  for(let y=80;y<512;y+=160){p.fillStyle='#071128';p.fillRect(0,y,128,9)}
  const facade=new T.CanvasTexture(canvas);
  facade.colorSpace=T.SRGBColorSpace;facade.anisotropy=4;
  const buildings=[],caps=[],lights=[],signs=[[],[],[]];
  // Etched electroluminescent facades are tinted per district in the same
  // batches as their tower. The cut-outs read as windows from the river.
  const signMap=style=>{
    const panel=document.createElement('canvas');panel.width=128;panel.height=512;
    const c=panel.getContext('2d');
    const fade=c.createLinearGradient(0,0,128,0);
    fade.addColorStop(0,'#48536e');fade.addColorStop(.085,'#181c37');
    fade.addColorStop(.71,'#12152c');fade.addColorStop(1,'#48536e');
    c.fillStyle=fade;c.fillRect(0,0,128,512);c.lineJoin='bevel';
    c.strokeStyle='#efffff';c.lineWidth=4;c.strokeRect(5,7,118,498);
    c.shadowBlur=15;c.shadowColor='white';
    c.beginPath();c.arc(64,98,39,0,Math.PI*2);c.lineWidth=5;c.stroke();
    c.beginPath();c.moveTo(21,114);c.lineTo(64,72);c.lineTo(106,114);c.stroke();
    c.beginPath();c.moveTo(21,124);c.lineTo(64,92);c.lineTo(106,124);c.stroke();
    c.fillStyle='#fff';c.shadowBlur=5;
    if(style===0){
      for(let i=0;i<7;i++){
        const y=159+i*39;
        c.beginPath();c.moveTo(23,y);c.lineTo(64,y+21);c.lineTo(105,y);c.lineWidth=9;c.stroke();
      }
    }else if(style===1){
      c.font='italic 900 63px Arial';c.textAlign='center';
      for(const [i,ch] of Array.from('NORTH').entries())c.fillText(ch,62,207+i*58);
    }else{
      for(let i=0;i<21;i++){
        const y=166+i*12;
        c.fillRect(54+29*Math.sin(i*.45),y,20,6);
        c.fillRect(54-29*Math.sin(i*.45),y,20,6);
      }
    }
    c.shadowBlur=0;
    for(let x=23;x<103;x+=8)c.fillRect(x,461,4,19);
    c.fillStyle='rgba(1,5,13,.39)';
    for(let y=0;y<512;y+=5)c.fillRect(0,y,128,2);
    const tex=new T.CanvasTexture(panel);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
  };
  const palette=[0x33dffa,0xef498e,0x718fff,0xffad58,0x63ffc9];
  for(let k=7;k<74;k++){
    const z=-k*110;
    const row=[];blocks.set(k,row);
    for(const side of [-1,1])for(let i=0;i<7;i++){
      if(rand()<.14)continue;
      const x=center(z)+side*(292+104*i+rand()*12);
      const h=(43+rand()**2*300)*(1+Math.cos(z*.00255)*.19);
      const y=h+12,w=52+rand()*38,d=47+rand()*42;
      const accent=palette[Math.floor(rand()*palette.length)];
      buildings.push([x,(y-5)*.5,z,w,y+5,d,rand()>.44?0xc8f4ff:0xffa7bf]);
      caps.push([x,y+1,z,w+2,3,d+2,0x0b1528]);
      lights.push([x,y-4,z,w+1.5,2.2,d+1.5,accent]);
      if(h>178){
        caps.push([x,y+7,z,w*.64,12,d*.63,0x182542]);
        const facadeX=x-side*(w*.5+.54);
        const type=(k+3*i+(side>0?2:0))%4;
        if(type<3)signs[type].push([facadeX,y*.55,z,1.1,h*.76,d*.76,accent]);
        for(const edge of [-1,1])lights.push([facadeX,y*.54,z+edge*d*.48,1.28,h*.87,1.47,accent]);
        if(type===3){
          for(let j=0;j<5;j++)lights.push([x,y-16-j*9,z,w+1.3,1.8,d+1.3,accent]);
        }
        lights.push([x,y+18,z,2,12,2,0xff4d59]);
      }
      // Collision uses the stepped rooftop rather than an invisible slab above it.
      row.push({x,z,w,d,y:y+2.5});
      if(h>178)row.push({x,z,w:w*.64,d:d*.63,y:y+13});
      if(i===0){
        caps.push([x-side*17,10,z,w+44,10,d+4,0x202d43]);
        lights.push([x-side*(w*.5+38),14,z,2,2,d+4,accent]);
      }
    }
    for(const side of [-1,1])lights.push([center(z)+side*262,13,z,3,2,82,k%4===0?0xff3a8a:0x40c8ff]);
  }
  for(const [style,boxes] of signs.entries())batch(root,boxes,new T.MeshBasicMaterial({map:signMap(style),toneMapped:false}));
  batch(root,buildings,new T.MeshBasicMaterial({map:facade,toneMapped:false}));
  batch(root,caps,new T.MeshBasicMaterial({toneMapped:false}));
  batch(root,lights,new T.MeshBasicMaterial({toneMapped:false}));
  return root;
}

export function volcanicPlumes(){
  const group=new T.Group(),rand=random(209);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const p=canvas.getContext('2d'),gradient=p.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'#fff');gradient.addColorStop(.46,'rgba(255,255,255,.71)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  p.fillStyle=gradient;p.fillRect(0,0,96,96);
  const map=new T.CanvasTexture(canvas);
  const ash=new T.SpriteMaterial({map,color:0x322938,transparent:true,opacity:.32,depthWrite:false});
  const flame=new T.SpriteMaterial({map,color:0xff5a19,transparent:true,blending:T.AdditiveBlending,opacity:.86,depthWrite:false});
  for (const [x,z,r,elev] of peaks){
    const y=elev*.735;
    for(let i=0;i<26;i++){
      const t=i/25,smoke=new T.Sprite(i<4?flame:ash);
      const size=r*(.14+t*.32);
      smoke.position.set(x+t*t*540+(rand()-.5)*size*.59,y+elev*t*.83,z+(rand()-.5)*size*.38);
      smoke.scale.set(size,size,1);group.add(smoke);
    }
  }
  return group;
}
