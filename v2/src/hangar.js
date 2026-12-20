import * as T from '../vendor/three.module.min.js';

// A separate camera keeps inspection controls independent of flight and replay.
export class Hangar {
  constructor() {
    const scene = this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(36, 1, .1, 120);
    scene.background = new T.Color(0x172d46);
    scene.fog = new T.FogExp2(0x2f526e, .022);
    scene.add(new T.HemisphereLight(0xe2f6ff,0x62728d,1.8));
    for (const [x,y,z,c,p] of [[-5,12,-9,0xfff4da,3],[8,5,6,0x79cbff,4],[-8,3,2,0xff6143,2]]) {
      const l = new T.DirectionalLight(c,p);
      l.position.set(x,y,z);
      scene.add(l);
    }
    const steel=new T.MeshStandardMaterial({color:0x1c3145,metalness:.56,roughness:.48});
    const lamp=new T.MeshBasicMaterial({color:0xb3faff});
    const amber=new T.MeshBasicMaterial({color:0xff4a17});
    const cube=new T.BoxGeometry();
    function beam(x,y,z,w,h,d,m=steel){
      const b=new T.Mesh(cube,m);
      b.position.set(x,y,z);b.scale.set(w,h,d);scene.add(b);return b;
    }
    beam(0,-2.21,0,90,.4,90);
    const grid=new T.GridHelper(80,40,0x587485,0x384f65);
    grid.position.y=-1.998;scene.add(grid);
    for(const r of [9.8,10.1,13.5]){
      const ring=new T.Mesh(new T.RingGeometry(r,r+(r===9.8 ? .13 : .035),128),r===9.8?amber:lamp);
      ring.rotation.x=-Math.PI/2;ring.position.y=-1.984;scene.add(ring);
    }
    for(let i=0;i<60;i++){
      const a=i*Math.PI/30;
      beam(Math.sin(a)*10.55,-1.98,Math.cos(a)*10.55,.09,.016,i%5?.28:.65,i%5?lamp:amber).rotation.y=a;
    }
    for(let i=-4;i<=4;i++){

      for(const side of [-1,1]){
        beam(i*6,5,side*20,1.1,15,1);
        beam(i*6,4,side*19.43,.12,9,.1,lamp);
        beam(i*6+3,4,side*20,.32,13,1).rotation.z=.47;
        beam(side*21,5,i*6,1,15,1);
        beam(side*20.4,4,i*6,.1,9,.13,lamp);
        beam(side*20,1.7,i*6,.3,.13,5.4,amber);
        beam(i*6,1.7,side*19,.1,.15,.3,amber);
        beam(i*6,-1.97,side*14,4,.03,.11,lamp);
      }
      beam(i*6,11,0,.8,.7,44);
      beam(i*6,10.6,0,.15,.1,36,lamp);
    }
    for(const y of [0,6,8]){
      beam(0,y,20,48,.55,.8);beam(21,y,0,.8,.55,48);
    }
    const map=document.createElement('canvas');map.width=map.height=256;
    const ctx=map.getContext('2d'),falloff=ctx.createRadialGradient(128,128,0,128,128,128);
    falloff.addColorStop(0,'#000');falloff.addColorStop(.48,'#000b');falloff.addColorStop(1,'#0000');
    ctx.fillStyle=falloff;ctx.fillRect(0,0,256,256);
    const shade=new T.Mesh(new T.PlaneGeometry(14,21),new T.MeshBasicMaterial({map:new T.CanvasTexture(map),transparent:true,depthWrite:false,fog:false}));
    shade.rotation.x=-Math.PI/2;shade.position.y=-1.95;scene.add(shade);
    this.angle=0;
  }
  draw(sim){
    const {renderer,hud,playerMesh}=sim;
    if(this.source!==playerMesh.root){
      if(this.jet)this.scene.remove(this.jet);
      this.source=playerMesh.root;
      this.jet=this.source.clone();
      this.jet.position.set(0,0,0);this.jet.rotation.set(0,0,0);
      this.scene.add(this.jet);
    }
    const c=this.camera,w=hud.width,h=hud.height;
    const a=.94+this.angle;
    const d=Math.max(24,43/(w/h));
    c.position.set(-Math.sin(a)*d,d*.31,-Math.cos(a)*d);
    c.lookAt(0,0,0);c.setViewOffset(w,h,-w*.15,h*.045,w,h);
    renderer.render(this.scene,c);
  }
}
