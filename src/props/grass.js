// Near-field alpine turf. Instanced square chunks in overlapping rings, placed on the GPU from the Field texture and
// coloured with the terrain's own material weights:
//   - clump cards (painted blades) that cover the soil, near / middle / far
//   - a few real blades right in front of the camera
//   - taller tufts, feather grass and flowers as accents
import * as THREE from 'three';
import { U } from '../core/env.js';
import { rng } from '../core/noise.js';
import { NOISE_GLSL, patch, rep } from './shaders.js';
import { Field } from './field.js';
import { GROUND_GLSL, noiseTexture } from './ground.js';
import { turfAtlas } from './cards.js';

const TRAIL = 12;

/** one chunk: every clump of an S×S metre square */
function chunkGeometry(S, perSide, o) {
  const R = rng(o.seed);
  const pos = [], base = [], info = [], nor = [], uv = [], idx = [];
  let v = 0;
  const push = (x, y, z, lx, lz, tb, t, rnd, part, nx, nz, u = 0, w = 0) => {
    pos.push(x, y, z, lx, lz); base.push(tb[0], tb[1], tb[2], tb[3]); info.push(t, rnd, part); nor.push(nx, 0, nz); uv.push(u, w); return v++;
  };
  const cell = S / perSide;
  for (let j = 0; j < perSide; j++)
    for (let i = 0; i < perSide; i++) {
      const x = (i + 0.02 + R() * 0.96) * cell, z = (j + 0.02 + R() * 0.96) * cell, r = R();
      const k = R();
      const type = k < o.flowers ? 1 : k < o.flowers + o.feather ? 2 : 0;
      const tb = [x, z, r, type];
      if (o.kind === 'cards') { cardClump(R, tb, push, idx, o); continue; }
      if (type === 1) { flowerTuft(R, tb, push, idx); continue; }
      const blades = type === 2 ? Math.round(o.blades * 1.2) : o.blades;
      for (let b = 0; b < blades; b++) {
        const yaw = (b / blades) * Math.PI * 2 + R() * 1.9;
        const dx = Math.cos(yaw), dz = Math.sin(yaw);
        const br = Math.sqrt(R()) * o.spread, pa = R() * Math.PI * 2;
        const bx = Math.cos(pa) * br, bz = Math.sin(pa) * br;
        const lean = (0.12 + R() * 0.8) * (type === 2 ? 0.75 : 1);
        const hm = (0.45 + R() * 0.75) * (type === 2 ? 1.05 : 1);
        const w = o.width * (0.65 + R() * 0.7) * (type === 2 ? 0.55 : 1);
        const sx = -dz, sz = dx;
        const ts = o.seg === 3 ? [0, 0.42, 0.76] : o.seg === 2 ? [0, 0.56] : [0];
        const br1 = R();
        const ids = [];
        const ring = (t, ww) => {
          const lx = dx * lean * t * t * 0.95 * hm, lz = dz * lean * t * t * 0.95 * hm;
          const y = (t - lean * 0.3 * t * t) * hm;
          ids.push(push(bx - sx * ww, y, bz - sz * ww, lx, lz, tb, t, br1, 0, dx, dz));
          if (ww > 0) ids.push(push(bx + sx * ww, y, bz + sz * ww, lx, lz, tb, t, br1, 0, dx, dz));
        };
        for (const t of ts) ring(t, (w / 2) * (1 - Math.pow(t, 1.7) * 0.8));
        ring(1, 0);
        for (let s = 0; s < ts.length - 1; s++) {
          const a = ids[s * 2], c = ids[s * 2 + 1], d = ids[s * 2 + 2], e = ids[s * 2 + 3];
          idx.push(a, c, d, c, e, d);
        }
        const last = (ts.length - 1) * 2;
        idx.push(ids[last], ids[last + 1], ids[last + 2]);
      }
    }
  const g = new THREE.InstancedBufferGeometry();
  const p5 = new THREE.InterleavedBuffer(new Float32Array(pos), 5);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(p5, 3, 0));
  g.setAttribute('aLean', new THREE.InterleavedBufferAttribute(p5, 2, 3));
  g.setAttribute('aBase', new THREE.Float32BufferAttribute(base, 4));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData.tris = idx.length / 3;
  g.userData.verts = v;
  return g;
}

/** a clump: upright cards radiating from the centre (side view) + one flat cushion card (seen from above) */
function cardClump(R, tb, push, idx, o) {
  const n = o.cards, y0 = R() * 6.283, ATL = 1 / 3;
  const quad = (p, u0, u1, vTop, vBot, t0, t1, rnd, part, nx, nz) => {
    const flip = R() < 0.5, ul = flip ? u1 : u0, ur = flip ? u0 : u1;
    const a = push(...p[0], tb, t0, rnd, part, nx, nz, ul, vBot), b = push(...p[1], tb, t0, rnd, part, nx, nz, ur, vBot);
    const e = push(...p[2], tb, t1, rnd, part, nx, nz, ul, vTop), f = push(...p[3], tb, t1, rnd, part, nx, nz, ur, vTop);
    idx.push(a, b, e, b, f, e);
  };
  for (let c = 0; c < n; c++) {
    const yaw = y0 + (c / n) * Math.PI * 2 + (R() - 0.5) * 0.8;
    const dx = Math.cos(yaw), dz = Math.sin(yaw), sx = -dz, sz = dx;
    const off = o.spread * (0.15 + R() * 0.85);
    const cx = dx * off, cz = dz * off;
    const hw = (o.width / 2) * (0.8 + R() * 0.45);
    const hm = 0.75 + R() * 0.6;
    const lean = (0.12 + R() * 0.5) * hm;
    const variant = (R() * 4) | 0, u0 = (variant & 1) * 0.5 + 0.002, row = variant >> 1;
    quad([[cx - sx * hw, -0.3, cz - sz * hw, 0, 0], [cx + sx * hw, -0.3, cz + sz * hw, 0, 0],
      [cx - sx * hw, hm, cz - sz * hw, dx * lean, dz * lean], [cx + sx * hw, hm, cz + sz * hw, dx * lean, dz * lean]],
      u0, u0 + 0.496, row * ATL + 0.002, (row + 1) * ATL - 0.002, 0, 1, R(), 4, dx, dz);
  }
  if (o.top) {
    const yaw = R() * 6.283, dx = Math.cos(yaw) * o.top / 2, dz = Math.sin(yaw) * o.top / 2;
    const u0 = (R() < 0.5 ? 0 : 0.5) + 0.002, h = 0.3;
    quad([[-dx + dz, h, -dz - dx, 0, 0], [dx + dz, h, dz - dx, 0, 0], [-dx - dz, h * 1.15, -dz + dx, 0, 0], [dx - dz, h * 1.15, dz + dx, 0, 0]],
      u0, u0 + 0.496, 2 * ATL + 0.002, 3 * ATL - 0.002, 0.5, 0.5, R(), 4, 0, 1);
  }
}

function flowerTuft(R, tb, push, idx) {
  // a rosette of basal leaves
  for (let b = 0; b < 7; b++) {
    const yaw = R() * Math.PI * 2, dx = Math.cos(yaw), dz = Math.sin(yaw), w = 0.012, hm = 0.25 + R() * 0.3, br = R() * 0.07;
    const bx = dx * br, bz = dz * br;
    const a = push(bx - dz * w, 0, bz + dx * w, 0, 0, tb, 0, R(), 1, dx, dz), c = push(bx + dz * w, 0, bz - dx * w, 0, 0, tb, 0, R(), 1, dx, dz), d = push(bx, hm, bz, dx * 0.55 * hm, dz * 0.55 * hm, tb, 0.7, R(), 1, dx, dz);
    idx.push(a, c, d);
  }
  for (let f = 0; f < 5; f++) {
    const ox = (R() - 0.5) * 0.26, oz = (R() - 0.5) * 0.26, hm = 0.65 + R() * 0.55, rr = R();
    const lx = (R() - 0.5) * 0.22, lz = (R() - 0.5) * 0.22, w = 0.0028;
    const a = push(ox - w, 0, oz, 0, 0, tb, 0, rr, 1, 0, 1), c = push(ox + w, 0, oz, 0, 0, tb, 0, rr, 1, 0, 1);
    const d = push(ox, hm, oz, lx, lz, tb, 0.9, rr, 1, 0, 1);
    idx.push(a, c, d);
    // flower head: a star of petals, almost flat
    const head = 0.019 * (0.8 + R() * 0.55);
    const petals = 6;
    const ctr = push(ox, hm + 0.02, oz, lx, lz, tb, 1, rr, 3, 0, 1);
    const tilt = (R() - 0.5) * 2.0;
    let first = -1, prev = -1;
    for (let p = 0; p <= petals * 2; p++) {
      const an = (p / (petals * 2)) * Math.PI * 2 + f;
      const rad = p % 2 ? head : head * 0.45;
      const q = p === petals * 2 ? first : push(ox + Math.cos(an) * rad, hm + Math.cos(an) * rad * tilt, oz + Math.sin(an) * rad, lx, lz, tb, 1, rr, 2, Math.cos(an), Math.sin(an));
      if (p === 0) first = q; else idx.push(ctr, q, prev);
      prev = q;
    }
  }
}

const VERT_PARS = /* glsl */`
  attribute vec2 aLean, aUv; attribute vec4 aBase; attribute vec3 aInfo; attribute vec4 iChunk;
  uniform sampler2D uField; uniform float uFieldN, uRes, uChunk, uTime, uSnow, uWet, uNight, uDensity, uHMul;
  uniform vec4 uRange; uniform vec3 uVar; uniform vec2 uWind, uHeight; uniform vec3 uCarPos; uniform vec4 uTrail[${TRAIL}];
  varying vec3 vGColor, vRoot, vAlt; varying vec2 vCuv; varying float vBack;
  vec3 gPos;
  ${NOISE_GLSL}
  ${GROUND_GLSL}
  vec4 fTex(ivec2 c){int n=int(uFieldN);return texelFetch(uField,ivec2(((c.x%n)+n)%n,((c.y%n)+n)%n),0);}
  // weather applied to a plant colour
  vec3 wx(vec3 col, float t, float snowC){
    float snowK=clamp(snowC*(1.15-.55*t)+smoothstep(.3,.9,uSnow)*.3*(1.-t),0.,.96);
    return mix(col,vec3(.76,.79,.84),snowK)*mix(1.,.6,uWet);
  }
`;

const VERT_MAIN = /* glsl */`
  float S=uChunk; int orient=int(iChunk.w+.5);
  vec2 loc=aBase.xy-.5*S, off=position.xz, lean=aLean;
  if((orient&1)!=0){loc=loc.yx;off=off.yx;lean=lean.yx;}
  if((orient&2)!=0){loc.x=-loc.x;off.x=-off.x;lean.x=-lean.x;}
  if((orient&4)!=0){loc.y=-loc.y;off.y=-off.y;lean.y=-lean.y;}
  vec2 wp=iChunk.xy+.5*S+loc;
  // break up the planting grid
  wp+=(vec2(pvn(wp*1.9),pvn(wp*1.9+5.2))-.5)*.34;
  float type=aBase.w, t=aInfo.x, part=aInfo.z;
  float r1=fract(aBase.z+iChunk.z), r2=ph21(wp*3.17), r3=ph21(wp*1.31+17.), r4=ph21(wp*5.13+3.), r5=ph21(wp*1.93+11.);
  float dist=distance(wp,cameraPosition.xz);
  float dj=dist+(r2-.5)*(uRange.w-uRange.z)*.6;
  float fade=smoothstep(uRange.x,uRange.y,dj)*(1.-smoothstep(uRange.z,uRange.w,dj));
  gPos=vec3(wp.x,-1000.,wp.y);
  vec3 objectNormal=vec3(0.,1.,0.);
  vGColor=vec3(0.); vRoot=vec3(0.); vAlt=vec3(0.); vBack=0.; vCuv=aUv;
  if(fade>.02){
    vec2 fp=wp/uRes; ivec2 c0=ivec2(floor(fp)); vec2 fr=fract(fp);
    vec4 f00=fTex(c0), f10=fTex(c0+ivec2(1,0)), f01=fTex(c0+ivec2(0,1)), f11=fTex(c0+ivec2(1,1));
    vec4 fm=mix(mix(f00,f10,fr.x),mix(f01,f11,fr.x),fr.y);
    float h=fm.x, gap=fm.z;
    float dhx=mix(f10.x-f00.x,f11.x-f01.x,fr.y)/uRes, dhz=mix(f01.x-f00.x,f11.x-f10.x,fr.x)/uRes;
    vec3 tN=normalize(vec3(-dhx,1.,-dhz));
    float cover=fm.y;
    if(min(min(f00.y,f10.y),min(f01.y,f11.y))<-.5) cover=0.; // not streamed yet
    // never bridge a cut face or wall: the four corners must belong to one surface
    if(max(max(f00.x,f10.x),max(f01.x,f11.x))-min(min(f00.x,f10.x),min(f01.x,f11.x))>1.25*uRes) cover=0.;
    Gnd g=groundAt(wp,h,tN.y,gap);
    // ragged thinning edge: the first plants stand 0.3 - 0.8 m outside the shoulder
    float e0=.3+.5*pvn(wp*.55+3.)+(uRes>2.?1.4:0.);
    float edgeK=smoothstep(e0-.02,e0+1.5,gap+(r3-.5)*.7);
    cover*=step(e0,gap)*mix(.32,1.,edgeK);
    // a closed carpet where the ground is grassy, clumps on dry soil, a few tufts among rock and scree
    float clumpN=pvn(wp*.85)*.62+pvn(wp*2.3+7.)*.38;
    float lush=smoothstep(.08,.62,(g.grass+g.verge*.5)+g.green*.7);
    float sparse=smoothstep(.3,.62,clumpN)*.9+.3;
    float dens=cover*mix(sparse,1.35,lush)*(1.-smoothstep(.30,.62,g.rock))*(1.-g.scree*.82)*smoothstep(.70,.84,tN.y)*(1.-g.verge*.45);
    float patchF=pvn(wp*.13+vec2(31.7,5.1));
    float drift=smoothstep(.40,.62,patchF*.6+pvn(wp*.021+3.7)*.55);
    if(type==1.) dens*=drift*(part>3.5?.92:1.4)*smoothstep(3380.,3080.,g.el);
    if(type==2.) dens*=smoothstep(.45,.72,pvn(wp*.045+9.3))*1.4;
    float snowC=groundSnow(g,tN.y,uSnow);
    float alive=step(r1,dens*uDensity*(.3+.7*fade)*(1.-.6*snowC));
    if(alive>.5){
      float clump=pvn(wp*.55), big=pvn(wp*.085+4.), mott=pvn(wp*.27+13.);
      float hk=clamp(pow(r4,1.5)*.62+(clump*clump*.7+big*.3)*.6-.1,0.,1.);
      float H=mix(uHeight.x,uHeight.y,hk)*(.72+.42*lush);
      if(uVar.x>0.) H*=1.+.75*step(.93,ph21(wp*2.71+19.))*uVar.x; // a tall tussock now and then
      if(type==1.) H=part>3.5?mix(uHeight.x,uHeight.y,r3*.7+big*.3):.15+.15*r3+.06*big;
      if(type==2.) H=.32+.2*r3;
      H*=uHMul*(1.-.62*snowC)*mix(1.,.55,g.verge)*mix(.55,1.,edgeK);
      H*=mix(.3,1.,fade);
      vec3 p=vec3(off.x,position.y*H,off.y);
      float wide=mix(1.,mix(.55,1.6,r5*r5*.6+r5*.4),uVar.y)*mix(.6,1.,edgeK);
      if(part>3.5){ p.xz*=wide*mix(.55,1.,fade)*(1.-.3*snowC); }
      else if(type!=1.){ float wm=1.+smoothstep(8.,40.,dist)*.9; float ll=length(lean); vec2 side=ll>.0001?vec2(-lean.y,lean.x)/ll:vec2(1.,0.); p.xz+=side*dot(off,side)*(wm-1.)*.14; }
      p.xz+=lean*H;
      // each clump leans its own way
      float la=ph21(wp*.77+2.)*6.2831; p.xz+=vec2(cos(la),sin(la))*(ph21(wp*2.17+9.)*.55)*H*max(position.y,0.)*uVar.y;
      p.y+=dhx*p.x+dhz*p.z; // lie on the slope
      // wind: travelling gusts
      float wl=length(uWind); vec2 wdir=wl>.01?uWind/wl:vec2(1.,0.);
      float gust=pvn(wp*.065-uWind*uTime*.11)*.75+pvn(wp*.21-uWind*uTime*.33)*.25;
      float amp=(.05+wl*.045)*(.12+1.8*gust*gust);
      float flut=sin(uTime*(4.5+3.*r2)+wp.x*1.9+wp.y*1.3+aInfo.y*6.)*(.05+wl*.009);
      vec2 bend=wdir*(amp+flut*.5)+vec2(-wdir.y,wdir.x)*flut*.6;
      float tt=t*t;
      // the car pushes plants aside and leaves a flattened wake
      vec2 dc=wp-uCarPos.xz; float dl=length(dc);
      float press=0., wake=0.;
      if(dl<34.){
        press=(1.-smoothstep(.9,2.5,dl))*(1.-smoothstep(1.2,2.6,abs(uCarPos.y-h-.5)));
        bend+=dc/max(dl,.05)*press*1.3;
        for(int i=0;i<${TRAIL - 1};i++){
          vec4 a=uTrail[i], b=uTrail[i+1]; if(a.z<=0.||b.z<=0.) continue;
          vec2 ab=b.xy-a.xy; float u=clamp(dot(wp-a.xy,ab)/max(dot(ab,ab),.01),0.,1.);
          vec2 q=wp-a.xy-ab*u; float k=mix(a.z,b.z,u)*(1.-smoothstep(.75,1.35,length(q)));
          if(k>wake){wake=k;bend+=q/max(length(q),.1)*k*.3;}
        }
      }
      float squash=max(press*.74,wake*.66);
      p.xz+=bend*H*tt;
      p.y-=min(dot(bend,bend)*.45,.7)*H*tt;
      p.y-=squash*position.y*H;
      gPos=vec3(wp.x,h-.012,wp.y)+p;
      // lighting follows the slope under the root, with a slight facing term
      vec3 bn=vec3(normal.x,0.,normal.z);
      if((orient&1)!=0)bn=bn.zyx; if((orient&2)!=0)bn.x=-bn.x; if((orient&4)!=0)bn.z=-bn.z;
      if(dot(bn,cameraPosition-gPos)<0.) bn=-bn;
      objectNormal=normalize(tN+bn*.14);
      // ---- colour: root = the ground underneath; tips mix green, olive, gold, straw and rust in patches
      vec3 ground=g.col;
      float lg=dot(ground,vec3(.3,.59,.11));
      float cp=pvn(wp*.41+8.), hue=ph21(wp*.91+5.);
      float G=clamp(g.green*2.1+(mott-.5)*.85+(big-.5)*.6+(cp-.5)*.55+(hue-.5)*.16+g.lush*.10,0.,1.);
      vec3 cGreen=vec3(.075,.17,.022), cOlive=vec3(.16,.2,.046), cGold=vec3(.33,.235,.055), cStraw=vec3(.5,.41,.19), cRust=vec3(.22,.11,.045);
      vec3 gTint=mix(cOlive,cGreen,smoothstep(.45,.9,G+(r3-.5)*.2));
      vec3 dTint=mix(cGold,cStraw,mix(cp*cp,r3*r3,.35)*.8);
      if(hue>.985) dTint=mix(dTint,cRust,.6);
      float dryK=1.-smoothstep(.12,.62,G+(r2-.5)*.22);
      float light=clamp(.28+lg*5.4,.42,1.18); // dark ground, darker plants
      float val=mix(1.,.86+.28*ph21(wp*3.71+2.),uVar.y);
      vec3 tint=mix(mix(gTint,dTint,dryK)*light,ground*1.8,.24)*val;
      vec3 alt=mix((dryK>.5?mix(cOlive,cGold,r3):dTint)*light,ground*1.8,.24)*val;
      vec3 root=mix(ground,g.cVerge,g.verge)*.92;
      float var=mix(.88,1.12,pvn(wp*.031+2.));
      // contrast against the ground falls away with distance so clumps never read as dots
      float far=smoothstep(14.,75.,dist)*.62;
      tint=mix(tint,ground*1.32,far); alt=mix(alt,ground*1.32,far); root=mix(root,ground*1.05,far);
      // the short mat between clumps stays close to the soil colour
      tint=mix(tint,ground*1.45,uVar.z); alt=mix(alt,ground*1.45,uVar.z);
      if(part>3.5){
        tint*=.86; alt*=.86;
        if(type==1.){
          float pick=pvn(wp*.043+71.3)+(ph21(floor(wp*.33))-.5)*.20+(r5-.5)*.10;
          vec3 petal=pick<.36?vec3(.80,.80,.74):pick<.47?vec3(.90,.60,.015):pick<.58?vec3(.30,.13,.62):pick<.70?vec3(.74,.17,.36):vec3(.86,.42,.62);
          alt=petal*(.72+.4*r2)*clamp(.62+lg*2.2,.7,1.12); tint=mix(vec3(.085,.165,.036)*light,ground*1.5,.35); root=mix(root,ground*1.05,.5);
        }
        vGColor=wx(tint*var,.75,snowC); vAlt=wx(alt*var,.75,snowC); vRoot=wx(root*var,0.,snowC);
        if(uRange.w>50.){ float m=smoothstep(uRange.z-12.,uRange.w,dj); vGColor=mix(vGColor,vRoot,m); vAlt=mix(vAlt,vRoot,m); }
      } else {
        vec3 col=mix(root,tint*1.08,smoothstep(.02,1.,t+(aInfo.y-.5)*.3));
        col=mix(col,alt,step(.72,aInfo.y)*smoothstep(.4,1.,t));
        col*=(.82+.36*aInfo.y)*var;
        if(type==2.&&part==0.) col=mix(col,vec3(.50,.42,.27)*light,smoothstep(.55,1.,t)*.85);
        float ao=mix(.75,1.,smoothstep(0.,.45,t));
        if(part>.5){
          if(part<1.5){ col=mix(root,vec3(.085,.165,.036)*light,.3+.7*t); }
          else {
            float pick=pvn(wp*.043+71.3)+(ph21(floor(wp*.33))-.5)*.25;
            vec3 petal= pick<.43? vec3(.70,.71,.62) : pick<.58? vec3(.90,.62,.012) : vec3(.19,.075,.45);
            if(part>2.5) petal= pick<.43? vec3(.55,.45,.12) : pick<.58? vec3(.68,.29,.008) : vec3(.78,.55,.05);
            col=petal*(.82+.3*aInfo.y)*clamp(.6+lg*2.,.7,1.1); ao=1.;
          }
        }
        vGColor=wx(col*ao,t,snowC);
      }
      vBack=t*(1.-uNight)*(1.-.7*uWet)*(1.-snowC);
    }
  }
  #ifdef USE_TANGENT
  vec3 objectTangent=vec3(1.,0.,0.);
  #endif
`;

// light scattering through blades when looking toward the sun (uses the shadowed light colour)
const FRAG_LIGHT = /* glsl */`
  void RE_Direct_Grass(const in IncidentLight dl,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 gc,const in LambertMaterial m,inout ReflectedLight rl){
    RE_Direct_Lambert(dl,gp,gn,gv,gc,m,rl);
    float toward=saturate(dot(-gv,dl.direction));
    float slopeLit=smoothstep(-.02,.3,dot(gn,dl.direction));
    rl.directDiffuse+=dl.color*(toward*toward*toward)*vBack*slopeLit*1.6*BRDF_Lambert(m.diffuseColor);
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Grass
`;

function grassMaterial(u, kind) {
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff });
  mat.name = 'props-grass-' + kind;
  return patch(mat, 'grass-' + kind, (sh) => {
    Object.assign(sh.uniforms, u, { uTime: U.uTime, uWind: U.uWind, uSnow: U.uSnow, uWet: U.uWet, uCarPos: U.uCarPos, uNight: U.uNight });
    sh.vertexShader = rep(sh.vertexShader, '#include <common>', '#include <common>\n' + VERT_PARS);
    sh.vertexShader = rep(sh.vertexShader, '#include <beginnormal_vertex>', VERT_MAIN);
    sh.vertexShader = rep(sh.vertexShader, '#include <begin_vertex>', 'vec3 transformed=gPos;');
    let f = sh.fragmentShader;
    f = rep(f, '#include <common>', '#include <common>\nvarying vec3 vGColor, vRoot, vAlt; varying vec2 vCuv; varying float vBack;' + (kind === 'cards' ? '\nuniform sampler2D uCards;' : ''));
    f = rep(f, '#include <lights_lambert_pars_fragment>', '#include <lights_lambert_pars_fragment>\n' + FRAG_LIGHT);
    f = rep(f, '#include <color_fragment>', kind === 'cards' ? `
      {
        vec4 tx=texture2D(uCards,vCuv);
        if(tx.a<.5) discard;
        vec3 blade=mix(vGColor,vAlt,smoothstep(.55,.85,tx.g));
        diffuseColor.rgb=mix(vRoot,blade,smoothstep(0.,.5,tx.b))*(.5+.82*tx.r);
      }` : 'diffuseColor.rgb=vGColor;');
    f = rep(f, '#include <normal_fragment_begin>', 'float faceDirection=1.0; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    sh.fragmentShader = f;
  });
}

export class Grass {
  constructor(ctx, road, sat, ground, Q) {
    this.ctx = ctx;
    const [r0, r1, r2] = Q.grassR;
    this.field = new Field(ctx.world, road, ground, r1, 1);
    this.far = new Field(ctx.world, road, ground, r2, 4); // the belt beyond: a clump comes in where it is less than a pixel tall, so nobody sees it arrive
    this.shared = { uSat: { value: sat.texture() }, uNoise: { value: noiseTexture() }, uCards: { value: turfAtlas() } };
    const uFlowers = { value: turfAtlas(true) };
    this.group = new THREE.Group();
    this.group.name = 'grass';
    this.trail = Array.from({ length: TRAIL }, () => new THREE.Vector4(0, 0, 0, 0));
    const d = Math.sqrt(Q.grass);
    const V = (a, b, c, e) => new THREE.Vector4(a, b, c, e);
    const P = (n) => Math.max(2, Math.round(n * d));
    this.rings = [
      // soil cover
      this._ring({ kind: 'cards', S: 4, per: P(15), r: r0 * 0.64, range: V(-30, -20, r0 * 0.36, r0 * 0.64), seed: 7, cards: 4, top: 0, width: 0.31, spread: 0.13, h: [0.08, 0.31], flowers: 0, feather: 0, hMul: 1 }),
      this._ring({ kind: 'cards', S: 8, per: P(16), r: r0 * 1.18, range: V(r0 * 0.3, r0 * 0.54, r0 * 0.80, r0 * 1.18), seed: 17, cards: 3, top: 0, width: 0.50, spread: 0.18, h: [0.09, 0.32], flowers: 0, feather: 0, hMul: 1 }),
      this._ring({ kind: 'cards', S: 16, per: P(15), r: r1, range: V(r0 * 0.72, r0 * 1.08, r1 * 0.68, r1), seed: 23, cards: 3, top: 0, width: 1.12, spread: 0.38, vari: [0.5, 0.8, 0], h: [0.12, 0.33], flowers: 0, feather: 0, hMul: 1 }),
      // very short turf filling the soil between clumps
      this._ring({ kind: 'cards', S: 4, per: P(14), r: r0 * 0.52, range: V(-30, -20, r0 * 0.28, r0 * 0.52), seed: 41, cards: 3, top: 0.40, width: 0.23, spread: 0.09, h: [0.03, 0.085], vari: [0, 0.6, 0.72], flowers: 0, feather: 0, hMul: 1 }),
      // flowers: whole drifts of them, seen from the car as sheets of colour
      this._ring({ kind: 'cards', S: 8, per: P(17), r: r0 * 1.12, range: V(-30, -20, r0 * 0.78, r0 * 1.12), seed: 53, cards: 3, top: 0.34, width: 0.36, spread: 0.12, vari: [0, 0.5, 0], h: [0.15, 0.34], flowers: 2, feather: 0, hMul: 1, tex: uFlowers }),
      this._ring({ kind: 'cards', S: 16, per: P(16), r: r1, range: V(r0 * 0.7, r0 * 1.06, r1 * 0.72, r1), seed: 59, cards: 3, top: 0.9, width: 1.05, spread: 0.42, vari: [0, 0.6, 0], h: [0.20, 0.38], flowers: 2, feather: 0, hMul: 1, tex: uFlowers }),
      this._ring({ kind: 'cards', field: this.far, S: 32, per: P(10), r: r2, range: V(r1 * 0.62, r1 * 0.94, r2 * 0.55, r2), seed: 67, cards: 2, top: 0, width: 3.1, spread: 0.9, vari: [0.3, 0.8, 0], h: [0.17, 0.40], flowers: 0, feather: 0, hMul: 1 }),
      this._ring({ kind: 'cards', field: this.far, S: 32, per: P(9), r: r2, range: V(r1 * 0.66, r1 * 0.96, r2 * 0.55, r2), seed: 71, cards: 2, top: 1.5, width: 2.8, spread: 0.9, vari: [0, 0.6, 0], h: [0.22, 0.42], flowers: 2, feather: 0, hMul: 1, tex: uFlowers }),
      // real blades right in front of the lens
      this._ring({ kind: 'blades', S: 4, per: P(13), r: r0 * 0.46, range: V(-30, -20, r0 * 0.26, r0 * 0.46), seed: 29, seg: 2, blades: 10, width: 0.0082, spread: 0.19, h: [0.09, 0.36], flowers: 0, feather: 0, hMul: 1 }),
      // accents: taller tufts, feather grass, flowers
      this._ring({ kind: 'blades', S: 8, per: P(10), r: r0 * 1.18, range: V(-30, -20, r0 * 0.82, r0 * 1.18), seed: 11, seg: 2, blades: 8, width: 0.0155, spread: 0.1, vari: [0.25, 0.6, 0], h: [0.18, 0.46], flowers: 0.16, feather: 0.2, hMul: 1 }),
    ];
    this.frustum = new THREE.Frustum();
    this.pv = new THREE.Matrix4();
    this.box = new THREE.Box3();
    this.stats = { chunks: this.rings.map(() => 0), clumps: 0, tris: 0, verts: 0, draws: 0 };
  }
  _ring(o) {
    const n = this.group.children.length, F = o.field || this.field;
    const geo = chunkGeometry(o.S, o.per, o);
    const reach = Math.ceil(o.r / o.S) + 1, max = (reach * 2 + 1) ** 2;
    const inst = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    inst.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iChunk', inst);
    geo.instanceCount = 0;
    const u = {
      uField: { value: F.tex }, uFieldN: { value: F.N }, uRes: { value: F.res }, uChunk: { value: o.S },
      uRange: { value: o.range }, uVar: { value: new THREE.Vector3(...(o.vari || [1, 1, 0])) }, uDensity: { value: 1 }, uHMul: { value: o.hMul }, uHeight: { value: new THREE.Vector2(...o.h) },
      uTrail: { value: this.trail }, ...this.shared, ...(o.tex ? { uCards: o.tex } : {}),
    };
    const mesh = new THREE.Mesh(geo, grassMaterial(u, o.kind));
    mesh.name = 'grass-ring' + n;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = o.kind === 'cards' ? 2 : 1; // after terrain (and solid blades before alpha-tested cards)
    this.group.add(mesh);
    return { mesh, geo, inst, o, reach, u };
  }
  update(dt) {
    const { camera, car } = this.ctx;
    const cp = camera.position;
    this.field.update(cp.x, cp.z, 1.3); this.far.update(cp.x, cp.z, 0.6);
    // car wake
    if (car && car.spec) {
      const W = this.ctx.world;
      const onGround = car.pos.y - W.heightAt(car.pos.x, car.pos.z) < 1.6 && Math.abs(car.speed) > 1.5;
      const head = this.trail[0];
      const moved = Math.hypot(car.pos.x - head.x, car.pos.z - head.y);
      if (moved > 30) for (const t of this.trail) t.set(car.pos.x, car.pos.z, 0, 0);
      else if (moved > 1.7) {
        for (let i = TRAIL - 1; i > 0; i--) this.trail[i].copy(this.trail[i - 1]);
        this.trail[0].set(car.pos.x, car.pos.z, onGround ? 1 : 0, 0);
      }
      if (dt > 0) for (let i = 1; i < TRAIL; i++) this.trail[i].z = Math.max(0, this.trail[i].z - dt * 0.14);
    }
    // visible chunks
    camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const st = this.stats;
    st.tris = 0; st.verts = 0; st.draws = 0; st.clumps = 0;
    for (let ri = 0; ri < this.rings.length; ri++) {
      const R = this.rings[ri], S = R.o.S, a = R.inst.array;
      const ci = Math.floor(cp.x / S), cj = Math.floor(cp.z / S), maxD = R.o.r * 1.04 + 1, inner = R.o.range.x * 0.8 - 2;
      let n = 0;
      // near-to-far so early-z rejects hidden blades
      for (let ring = 0; ring <= R.reach; ring++)
        for (let dj = -ring; dj <= ring; dj++)
          for (let di = -ring; di <= ring; di += Math.abs(dj) === ring ? 1 : ring * 2 || 1) {
            const i = ci + di, j = cj + dj, x0 = i * S, z0 = j * S;
            const nx = Math.max(x0 - cp.x, 0, cp.x - x0 - S), nz = Math.max(z0 - cp.z, 0, cp.z - z0 - S);
            if (nx * nx + nz * nz > maxD * maxD) continue;
            if (inner > 0) { const fx = Math.max(cp.x - x0, x0 + S - cp.x), fz = Math.max(cp.z - z0, z0 + S - cp.z); if (fx * fx + fz * fz < inner * inner) continue; }
            const h = this.ctx.world.heightAt(x0 + S / 2, z0 + S / 2);
            this.box.min.set(x0 - 0.6, h - S * 0.75, z0 - 0.6); this.box.max.set(x0 + S + 0.6, h + S * 0.75 + 0.5, z0 + S + 0.6);
            if (!this.frustum.intersectsBox(this.box)) continue;
            let k = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(ri + 1, 1013904223);
            k = Math.imul(k ^ (k >>> 13), 1274126177); k ^= k >>> 16;
            a[n * 4] = x0; a[n * 4 + 1] = z0; a[n * 4 + 2] = ((k >>> 3) & 1023) / 1024; a[n * 4 + 3] = k & 7;
            n++;
          }
      R.geo.instanceCount = n;
      R.inst.clearUpdateRanges();
      R.inst.addUpdateRange(0, Math.max(4, n * 4));
      R.inst.needsUpdate = true;
      R.mesh.visible = n > 0;
      st.chunks[ri] = n;
      st.tris += n * R.geo.userData.tris;
      st.verts += n * R.geo.userData.verts;
      st.clumps += n * R.o.per * R.o.per;
      if (n) st.draws++;
    }
  }
}
