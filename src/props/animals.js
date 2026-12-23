// Herds on the meadows: sheep, cattle, horses. They graze, wander and run from the car; never collide with it.
import * as THREE from 'three';
import { U } from '../core/env.js';
import { rng, clamp, smoothstep } from '../core/noise.js';
import { weatherize } from '../core/weatherMat.js';
import { Builder } from './builder.js';
import { patch, rep } from './shaders.js';
import { cellRng } from './util.js';

const hx = (c, k) => new THREE.Color(c).multiplyScalar(k);
/** quadruped from a spec; faces +Z, feet at y=0 */
function beast(S, q = 1) {
  const b = new Builder({ aLeg: 4, aHead: 1 }), R = rng(S.seed), f = S.fluff || 0, _q = (b.q = q), { L, H, W, leg } = S, by = H - W * 1.05, z0 = -L / 2, body = S.body, shade = (x, y, z, c, nx, ny) => hx(c, 0.72 + 0.28 * smoothstep(-0.7, 0.5, ny) + (f ? (R() - 0.5) * 0.12 : 0));
  const prof = [[0, 0.32, 0.36, -0.02], [0.06, 0.72, 0.78, 0.03], [0.22, 1, 1, 0.03], [0.45, S.belly || 1.02, S.belly || 1.05, -0.03], [0.7, 0.96, 1.05, 0], [0.88, 0.82, 0.98, 0.05], [1, 0.42, 0.6, 0.08]];
  b.loft(prof.map(([t, rx, ry, dy]) => ({ p: [0, by + dy * W, z0 + t * L], rx: rx * W * (S.wide || 0.86), ry: ry * W, c: body })), 14, { cf: shade, bump: f ? (i, k) => 1 + f * Math.sin(i * 7.1 + k * 4.3) * 0.5 + f * (R() - 0.5) : undefined });
  // neck + head
  const n0 = [0, by + W * 0.35, L / 2 - W * 0.35], n1 = [0, by + S.neckUp, L / 2 + S.neckFwd], dir = S.headDown || 0.35, hl = S.head, hw = hl * (S.muzzle || 0.24);
  const hd = { aHead: 1 }, A = (t) => ({ attrs: { aHead: t } });
  b.loft([{ p: n0, rx: W * 0.42, ry: W * 0.62 }, { p: [0, (n0[1] + n1[1]) / 2, (n0[2] + n1[2]) / 2], rx: W * 0.32, ry: W * 0.42 }, { p: n1, rx: W * 0.24, ry: W * 0.3 }], 10, { c: S.neckC || body, cf: shade, attrs: { aHead: (i) => Math.min(1, Math.floor(i / 10) / 1.4) } });
  const hp = (t, u = 0, x = 0) => [x, n1[1] + 0.06 * hl - t * hl * dir + u, n1[2] - 0.08 * hl + t * hl * 0.93];
  b.loft([{ p: hp(-0.05), rx: hw * 0.8, ry: hw * 0.95 }, { p: hp(0.22), rx: hw * 1.1, ry: hw * 1.25 }, { p: hp(0.55), rx: hw * 0.8, ry: hw * 0.92 }, { p: hp(0.88), rx: hw * 0.66, ry: hw * 0.68 }, { p: hp(1), rx: hw * 0.4, ry: hw * 0.42 }], 10, { c: S.face, attrs: hd, cf: (x, y, z, c, nx, ny) => hx(z > hp(0.86)[2] && S.nose ? S.nose : c, 0.75 + 0.25 * (ny * 0.5 + 0.5)) });
  for (const s of [1, -1]) {
    b.sphere(1, 7, 5, hp(0.16, hw * 0.85, s * hw * 1.25), [hw * (S.ear || 0.75), hw * 0.2, hw * 0.4], { c: S.earC || S.face, attrs: hd, r: [0.2, 0, s * (S.earR ?? -0.35)] });
    b.sphere(hw * 0.17, 6, 5, hp(0.34, hw * 0.42, s * hw * 0.92), null, { c: 0x0a0807, attrs: hd });
    if (S.horn) b.loft([0, 0.35, 0.7, 1].map((t) => { const a = t * S.horn[1]; return { p: hp(0.08, hw * 0.95 + Math.sin(a) * S.horn[0] * 0.8, s * (hw * 0.5 + t * S.horn[0] * 0.8)), rx: hw * 0.2 * (1.1 - t), ry: hw * 0.2 * (1.1 - t) }; }), 6, { c: 0x8c7a5c, attrs: hd });
  }
  if (S.mane) b.loft([{ p: [0, n0[1] + W * 0.55, n0[2] - 0.05], rx: 0.02, ry: 0.06 }, { p: [0, (n0[1] + n1[1]) / 2 + W * 0.42, (n0[2] + n1[2]) / 2 - 0.08], rx: 0.03, ry: 0.13 }, { p: [0, n1[1] + W * 0.34, n1[2] - 0.02], rx: 0.02, ry: 0.08 }], 6, { c: S.mane, attrs: { aHead: (i) => Math.min(1, Math.floor(i / 6) / 1.5) } });
  // legs: hip pivot (z) and phase; aLeg = weight, pivotZ, phase, pivotY
  const lx = W * 0.5, hipY = by - W * 0.2;
  for (const [s, z, ph] of [[1, L / 2 - W * 0.55, 0], [-1, L / 2 - W * 0.55, 0.5], [1, -L / 2 + W * 0.5, 0.5], [-1, -L / 2 + W * 0.5, 0]]) {
    const at = { aLeg: () => [1, z, ph, hipY] }, back = z < 0 ? 1 : 0, k = leg;
    b.loft([{ p: [s * lx, hipY, z], rx: k * 2.1, ry: k * 2.7 }, { p: [s * lx, hipY * 0.62, z - back * k * 0.6], rx: k * 1.35, ry: k * 1.6 }, { p: [s * lx, hipY * 0.46, z - back * k * 1.4], rx: k * 0.95, ry: k * 1.05 }, { p: [s * lx, hipY * 0.12, z], rx: k * 0.75, ry: k * 0.8 }, { p: [s * lx, 0.03, z + k * 0.4], rx: k * 0.95, ry: k * 1.2, c: 0x17120e }, { p: [s * lx, 0, z + k * 0.5], rx: k, ry: k * 1.3, c: 0x17120e }], 8, { c: S.legC || body, attrs: at, cf: shade, side: [1, 0, 0] });
  }
  if (S.muscle) for (const s of [1, -1]) { const q = S.muscle; b.sphere(1, 12, 9, [s * W * 0.5, by - W * 0.05, L / 2 - W * 0.6], [W * 0.38, W * 0.95 * q, W * 0.55 * q], { c: body, cf: shade, r: [0.25, 0, 0] }); b.sphere(1, 12, 9, [s * W * 0.46, by + W * 0.02, -L / 2 + W * 0.58], [W * 0.44, W * 0.98 * q, W * 0.66 * q], { c: body, cf: shade, r: [-0.2, 0, 0] }); }
  const tl = S.tail || 0.3; b.loft([{ p: [0, by + W * 0.6, z0 + 0.03], rx: leg * 0.9, ry: leg * 0.9 }, { p: [0, by + W * 0.2, z0 - 0.07], rx: leg * (S.tailW || 0.6), ry: leg * 0.6 }, { p: [0, by + W * 0.6 - tl, z0 - 0.05], rx: leg * (S.tailW || 0.5), ry: leg * 0.5 }], 6, { c: S.tailC || body });
  const g = b.build(); g.userData = { pivot: [n0[1], n0[2]], reach: S.graze }; return g;
}
const SPECIES = [
  { name: 'sheep', geo: { seed: 5, L: 1.02, H: 0.8, W: 0.19, leg: 0.03, fluff: 0.16, wide: 1.06, body: 0xcfc6b2, face: 0x2a211a, legC: 0x3a2f26, neckUp: 0.24, neckFwd: 0.13, head: 0.27, muzzle: 0.27, tail: 0.18, tailW: 1.7, horn: [0.1, 2.2] }, graze: 0.95, run: 6.5, tints: [0xffffff, 0xf2ead8, 0xe6dcc8, 0x5a4a3c, 0xfff8ea], n: [14, 34], spread: 15 },
  { name: 'cow', geo: { seed: 8, L: 1.75, H: 1.32, W: 0.4, leg: 0.046, body: 0x4b382a, belly: 1.1, muscle: 1, face: 0xb9ab98, nose: 0xc9a890, neckUp: 0.22, neckFwd: 0.34, head: 0.5, muzzle: 0.24, tail: 0.85, tailW: 0.4, horn: [0.2, 1.5] }, graze: 1.0, run: 7, tints: [0xffffff, 0xd8b090, 0x574840, 0xffe8d0, 0x3c3230], n: [5, 12], spread: 20 },
  { name: 'horse', geo: { seed: 12, L: 1.6, H: 1.48, W: 0.32, leg: 0.042, body: 0x463426, muscle: 1.15, face: 0x3e2d22, neckUp: 0.62, neckFwd: 0.42, head: 0.56, muzzle: 0.19, headDown: 0.75, tail: 0.9, tailW: 1.0, tailC: 0x15100c, mane: 0x15100c, ear: 0.45, earR: 1.0 }, graze: 1.45, run: 13, tints: [0xffffff, 0xb08060, 0x5a4538, 0xffd8a8, 0xe8e4de], n: [4, 10], spread: 24 },
];
const MAXI = 130;

export class Animals {
  constructor(ctx, road, sat, ground, Q) {
    this.ctx = ctx; this.ground = ground; this.group = new THREE.Group(); this.group.name = 'animals';
    this.kinds = SPECIES.map((S) => {
      const g = beast(S.geo), g2 = beast(S.geo, 0.45);
      const mk = (sh) => {
        const p = g.userData.pivot;
        sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aLeg,iAn;attribute float aHead;varying vec3 vBp;varying vec2 vBk;');
        sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
vBp=position;vBk=vec2(length(instanceMatrix[0].xyz),aHead);
          if(aLeg.x>.5){float a=sin((iAn.x+aLeg.z)*6.2832)*iAn.y,h=aLeg.w-transformed.y,lift=max(0.,cos((iAn.x+aLeg.z)*6.2832))*iAn.y*.35;float dz=transformed.z-aLeg.y;transformed.z=aLeg.y+dz*cos(a)+h*sin(a);transformed.y=aLeg.w-h*cos(a)+dz*sin(a)+lift*h*.5;}
          else if(aHead>0.){float a=aHead*(iAn.z*${S.graze.toFixed(2)}+iAn.w);vec2 q=vec2(transformed.y-${p[0].toFixed(3)},transformed.z-${p[1].toFixed(3)});transformed.y=${p[0].toFixed(3)}+q.x*cos(a)-q.y*sin(a);transformed.z=${p[1].toFixed(3)}+q.y*cos(a)+q.x*sin(a)*.6;}
          transformed.y+=abs(sin(iAn.x*6.2832))*iAn.y*.07;`);
      };
      const m = weatherize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.8 }), { snow: 0.55, wet: 0.5, snowUp: 0.75 }); patch(m, 'beast' + S.name, (sh) => { mk(sh);
        sh.fragmentShader = rep(sh.fragmentShader, '#include <common>', `#include <common>
          varying vec3 vBp;varying vec2 vBk;float bh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
          float bn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+vec3(1,1,1)),f.x),f.y),f.z);}
          float coat(vec3 p){return ${S.name === 'sheep' ? '(abs(bn(p*24.)-.5)*1.5+abs(bn(p*55.)-.5)*.8)*step(vBk.y,.5)' : 'bn(p*vec3(70.,26.,26.))*.22+bn(p*7.)*.35'};}`);
        sh.fragmentShader = rep(sh.fragmentShader, '#include <color_fragment>', '#include <color_fragment>\n' + (S.name === 'sheep' ? 'diffuseColor.rgb*=mix(1.,.5+.95*coat(vBp),step(vBk.y,.5));diffuseColor.rgb*=mix(vec3(.62,.52,.4),vec3(1.),smoothstep(.36,.62,vBp.y+.12*bn(vBp*9.)));'
          : S.name === 'cow' ? '{float sd=vBk.x*173.;float k=smoothstep(.5,.54,bn(vBp*vec3(2.2,2.6,2.6)+sd)+.07*bn(vBp*30.))*step(.35,fract(sd*3.7))*step(vBk.y,.7);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.5,.43),k);diffuseColor.rgb*=.75+.5*bn(vBp*vec3(60.,22.,22.));}'
          : '{diffuseColor.rgb*=(.72+.5*bn(vBp*vec3(60.,20.,20.)))*mix(.35,1.,smoothstep(.25,.75,vBp.y));}'));
        sh.fragmentShader = rep(sh.fragmentShader, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {float e=.004,c0=coat(vBp);vec3 g=vec3(coat(vBp+vec3(e,0,0))-c0,coat(vBp+vec3(0,e,0))-c0,coat(vBp+vec3(0,0,e))-c0)/e*${S.name === 'sheep' ? '.02' : '.008'};float fd=1.-smoothstep(12.,45.,length(vViewPosition));normal=normalize(normal-(viewMatrix*vec4(g-dot(g,normal)*normal,0.)).xyz*fd);}`); });
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); patch(dm, 'beastD' + S.name, mk);
      const make = (g) => { const an = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4); an.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iAn', an);
      const mesh = new THREE.InstancedMesh(g, m, MAXI); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.customDepthMaterial = dm; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.name = S.name; this.group.add(mesh); return { S, mesh, an, n: 0 }; };
      const lod = [make(g), make(g2)]; lod[1].mesh.name += '-far'; return { S, lod };
    });
    this.herds = []; const W = ctx.world, T = W.track, o = {};
    for (let s = 260; s < T.length - 200; s += 150) {
      if (s > T.tunnel[0] - 120 && s < T.tunnel[1] + 120) continue;
      const R = cellRng(s, 1, 4711); W.sample(s, o);
      for (let k = 0; k < 7; k++) {
        const side = R() < 0.5 ? 1 : -1, d = o.hw + 20 + R() * 55, x = o.x + o.nx * side * d + o.tx * (R() - 0.5) * 80, z = o.z + o.nz * side * d + o.tz * (R() - 0.5) * 80;
        if (ground.slope(x, z, 5) > 0.42 || sat.green(x, z) < 0.12 || road.clearance(x, z, null, 40) < 13 || this.herds.some((h) => Math.hypot(h.x - x, h.z - z) < 230)) continue;
        const kd = R() < 0.55 ? 0 : R() < 0.55 ? 1 : 2, S = SPECIES[kd], n = Math.round((S.n[0] + R() * (S.n[1] - S.n[0])) * Q.animals), h = { x, z, k: kd, a: [], spread: S.spread };
        for (let i = 0; i < n; i++) {
          const a = R() * 6.283, r = Math.sqrt(R()) * S.spread, ax = x + Math.cos(a) * r, az = z + Math.sin(a) * r; if (road.clearance(ax, az, null, 30) < 4 || ground.slope(ax, az, 1.5) > 0.7) continue;
          const c = new THREE.Color(S.tints[(R() * R() * S.tints.length) | 0]); h.a.push({ hx: ax, hz: az, x: ax, z: az, y: ground.y(ax, az), yaw: R() * 6.283, v: 0, ph: R(), t: R() * 8, graze: R() < 0.7 ? 1 : 0, gz: 0.7, look: 0, ty: 0, want: R() * 6.283, s: (0.86 + R() * 0.24) * (R() < 0.16 ? 0.62 : 1), c, m: 0 });
        }
        if (h.a.length > 2) this.herds.push(h); break;
      }
    }
    this.R = rng(99); this.count = this.herds.reduce((n, h) => n + h.a.length, 0);
  }
  update(dt) {
    const { camera, car, world } = this.ctx, cp = camera.position, R = this.R, RD = 480; for (const K of this.kinds) K.lod[0].n = K.lod[1].n = 0;
    for (const h of this.herds) {
      const hd = Math.hypot(h.x - cp.x, h.z - cp.z); if (hd > RD) continue;
      const K = this.kinds[h.k], S = K.S, carNear = car && Math.hypot(car.pos.x - h.x, car.pos.z - h.z) < 110;
      for (const a of h.a) {
        if (dt > 0) {
          let scare = 0, dx = 0, dz = 0, dc = 1e9;
          if (carNear) { dx = a.x - car.pos.x; dz = a.z - car.pos.z; dc = Math.hypot(dx, dz) || 1; scare = smoothstep(46, 20, dc) * (0.35 + 0.65 * smoothstep(4, 18, car.speed)); }
          a.t -= dt; let vw = 0;
          if (scare > 0.25) { a.want = Math.atan2(dx + (a.ph - 0.5) * 9, dz + (a.s - 0.9) * 40); vw = S.run * scare * a.s; a.graze = 0; a.t = 2 + R() * 3; }
          else if (a.t < 0) { a.t = 3 + R() * 9; const far = Math.hypot(a.x - a.hx, a.z - a.hz) > S.spread * 0.6; a.graze = R() < 0.72 && !far ? 1 : 0; a.m = far || R() < 0.4 ? 1 : 0; a.want = far ? Math.atan2(a.hx - a.x, a.hz - a.z) : a.yaw + (R() - 0.5) * 2.4; a.ty = (R() - 0.5) * 0.5; }
          else if (a.m) vw = a.graze ? 0.18 : 0.7;
          a.v += (vw - a.v) * Math.min(1, dt * 2.2);
          let dy = a.want - a.yaw; dy -= Math.PI * 2 * Math.floor((dy + Math.PI) / (Math.PI * 2)); if (a.v > 0.05) a.yaw += clamp(dy, -1, 1) * Math.min(1, dt * (1 + a.v * 0.5));
          if (a.v > 0.03) {
            let nx = a.x + Math.sin(a.yaw) * a.v * dt, nz = a.z + Math.cos(a.yaw) * a.v * dt; const rd = world.roadDist(nx, nz);
            if (rd < 8.5 && rd < world.roadDist(a.x, a.z)) { a.want = a.yaw + 1.8; a.yaw += dt * 3; nx = a.x; nz = a.z; }
            if (hd < 260 && this.ground.slope(nx, nz, 1.2) > 1) { a.want += 2; nx = a.x; nz = a.z; }
            a.x = nx; a.z = nz; a.y = this.ground.y(nx, nz); a.ph = (a.ph + dt * a.v / (0.75 * a.s * (0.6 + a.v * 0.16))) % 1;
          }
          if (dc < 3.4) { const p = 3.4 - dc; a.x += dx / dc * p; a.z += dz / dc * p; a.y = this.ground.y(a.x, a.z); }
          a.gz += ((a.graze && a.v < 0.4 ? 1 : 0) - a.gz) * Math.min(1, dt * 1.6); a.look += ((scare > 0.05 && scare <= 0.25 ? -0.18 : a.ty * 0.4) - a.look) * Math.min(1, dt * 3);
        }
        const L = K.lod[(a.x - cp.x) ** 2 + (a.z - cp.z) ** 2 > 1500 ? 1 : 0], i = L.n; if (i >= MAXI) break; L.n++;
        M.compose(P.set(a.x, a.y - 0.02, a.z), Qt.setFromAxisAngle(Y, a.yaw), Sc.setScalar(a.s)); L.mesh.setMatrixAt(i, M); L.mesh.instanceColor.setXYZ(i, a.c.r, a.c.g, a.c.b);
        const wob = a.gz * 0.07 * Math.sin(U.uTime.value * 2.3 + a.s * 40);
        L.an.setXYZW(i, a.ph, Math.min(0.62, a.v * 0.3 + (a.v > 2 ? 0.12 : 0)), a.gz, a.look * (1 - a.gz) + wob);
      }
    }
    for (const k of this.kinds) for (const K of k.lod) { K.mesh.count = K.n; K.mesh.visible = K.n > 0; if (K.n) { K.mesh.instanceMatrix.needsUpdate = K.mesh.instanceColor.needsUpdate = K.an.needsUpdate = true; } }
  }
}
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Qt = new THREE.Quaternion(), Sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
