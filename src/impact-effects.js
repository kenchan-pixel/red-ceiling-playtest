import * as T from '../vendor/three.module.min.js';
import { getTerrainHeight } from './terrain-generator.js';

// A fixed noise field produces coherent hot pockets and ash at the boundary.
// The same textures serve airbursts, missile hits and trailing wreckage.
export function plumeTexture(flame) {
  const c=document.createElement('canvas'),size=192;
  c.width=c.height=size;
  const context=c.getContext('2d');
  const image=context.createImageData(size,size);
  let seed=441;
  const tile=Float32Array.from({length:16384},()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const sample=(x,y)=>tile[(x&127)+((y&127)<<7)];
  const ease=t=>t*t*(3-2*t);
  const mix=(a,b,t)=>a+(b-a)*t;
  function noise(x,y) {
    const a=Math.floor(x),b=Math.floor(y),u=ease(x-a),v=ease(y-b);
    return mix(mix(sample(a,b),sample(a+1,b),u),mix(sample(a,b+1),sample(a+1,b+1),u),v);
  }
  const pixels=image.data;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    let u=2*x/size-1,v=2*y/size-1;
    const r=Math.hypot(u,v);
    let t=0,k=.32;
    u+=.23*noise(4*u,4*v);v+=.26*noise(3*u,5*v);
    for(let freq=4;freq<=96;freq*=2){
      t+=k*(noise(freq*u+13,freq*v)-.5);
      k*=.63;
    }
    const i=4*(y*size+x);
    const heat=Math.min(1,Math.max(0,.91-r+.85*t));
    if(flame) {
      pixels[i]=66+Math.min(1,heat*3.3)*189;
      pixels[i+1]=13+Math.pow(heat,1.28)*338;
      pixels[i+2]=6+Math.pow(heat,3.8)*330;
      pixels[i+3]=Math.min(1,heat*6,Math.max(0,1-r)*10)*255;
    } else {
      const brightness=172+218*t-38*v;
      pixels[i]=brightness;pixels[i+1]=brightness+6;pixels[i+2]=brightness+9;
      pixels[i+3]=Math.min(1,heat*2.75,(1-r)*6)*238;
    }
  }
  context.putImageData(image,0,0);
  const tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;
  return tex;
}

const up=new T.Vector3(0,1,0);

export function burst(controller,position,scale) {
  const blast=new T.Group(),shells=[],materials=[];
  blast.position.copy(position);
  const large=scale>=1.2;
  const flame=(map,additive=false)=>{
    const m=new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false,
      blending:additive?T.AdditiveBlending:T.NormalBlending});
    materials.push(m);
    return m;
  };
  const heat=flame(controller.smokeTex,true);
  heat.color.set(0xff842f);
  const flash=new T.Sprite(heat);
  flash.scale.setScalar(large?53:14);blast.add(flash);
  const ash=flame(controller.ashTex);
  ash.color.set(0x483d3d);
  const fire=flame(controller.fireTex);
  for(let i=0;i<(large?19:4);i++) {
    const a=i*2.39996323;
    const y=1-2*(i+.5)/(large?19:4);
    const r=Math.sqrt(1-y*y);
    const dir=new T.Vector3(r*Math.cos(a),y,r*Math.sin(a));
    const dark=i%3===0;
    const mote=new T.Sprite(dark?ash:fire);
    const length=dark?10.6:3.5+(i%5)*1.24;
    mote.position.copy(dir).multiplyScalar(length);
    mote.scale.setScalar(dark?21:11+5*Math.sin(i*4));
    mote.renderOrder=dark?0:1;
    blast.add(mote);
  }
  const heart=new T.Sprite(fire);
  heart.scale.setScalar(17);heart.renderOrder=2;blast.add(heart);
  const sparkMat=new T.MeshBasicMaterial({color:0xffc661,transparent:true,depthWrite:false,toneMapped:false});
  materials.push(sparkMat);
  const count=large?58:10;
  const sparks=new T.InstancedMesh(controller.sharedAssets.bulletGeo,sparkMat,count);
  const dummy=new T.Object3D();
  for(let i=0;i<count;i++){
    const angle=2.39996323*i;
    const dir=new T.Vector3(Math.cos(angle),Math.sin(angle),.7*Math.cos(i*4.3)).normalize();
    dummy.quaternion.setFromUnitVectors(up,dir);
    dummy.position.copy(dir).multiplyScalar(10+Math.abs(Math.sin(i*1.78))*21);
    dummy.scale.set(.32+.38*(i%3),.14+.66*((i*17)%26)/26,.31);
    dummy.updateMatrix();sparks.setMatrixAt(i,dummy.matrix);
    if(large&&i%8===0){
      const chip=new T.Mesh(controller.sharedAssets.shardGeo,controller.sharedAssets.shardMat);
      chip.scale.set(.45+(i%4)*.13,.2,1.5+(i%3)*.4);
      chip.position.copy(position);
      shells.push({chip,velocity:dir.multiplyScalar(35+Math.abs(Math.cos(i*49))*98),spin:3+i%8});
      controller.group.add(chip);
    }
  }
  blast.add(sparks);
  blast.scale.setScalar(.32*scale);
  controller.group.add(blast);
  let age=0;
  const maxTime=large?1.65:.42;
  return {
    tick(dt) {
      age+=dt;
      const t=age/maxTime;
      const growth=.32+1.1*(1-Math.exp(-t*4.8));
      blast.scale.setScalar(growth*scale);
      blast.position.y+=dt*scale*6;
      heat.opacity=Math.max(0,1-t*5.4);
      fire.opacity=Math.max(0,1.18-t*2.25);
      ash.opacity=Math.max(0,Math.min(.95,t*6,1.8-1.8*t));
      sparkMat.opacity=Math.max(0,1-t*2.65);
      sparks.scale.setScalar(1+1.32*t);
      for(const f of shells) {
        f.velocity.y-=dt*30;
        f.chip.position.addScaledVector(f.velocity,dt);
        f.chip.rotateX(dt*f.spin);f.chip.rotateY(4*dt);
      }
      if(t<1)return true;
      controller.group.remove(blast);
      for(const f of shells)controller.group.remove(f.chip);
      for(const m of materials)m.dispose();
      sparks.dispose();
      return false;
    },
    dispose(){sparks.dispose()},
  };
}

// Finite countermeasure packs and a break turn share a cooldown.
export function defensiveFan(controller,enemy,threat) {
  if(!enemy.alive||!enemy.countermeasures||enemy.defenceCooldown>0)return false;
  const root=enemy.mesh.root,assets=controller.sharedAssets;
  const side=new T.Vector3(1,0,0).applyQuaternion(root.quaternion);
  const normal=new T.Vector3(0,1,0).applyQuaternion(root.quaternion);
  const aft=new T.Vector3(0,0,1).applyQuaternion(root.quaternion);
  enemy.countermeasures--;
  enemy.defenceCooldown=6;
  enemy.evading=enemy.personality==='ACE'?.95:.58;
  enemy.evadeSide=enemy.velocity.x>0?-1:1;
  // Two banks of dispensers. Flares retain forward speed, then slow
  // under drag. A seeker can re-acquire after this short distraction.
  for (const bank of [-1,1]){
    for(let i=0;i<3;i++){
      const mesh=new T.Mesh(assets.flareGeo,assets.flareMat);
      mesh.scale.setScalar(.32);
      mesh.position.copy(root.position).addScaledVector(side,bank*1.22).addScaledVector(aft,4.75);
      const glow=new T.Sprite(assets.flareGlow);
      glow.scale.setScalar(17);mesh.add(glow);
      controller.group.add(mesh);
      const trail=controller.createMissileTrail('#ffb044',.42);
      trail.pushPoint(mesh.position);
      const velocity=enemy.velocity.clone().multiplyScalar(.54-i*.08)
        .addScaledVector(side,bank*(42+21*i)).addScaledVector(normal,(i-1)*34-12);
      const flare={hostile:true,mesh,velocity,trail,life:1.55,smokeTime:0};
      controller.flares.push(flare);
      if(threat && bank===enemy.evadeSide && i===2 && threat.mesh.position.distanceToSquared(root.position)>270**2){
        threat.seducedBy=flare;
        threat.spoofTime=enemy.personality==='ACE'?.36:.21;
      }
    }
  }
  return true;
}

// Retain a killed airframe as a ballistic object with no target or damage
// capability. The optional confirmation camera follows this live object.
export function fallingAirframe(controller,enemy) {
  const root=enemy.mesh.root;
  const velocity=enemy.velocity.clone().multiplyScalar(.77);
  velocity.y=Math.min(-10,velocity.y);
  const direction=velocity.clone().normalize();
  const right=new T.Vector3().crossVectors(direction,up).normalize();
  const camPoint=new T.Vector3();
  const offset=new T.Vector3();
  let age=0,smokeTime=0,show=true;
  return {
    name:enemy.callsign,
    get showing(){return show&&age<2.25},
    dismiss(){show=false},
    track(camera) {
      camPoint.copy(root.position).addScaledVector(direction,-11);
      camera.position.copy(camPoint).addScaledVector(right,54+age*9).addScaledVector(direction,-54+age*31);
      camera.position.y+=14+age*4;
      camera.up.set(0,1,0);camera.fov=29;camera.lookAt(camPoint);
    },
    tick(dt){
      age+=dt;smokeTime-=dt;
      velocity.y-=dt*24;
      root.position.addScaledVector(velocity,dt);
      root.rotateZ(dt*2.65);root.rotateX(-dt*.48);
      if(smokeTime<=0) {
        smokeTime=.046;
        offset.set(0,.31,4.4).applyQuaternion(root.quaternion).add(root.position);
        controller.spawnSmokePuff(offset,0x393539,8,3.1,controller.ashTex);
        controller.spawnSmokePuff(offset,0xffbc7b,4,.42,controller.fireTex);
      }
      const p=root.position;
      const hit=p.y<=Math.max(0,getTerrainHeight(p.x,p.z))+2;
      if(!hit&&age<4.3)return true;
      root.visible=false;show=false;
      if(hit)controller.spawnExplosion(p,1.4);
      return false;
    },
  };
}
