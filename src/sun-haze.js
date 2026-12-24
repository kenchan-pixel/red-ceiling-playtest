// Low-sun air. Distance fades to warm light around the sun and to cool shadow
// away from it, so ridges, ships and sea share one light. Weather presets opt
// in with haze>0. At zero every material keeps its original flat fog.
import { Color, Material, ShaderChunk, Vector3 } from '../vendor/three.module.min.js';

// uHazeGlow is linear for the sky and sea shaders. Built-in materials blend fog
// after colour conversion, so they need the display-space copy.
export const haze={
  uHaze:{value:0},
  uHazeDir:{value:new Vector3(0,0,-1)},
  uHazeGlow:{value:new Color()},
  uHazeScreen:{value:new Color()},
};
export const hazeUniforms=shader=>Object.assign(shader.uniforms,haze);

export function setHaze(preset){
  haze.uHaze.value=preset.haze??0;
  haze.uHazeDir.value.fromArray(preset.sunDir).normalize();
  haze.uHazeGlow.value.set(preset.hazeColor??preset.fogColor);
  haze.uHazeScreen.value.copy(haze.uHazeGlow.value).convertLinearToSRGB();
}

ShaderChunk.fog_pars_vertex=ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;','varying float vFogDepth; varying vec3 vFogView;');
ShaderChunk.fog_vertex=ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;','vFogDepth = - mvPosition.z; vFogView = mvPosition.xyz;');
ShaderChunk.fog_pars_fragment=ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;',
  'varying float vFogDepth; varying vec3 vFogView; uniform float uHaze; uniform vec3 uHazeDir; uniform vec3 uHazeScreen;');
ShaderChunk.fog_fragment=ShaderChunk.fog_fragment.replace('mix( gl_FragColor.rgb, fogColor, fogFactor )',
  'mix( gl_FragColor.rgb, uHaze>0. ? mix(fogColor,uHazeScreen,uHaze*pow(max(dot(normalize(vFogView),mat3(viewMatrix)*uHazeDir),0.),3.)) : fogColor, fogFactor )');

// Materials with their own hook call hazeUniforms themselves.
Material.prototype.onBeforeCompile=hazeUniforms;
