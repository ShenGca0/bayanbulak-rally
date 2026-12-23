// Global uniforms + THREE.ShaderChunk overrides, applied at IMPORT time so that every material of every other module
// (built-ins incl. ones with onBeforeCompile, and ShaderMaterials with fog:true / lights:true) receives aerial perspective,
// height fog, 4-cascade sun shadows, long-range terrain + cloud shadows and tunnel occlusion with no per-material setup.
import * as THREE from 'three';

const share = o => { Object.defineProperty(o, 'clone', { value: () => o, configurable: true }); return o; }; // survive cloneUniforms()
const v4 = (x = 0, y = 0, z = 0, w = 0) => share(new THREE.Vector4(x, y, z, w));
const m4 = () => share(new THREE.Matrix4());
const dummyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); dummyTex.needsUpdate = true; share(dummyTex);

export const MAP_SIZE = 10240; // metres covered by the sun map (world spans ±5120)
export const sunMapRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
sunMapRT.texture.name = 'sky.sunMap';
sunMapRT.texture.isRenderTargetTexture = false; // lets cloneUniforms share it; version stays 0 so it is never uploaded
share(sunMapRT.texture);

export const G = {
  uSkyFog: { value: v4(0, .01, 0, 0) },        // x valley density, y 1/falloff, z top height, w uniform (weather) density
  uSkyHaze: { value: v4(0, 0, 0, 1 / 2600) },  // rgb aerial extinction per metre, w 1/scale height
  uSkyAir: { value: v4() },                    // rgb airlight away from the sun
  uSkyAirSun: { value: v4(0, 0, 0, .65) },     // rgb airlight toward the sun, w HG g for fog glow
  uSkyFogCol: { value: v4() },                 // rgb fog ambient in-scatter
  uSkyFogSun: { value: v4() },                 // rgb fog sun forward scatter
  uSkyKey: { value: v4(0, 1, 0, 0) },          // xyz key light direction (sun or moon)
  uSkyMapInfo: { value: v4(1 / MAP_SIZE, 0, 0, 0) }, // w = 1 once the sky module drives the frame
  uSkyFlash: { value: v4() },                  // rgb lightning irradiance
  uSkyShowA: { value: v4(0, 0, 0, 0) }, uSkyShowB: { value: v4(0, 0, 0, 24) }, // the tunnel's light show on cars and people: colour from the left (w: strength), colour from the right (w: metres between arches)
  uSkyLamp: { value: v4(.96, .89, .78, .85) }, // tunnel lamp irradiance (warm white matching vault fixtures)
  uSkyMap: { value: sunMapRT.texture },        // r terrain shadow height, g cloud sun transmittance, b fog noise
  uSkyTun: { value: [v4(), v4(), v4(), v4(), v4()] }, // x,z,road y, distance along tunnel
  uSkyTunBox: { value: v4(1, 1, 0, 0) },
  // screen-space reflection history (populated by sky/post for wet roads & puddles)
  uSsrCol: { value: dummyTex },
  uSsrDepth: { value: dummyTex },
  uSsrVP: { value: m4() },
  uSsrV: { value: m4() },
  uSsrInfo: { value: v4(0, 0, 0, 0) },         // w = 1 when previous-frame HDR + linear depth are valid
};

export function setTunnel(world) {
  if (!world.hasTunnel) return;
  const [a, b] = world.track.tunnel, o = {}; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < 5; i++) {
    world.sample(a + (b - a) * i / 4, o);
    G.uSkyTun.value[i].set(o.x, o.z, o.y, (b - a) * i / 4);
    x0 = Math.min(x0, o.x); z0 = Math.min(z0, o.z); x1 = Math.max(x1, o.x); z1 = Math.max(z1, o.z);
  }
  G.uSkyTunBox.value.set(x0 - 12, z0 - 12, x1 + 12, z1 + 12);
}

const common = /* glsl */`
#ifndef SKY_COMMON
#define SKY_COMMON
uniform sampler2D uSkyMap;
uniform vec4 uSkyMapInfo;
uniform vec4 uSkyTun[5];
uniform vec4 uSkyTunBox;
// x = 0..1 how much a world point is inside the tunnel, y = metres along the tunnel
vec2 skyTunnel(vec3 p){
  if(p.x<uSkyTunBox.x||p.x>uSkyTunBox.z||p.z<uSkyTunBox.y||p.z>uSkyTunBox.w)return vec2(0.);
  float best=1e9,y=0.,s=0.;
  for(int i=0;i<4;i++){
    vec4 a=uSkyTun[i],b=uSkyTun[i+1];vec2 d=b.xy-a.xy;
    float t=clamp(dot(p.xz-a.xy,d)/max(dot(d,d),1.),0.,1.),q=length(p.xz-a.xy-d*t);
    if(q<best){best=q;y=mix(a.z,b.z,t);s=mix(a.w,b.w,t);}
  }
  float inside=(1.-smoothstep(6.6,8.2,best))*step(p.y,y+7.8)*step(y-2.5,p.y);
  return vec2(inside*smoothstep(-2.,34.,min(s,uSkyTun[4].w-s)),s);
}
#endif
`;

// Fog = aerial perspective (wavelength dependent, thins with altitude) + valley fog layer + uniform weather fog.
const fogFns = /* glsl */`
uniform vec4 uSkyFog,uSkyHaze,uSkyAir,uSkyAirSun,uSkyFogCol,uSkyFogSun,uSkyKey;
// returns optical depth of the weather + valley fog along V for distance d (uniform part clipped to du)
float skyFogDepth(vec3 V,float d,float du){
  float od=uSkyFog.w*du;
  if(uSkyFog.x>0.){
    float n=texture2D(uSkyMap,(cameraPosition.xz+V.xz*min(d,900.)*.75)*uSkyMapInfo.x+.5).b;
    float iH=uSkyFog.y,y0=cameraPosition.y-uSkyFog.z-(n-.5)*34.,y1=y0+V.y*d;
    float F0=y0<0.?y0:(1.-exp(-y0*iH))/iH,F1=y1<0.?y1:(1.-exp(-y1*iH))/iH,dy=y1-y0;
    float avg=abs(dy)>.05?(F1-F0)/dy:exp(-max(y0,0.)*iH);
    od+=uSkyFog.x*d*clamp(avg,0.,1.)*(.55+.9*n);
  }
  return od;
}
vec3 skyFogColor(vec3 V){
  float g=uSkyAirSun.w,mu=dot(V,uSkyKey.xyz);
  float ph=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
  return uSkyFogCol.rgb*(1.+.18*V.y)+uSkyFogSun.rgb*ph;
}
vec3 skyApplyFog(vec3 col,vec3 rel){
  float d=length(rel);vec3 V=rel/max(d,1e-4);
  float k=V.y*d*uSkyHaze.w;
  float hz=exp(-max(cameraPosition.y,0.)*uSkyHaze.w)*(abs(k)>1e-3?(1.-exp(-k))/k:1.-k*.5);
  vec3 T=exp(-uSkyHaze.rgb*(d*hz));
  vec2 vx=V.xz/max(length(V.xz),1e-4),kx=uSkyKey.xz/max(length(uSkyKey.xz),1e-4);
  float s=dot(vx,kx)*.5+.5;s*=s;
  col=col*T+mix(uSkyAir.rgb,uSkyAirSun.rgb,s*s)*(1.-T);
  float od=skyFogDepth(V,d,d);
  if(od>1e-4){
    od*=1.-.93*skyTunnel(cameraPosition+rel).x;
    col=mix(skyFogColor(V),col,exp(-od));
  }
  return col;
}
`;

const cascadeFn = /* glsl */`
#if defined( SHADOWMAP_TYPE_PCF )
  // 5x5 tent filter from 9 bilinear comparisons (no noise, no shimmer)
  #define SKY_CMP(m,c) textureGrad(m,c,vec2(0.),vec2(0.))
  float skyPCF9(sampler2DShadow map,vec2 size,vec3 sc){
    vec2 uv=sc.xy*size,base=floor(uv+.5),f=uv+.5-base,iv=1./size;base=(base-.5)*iv;
    vec3 uw=vec3(4.-3.*f.x,7.,1.+3.*f.x),vw=vec3(4.-3.*f.y,7.,1.+3.*f.y);
    vec3 u=vec3((3.-2.*f.x)/uw.x-2.,(3.+f.x)/uw.y,f.x/uw.z+2.)*iv.x+base.x,v=vec3((3.-2.*f.y)/vw.x-2.,(3.+f.y)/vw.y,f.y/vw.z+2.)*iv.y+base.y;
    float s=uw.x*vw.x*SKY_CMP(map,vec3(u.x,v.x,sc.z))+uw.y*vw.x*SKY_CMP(map,vec3(u.y,v.x,sc.z))+uw.z*vw.x*SKY_CMP(map,vec3(u.z,v.x,sc.z))
      +uw.x*vw.y*SKY_CMP(map,vec3(u.x,v.y,sc.z))+uw.y*vw.y*SKY_CMP(map,vec3(u.y,v.y,sc.z))+uw.z*vw.y*SKY_CMP(map,vec3(u.z,v.y,sc.z))
      +uw.x*vw.z*SKY_CMP(map,vec3(u.x,v.z,sc.z))+uw.y*vw.z*SKY_CMP(map,vec3(u.y,v.z,sc.z))+uw.z*vw.z*SKY_CMP(map,vec3(u.z,v.z,sc.z));
    return s/144.;
  }
  float skyPCF4(sampler2DShadow map,vec2 size,vec3 sc){
    vec2 t=.75/size;
    return .25*(SKY_CMP(map,vec3(sc.xy+vec2(-t.x,-t.y),sc.z))+SKY_CMP(map,vec3(sc.xy+vec2(t.x,-t.y),sc.z))+SKY_CMP(map,vec3(sc.xy+vec2(-t.x,t.y),sc.z))+SKY_CMP(map,vec3(sc.xy+vec2(t.x,t.y),sc.z)));
  }
#endif
float getSunShadow(
  #if defined( SHADOWMAP_TYPE_PCF )
    sampler2DShadow shadowMap,
  #else
    sampler2D shadowMap,
  #endif
  SunLightShadow sunLightShadow,int shadowIndex){
  float viewDepth=vSunShadowWorldPosition.w;
  int off=shadowIndex*SUN_LIGHT_CASCADES;
  float shadow=1.0;
  for(int i=SUN_LIGHT_CASCADES-1;i>=0;i--){
    vec4 c=sunShadowCascade[off+i]; // begin, end, fade start, world size of a texel
    if(viewDepth>=c.x&&viewDepth<c.y){
      mat4 m=sunShadowMatrix[off+i];
      vec4 sc=m*vec4(vSunShadowWorldPosition.xyz+vSunShadowWorldNormal*(c.w*sunLightShadow.shadowNormalBias),1.0);
      sc.xyz/=sc.w;
      sc.z-=(sunLightShadow.shadowBias+c.w*.25)*length(vec3(m[0][2],m[1][2],m[2][2]));
      float s=1.0;
      if(sc.x>0.&&sc.x<1.&&sc.y>0.&&sc.y<1.&&sc.z<1.){
        #if defined( SHADOWMAP_TYPE_PCF )
          s=i<2?skyPCF9(shadowMap,sunLightShadow.shadowMapSize,sc.xyz):skyPCF4(shadowMap,sunLightShadow.shadowMapSize,sc.xyz);
        #else
          s=step(sc.z,textureLod(shadowMap,sc.xy,0.).r);
        #endif
      }
      s=mix(1.0,s,sunLightShadow.shadowIntensity);
      shadow=mix(s,shadow,smoothstep(c.z,c.y,viewDepth));
    }
  }
  return shadow;
}
`;

export const FOG_GLSL = common + fogFns;

let patched = false;
export function patchThree() {
  if (patched) return; patched = true;
  const C = THREE.ShaderChunk;
  const sub = (name, find, repl) => {
    const s = C[name], out = s.replace(find, () => repl);
    if (out === s) throw new Error('sky: shader chunk patch failed: ' + name + ' ' + find);
    C[name] = out;
  };
  C.sky_common = common;
  C.fog_pars_vertex = `#ifdef USE_FOG\n  varying float vFogDepth;\n  varying vec3 vSkyRel;\n#endif\n`;
  C.fog_vertex = `#ifdef USE_FOG\n  vFogDepth = - mvPosition.z;\n  vSkyRel = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n`;
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vSkyRel;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  #include <sky_common>
  ${fogFns}
#endif
`;
  C.fog_fragment = `#ifdef USE_FOG
  if ( uSkyMapInfo.w > 0.5 ) {
    gl_FragColor.rgb = skyApplyFog( gl_FragColor.rgb, vSkyRel );
  } else {
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  }
#endif
`;
  C.lights_pars_begin += `
#include <sky_common>
uniform vec4 uSkyFlash;
uniform vec4 uSkyLamp;
uniform vec4 uSkyShowA;
uniform vec4 uSkyShowB;
// x: direct light left after terrain and cloud shadow, y: share of the sky the terrain leaves visible
vec2 skyOcclusion(vec3 p){
  vec4 m=texture2D(uSkyMap,p.xz*uSkyMapInfo.x+.5);
  return vec2(smoothstep(-5.,9.,p.y-m.r)*m.g,m.a);
}
`;
  sub('lights_fragment_begin', 'IncidentLight directLight;', `IncidentLight directLight;
#define SKY_LIGHT_VARS
vec3 skyWorld = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;
vec2 skyTun = skyTunnel( skyWorld ) * uSkyMapInfo.w;
vec2 skyMapV = uSkyMapInfo.w > 0.5 ? skyOcclusion( skyWorld ) : vec2( 1.0 );
float skyOcc = skyMapV.x * ( 1.0 - skyTun.x );`);
  sub('lights_fragment_begin', 'getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight );\n\t\tdirectLight.color *= skyOcc;');
  C.lights_fragment_end += `
#if defined( SKY_LIGHT_VARS ) && defined( RE_IndirectDiffuse )
  reflectedLight.indirectDiffuse *= skyMapV.y;
  #if defined( RE_IndirectSpecular )
    reflectedLight.indirectSpecular *= 0.4 + 0.6 * skyMapV.y;
  #endif
  if ( skyTun.x > 0.0 ) {
    float skyKeep = 1.0 - skyTun.x * 0.94;
    reflectedLight.indirectDiffuse *= skyKeep;
    #if defined( RE_IndirectSpecular )
      reflectedLight.indirectSpecular *= 1.0 - skyTun.x * 0.88;
    #endif
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= 1.0 - skyTun.x * 0.88;
    #endif
    float skyLampK = 0.62 + 0.38 * cos( skyTun.y * 0.5236 ); // a luminaire every 12 m
    vec3 skyLampC = skyLampK * uSkyLamp.rgb * uSkyLamp.w;
    if ( uSkyShowA.w > 0.0 ) {
      float shUp = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).y, shRim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 );
      vec3 shC = mix( uSkyShowA.rgb, uSkyShowB.rgb, smoothstep( -0.75, 0.75, geometryNormal.x ) );
      float shF = ( skyTun.y + shUp * 2.6 ) / uSkyShowB.w; shF -= floor( shF + 0.5 ); float shHit = exp( -shF * shF * uSkyShowB.w * uSkyShowB.w * 0.55 ); // an arch slides over the bodywork
      skyLampC = mix( skyLampC, shC * ( 1.15 + 0.55 * shUp + 1.1 * shHit ), uSkyShowA.w );
      #if defined( RE_IndirectSpecular )
        reflectedLight.indirectSpecular += skyTun.x * uSkyShowA.w * shC * ( shRim * 0.55 + shHit * ( 0.05 + 0.5 * shRim ) );
      #endif
    }
    reflectedLight.indirectDiffuse += skyTun.x * skyLampC * diffuseColor.rgb * RECIPROCAL_PI;
  }
  if ( uSkyFlash.r + uSkyFlash.b > 0.0 ) {
    reflectedLight.indirectDiffuse += uSkyFlash.rgb * diffuseColor.rgb * RECIPROCAL_PI * ( 0.55 + 0.45 * ( vec4( geometryNormal, 0.0 ) * viewMatrix ).y ) * ( 1.0 - skyTun.x );
  }
#endif
`;
  sub('shadowmap_pars_fragment', '#define SUN_LIGHT_CASCADES 2', '#define SUN_LIGHT_CASCADES 4');
  sub('shadowmap_pars_fragment', /float getSunShadow\([\s\S]*?return shadow;\s*\}/, cascadeFn);

  // uniforms: built-ins (ShaderLib is pre-merged), merged ShaderMaterials (UniformsLib) and hand-written ones (prototype hook)
  Object.assign(THREE.UniformsLib.fog, G);
  Object.assign(THREE.UniformsLib.lights, G);
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && (u.fogColor || u.ambientLightColor)) Object.assign(u, G); }
  THREE.Material.prototype.onBeforeCompile = function skyBeforeCompile(shader) {
    const u = shader && shader.uniforms;
    if (u) for (const k in G) if (!(k in u)) u[k] = G[k];
  };
}
patchThree();
