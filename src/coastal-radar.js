import * as T from '../vendor/three.module.min.js';

// Emitter locations also drive the flight computer. Heights are metres above MSL.
export const RELAYS = [
  {id:'R1',x:306,z:-552,y:95,side:1},
  {id:'R2',x:-266,z:-1810,y:99,side:-1},
  {id:'R3',x:183,z:-4730,y:90,side:1},
  {id:'R4',x:-1072,z:-6870,y:110,side:-1},
  {id:'R5',x:657,z:-8480,y:102,side:1},
];

export function sweepAzimuth(time,index) {
  return time*.93+index*.77-.79;
}

export function relayHeight(x,z) {
  for(const s of RELAYS) {
    const dx=Math.abs(x-s.x), dz=Math.abs(z-s.z);
    if(dx<22 && dz<22) return s.y+19;
    if(dx<52 && dz<77) return dx<40 && Math.abs(dz-49)<17 ? 34 : 18;
  }
  return 0;
}

function dishGeometry() {
  const profile=[];
  for(let i=0;i<=10;i++) profile.push(new T.Vector2(i*2,.077*i*i));
  const shape=new T.LatheGeometry(profile,32);
  shape.rotateX(Math.PI*.37);
  return shape;
}

// Each installation shares one batch of structural steel, one of windows and
// one rotating antenna. No per-beam draw calls or procedural assets at runtime.
export function buildRadarChain(scene) {
  const frames=[],lights=[],rotors=[];
  const obj=new T.Object3D(), up=new T.Vector3(0,1,0);
  const snow=0xc3cbd0, steel=0x36485c, dark=0x15283d, red=0xc34023;
  const geometry=dishGeometry();
  const porcelain=new T.MeshStandardMaterial({color:0xe9e5d9,side:T.DoubleSide,roughness:.65});
  const lamp=new T.MeshBasicMaterial({color:0xff3322,toneMapped:false});
  const beacon=new T.SphereGeometry(1.45,8,5);
  for(const s of RELAYS) {
    const box=(x,y,z,w,h,d,color,lum=false)=>{
      obj.position.set(s.x+x*s.side,y,s.z+z);
      obj.rotation.set(0,0,0);
      obj.scale.set(w,h,d);
      obj.updateMatrix();
      (lum ? lights : frames).push([obj.matrix.clone(),color]);
    };
    const beam=(a,b,r,color)=>{
      const start=new T.Vector3(...a),end=new T.Vector3(...b);
      start.x*=s.side;end.x*=s.side;
      obj.position.copy(start).lerp(end,.5).add(new T.Vector3(s.x,0,s.z));
      obj.scale.set(r,start.distanceTo(end),r);
      obj.quaternion.setFromUnitVectors(up,end.sub(start).normalize());
      obj.updateMatrix();frames.push([obj.matrix.clone(),color]);
    };
    // Reinforced quay with service bridge and two striped stores.
    box(0,8,0,102,18,152,dark);
    box(0,17,0,104,2,154,snow);
    box(111,10,-20,128,4,11,steel);
    for(let i=0;i<5;i++) box(60+i*24,4,-20,5,11,8,dark);
    for(let k=-1;k<=1;k+=2) {
      box(8,25,k*49,62,15,29,steel);
      box(8,33,k*49,65,2,31,snow);
      box(-24,27,k*49,2,9,27,red);
      box(-25,28,k*49,1,2,23,0xffbd5e,true);
      for(let i=-1;i<=1;i++) box(8+i*17,26,k*64,13,4,1,0xffd690,true);
      for(let i=-2;i<=2;i++) box(i*24,11,k*76,5,22,4,steel);
    }
    for(let i=-6;i<=6;i++) {
      box(-51,9,i*12,3,20,3,steel);
      box(-51,20,i*12,2,1,2,0xff9f49,true);
    }
    // Open lattice trestle, alternating navigation stripes and observation deck.
    const top=s.y-13;
    for(let j=0;j<4;j++){
      const y=18+j*(top-18)/4, t=y+(top-18)/4;
      const r=14-1.6*j, R=r-1.6, tint=j%2 ? red : snow;
      for(const a of [-1,1]) for(const b of [-1,1]) {
        beam([a*r,y,b*r],[a*R,t,b*R],2.6,tint);
        beam([a*r,y,b*r],[-a*R,t,b*R],1.2,tint);
        beam([a*r,y,b*r],[a*R,t,-b*R],1.2,tint);
      }
      box(0,t,0,2*R+3,1.3,2*R+3,steel);
    }
    box(0,top+1,0,33,3,32,dark);
    box(0,top+5,0,25,5,24,steel);
    box(0,top+6,0,26,1.8,25,0xffbd63,true);
    box(0,top+8,0,30,1.4,29,snow);
    box(0,top+10,0,8,6,8,red);
    const rotor=new T.Group(), bowl=new T.Mesh(geometry,porcelain);
    rotor.add(bowl);
    const tip=new T.Mesh(beacon,lamp);
    tip.position.set(0,21,0);
    rotor.add(tip);
    rotor.position.set(s.x,s.y,s.z);
    rotor.rotation.y=-.79;
    scene.add(rotor);
    rotors.push(rotor);
    // Service cranes, gantry and corner lights.
    for(const sign of [-1,1]){
      const z=sign*58;
      box(-36,35,z,4,36,5,red);
      box(-36,52,z,11,5,8,steel);
      beam([-30,50,z],[-72,69,z],2.7,red);
      beam([-30,50,z],[-38,65,z],2,red);
      beam([-38,65,z],[-72,69,z],.75,dark);
      beam([-71,69,z],[-71,41,z],.5,dark);
      box(-71,41,z,3,3,3,0xffad33,true);
    }
  }
  const cube=new T.BoxGeometry();
  for (const entries of [frames,lights]) {
    const mat=entries===frames ? new T.MeshStandardMaterial({roughness:.74}) :
      new T.MeshBasicMaterial({toneMapped:false});
    const batch=new T.InstancedMesh(cube,mat,entries.length);
    entries.forEach(([matrix,color],i)=>{
      batch.setMatrixAt(i,matrix);
      batch.setColorAt(i,new T.Color(color));
    });
    scene.add(batch);
  }
  return time=>{
    for(let i=0;i<rotors.length;i++) rotors[i].rotation.y=sweepAzimuth(time,i);
    lamp.color.set(Math.sin(time*6)>.35 ? 0xffddd3 : 0xff2617);
  };
}
