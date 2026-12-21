import * as T from '../vendor/three.module.min.js';
import { loft, joinParts } from './airframe.js';

// TIDE-6 and the LIFELINE escort share an original high-wing transport.
// Wing sections are a spanwise loft rotated into the airflow.
export function tankerMesh(withHose=false) {
  const body=new T.Group();
  const enamel=(color,metalness=.23)=>new T.MeshStandardMaterial({color,roughness:.39,metalness});
  const ivory=enamel(0xc7d6e4), navy=enamel(0x203552), carbon=enamel(0x0b1721);
  const stripe=enamel(0x16adba), alloy=enamel(0x8495a6,.64);
  const lamp=color=>new T.MeshBasicMaterial({color,toneMapped:false});
  const aqua=lamp(0x65ffda),orange=lamp(0xff7938);
  function add(geometry,mat,x=0,y=0,z=0) {
    const m=new T.Mesh(geometry,mat);
    m.position.set(x,y,z);body.add(m);return m;
  }
  const shell=(sections,mat)=>add(loft(sections,.87,28),mat);
  shell([[-17,.1,.08,-.25],[-16.6,1.1,.86,-.16],[-15.7,1.72,1.24,0],
    [-14.4,2.1,1.72,.08],[-12,2.3,2.16,.23],[-8,2.35,2.3,.16],
    [7,2.35,2.3,.16],[9,2.18,2.09,.26],[12,1.79,1.6,.68],
    [16,.82,.74,1.61],[18,.09,.13,1.94]],ivory);
  shell([[-15.58,1.56,.16,.86],[-14,2.01,.52,1.17],[-12.78,2.07,.15,1.39]],navy);
  shell([[6,2.37,2.32,.16],[7,2.37,2.32,.16],[9,2.22,2.12,.26]],stripe);
  shell([[9.2,2.19,2.1,.3],[10.55,2.04,1.88,.48]],navy);
  for(const side of [-1,1]) {
    const panel=(sections,x,y,z,mat)=>{
      const wing=add(loft(sections,.66,12),mat,x,y,z);
      wing.rotation.y=side*Math.PI/2;
      return wing;
    };
    const wing=(s,w,h,d,y)=>[s,w,h,y,-side*d];
    panel([wing(0,3.65,.63,0,0),wing(4,3,.52,.75,-.21),wing(11,2.21,.34,3.36,-.83),
      wing(18.7,1.25,.18,6.38,-.99)],0,1.94,-2.8,ivory);
    panel([wing(18.68,1.26,.18,6.38,-.99),wing(19.4,1.02,.14,6.69,-.93),
      wing(20,.46,.083,7.2,.79)],0,1.94,-2.8,stripe);
    panel([wing(0,2.04,.28,0,0),wing(7.14,.81,.13,2.73,.33)],0,6.52,14.9,ivory);
    for(const x of [6.8,12.36]){
      const z=x===6.8?-3.05:-.64;
      const pod=add(loft([[-2.2,.96,1,0],[-1.2,1.1,1.14,0],[1.45,.93,.92,0],
        [2.37,.63,.64,0]],1,20),navy,side*x,-.18,z);
      const fan=add(new T.CircleGeometry(.94,20),carbon,side*x,-.18,z-2.21);
      fan.rotation.y=Math.PI;
      add(new T.TorusGeometry(.97,.094,6,22),alloy,side*x,-.18,z-2.19);
      add(new T.TorusGeometry(.65,.057,6,22),alloy,side*x,-.18,z+2.30);
      add(new T.CircleGeometry(.64,20),carbon,side*x,-.18,z+2.34);
      add(new T.BoxGeometry(.23,1.16,1.77),alloy,pod.position.x,.82,z+.72);
    }
    for(let j=0;j<13;j++)add(new T.BoxGeometry(.085,.34,.63),navy,side*2.321,.76,-9+j*1.12);
    add(new T.SphereGeometry(.18,7,6),side<0?orange:aqua,side*19.97,2.76,4.4);
  }
  // Horizontal stabilizer and vertical keel share the same tip station.
  const shape=new T.Shape();
  shape.moveTo(9.1,1);shape.lineTo(14.6,6.64);shape.lineTo(17.13,6.64);shape.lineTo(16.22,1.52);
  shape.closePath();
  const keel=add(new T.ExtrudeGeometry(shape,{depth:.34,bevelEnabled:false}),navy,.17);
  keel.rotation.y=-Math.PI/2;
  for(const y of [4.12,4.76])add(new T.BoxGeometry(.38,.30,3.36),stripe,0,y,14.9);
  add(new T.SphereGeometry(.19,8,6),aqua,0,6.83,16.8);
  if(withHose) {
    const lead=new T.CatmullRomCurve3([
      new T.Vector3(0,-1.3,8),new T.Vector3(0,-4.7,15),
      new T.Vector3(0,-7.57,24),new T.Vector3(0,-8,33.5)
    ]);
    add(new T.TubeGeometry(lead,25,.095,6,false),carbon);
    for(const d of [.15,.33,.51,.69,.87]) {
      const t=lead.getPoint(d);
      add(new T.SphereGeometry(.18,6,5),orange,t.x,t.y,t.z);
    }
    add(new T.TorusGeometry(1.55,.11,6,30),aqua,0,-8,35);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      const bar=add(new T.CylinderGeometry(.03,.045,2.18,5),ivory,.78*Math.cos(a),-8+.78*Math.sin(a),34.25);
      bar.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(Math.cos(a),Math.sin(a),1).normalize());
    }
  }
  return joinParts(body);
}

// Two straight refuelling runs per lap, connected by constant-radius turns.
// The hose and gate follow the tanker in its own frame, including on bends.
export function orbitAt(s) {
  const radius=315, north=-7690, south=-995, leg=south-north, arc=Math.PI*radius;
  let k=s%(2*(leg+arc));
  if(k<leg)return {x:0,z:south-k,h:0};
  k-=leg;
  if(k<arc){
    const h=k/radius;
    return {x:radius*(1-Math.cos(h)),z:north-radius*Math.sin(h),h};
  }
  k-=arc;
  if(k<leg)return {x:2*radius,z:north+k,h:Math.PI};
  const h=Math.PI+(k-leg)/radius;
  return {x:radius*(1-Math.cos(h)),z:south-radius*Math.sin(h),h};
}
