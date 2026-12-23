// Persistent tyre marks: one ring-buffered ribbon per wheel that follows the road surface.
// A lit MeshStandardMaterial, so marks receive sun, shadows, sky light, headlights and fog like the road.
import * as THREE from 'three';

export const MARK = {RUBBER: 0, GRAVEL: 1, SNOW: 2, WET: 3, DIRT: 4};

function material(uTime) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: .85, metalness: 0, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12,
  });
  m.name = 'fx-marks';
  m.onBeforeCompile = sh => {
    sh.uniforms.uMkTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aM; attribute float aT; varying vec4 vM; varying float vMT;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=aM; vMT=aT;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec4 vM; varying float vMT; uniform float uMkTime;
      float mkHt, mkRough;
      float mkH(vec2 p){p=fract(p*vec2(.1031,.103));p+=dot(p,p.yx+33.33);return fract(p.x*p.y);}
      float mkN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mkH(i),mkH(i+vec2(1,0)),f.x),mix(mkH(i+vec2(0,1)),mkH(i+vec2(1,1)),f.x),f.y);}
      vec3 mkBump(vec3 pos, vec3 N, float h){
        vec3 sx=dFdx(pos), sy=dFdy(pos); vec3 r1=cross(sy,N), r2=cross(N,sx); float det=dot(sx,r1);
        vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*N-g);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float u=vM.x, v=vM.y, s=clamp(vM.z,0.,1.); int ty=int(vM.w+.5); float au=abs(u);
        float n=mkN(vec2(u*9.,v*5.)), n2=mkN(vec2(u*3.+7.,v*1.3)), fine=mkN(vec2(u*31.,v*27.));
        float edge=1.-smoothstep(.72,.98,au+(n-.5)*.22);
        vec3 c=vec3(.01); float a=0.; mkHt=0.; mkRough=.8;
        if(ty==0){ // rubber: darker ribs along the rolling direction
          float rib=.72+.28*smoothstep(.2,.8,mkN(vec2(u*7.,v*.7)));
          a=s*.82*edge*rib*(.8+.2*fine);
          c=vec3(.0085,.0082,.0085); mkRough=.58;
        } else if(ty==1){ // gravel rut: packed track between two thrown-up berms
          float core=1.-smoothstep(.45,.72,au+(n-.5)*.3);
          float berm=smoothstep(.5,.72,au+(n-.5)*.25)*(1.-smoothstep(.86,1.,au+(n-.5)*.2));
          float tread=smoothstep(.35,.65,abs(fract(v*7.+au*.9)-.5)*2.);
          vec3 dark=vec3(.06,.044,.03)*(.75+.5*n2), lite=vec3(.3,.235,.16)*(.7+.6*fine);
          c=mix(dark,lite,berm); a=s*max(core*(.56+.14*tread),berm*(.42+.35*n2));
          mkHt=(-.022*core*(1.+.35*tread)+.02*berm*(.6+.8*fine))*s;
          mkRough=.96;
        } else if(ty==2){ // snow: compressed, bluish, with tread blocks and soft raised rims
          float core=1.-smoothstep(.6,.8,au+(n-.5)*.16);
          float rim=smoothstep(.62,.8,au+(n-.5)*.14)*(1.-smoothstep(.9,1.,au+(n2-.5)*.15));
          float tread=smoothstep(.25,.75,abs(fract(v*21.+au*.35+.2*n)-.5)*2.)*smoothstep(.05,.16,abs(fract(u*2.5+.5)-.5));
          c=mix(vec3(.60,.65,.72)*(.90+.13*tread)*(.88+.24*n2), vec3(.88,.91,.95), rim);
          a=s*max(core*(.50+.22*n2),rim*(.45+.35*fine))*(.8+.2*n);
          mkHt=(-.030*core*(1.+.16*tread)+.020*rim*(.6+.8*n))*s;
          mkRough=mix(.62,.9,rim);
        } else if(ty==3){ // wet road: the tyre pushes the film aside for a moment
          float age=uMkTime-vMT;
          a=s*.3*edge*(1.-smoothstep(2.5,6.5,age))*(.7+.3*n);
          c=vec3(.028,.029,.032); mkRough=.92;
        } else { // grass and mud
          float tread=smoothstep(.35,.65,abs(fract(v*6.+au)-.5)*2.);
          a=s*.74*edge*(.55+.45*n2)*(.85+.15*tread);
          c=vec3(.036,.026,.013)*(.7+.6*fine);
          mkHt=-.02*edge*s*(1.+tread*.4); mkRough=.95;
        }
        diffuseColor=vec4(c,a*opacity);
        if(diffuseColor.a<.008) discard;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mkRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=mkBump(-vViewPosition,normal,mkHt);');
  };
  m.customProgramCacheKey = () => 'fx-marks';
  return m;
}

export class Marks {
  constructor(perWheel, surfaceY) {
    this.per = perWheel; this.surfaceY = surfaceY;
    const n = perWheel * 4, V = n * 4;
    const g = this.geo = new THREE.BufferGeometry();
    const attr = (name, size) => { const a = new THREE.BufferAttribute(new Float32Array(V * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.pos = attr('position', 3); this.nrm = attr('normal', 3); this.dat = attr('aM', 4); this.born = attr('aT', 1);
    this.attrs = [this.pos, this.nrm, this.dat, this.born];
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.uTime = {value: 0};
    this.mesh = new THREE.Mesh(g, material(this.uTime));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 2; this.mesh.name = 'fx-marks';
    this.wheels = [0, 1, 2, 3].map(() => ({
      on: false, type: 0, seg: -1, head: 0, v: 0, s: 0, len: 0,
      last: new THREE.Vector3(), lastL: new THREE.Vector3(), lastR: new THREE.Vector3(), lat: new THREE.Vector3(), dir: new THREE.Vector3(), hasLat: false, dirty: -1,
    }));
    this.commits = 0; this.length = [0, 0, 0, 0]; this.time = 0;
    this._d = new THREE.Vector3(); this._lat = new THREE.Vector3(); this._L = new THREE.Vector3(); this._R = new THREE.Vector3();
  }

  break(i) { const w = this.wheels[i]; w.on = false; w.seg = -1; w.hasLat = false; }
  breakAll() { for (let i = 0; i < 4; i++) this.break(i); }
  clear() { for (const a of this.attrs) { a.array.fill(0); a.needsUpdate = true; a.clearUpdateRanges(); } this.breakAll(); for (const w of this.wheels) w.head = 0; this.length.fill(0); }

  _vert(k, p, n, u, v, s, type) {
    const q = this.pos.array, m = this.nrm.array, h = k * 3;
    q[h] = p.x; q[h + 1] = p.y; q[h + 2] = p.z; m[h] = n.x; m[h + 1] = n.y; m[h + 2] = n.z;
    const d = this.dat.array, j = k * 4; d[j] = u; d[j + 1] = v; d[j + 2] = s; d[j + 3] = type;
    this.born.array[k] = this.time;
  }

  /** contact point of wheel i this frame. strength 0..1, width in metres. */
  feed(i, p, normal, strength, type, width) {
    const w = this.wheels[i];
    if (strength < .03) { if (w.on) this.break(i); return; }
    if (w.on && (w.type !== type || w.last.distanceToSquared(p) > 9)) this.break(i);
    if (!w.on) {
      w.on = true; w.type = type; w.s = 0; w.seg = -1; w.hasLat = false; w.last.copy(p); w.len = 0; return;
    }
    const d = this._d.subVectors(p, w.last); d.y = 0;
    const len = d.length();
    if (len < .03) return;
    d.divideScalar(len);
    const lat = this._lat.crossVectors(normal, d).normalize();
    if (w.hasLat && lat.dot(w.lat) < 0) { this.break(i); return; } // direction reversed: start a new ribbon
    const hw = width * .5;
    if (w.seg < 0) {
      // open a new segment slot
      w.seg = w.head; w.head = (w.head + 1) % this.per;
      if (!w.hasLat) { w.lastL.copy(w.last).addScaledVector(lat, hw); w.lastR.copy(w.last).addScaledVector(lat, -hw); this._drop(w.lastL); this._drop(w.lastR); w.lat.copy(lat); w.dir.copy(d); w.hasLat = true; }
    }
    this._L.copy(p).addScaledVector(lat, hw); this._R.copy(p).addScaledVector(lat, -hw);
    this._drop(this._L); this._drop(this._R);
    const base = (i * this.per + w.seg) * 4, v0 = w.v, v1 = w.v + len;
    this._vert(base, w.lastL, normal, 1, v0, w.s, type);
    this._vert(base + 1, w.lastR, normal, -1, v0, w.s, type);
    this._vert(base + 2, this._L, normal, 1, v1, strength, type);
    this._vert(base + 3, this._R, normal, -1, v1, strength, type);
    w.dirty = base;
    const turn = w.dir.dot(d);
    if (len > .75 || (len > .22 && turn < .9975)) {
      w.last.copy(p); w.lastL.copy(this._L); w.lastR.copy(this._R); w.lat.copy(lat); w.dir.copy(d);
      w.v = v1 % 4096; w.s = strength; w.seg = -1; this.commits++; this.length[i] += len;
    }
  }

  _drop(p) { p.y = this.surfaceY(p.x, p.z, p.y); }

  update(time) {
    this.time = time; this.uTime.value = time;
    for (const w of this.wheels) {
      if (w.dirty < 0) continue;
      for (const a of this.attrs) {
        if (a.updateRanges.length > 24) a.clearUpdateRanges();
        else a.addUpdateRange(w.dirty * a.itemSize, 4 * a.itemSize);
        a.needsUpdate = true;
      }
      w.dirty = -1;
    }
  }
}
