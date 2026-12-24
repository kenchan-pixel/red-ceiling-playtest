import * as T from '../vendor/three.module.min.js';
import { joinParts } from './airframe.js';
import { hazeUniforms } from './sun-haze.js';

// The centre body's vertices already share aircraft-local coordinates.
// Darken the skin itself so a stain follows this jet through a roll or trap.
export function weatherEngineCover(body) {
  const wear={value:0},heat={value:0};
  for(const panel of body.children){
    if(!panel.material.isMeshStandardMaterial || panel.material.transparent)continue;
    const mat=panel.material=panel.material.clone();
    mat.onBeforeCompile=shader=>{
      hazeUniforms(shader);
      shader.uniforms.wear=wear;
      shader.uniforms.heat=heat;
      shader.vertexShader='varying vec3 station;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nstation=position;');
      shader.fragmentShader='varying vec3 station;uniform float wear,heat;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`#include <color_fragment>
        if (wear>.001 && station.z>1.1 && station.x>-.35) {
          vec3 q=(station-vec3(.89,.36,4.16))*vec3(1.,.92,.42);
          float grit=sin(q.x*31.+4.*q.z)*.062+sin(q.z*33.+q.x*17.)*.03+cos(q.x*11.-q.z*5.4)*.12;
          float rim=length(q)+grit;
          float soot=1.-smoothstep(.56,1.29,rim);
          vec3 metal=vec3(.025,.022,.021)+vec3(.34,.11,.018)*pow(1.-abs(soot*2.-1.),2.);
          diffuseColor.rgb=mix(diffuseColor.rgb,metal,soot*wear);
          diffuseColor.rgb+=vec3(.89,.095,.007)*heat*soot*smoothstep(.165,.21,grit);
        }`);
    };
  }
  return (state,time)=>{
    wear.value=T.MathUtils.clamp(((state.engineDamage||0)-8)/34,0,1);
    heat.value=state.engineIsolated ? 0 : wear.value*(.54+.44*Math.sin(time*.68));
  };
}

// Thin, swept condensation blankets form over the wing roots at high lift.
// They move with the aircraft, separately from the rolled-up wingtip cores.
export function installVapour(root,variant) {
  const mat=new T.ShaderMaterial({
    uniforms:{seconds:{value:0},lift:{value:0}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float seconds,lift;
      varying vec2 st;
      void main(){
        float v=st.y;
        float x=st.x+.038*sin(v*8.-seconds*3.+st.x*17.)*v;
        float streaks=.82+.12*sin(41.*x+v*6.-seconds*5.)+.06*cos(x*88.-v*4.+seconds*8.);
        float edge=max(0.,4.*x*(1.-x));
        float band=smoothstep(.0,.21,v)*(1.-smoothstep(.20,1.,v));
        gl_FragColor=vec4(.84,.94,1.,.64*lift*edge*band*streaks);
      }`
  });
  const pair=[];
  for(const s of [-1,1]){
    const g=new T.PlaneGeometry(1,1,12,10);
    const {position,uv}=g.attributes;
    for(let j=0;j<position.count;j++){
      const u=uv.getX(j),v=uv.getY(j);
      const x=1.15+u*(variant==='ix-24'?5.35:4.95)+v*.26;
      const z=(variant==='ix-24'?-1:-2.48)+u*(variant==='ix-24'?2.01:4.28)+v*(6.5-2.67*u);
      position.setXYZ(j,x*s,.33+(1-u)*.49+Math.sin(v*Math.PI)*.44,z);
    }
    const veil=new T.Mesh(g,mat);veil.visible=false;
    veil.name='Lift condensation';root.add(veil);pair.push(veil);
  }
  return (state,time)=>{
    mat.uniforms.seconds.value=time/42;
    mat.uniforms.lift.value=Math.max(0,(state.wingVortex||0)-.12);
    const sweep=variant==='ix-24'?Math.max(0,(state.wingSweepDeg??20)-20):0;
    for(let i=0;i<2;i++){
      pair[i].visible=mat.uniforms.lift.value>.01;
      pair[i].rotation.y=(i===1?-1:1)*T.MathUtils.degToRad(sweep*.72);
    }
  };
}

// Integrate through only the part of the jet visible along the camera ray.
// Shock cells taper with pressure so looking straight into the nozzle does
// not expose the crossed planes or the end cap of a transparent cone.
function combustion() {
  return new T.ShaderMaterial({
    uniforms:{power:{value:0}, clock:{value:0},burn:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      varying vec3 entry, eye;
      void main(){
        entry=position;
        eye=-transpose(mat3(modelViewMatrix))*modelViewMatrix[3].xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 entry,eye;
      uniform float power,clock,burn;
      void main(){
        vec3 d=normalize(entry-eye);
        vec3 edge=vec3(.94,.94,3.65);
        vec3 origin=entry-vec3(0.,0.,3.65);
        vec3 exitT=(sign(d)*edge-origin)/(d+vec3(.000001));
        float stride=max(0.,min(exitT.x,min(exitT.y,exitT.z)))/16.;
        float len=mix(.43+1.27*power,5.05+power*1.53,burn);
        vec3 sum=vec3(0.);
        for(int i=0;i<16;i++){
          vec3 p=entry+d*(float(i)+.5)*stride;
          float t=p.z/len;
          float fade=1.-smoothstep(.08,1.,t);
          float shock=pow(abs(cos(10.7*t+sin(clock*.7)*.11)),4.);
          p.x+=.058*t*sin(12.*p.z-clock*3.);
          p.y+=.048*t*cos(14.*p.z-clock*2.);
          float r2=dot(p.xy,p.xy);
          float width=max(.01,.27*(1.-t*.91)*(.62+.38*shock));
          float hot=exp(-r2*5./width);
          float haze=exp(-r2*1.6/width);
          vec3 tint=mix(vec3(.21,.49,1.),vec3(1.,.27,.09),smoothstep(.07,.48,t));
          sum+=fade*(tint*haze*.84+vec3(1.,.72,.46)*hot*(.35+shock*1.82));
        }
        gl_FragColor=vec4(sum*stride*mix(.33,1.38,burn),1.);
      }`
  });
}

export function installEngines(root,metal,haloTex) {
  const hotSteel=new T.MeshStandardMaterial({color:0x9b8c7d,metalness:.53,roughness:.31});
  const lining=new T.MeshStandardMaterial({color:0x191b26,metalness:.48,roughness:.41});
  const casing=new T.Group();
  const engines=[];
  for(const side of [-1,1]){
    const intake=new T.MeshBasicMaterial({color:0xff9335,toneMapped:false});
    const flame=combustion();
    const afterglow=new T.SpriteMaterial({map:haloTex,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false});
    engines.push({intake,flame,afterglow,side});
    const x=side*.78;
    const piece=(geo,mat,z)=>{
      const mesh=new T.Mesh(geo,mat);
      mesh.position.set(x,.02,z);
      casing.add(mesh);
      return mesh;
    };
    const barrel=piece(new T.CylinderGeometry(.571,.702,1.26,32,1,true),lining,6.28);
    barrel.rotation.x=Math.PI/2;
    for(const [z,r,w] of [[5.76,.7,.033],[6.01,.68,.054],[6.19,.664,.029],[6.92,.565,.031]]) {
      piece(new T.TorusGeometry(r,w,6,32),hotSteel,z);
    }
    for(let i=0;i<20;i++){
      const a=i*Math.PI/10;
      const feather=piece(new T.BoxGeometry(.183,.048,.91),i%2?metal:hotSteel,6.56);
      feather.position.x+=Math.cos(a)*.612;
      feather.position.y+=Math.sin(a)*.612;
      feather.rotation.z=a+Math.PI/2;
      feather.rotateX(-.124);
    }
    piece(new T.CircleGeometry(.565,32),lining,6.84);
    for (const r of [.24,.367,.494]) piece(new T.TorusGeometry(r,.028,5,32),intake,6.89);
    const glow=new T.Sprite(afterglow);
    glow.position.set(x,.02,7.10);glow.scale.setScalar(2.8);root.add(glow);
    const plume=new T.Mesh(new T.BoxGeometry(1.88,1.88,7.30).translate(0,0,3.65),flame);
    plume.position.set(x,.02,6.94);
    plume.name='Jet exhaust';root.add(plume);
  }
  root.add(joinParts(casing));
  return (state,clock)=>{
    for(const {side,flame,afterglow,intake} of engines){
      const cold=side>0&&state.engineIsolated;
      const ab=state.afterburner&&!cold, thr=cold?0:state.throttle;
      flame.uniforms.power.value=thr;
      flame.uniforms.clock.value=clock+side*.92;
      flame.uniforms.burn.value=ab?1:0;
      flame.visible=thr>.14 || ab;
      afterglow.opacity=cold?0:(ab?.88:.12+thr*.41)*(.92+.08*Math.sin(clock));
      intake.color.set(ab ? 0xd3f7ff : 0xff6c25).multiplyScalar(cold?.009:ab?1:.20+thr*.68);
    }
  };
}

export function condensationMaterial() {
  const mat=new T.MeshBasicMaterial({
    color:0xdaefff,transparent:true,depthWrite:false,side:T.DoubleSide,opacity:0,
  });
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 trailUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ntrailUV=uv;');
    shader.fragmentShader='varying vec2 trailUV;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float d=abs(trailUV.x-.5);
        float age=1.-trailUV.y;
        diffuseColor.a *= exp(-d*d*(73.-age*45.))*(1.-smoothstep(.08,1.,age));
        #include <opaque_fragment>`);
  };
  return mat;
}
