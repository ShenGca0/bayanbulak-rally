// Boulders and fallen stones: faceted shapes with the baked rock texture, streamed around the camera.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp, smoothstep, vnoise } from '../core/noise.js';
import { weatherize } from '../core/weatherMat.js';
import { patch, rep } from './shaders.js';
import { cellRng, groundNormal } from './util.js';
import { Stream } from './stream.js';

function stone(seed, detail, flat) {
  const R = rng(seed); let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const P = g.attributes.position, C = new Float32Array(P.count * 3);
  // fewer, softer bevelled geological cleavage planes so boulders read as weathered alpine granite instead of sliced polyhedra
  const planes = Array.from({ length: 8 }, () => { const z = R() * 2 - 1, a = R() * 6.283, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a), 0.58 + R() * 0.34]; });
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const d1 = 0.84 + 0.34 * vnoise(x * 1.45 + seed, y * 1.45 + z * 1.25, seed);
    const d2 = 0.94 + 0.14 * vnoise(x * 3.6 + seed * 1.7, z * 3.6 - y * 2.1, seed + 5);
    x *= d1 * d2; y *= d1 * d2; z *= d1 * d2;
    // soft-clamped cleavage (rounded edges, not sharp flat cuts)
    for (const p of planes) {
      const t = x * p[0] + y * p[1] + z * p[2] - p[3];
      if (t > 0) { const s = t * t / (t + 0.22); x -= p[0] * s; y -= p[1] * s; z -= p[2] * s; }
    }
    // subtle weathered strata & surface roughness
    const strata = 0.038 * Math.sin(y * 8.5 + x * 2.2 + seed);
    const cr = vnoise(x * 5.2 + seed, z * 5.2 + y * 4.1, seed + 9);
    const w = strata + 0.055 * (cr - 0.5);
    const px = x * (1 + w), py = y * flat * (1 + w), pz = z * (0.86 + w);
    P.setXYZ(i, px, py, pz);
    // per-vertex weathering & moss/lichen tint for smooth shaded distant boulders
    const top = smoothstep(-0.35, 0.72, y), v = 0.82 + 0.22 * top + 0.16 * (cr - 0.5);
    const moss = smoothstep(0.56, 0.82, cr + 0.25 * top) * smoothstep(0.25, 0.75, y) * 0.28;
    C[i * 3] = lerp(v * 1.02, v * 0.78, moss);
    C[i * 3 + 1] = lerp(v * 0.99, v * 0.92, moss);
    C[i * 3 + 2] = lerp(v * 0.93, v * 0.62, moss);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeVertexNormals(); return g;
}

export class Rocks {
  constructor(ctx, road, ground, Q, sat = null) {
    this.group = new THREE.Group(); this.group.name = 'rocks'; this.ctx = ctx;
    const W = ctx.world, T = W.track, list = [], n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), o = {}, K = 6;
    for (let s = 40; s < T.length - 40; s += 9) {
      if (s > T.tunnel[0] - 25 && s < T.tunnel[1] + 25) continue;
      const R = cellRng(s, 3, 901); W.sample(s, o);
      for (const side of [1, -1]) {
        const probeD = o.hw + 9, hx = W.heightAt(o.x + o.nx * probeD * side, o.z + o.nz * probeD * side) - o.y;
        const upslope = hx > 1.5, dens = (upslope ? 0.95 : 0.35) * (0.35 + 1.3 * vnoise(s / 120, side * 9 + 40, 5)) * Q.scatter;
        const cnt = Math.floor(dens * 4 + R());
        const cxs = o.x + o.nx * side * (o.hw + 3 + R() * 26), czs = o.z + o.nz * side * (o.hw + 3 + R() * 26);
        for (let i = 0; i < cnt; i++) {
          const cl = R() < 0.6, x = cl ? cxs + (R() - 0.5) * 9 : o.x + o.nx * side * (o.hw + 2.4 + Math.pow(R(), 1.6) * 60) + o.tx * (R() - 0.5) * 9, z = cl ? czs + (R() - 0.5) * 9 : o.z + o.nz * side * (o.hw + 2.4 + Math.pow(R(), 1.6) * 60) + o.tz * (R() - 0.5) * 9;
          const p = ground.probe(x, z); if (p.blocked || p.gap < 0.9) continue; const gap = p.gap, y = p.y;
          let sz = 0.1 + 1.5 * Math.pow(R(), 4.2) * smoothstep(1, 9, gap) + 0.22 * R() * smoothstep(0.8, 3, gap); if (gap > 14 && R() < 0.06) sz = 1.2 + R() * 1.8;
          groundNormal(W, x, z, n, 1.2);
          // nothing sits pasted onto near-vertical cliff walls
          if (n.y < 0.64) continue;
          if (n.y < 0.76 && sz > 0.34) continue;
          const q = new THREE.Quaternion().setFromUnitVectors(up, n.clone().lerp(up, 0.06).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, R() * 6.283));
          // match local ground / alpine scree tone instead of uniform dark grey
          const sc = sat ? sat.sample(x, z) : [140, 132, 118];
          const sr = Math.pow(clamp(sc[0] / 255, 0.15, 0.85), 1.6), sg = Math.pow(clamp(sc[1] / 255, 0.15, 0.85), 1.6), sb = Math.pow(clamp(sc[2] / 255, 0.15, 0.85), 1.6);
          const lum = sr * 0.3 + sg * 0.59 + sb * 0.11;
          const tVar = 0.82 + R() * 0.36;
          // blend local ground warmth with pale Tianshan granite-shale so stones belong to the slope
          const cr = clamp(lerp(0.68, lerp(lum, sr, 0.55) * 1.75 + 0.22, 0.55) * tVar, 0.48, 1.15);
          const cg = clamp(lerp(0.64, lerp(lum, sg, 0.45) * 1.70 + 0.21, 0.55) * tVar, 0.46, 1.12);
          const cb = clamp(lerp(0.58, lerp(lum, sb, 0.50) * 1.65 + 0.20, 0.55) * tVar, 0.42, 1.08);
          list.push({ x, z, y: y - sz * (0.18 + 0.48 * clamp(1 - n.y, 0, 0.4)), q, s: sz * (0.76 + R() * 0.36), w: sz, d: sz * (0.75 + R() * 0.45), k: sz < 0.32 ? 4 + (R() * 2 | 0) : (R() * 4) | 0, color: new THREE.Color(cr, cg, cb), r: clamp(sz * 420, 60, 760) * Q.dist, f: (sz < 0.32 ? 1e6 : 70 + sz * 130) });
          if (sz > 0.42 && gap < 26) W.colliders.circle(x, z, sz * 0.82, y - 1, y + sz * 0.8, { type: 'rock' });
        }
      }
    }
    this.count = list.length;
    const geos = Array.from({ length: K }, (_, i) => stone(31 + i * 7, i < 4 ? 3 : 1, 0.62 + (i % 3) * 0.1));
    const A = ctx.assets, m = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.75, vertexColors: true });
    const rep1 = A.has('rock_albedo'), alb = rep1 && A.tex('rock_albedo', { srgb: true }), nrm = rep1 && A.tex('rock_normal', {});
    weatherize(m, { snow: 1, wet: 1, snowUp: 0.5 });
    patch(m, 'rocks', (sh) => {
      sh.uniforms.tA = { value: alb }; sh.uniforms.tN = { value: nrm };
      sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vOp,vOn;');
      sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvec3 iSc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vOp=position*iSc+vec3(instanceMatrix[3].x*.37,0.,instanceMatrix[3].z*.41);vOn=normal;');
      sh.fragmentShader = rep(sh.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vOp,vOn;uniform sampler2D tA,tN;vec3 triN;');
      sh.fragmentShader = rep(sh.fragmentShader, '#include <map_fragment>', `{vec3 w=pow(abs(normalize(vOn)),vec3(5.));w/=w.x+w.y+w.z;const float f=.30;float nk=smoothstep(45.,10.,length(vViewPosition));
        vec3 c=texture2D(tA,vOp.zy*f).rgb*w.x+texture2D(tA,vOp.xz*f).rgb*w.y+texture2D(tA,vOp.xy*f).rgb*w.z;
        vec3 nx=texture2D(tN,vOp.zy*f).xyz*2.-1.,ny=texture2D(tN,vOp.xz*f).xyz*2.-1.,nz=texture2D(tN,vOp.xy*f).xyz*2.-1.;
        triN=(viewMatrix*vec4(vec3(0.,nx.y,nx.x)*w.x+vec3(ny.x,0.,ny.y)*w.y+vec3(nz.x,nz.y,0.)*w.z,0.)).xyz;
        vec3 e=texture2D(tA,vOp.zy*1.35).rgb*w.x+texture2D(tA,vOp.xz*1.35).rgb*w.y+texture2D(tA,vOp.xy*1.35).rgb*w.z;c*=mix(vec3(1.),e/max(textureLod(tA,vec2(.5),9.).rgb,.01),.8*nk);
        vec3 mx=texture2D(tN,vOp.zy*1.35+.3).xyz*2.-1.,my=texture2D(tN,vOp.xz*1.35+.3).xyz*2.-1.,mw=texture2D(tN,vOp.xy*1.35+.3).xyz*2.-1.;
        triN+=(viewMatrix*vec4(vec3(0.,mx.y,mx.x)*w.x+vec3(my.x,0.,my.y)*w.y+vec3(mw.x,mw.y,0.)*w.z,0.)).xyz*.8*nk;
        float mz=dot(c,vec3(.33)),big=texture2D(tA,vOp.xz*.07+vOp.y*.06).g;
        vec3 lit=mix(vec3(mz),c,.7)*(.72+.55*big);
        lit*=mix(.76,1.04,smoothstep(-.6,.35,vOn.y));
        lit=mix(lit,vec3(.19,.18,.10)*(.75+mz),smoothstep(.58,.78,big+.25*vOn.y)*smoothstep(.25,.75,vOn.y)*.38);
        diffuseColor.rgb*=lit*1.28;}`);
      sh.fragmentShader = rep(sh.fragmentShader, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(normal+triN*.95);');
      sh.fragmentShader = rep(sh.fragmentShader, '#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=.35;');
    });
    // distance: smooth-shaded rounded boulders tinted to match local slope (no harsh flatShading polyhedra or dark uniform tint)
    const far = Array.from({ length: K }, (_, i) => stone(31 + i * 7, i < 4 ? 2 : 1, 0.62 + (i % 3) * 0.1));
    const mf = weatherize(new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.93, envMapIntensity: 0.72, vertexColors: true }), { snow: 1, wet: 1, snowUp: 0.5 });
    patch(mf, 'rocksFar', (sh) => { sh.fragmentShader = rep(sh.fragmentShader, '#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=.35;'); });
    this.stream = new Stream(list, geos, m, { max: 2200, step: 9, cell: 64, farGeos: far, farMat: mf });
    for (const x of this.stream.meshes) { x.castShadow = true; x.receiveShadow = true; this.group.add(x); }
  }
  update() { this.stream.update(this.ctx.camera.position); }
}
