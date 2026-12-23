// Visible sky: (1) low-resolution pass = atmosphere + clouds + fog, (2) full-resolution background triangle that
// upsamples it and adds sun disc, moon with phase, stars and Milky Way, (3) sky-only cube capture -> PMREM IBL.
import * as THREE from 'three';
import { pass, draw, target } from './fsq.js';
import { G, FOG_GLSL } from './shared.js';
import { SKYVIEW_GLSL } from './atmo.js';
import { CLOUD_GLSL } from './clouds.js';

export const BG_LAYER = 29;

const SKY_COMMON = /* glsl */`
#define texture2D texture
uniform vec3 cameraPosition;
uniform vec3 uNightSky;
` + FOG_GLSL + SKYVIEW_GLSL + CLOUD_GLSL + /* glsl */`
vec3 baseSky(vec3 d){
  return skyView(vec3(d.x,max(d.y,.003),d.z))+uNightSky*(1.25-.55*clamp(d.y,0.,1.));
}
float fogSky(vec3 d,inout vec3 col){
  float up=max(d.y,0.);
  float od=skyFogDepth(d,uSkyFog.x>0.?50000.:0.,min(60000.,700./max(up,.012)));
  float T=exp(-od);
  col=mix(skyFogColor(d),col,T);
  return T;
}
`;

const PASS = /* glsl */`
uniform mat4 uRay;uniform sampler2D tMask;uniform float uMask;
` + SKY_COMMON + /* glsl */`
// sky behind the mountains is never seen: no march there (the mask is the terrain itself, eroded well past the filter of the background pass)
bool hidden(){
  ivec2 c=ivec2(gl_FragCoord.xy)/2,m=textureSize(tMask,0)-1;
  if(texelFetch(tMask,min(c,m),0).a<.5)return false;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++)if(texelFetch(tMask,clamp(c+ivec2(x,y),ivec2(0),m),0).a<.5)return false;
  return true;
}
void main(){
  if(uMask>.5&&hidden()){o=vec4(0.,0.,0.,1.);return;}
  vec4 p=uRay*vec4(vUv*2.-1.,1.,1.);
  vec3 d=normalize(p.xyz/p.w);
  vec3 col=baseSky(d);
  ivec2 q=ivec2(gl_FragCoord.xy)&1;float j=(float(q.x^q.y)*2.+float(q.y)+.5)*.25; // four strata in every 2x2 block: the box above averages them to a clean fourfold march
  float T=clouds(cameraPosition,d,col,j,STEPS);
  T*=fogSky(d,col);
  o=vec4(col,T);
}`;

const ENV_V = `precision highp float;uniform mat4 projectionMatrix,modelViewMatrix;in vec3 position;out vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const ENV_F = `precision highp float;precision highp sampler2D;precision highp sampler3D;out vec4 o;in vec3 vDir;\n` + SKY_COMMON + /* glsl */`
uniform vec3 uGround;
uniform vec2 uSunXZ;
uniform float uDusk;
// at dusk the shade is lit by the blue-violet dome; only the afterglow itself stays warm
vec3 duskTint(vec3 d,vec3 c){
  float side=smoothstep(.45,.97,dot(normalize(d.xz+1e-5),uSunXZ))*(1.-smoothstep(.0,.38,abs(d.y)));
  float l=dot(c,vec3(.2126,.7152,.0722));
  return mix(c,l*vec3(.84,.93,1.32),uDusk*(1.-side)*.82);
}
void main(){
  vec3 d=normalize(vDir);
  vec3 col;
  if(d.y>0.){
    col=baseSky(d);
    clouds(cameraPosition,d,col,.5,6);
    fogSky(d,col);
    col=duskTint(d,col);
    // soft horizon band from the surrounding mountains
    col=mix(uGround*.8+col*.18,col,smoothstep(.0,.17,d.y+.045*sin(atan(d.z,d.x)*5.)));
  }else{
    vec3 h=baseSky(vec3(d.x,.01,d.z));fogSky(vec3(d.x,.001,d.z),h);h=duskTint(vec3(d.x,0.,d.z),h);
    col=mix(uGround*.8+h*.18,duskTint(vec3(d.x,0.,d.z),uGround),smoothstep(0.,.22,-d.y));
  }
  {float l=dot(col,vec3(.2126,.7152,.0722));col=mix(l*vec3(1.05,1.,.93),col,d.y>0.?.50:.85)*1.12;} // shade is lit by the whole valley, not by a blue lamp
  o=vec4(min(col,vec3(64.)),1);
}`;

const BG_V = /* glsl */`
uniform mat4 uRay;
varying vec3 vDir;
void main(){
  vec4 p=uRay*vec4(position.xy,1.,1.);
  vDir=p.xyz/p.w;
  gl_Position=vec4(position.xy,1.,1.);
}`;
const BG_F = /* glsl */`
uniform sampler2D tSky,tNoise;
uniform vec2 uRes;
uniform vec3 uSunDir,uSunDisk,uMoonDir,uMoonCol;
uniform mat3 uEq;
uniform float uStar,uTime,uPix;
varying vec3 vDir;
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
// one star per occupied cell of a grid on the faces of a cube; brightness follows N(>F) ~ F^-1.2
vec3 starField(vec3 e,float N,float prob,float gain){
  vec3 a=abs(e);float face;vec2 uv;
  if(a.x>=a.y&&a.x>=a.z){face=e.x>0.?0.:1.;uv=e.yz/a.x;}
  else if(a.y>=a.z){face=e.y>0.?2.:3.;uv=e.xz/a.y;}
  else{face=e.z>0.?4.:5.;uv=e.xy/a.z;}
  vec2 id=floor((uv*.5+.5)*N);
  vec3 h=h33(vec3(id,face*37.+N*.13));
  if(h.x>prob)return vec3(0);
  vec3 k=h33(vec3(id.yx+17.,face+3.+N*.07));
  vec2 c=(id+.14+.72*k.xy)/N*2.-1.;
  vec3 s=face<.5?vec3(1,c.x,c.y):face<1.5?vec3(-1,c.x,c.y):face<2.5?vec3(c.x,1,c.y):face<3.5?vec3(c.x,-1,c.y):face<4.5?vec3(c.x,c.y,1):vec3(c.x,c.y,-1);
  vec3 dd=e-normalize(s);
  float r=uPix*.9,g=exp(-dot(dd,dd)/(r*r));
  if(g<.004)return vec3(0);
  float flux=min(1.5,.0016*pow(max(h.y,3e-4),-.84));
  vec3 tint=mix(vec3(.74,.83,1.),vec3(1.,.84,.66),k.z*k.z);
  return tint*(flux*gain*g*(1.+.12*sin(uTime*(2.+5.*h.z)+h.z*97.)));
}
void main(){
  vec3 d=normalize(vDir);
  // box of exactly two sky texels a side: whatever the offset, each phase of the jitter weighs a quarter
  vec2 ts=vec2(textureSize(tSky,0)),st=gl_FragCoord.xy/uRes*ts-1.,i0=floor(st),g=st-i0,pa=(i0+.5+1./(2.-g))/ts,pb=(i0+2.5)/ts,wa=(2.-g)*.5,wb=g*.5;
  vec4 s=texture2D(tSky,pa)*wa.x*wa.y+texture2D(tSky,vec2(pb.x,pa.y))*wb.x*wa.y+texture2D(tSky,vec2(pa.x,pb.y))*wa.x*wb.y+texture2D(tSky,pb)*wb.x*wb.y;
  vec3 col=s.rgb;
  float T=s.a;
  // sun disc with limb darkening and a tight aureole
  float ms=dot(d,uSunDir);
  if(ms>.99&&d.y>-.02){
    float a=acos(min(ms,1.))/.0062;
    col+=uSunDisk*(smoothstep(1.08,.86,a)*(.55+.45*sqrt(max(0.,1.-a*a)))+.012*exp(-a*.55))*T*T;
  }
  // moon
  float mm=dot(d,uMoonDir);
  if(mm>.985&&d.y>-.01){
    vec3 rt=normalize(cross(vec3(0,1,0),uMoonDir)),up=cross(uMoonDir,rt);
    vec2 q=vec2(dot(d,rt),dot(d,up))/.0098;
    float r2=dot(q,q);
    float edge=1.-smoothstep(.9,1.06,sqrt(r2));
    if(edge>0.){
      vec3 n=rt*q.x+up*q.y-uMoonDir*sqrt(max(0.,1.-r2));
      float lit=smoothstep(-.06,.3,dot(n,uSunDir));
      float maria=texture2D(tNoise,q*.16+.31).r*.65+texture2D(tNoise,q*.43+.7).g*.35;
      float alb=.55+.45*smoothstep(.28,.72,maria);
      col=mix(col,col*.3,edge*T*step(.001,uMoonCol.r))+uMoonCol*edge*alb*(lit+.012)*T;
    }
    col+=uMoonCol*.035*exp(-(1.-mm)*5200.)*T;
  }
  // stars and Milky Way, fixed to the celestial sphere
  if(uStar>.001&&d.y>-.02){
    vec3 e=uEq*d;
    float ext=smoothstep(-.01,.3,d.y);ext*=ext*T*T*uStar;
    vec3 st=starField(e,70.,.3,3.6);
    // galactic coordinates
    vec3 ngp=vec3(-.8677,-.1981,.4560),gc=vec3(-.0549,-.8734,-.4838);
    float b=dot(e,ngp),lc=dot(e,gc);
    vec2 uv=vec2(atan(dot(e,cross(ngp,gc)),lc)*.95,b*3.2);
    float n1=texture2D(tNoise,uv*.21).r,n2=texture2D(tNoise,uv*.63+.3).b,n3=texture2D(tNoise,uv*.37+.71).g;
    float bulge=.55+.9*pow(max(lc,0.),3.);
    float band=exp(-b*b/(.018+.03*max(lc,0.)*lc*lc))*bulge;
    float lane=1.-.78*smoothstep(.45,.75,n3*.6+n2*.4)*exp(-(b+.012)*(b+.012)/.0028);
    float mw=band*(.35+1.3*n1*n1)*(.6+.8*n2)*lane;
    st+=starField(e,210.,.14*clamp(band*1.3,0.,1.),1.1);
    col+=(st+vec3(.62,.66,.82)*mw*.034+vec3(.1,.075,.05)*mw*mw*.04)*ext;
  }
  gl_FragColor=vec4(col,1.);
}`;

export class Dome {
  constructor(renderer, scene, camera, noise, atmoTex, cover) {
    this.r = renderer;
    const U = this.u = {
      tSkyView: { value: atmoTex }, tNoise: cover.tNoise, tDetail: { value: noise.n3 },
      uCloudP: cover.uCloudP, uWindOff: cover.uWindOff,
      uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCloud: { value: new THREE.Vector3(4, 4, 4) }, uSunCirrus: { value: new THREE.Vector3(4, 4, 4) },
      uCloudAmb: { value: new THREE.Vector3(.4, .5, .7) }, uCloudBot: { value: new THREE.Vector3(.3, .35, .4) },
      uCirrus: { value: .4 }, uDens: { value: .022 }, uTime: { value: 0 }, uBolt: { value: new THREE.Vector4() },
      uNightSky: { value: new THREE.Vector3() }, cameraPosition: { value: new THREE.Vector3() }, uRay: { value: new THREE.Matrix4() },
      uGround: { value: new THREE.Vector3(.2, .18, .14) }, uFlat: { value: new THREE.Vector3() }, uDusk: { value: 0 }, uSunXZ: { value: new THREE.Vector2(1, 0) },
      // fog uniforms: the very same objects every material uses
      uSkyMap: G.uSkyMap, uSkyMapInfo: G.uSkyMapInfo, uSkyTun: G.uSkyTun, uSkyTunBox: G.uSkyTunBox,
      uSkyFog: G.uSkyFog, uSkyHaze: G.uSkyHaze, uSkyAir: G.uSkyAir, uSkyAirSun: G.uSkyAirSun, uSkyFogCol: G.uSkyFogCol, uSkyFogSun: G.uSkyFogSun, uSkyKey: G.uSkyKey,
    };
    this.steps = 12;
    this.pass = pass(PASS, { ...U, tMask: { value: null }, uMask: { value: 0 } }, { defines: { STEPS: 12 } });
    this.rt = target(640, 360); this.maskRT = new THREE.WebGLRenderTarget(320, 180, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.cull = true;

    this.bgU = {
      tSky: { value: this.rt.texture }, tNoise: cover.tNoise, uRes: { value: new THREE.Vector2(1280, 720) }, uRay: { value: new THREE.Matrix4() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunDisk: { value: new THREE.Vector3() }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uMoonCol: { value: new THREE.Vector3() }, uEq: { value: new THREE.Matrix3() }, uStar: { value: 0 }, uTime: U.uTime, uPix: { value: .001 },
    };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const bg = this.bg = new THREE.Mesh(tri, new THREE.ShaderMaterial({ name: 'sky.background', vertexShader: BG_V, fragmentShader: BG_F, uniforms: this.bgU, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, fog: false, toneMapped: false }));
    bg.frustumCulled = false; bg.renderOrder = 1e6; bg.name = 'sky.background'; // drawn after every opaque, before transparents
    bg.layers.set(BG_LAYER); camera.layers.enable(BG_LAYER); // other cameras (probes, turntables) never see it
    bg.matrixAutoUpdate = false;
    scene.add(bg);

    // image based lighting
    this.envScene = new THREE.Scene();
    const sph = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: ENV_V, fragmentShader: ENV_F, uniforms: U, side: THREE.BackSide, depthTest: false, depthWrite: false }));
    sph.frustumCulled = false; this.envScene.add(sph);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, depthBuffer: false });
    this.cubeCam = new THREE.CubeCamera(.1, 100, this.cubeRT);
    this.cubeCam.coordinateSystem = renderer.coordinateSystem; this.cubeCam.updateCoordinateSystem(); this.cubeCam.updateMatrixWorld(true);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmremRT = null; this.face = -1;
  }
  setSize(w, h, scale, steps) {
    const rw = Math.max(64, Math.round(w * scale)), rh = Math.max(36, Math.round(h * scale));
    this.rt.setSize(rw, rh); this.maskRT.setSize((rw + 1) >> 1, (rh + 1) >> 1);
    this.bgU.uRes.value.set(w, h);
    if (steps !== this.steps) { this.steps = steps; this.pass.defines.STEPS = steps; this.pass.needsUpdate = true; }
  }
  setCamera(camera) {
    const U = this.u;
    U.cameraPosition.value.setFromMatrixPosition(camera.matrixWorld);
    const m = U.uRay.value.copy(camera.matrixWorld); m.elements[12] = m.elements[13] = m.elements[14] = 0;
    m.multiply(camera.projectionMatrixInverse);
    this.bgU.uRay.value.copy(m);
    this.bgU.uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / this.bgU.uRes.value.y;
  }
  /** ground: the terrain mesh; its silhouette from this very camera decides where the sky can show at all */
  renderSky(camera, ground) {
    const P = this.pass.uniforms, r = this.r; P.uMask.value = 0;
    if (this.cull && ground && ground.visible && ground.customDepthMaterial && camera) {
      const m = ground.material, d = ground.customDepthMaterial, ac = r.autoClear, al = r.getClearAlpha(), sh = r.shadowMap.enabled; r.getClearColor(this._c ??= new THREE.Color());
      const sd = d.side; d.side = m.side; // the shadow pass leaves it on back faces; from inside a hill those would hide a sky that shows
      ground.material = d; r.shadowMap.enabled = false; r.autoClear = false; r.setClearColor(0, 0); r.setRenderTarget(this.maskRT); r.clear(true, false, false);
      const lm = camera.layers.mask; r.render(ground, camera); camera.layers.mask = lm;
      d.side = sd; ground.material = m; r.shadowMap.enabled = sh; r.autoClear = ac; r.setClearColor(this._c, al); P.tMask.value = this.maskRT.texture; P.uMask.value = 1;
    }
    draw(r, this.pass, this.rt);
  }
  /** amortised IBL refresh: one cube face per frame, then the prefilter. all = do it now */
  updateEnv(start, all) {
    if (start && this.face < 0) this.face = 0;
    if (all) this.face = 0;
    if (this.face < 0) return false;
    const r = this.r, cams = this.cubeCam.children;
    do {
      if (this.face < 6) { r.setRenderTarget(this.cubeRT, this.face); r.render(this.envScene, cams[this.face]); this.face++; }
      else { this.pmremRT = this.pmrem.fromCubemap(this.cubeRT.texture, this.pmremRT); this.face = -1; return true; } // prefilter gets its own frame
    } while (all);
    return false;
  }
  get envMap() { return this.pmremRT && this.pmremRT.texture; }
}
