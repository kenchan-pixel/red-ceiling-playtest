import * as T from '../vendor/three.module.min.js';

import { buildMaintenanceDeck } from './maintenance-deck.js';

export class Hangar {
  constructor() {
    const scene = this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(34,1,.2,120);
    scene.background=new T.Color(0x0b1a2e);
    scene.fog=new T.FogExp2(0x243e5a,.013);
    scene.add(new T.HemisphereLight(0xe2f3ff,0x9bb6c5,1.28));
    for(const [x,y,z,c,p] of [[-2,11,-6,0xfff1da,2.45],[6,4,9,0x9ddaff,3.45],[-10,2,6,0xff712e,2.16]]){
      const light=new T.DirectionalLight(c,p);
      light.position.set(x,y,z);
      scene.add(light);
    }
    for (const [x,y,z,color,power] of [[8,5,-1,0x80d6ff,190],[-5,1,8,0xff812d,116],[5,5,14,0xffb756,90]]){
      const l=new T.PointLight(color,power,17);
      l.position.set(x,y,z);scene.add(l);
    }
    this.deck=buildMaintenanceDeck(scene);
    this.angle=0;
  }
  draw(sim){
    const {renderer,hud,playerMesh}=sim;
    const c=this.camera,w=hud.width,h=hud.height;
    let refresh=false;
    if(this.source!==playerMesh.root){
      if(this.jet)this.deck.room.remove(this.jet);
      this.source=playerMesh.root;
      this.jet=this.source.clone();
      this.jet.position.set(0,0,0);
      this.jet.rotation.set(0,0,0);
      this.jet.visible=true;
      this.jet.traverse(m=>{
        if(m.isSprite || m.name==='Jet exhaust' || m.name==='Airframe smoke')m.visible=false;
      });
      this.deck.room.add(this.jet);
      refresh=true;
    }
    const a=.89+this.angle;
    const d=Math.max(20.6,40.5/(w/h));
    const view=[w,h,a].join('/');
    if (refresh || this.view!==view) {
      // Slice the near wall away while orbiting outside the inspection bay.
      c.near=Math.max(.2,Math.min(d*.54,d-11));
      c.position.set(-Math.sin(a)*d,d*.33,-Math.cos(a)*d);
      c.lookAt(0,0,0);
      c.setViewOffset(w,h,-w*.156,h*.086,w,h);
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,w,h);
      this.deck.refresh(renderer,c,w,h);
      this.view=view;
    }
    renderer.render(this.scene,c);
  }
}
