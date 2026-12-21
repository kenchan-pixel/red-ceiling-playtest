import * as T from '../vendor/three.module.min.js';

// A painted, burnished deck. Reflections are redrawn only while rotating
// the inspection camera, changing the loadout or resizing the viewport.
function paintDeck() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const ctx=canvas.getContext('2d');
  let n=7546;
  const rand=()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);
  ctx.fillStyle='#435061';ctx.fillRect(0,0,2048,2048);
  for(let y=0;y<2048;y+=64)for(let x=0;x<2048;x+=128) {
    ctx.fillStyle='rgba(10,19,27,'+rand()*.21+')';
    ctx.fillRect(x,y,128,64);
    ctx.strokeStyle='#26313c';ctx.lineWidth=1;ctx.strokeRect(x,y,128,64);
    for(const u of [4,122])for(const v of [4,58])ctx.fillRect(x+u,y+v,2,2);
  }
  ctx.translate(1024,1024);
  ctx.strokeStyle='#cfa34c';ctx.lineWidth=5;
  ctx.strokeRect(-503,-484,1006,968);
  ctx.fillStyle='#d6d9d9';
  for (let s of [-1,1]) {
    for(let i=0;i<26;i++)ctx.fillRect(s*520-7,i*40-500,14,3);
    ctx.fillRect(s*465,-477,4,954);
    ctx.fillRect(s*480,-261,270,6);
    for(let i=0;i<15;i++){
      ctx.save();ctx.translate(-458+i*63,s*510);ctx.transform(1,0,-.44,1,0,0);
      ctx.fillStyle='#c1873e';ctx.fillRect(0,0,33,17);ctx.restore();
    }
  }
  ctx.strokeStyle='#d8e1de';ctx.lineWidth=3;ctx.setLineDash([47,8,6,8]);
  ctx.beginPath();ctx.arc(0,0,420,0,Math.PI*2);ctx.stroke();
  ctx.setLineDash([]);
  for (let i=0;i<96;i++){
    ctx.rotate(Math.PI/48);
    ctx.fillStyle=i%8?'#d4dce1':'#fbb240';
    ctx.fillRect(0,427,i%8?2:7,i%8?8:23);
  }
  ctx.fillStyle='#efbc52';
  ctx.font='900 55px Arial';ctx.textAlign='center';ctx.fillText('14',0,385);
  ctx.strokeStyle='#0c1921';ctx.globalAlpha=.12;
  for(let j=0;j<3100;j++){
    ctx.lineWidth=rand()*1.5;
    const x=rand()*2048-1024,y=rand()*2048-1024;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*70-35,y+rand()*50-25);ctx.stroke();
  }
  for(let j=0;j<55;j++) {
    ctx.lineWidth=2+rand()*6;
    ctx.globalAlpha=.035+rand()*.10;
    ctx.beginPath();ctx.arc(rand()*1200-640,rand()*1500-780,rand()*400+100,rand(),2.7);ctx.stroke();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

function bulkheadSign(text) {
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=320;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#20344c';ctx.fillRect(0,0,768,320);
  ctx.fillStyle='#ff6927';ctx.fillRect(0,13,746,7);
  ctx.font='900 276px Arial';ctx.fillStyle='#bbc9ce';
  ctx.fillText(text,8,264);
  ctx.font='900 46px Arial';ctx.fillStyle='#fc9d44';
  ctx.fillText('CV – 14',382,157);
  ctx.fillStyle='#b6d1db';ctx.fillText('AIR WING',382,211);
  ctx.fillRect(382,233,287,8);
  ctx.fillStyle='#0f1b27';
  for(let x=0;x<768;x+=64)ctx.fillRect(x,0,2,320);
  for(let y=0;y<320;y+=38)ctx.fillRect(0,y,768,2);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.Mesh(new T.PlaneGeometry(8.8,3.7),new T.MeshBasicMaterial({map,toneMapped:false}));
}

function workshop() {
  const room=new T.Group(),matrix=new T.Object3D();
  const beams=[],lamps=[];
  const steel=0x324255,slate=0x1e2e41,ink=0x131d2d,ice=0xb8ccde,orange=0xc15d17;
  const box=(x,y,z,w,h,d,color=steel,glow=false,rot=0)=>{
    matrix.position.set(x,y,z);matrix.scale.set(w,h,d);matrix.rotation.set(0,0,rot);matrix.updateMatrix();
    (glow?lamps:beams).push([matrix.matrix.clone(),color]);
  };
  for(const s of [-1,1]){
    box(0,5,s*18,42,14,.55,slate);
    box(s*20,5,0,.5,14,36,ink);
    for(let i=-4;i<=4;i++){
      const x=i*4.3;
      box(x,4.1,s*17.56,.46,12.2,.75);
      box(x,2.5,s*17.11,.096,8.8,.08,ice);
      box(x,4.82,s*17.16,.92,.73,.58,orange);
      box(x,5.26,s*16.96,1.1,.106,.5,0xf5b43a,true);
      if(i<4) {
        box(x+2.15,6.65,s*17.46,.32,5.57,.29,steel,.0,-.78);
        box(x+2.15,2.05,s*17.66,3.75,5.93,.21,i%2?0x495564:0x3d5063);
        box(x+2.15,.74,s*17.44,3.75,.18,.28,orange);
        for(let j=0;j<5;j++) {
          box(x+.67+j*.735,5.81,s*17.46,.64,1.07,.25,0xa7dbfa,true);
          box(x+.67+j*.735,6.78,s*17.46,.64,.68,.25,0x5281ac,true);
          box(x+.67+j*.735,2.8,s*17.39,.063,3.23,.13,steel);
        }
        box(x+2.15,1.5,s*15.25,3.9,.113,.21,0xfcd695,true);
        box(x+2.15,1.5,s*15.3,4,.36,.43,ink);
        box(x+2.15,-.26,s*16,3.88,2.53,2.5,ink);
        for (let j=0;j<14;j++) box(x+.41+j*.27,-.21,s*14.72,.13,2.31,.03,slate);
      }
      const z=i*3.9;
      box(s*19.7,4,z,.7,13,.35,steel);
      box(s*19.27,5.35,z,.11,10,.09,ice);
      box(s*19.17,2.12,z,.12,.63,.58,orange);
      box(s*19.68,2,z+1.95,.14,7.86,3.72,0x2c4156);
      for(let j=0;j<4;j++) {
        box(s*19.45,4.51,z+.5+j*.92,.12,1.18,.82,0xbddbf7,true);
        box(s*19.48,3.72,z+.5+j*.92,.12,.23,.82,0x87bae2,true);
      }
      box(s*19.4,1,z+1.95,.16,.23,3.75,orange);
      box(s*19.3,.78,z+1.95,.25,.06,3.79,ice);
      if(i<4)box(s*19.24,-.07,z+1.95,.16,1.5,3.48,steel);
    }
    for(const h of [1.98,2.53,3.04]) {
      box(0,h,s*15.72,41,.067,.07,orange);
      box(s*17.9,h,0,.07,.07,34,orange);
    }
    for(let j=-16;j<=16;j++) {
      box(j*1.18,2.5,s*15.72,.064,1.17,.068,orange);
      box(s*17.9,2.5,j,.057,1.17,.057,orange);
    }
    for (const y of [1.87,7.34]) {
      box(0,y,s*16.4,40,.22,1.83,steel);
      box(s*18.65,y,0,1.68,.22,35,steel);
    }
    box(0,-1.86,s*12.4,34,.15,.27,slate);
    for(let i=-7;i<=7;i++){
      box(i*2.23,-1.78,s*12.41,1.59,.038,.2,0xffa035,true);
      box(s*12.4,-1.99,i*2.17,.09,.04,1.78,0xa5d5ea,true);
    }
  }
  for(const x of [-15,-10,-5,0,5,10,15]) {
    box(x,8.82,0,.58,.98,37,slate);
    box(x,8.36,0,.87,.12,37,ice);
    box(x,8.23,0,.27,.13,33,0xdbeafb,true);
  }
  // Bridge crane, paired hoist chains and striped trolley.
  for (const x of [7.63,9.32]) {
    box(x,6.36,0,.47,.78,35,orange);
    box(x,6.73,0,.62,.085,35,0xffb533);
    box(x,5.96,0,.61,.1,35,ink);
    box(x,5.88,0,.32,.06,29,0xffcd6a,true);
  }
  box(8.4,5.65,8,2.55,.76,2.4,orange);
  for(const x of [8.14,8.68])box(x,4.26,8,.069,2.48,.068,ink);
  box(8.4,3.06,8,.95,.58,.6,orange);
  // Mobile battery carts, red tool chests and cable drums in the lower bay.
  for(const [x,z,color] of [[13,4,0xab3422],[11,-5,0xc76513],[4,12,orange],[-6,13,0xa83527],[-12,-5,orange]]){
    box(x,-1.39,z,2.39,.92,1.37,color);
    box(x,-.877,z,2.55,.13,1.46,ink);
    box(x-.45,-.65,z,1.17,.41,1.3,steel);
    for(const s of [-1,1]) {
      box(x+s*.92,-1.86,z,.44,.33,1.67,ink);
      box(x+s*1.18,-1.32,z,.1,.38,.67,steel);
      for(let k=0;k<5;k++)box(x-.39+k*.21,-1.38,z+s*.7,.089,.34,.052,ink);
      box(x+.78,-1.12,z+s*.72,.28,.13,.045,0xffc35a,true);
    }
  }
  const cube=new T.BoxGeometry();
  for (const [items,mat] of [[beams,new T.MeshStandardMaterial({metalness:.38,roughness:.7})],
    [lamps,new T.MeshBasicMaterial({toneMapped:false})]]) {
    const batch=new T.InstancedMesh(cube,mat,items.length);
    items.forEach(([matrix,color],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,new T.Color(color))});
    room.add(batch);
  }
  const sign=bulkheadSign('14');
  sign.position.set(18.98,5.52,8.57);sign.rotation.y=-Math.PI/2;room.add(sign);
  const far=bulkheadSign('03');
  far.position.set(6.67,5.38,16.81);far.rotation.y=Math.PI;room.add(far);
  return room;
}

export function buildMaintenanceDeck(scene) {
  const room=workshop();
  scene.add(room);
  const reflection=new T.WebGLRenderTarget(512,320,{depthBuffer:true});
  const mat=new T.ShaderMaterial({
    uniforms:{paint:{value:paintDeck()},reflection:{value:reflection.texture},texel:{value:new T.Vector2()}},
    vertexShader:`
      varying vec2 st;
      varying vec4 coord;
      void main(){
        st=uv;
        coord=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=coord;
      }`,
    fragmentShader:`
      uniform sampler2D paint,reflection;
      uniform vec2 texel;
      varying vec2 st;
      varying vec4 coord;
      void main(){
        vec2 px=.5+.5*coord.xy/coord.w;
        vec2 blur=texel*vec2(1.2,2.9);
        vec3 reflected=texture2D(reflection,px).rgb*.33;
        reflected+=.1675*(texture2D(reflection,px+blur).rgb+texture2D(reflection,px-blur).rgb
          +texture2D(reflection,px+vec2(blur.x,-blur.y)).rgb+texture2D(reflection,px+vec2(-blur.x,blur.y)).rgb);
        vec2 q=(st-.5)*2.;
        float spill=exp(-pow(abs(q.y-.67),2.)*58.)+exp(-pow(abs(q.x-.65),2.)*55.);
        float pool=exp(-dot(q,q)*3.4);
        float shade=1.-.78*exp(-dot(q*vec2(11.,6.7),q*vec2(11.,6.7)));
        vec3 base=texture2D(paint,st).rgb;
        vec3 light=base*vec3(.63,.85,1.06)*(.31+1.27*pool+spill*.64);
        gl_FragColor=vec4((light+.26*reflected)*shade,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const deck=new T.Mesh(new T.PlaneGeometry(44,44),mat);
  deck.position.y=-2.01;deck.rotation.x=-Math.PI/2;
  scene.add(deck);
  function refresh(renderer,camera,w,h) {
    const width=Math.round(Math.min(704,w*.64)),height=Math.round(width*h/w);
    reflection.setSize(width,height);
    mat.uniforms.texel.value.set(1/width,1/height);
    const target=renderer.getRenderTarget();
    deck.visible=false;
    room.position.y=-4.02;room.scale.y=-1;
    renderer.setRenderTarget(reflection);
    renderer.render(scene,camera);
    renderer.setRenderTarget(target);
    room.position.y=0;room.scale.y=1;
    deck.visible=true;
  }
  return {room,refresh};
}
