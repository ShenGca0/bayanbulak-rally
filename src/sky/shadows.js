// Sun shadows: (1) 4-slot cascaded shadow maps fed through three's sun-light path, (2) long-range terrain
// shadows marched over the real DEM + cloud shadows, composed into one world-space "sun map" all materials sample.
import * as THREE from 'three';
import { pass, draw, target } from './fsq.js';
import { sunMapRT, MAP_SIZE } from './shared.js';
import { COVER_GLSL } from './clouds.js';

const N = 4;
const _m = new THREE.Matrix4(), _v2l = new THREE.Matrix4(), _dir = new THREE.Vector3(), _up = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3();
const _near = [0, 1, 2, 3].map(() => new THREE.Vector3()), _far = [0, 1, 2, 3].map(() => new THREE.Vector3()), _k = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector3());

export class CascadeShadow extends THREE.LightShadow {
  constructor() {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, .5, 500));
    this._cameras = []; this._matrices = []; this._frustums = []; this._cascadeData = [];
    this._viewportCount = N; this._frameExtents.set(2, 2);
    this.splits = [18, 80, 500]; this.extra = 700;
    for (let i = 0; i < N; i++) {
      this._cameras.push(new THREE.OrthographicCamera()); this._matrices.push(new THREE.Matrix4());
      this._frustums.push(new THREE.Frustum()); this._cascadeData.push(new THREE.Vector4(1e9, 1e9, 1e9, 0));
    }
    while (this._viewports.length < N) this._viewports.push(new THREE.Vector4());
    this.normalBias = 1.6; // in texels
    this.bias = .012;      // metres
  }
  configure(splits, size) { this.splits = splits; this.mapSize.set(size, size); }
  /** the shader always has N slots, but only the cascades in use are drawn: `drawing` is set right before the frame is rendered */
  getViewportCount() { return this.drawing ? Math.min(N, this.splits.length) : N; }
  getCamera(i = 0) { return this._cameras[i]; }
  getMatrix(i = 0) { return this._matrices[i]; }
  getFrustum(i = 0) { return this._frustums[i]; }
  updateMatrices(light, view) {
    this.drawing = false;
    if (!view) return;
    const inX = Math.min(.25, 4 / this.mapSize.x);
    for (let i = 0; i < N; i++) this._viewports[i].set((i % 2) + inX, (i >> 1) + inX, 1 - 2 * inX, 1 - 2 * inX);
    const res = this.mapSize.x * (1 - 2 * inX), n = view.near, S = this.splits, count = S.length, far = S[count - 1];
    _dir.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    _up.set(0, 1, 0); if (Math.abs(_up.dot(_dir)) > .99) _up.set(0, 0, 1);
    _m.lookAt(_o.set(0, 0, 0), _dir, _up);
    _v2l.copy(_m).transpose().multiply(view.matrixWorld);
    let maxZ = -Infinity;
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? 1 : -1, y = i === 0 || i === 3 ? 1 : -1;
      _near[i].set(x, y, -1).applyMatrix4(view.projectionMatrixInverse);
      _far[i].copy(_near[i]).multiplyScalar(far / n);
      _near[i].applyMatrix4(_v2l); _far[i].applyMatrix4(_v2l);
      maxZ = Math.max(maxZ, _near[i].z, _far[i].z);
    }
    maxZ += this.extra;
    for (let c = 0; c < N; c++) {
      const data = this._cascadeData[c], cam = this._cameras[c];
      if (c >= count) { // inactive slot: never sampled, culls everything
        data.set(1e9, 1e9, 1e9, 0);
        const f = this._frustums[c]; for (let p = 0; p < 6; p++) { f.planes[p].normal.set(0, 1, 0); f.planes[p].constant = -1e9; }
        this._matrices[c].identity(); continue;
      }
      const begin = c === 0 ? n : this._cascadeData[c - 1].z, end = S[c], prevEnd = c === 0 ? n : S[c - 1];
      const fade = end - (c === count - 1 ? .18 : .12) * (end - prevEnd);
      data.set(c === 0 ? -1e10 : begin, end, fade, 0);
      const a = (begin - n) / (far - n), b = (end - n) / (far - n);
      _c.set(0, 0, 0);
      for (let j = 0; j < 4; j++) { _k[j * 2].lerpVectors(_near[j], _far[j], a); _k[j * 2 + 1].lerpVectors(_near[j], _far[j], b); _c.add(_k[j * 2]).add(_k[j * 2 + 1]); }
      _c.multiplyScalar(1 / 8);
      let r2 = 0, minZ = Infinity;
      for (let j = 0; j < 8; j++) { r2 = Math.max(r2, _k[j].distanceToSquared(_c)); minZ = Math.min(minZ, _k[j].z); }
      let radius = Math.ceil(Math.sqrt(r2) * 16) / 16; // quantised so FOV animation does not shimmer
      radius /= 1 - 2 / res;
      const texel = 2 * radius / res;
      data.w = texel;
      _c.x = Math.round(_c.x / texel) * texel; _c.y = Math.round(_c.y / texel) * texel; // texel snapping
      _c.z = maxZ + 1;
      _c.applyMatrix4(_m);
      cam.position.copy(_c); cam.quaternion.setFromRotationMatrix(_m);
      cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
      cam.near = 1; cam.far = maxZ - minZ + 4;
      cam.coordinateSystem = this.camera.coordinateSystem; cam._reversedDepth = this.camera.reversedDepth;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      this._updateMatrix(cam, this._matrices[c], this._frustums[c], this._viewports[c]);
    }
  }
}

/** The one key light (sun by day, moon by night). A DirectionalLight that three treats as a cascaded sun light. */
export class KeyLight extends THREE.DirectionalLight {
  constructor() {
    super(0xffffff, 3);
    this.isSunLight = true; this.type = 'SunLight';
    this.shadow = new CascadeShadow();
    this.castShadow = true;
  }
}

const MARCH = /* glsl */`
uniform sampler2D tDem;
uniform vec2 uSunXZ;
uniform float uTanE,uFloor;
uniform vec3 uDem; // half extent, cell, size
float dem(vec2 p){return textureLod(tDem,((p+uDem.x)/uDem.y+.5)/uDem.z,0.).r;}
void main(){
  vec2 p=(vUv-.5)*${MAP_SIZE}.;
  float h=uFloor,t=55.;
  for(int i=0;i<64;i++){
    vec2 q=p+uSunXZ*t;
    if(abs(q.x)>uDem.x||abs(q.y)>uDem.x)break;
    h=max(h,dem(q)-t*uTanE-t*t/12.74e6);
    t=t*1.083+4.;
  }
  o=vec4(h,0,0,1);
}`;

// sky visibility of the terrain (8 azimuths, cos^2 of the horizon angle), baked once
const VIS = /* glsl */`
uniform sampler2D tDem;
uniform vec3 uDem;
float dem(vec2 p){return textureLod(tDem,((p+uDem.x)/uDem.y+.5)/uDem.z,0.).r;}
void main(){
  vec2 p=(vUv-.5)*${MAP_SIZE}.;
  float h=dem(p)+1.5,v=0.;
  for(int a=0;a<8;a++){
    float th=(float(a)+.5)*.785398,r=16.,mt=0.;
    vec2 d=vec2(cos(th),sin(th));
    for(int i=0;i<10;i++){mt=max(mt,(dem(p+d*r)-h)/r);r*=1.55;}
    v+=1./(1.+mt*mt);
  }
  o=vec4(1.-.85*(1.-v/8.),0,0,1);
}`;

const COMPOSE = COVER_GLSL + /* glsl */`
uniform sampler2D tTerr,tDem,tVis;
uniform vec3 uDem,uKey;
uniform float uShadow;
uniform vec2 uFogAtt; // x extinction per metre, y fog top
float dem(vec2 p){return textureLod(tDem,((p+uDem.x)/uDem.y+.5)/uDem.z,0.).r;}
void main(){
  vec2 p=(vUv-.5)*${MAP_SIZE}.;
  float terr=texture(tTerr,vUv).r,cl=1.;
  if(uShadow>0.){
    vec2 q=p+uKey.xz/max(uKey.y,.12)*(uCloudP.z+uCloudP.w*.3-dem(p));
    cl=1.-uShadow*smoothstep(0.,.55,cloudCover(q));
  }
  cl*=exp(-uFogAtt.x*clamp(uFogAtt.y-dem(p),0.,160.));
  float n=texture(tNoise,(p+uWindOff*1.7)/2300.).g*.6+texture(tNoise,(p.yx+uWindOff.yx*2.6)/730.).b*.4;
  o=vec4(terr,cl,n,texture(tVis,vUv).r);
}`;

const STRIPS = 16;
export class SunMap {
  constructor(renderer, world, coverUniforms) {
    this.r = renderer;
    const data = world.dem, size = world.N;
    this.dem = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.FloatType);
    this.dem.minFilter = this.dem.magFilter = THREE.LinearFilter; this.dem.needsUpdate = true;
    const u = { tDem: { value: this.dem }, uDem: { value: new THREE.Vector3(world.half, world.cell, size) } };
    this.buf = [target(512, 512), target(512, 512)]; this.front = 0;
    this.march = pass(MARCH, { ...u, uSunXZ: { value: new THREE.Vector2(1, 0) }, uTanE: { value: 1 }, uFloor: { value: -1e4 } });
    this.compose = pass(COMPOSE, { ...u, ...coverUniforms, tTerr: { value: this.buf[0].texture }, uKey: { value: new THREE.Vector3(0, 1, 0) }, uShadow: { value: 0 }, uFogAtt: { value: new THREE.Vector2() } });
    this.vis = target(512, 512);
    const vis = pass(VIS, u); draw(renderer, vis, this.vis); vis.dispose();
    this.compose.uniforms.tVis = { value: this.vis.texture };
    this.strip = -1; this.done = new THREE.Vector4(0, -9, 0, 0); this.want = new THREE.Vector4();
  }
  /** dir: key light direction; floor: earth-shadow height; sync: recompute everything now */
  update(dir, floor, sync) {
    const h = Math.hypot(dir.x, dir.z) || 1e-4, U = this.march.uniforms;
    this.want.set(dir.x, dir.y, dir.z, floor);
    const stale = Math.abs(this.want.x - this.done.x) + Math.abs(this.want.y - this.done.y) + Math.abs(this.want.z - this.done.z) > .004 || Math.abs(floor - this.done.w) > 25;
    if (sync || (this.strip < 0 && stale)) {
      this.done.copy(this.want); this.strip = 0;
      U.uSunXZ.value.set(dir.x / h, dir.z / h); U.uTanE.value = dir.y / h; U.uFloor.value = floor;
    }
    if (this.strip >= 0) {
      const back = this.buf[1 - this.front], rows = 512 / STRIPS;
      const n = sync ? STRIPS : 1;
      for (let i = 0; i < n && this.strip < STRIPS; i++, this.strip++) {
        back.scissorTest = true; back.scissor.set(0, this.strip * rows, 512, rows);
        draw(this.r, this.march, back);
      }
      if (this.strip >= STRIPS) { this.front = 1 - this.front; this.strip = -1; this.compose.uniforms.tTerr.value = this.buf[this.front].texture; }
    }
    draw(this.r, this.compose, sunMapRT);
  }
}
