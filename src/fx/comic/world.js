// Things drawn into the world with a brush: lamp and tyre ribbons, roadside tracers, inked smoke, lettering, shock rings, road graffiti.
// They are rendered after the picture has been graded, in display colours, and hide behind the real scene through its depth buffer.
import * as THREE from 'three';

const FONT = '900 italic 200px "Arial Black","Impact","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

const HEAD = /* glsl */`
uniform sampler2D uDepthT;uniform vec2 uNF,uRes;uniform float uTick,uBias;uniform vec3 uLit;varying float vZ;
float hud(){vec2 u=gl_FragCoord.xy/uRes.y;float A=uRes.x/uRes.y;return smoothstep(.135,.20,min(distance(u,vec2(A-.22,.165)),distance(u,vec2(.165,.16))+.01));}
float sceneZ(){float d=texelFetch(uDepthT,ivec2(gl_FragCoord.xy),0).r*2.-1.;return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x));}
void hide(){if(vZ>sceneZ()*(1.+.004)+uBias)discard;}
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float dots(float ang,float cell,float v){float c=cos(ang),s=sin(ang);cell*=uRes.y/900.;vec2 q=mat2(c,-s,s,c)*gl_FragCoord.xy/cell;float r=.72*sqrt(clamp(v,0.,1.)),d=length(fract(q)-.5),aa=.9/cell;return v<=.004?0.:smoothstep(r+aa,r-aa,d);}
const vec3 INK=vec3(.035,.025,.06),PAPER=vec3(.985,.955,.87);
`;
const PUT = 'gl_Position=projectionMatrix*mv;vZ=-mv.z;';

export function makeWorldInk(ctx, shared) {
  const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = true;
  const mat = (vs, fs, u = {}, o = {}) => new THREE.ShaderMaterial({
    vertexShader: 'varying float vZ;\n' + vs, fragmentShader: HEAD + fs, uniforms: { ...shared, uBias: { value: .05 }, ...u },
    transparent: true, depthTest: true, depthWrite: true, side: THREE.DoubleSide, toneMapped: false, ...o,
  });

  // ---------------------------------------------------------------- ribbons that trail behind lamps and tyres
  const RN = 6, RL = 72, rv = RN * RL * 2;
  const rg = new THREE.BufferGeometry(), A = (n, s) => { const a = new THREE.BufferAttribute(new Float32Array(rv * s), s); a.setUsage(THREE.DynamicDrawUsage); rg.setAttribute(n, a); return a; };
  const rP = A('position', 3), rT = A('aT', 3), rD = A('aD', 4) /* side, age 0..1, half width, strength */, rC = A('aC', 3), ri = [];
  for (let k = 0; k < RN; k++) for (let i = 0; i < RL - 1; i++) { const a = (k * RL + i) * 2; ri.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  rg.setIndex(ri);
  // light drawn with a soft brush: a warm core inside a glow, no contour; it melts away towards its tail and before it reaches the lens
  const ribMesh = new THREE.Mesh(rg, mat(`attribute vec3 aT,aC;attribute vec4 aD;varying vec4 vD;varying vec3 vC;
    void main(){vD=aD;vC=aC;vec4 mv=viewMatrix*vec4(position,1.);vec3 t=mat3(viewMatrix)*aT,n=cross(t,mv.xyz);float l=length(n);mv.xyz+=l>1e-5?n/l*aD.x*min(aD.z,-mv.z*.024):vec3(0.);${PUT}}`,
  `varying vec4 vD;varying vec3 vC;
    void main(){hide();float a=clamp(vD.y,0.,1.),s=vD.x*vD.x,edge=(1.-s)*(1.-s);
      float core=exp(-s*(16.+22.*a)),glow=exp(-s*3.4)*edge,k=pow(1.-a,1.55)*vD.w*smoothstep(.9,3.4,vZ)*hud();
      float o=(core*.74+glow*.50)*k;if(o<.004)discard;
      gl_FragColor=vec4(mix(vC,vec3(1.,.95,.86),exp(-s*46.)*(1.-a)*(1.-a)*.85),min(o,1.));}`, { uBias: { value: .12 } }, { depthWrite: false }));
  ribMesh.frustumCulled = false; scene.add(ribMesh);
  const ribs = Array.from({ length: RN }, () => ({ pts: [], run: 0, col: new THREE.Color(), w: .05 }));
  /** feed the head of ribbon k; on=false lets it run out. The brush presses down and lifts off gradually. */
  function ribbon(k, on, p, width, col, now, life = 1.05) {
    const r = ribs[k], h = r.pts[0], dt = Math.min(.1, Math.max(0, now - (r.now ?? now))); r.now = now; r.T = life;
    r.a = (r.a || 0) + ((on ? 1 : 0) - (r.a || 0)) * (1 - Math.exp(-dt / .16)); r.sw = (r.sw ?? width) + (width - (r.sw ?? width)) * (1 - Math.exp(-dt / .22));
    if (on) {
      r.col.lerp(col, h ? 1 - Math.exp(-dt / .12) : 1); const d = h ? h.p.distanceTo(p) : 0;
      if (!h || d > 14) { r.pts.length = 0; r.a = 0; r.pts.push({ p: p.clone(), t: now, w: r.sw, a: 0, l: r.run }); }
      else if (d > .42) { r.run += d; r.pts.unshift({ p: p.clone(), t: now, w: r.sw, a: r.a, l: r.run }); if (r.pts.length > RL) r.pts.pop(); }
    }
    while (r.pts.length && now - r.pts[r.pts.length - 1].t > life) r.pts.pop();
    r.live = on ? (r.lp || (r.lp = new THREE.Vector3())).copy(p) : null;
  }
  const _t = new THREE.Vector3(), _s = new THREE.Vector3(), line = Array.from({ length: RL }, () => new THREE.Vector3());
  const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  function writeRibbons(now) {
    let any = false;
    for (let k = 0; k < RN; k++) {
      const r = ribs[k], n = r.pts.length, ground = k === 2 || k === 3;
      // the stroke is carried along by the slipstream: the older a point, the further it has wandered
      for (let i = 0; i < n; i++) {
        const q = r.pts[i], P = line[i].copy(i === 0 && r.live ? r.live : q.p), far = r.run - q.l, age = Math.min(1, far / 6.5), a = r.pts[Math.max(0, i - 1)].p, b = r.pts[Math.min(n - 1, i + 1)].p; if (i && !ground) {
          _s.set(b.z - a.z, 0, a.x - b.x).normalize(); const e = age * age * (3 - 2 * age), m = k > 3 ? .5 : 1; P.addScaledVector(_s, e * m * (.25 * Math.sin(far * .62 - now * 4.6 + k * 2.4) + .07 * Math.sin(far * 1.5 - now * 7.3 + k))); P.y += e * m * (.12 + .13 * Math.sin(far * .5 - now * 3.7 + k * 1.7)); }
      }
      for (let i = 0; i < RL; i++) {
        const j = Math.min(i, n - 1), q = r.pts[j], o = (k * RL + i) * 2; if (!q || n < 3) { for (let s = 0; s < 2; s++) rD.setXYZW(o + s, 0, 1, 0, 0); continue; }
        any = true; const P = line[j]; _t.subVectors(line[Math.max(0, j - 1)], line[Math.min(n - 1, j + 1)]).normalize();
        const age = Math.min(1, Math.max((now - q.t) / (r.T || 1), j / (n - 1) * Math.min(1, n / 14))), swell = .82 + .24 * Math.sin(q.l * .33 + k * 2.1) + .12 * Math.sin(q.l * .83 + k);
        const w = i > j ? 0 : q.w * 2.1 * swell * (.45 + .55 * ease(0, 2.2, r.run - q.l)) * (1 - age) ** .8, str = q.a * (r.live ? 1 : ease(0, 5, j)) * (ground ? .8 : .92);
        for (let s = 0; s < 2; s++) { rP.setXYZ(o + s, P.x, P.y, P.z); rT.setXYZ(o + s, _t.x, _t.y, _t.z); rD.setXYZW(o + s, s ? 1 : -1, age, w, str); rC.setXYZ(o + s, r.col.r, r.col.g, r.col.b); }
      }
    }
    ribMesh.visible = any; if (any) for (const a of [rP, rT, rD, rC]) a.needsUpdate = true;
  }

  const uT = { value: 0 };
  // ---------------------------------------------------------------- tracers beside the road: they hang still, you tear past them
  const TN = 30, quad = new THREE.PlaneGeometry(2, 2), inst = (g, n, map) => { const i = new THREE.InstancedBufferGeometry(); i.index = g.index; i.setAttribute('position', g.attributes.position); const o = {}; for (const k in map) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * map[k]), map[k]); a.setUsage(THREE.DynamicDrawUsage); i.setAttribute(k, a); o[k] = a; } i.instanceCount = n; return [i, o]; };
  const [tg, tA] = inst(new THREE.PlaneGeometry(2, 2, 14, 1), TN, { iP: 3, iT: 3, iC: 3, iD: 3 });
  const trMesh = new THREE.Mesh(tg, mat(`attribute vec3 iP,iT,iC,iD;varying vec2 vQ;varying vec3 vC;varying float vS;
    void main(){vQ=position.xy;vC=iC;vS=iD.z;float x=position.x;vec3 p=iP+iT*x*iD.x;p.y+=(sin(x*2.2+vS*6.+uT*.9)*.055+(1.-x*x)*.05*(vS-.5))*iD.x;vec4 mv=viewMatrix*vec4(p,1.);vec3 n=cross(mat3(viewMatrix)*iT,mv.xyz);float l=length(n);mv.xyz+=l>1e-5?n/l*position.y*iD.y*1.7:vec3(0.);${PUT}}`.replace('attribute vec3 iP', 'uniform float uT;attribute vec3 iP'),
  `varying vec2 vQ;varying vec3 vC;varying float vS;
    void main(){if(vZ<1.2)discard;hide();float x=vQ.x*.5+.5,w=smoothstep(0.,.62,x)*sqrt(max(0.,1.-smoothstep(.72,1.,x)))*(.85+.15*sin(x*7.+vS*31.))+.02,s=vQ.y*vQ.y/(w*w);
      float o=(exp(-s*9.)*.72+exp(-s*2.6)*.26*max(0.,1.-vQ.y*vQ.y))*smoothstep(0.,.55,x)*(1.-smoothstep(.86,1.,x))*smoothstep(1.5,6.,vZ)*(1.-smoothstep(90.,150.,vZ));if(o<.005)discard;
      gl_FragColor=vec4(mix(vC,vec3(1.,.97,.9),exp(-s*26.)*.7*x),o);}`, { uT }, { depthWrite: false }));
  trMesh.frustumCulled = false; scene.add(trMesh); const tr = Array.from({ length: TN }, () => ({ live: false }));
  let nextTr = 0;
  function tracer(p, t, len, w, col) {
    const k = nextTr++ % TN; tr[k].live = true; tr[k].p = p.clone(); tA.iP.setXYZ(k, p.x, p.y, p.z); tA.iT.setXYZ(k, t.x, t.y, t.z); tA.iC.setXYZ(k, col.r, col.g, col.b); tA.iD.setXYZ(k, len, w, Math.random());
    for (const a in tA) tA[a].needsUpdate = true;
  }
  function trimTracers(cam, dir, off) {
    let n = 0; tr.forEach((q, k) => { if (!q.live) return; const d = _t.subVectors(q.p, cam).dot(dir); if (off || d < -30 || d > 420) { q.live = false; tA.iD.setXYZ(k, 0, 0, 0); tA.iD.needsUpdate = true; } else n++; }); trMesh.visible = n > 0; return n;
  }

  // ---------------------------------------------------------------- inked smoke
  const uClear = { value: 5.2 }; // smoke folds away before it can cover the lens
  const PN = 110, [pg, pA] = inst(quad, PN, { iP: 3, iD: 4, iC: 3 });
  const pfMesh = new THREE.Mesh(pg, mat(`uniform float uClear;attribute vec3 iP,iC;attribute vec4 iD;varying vec2 vQ;varying vec4 vD;varying vec3 vC;
    void main(){vQ=position.xy*1.25;vD=iD;vC=iC;vec4 mv=viewMatrix*vec4(iP,1.);mv.xy+=position.xy*1.25*iD.x*smoothstep(2.2,uClear,-mv.z);${PUT}}`,
  `varying vec2 vQ;varying vec4 vD;varying vec3 vC;
    void main(){if(vD.x<=0.)discard;hide();float sd=vD.z,a=vD.y,d=9.;vec2 cc=vec2(0.);
      for(int i=0;i<7;i++){float f=float(i),an=f*.8976+h1(sd+f)*.7,r=.30+.17*h1(sd*3.+f);vec2 c=vec2(cos(an),sin(an))*(.44+.12*h1(sd*7.+f));if(i==6){c=vec2(0.);r=.52;}float k=length(vQ-c)-r;if(k<d){d=k;cc=c;}}
      d+=.025*(vn(vQ*7.+uTick)-.5);if(d>0.)discard;
      float hole=vn(vQ*2.3+sd*9.)*.72+vn(vQ*6.+sd)*.28;if(hole<a*1.35-.42)discard; // it breaks up into scraps instead of fading
      float rim=max(step(-.052,d),step(hole,a*1.35-.385)*step(.3,a)),l=dot(vQ-cc*.6,normalize(vec2(-.6,.8)));
      vec3 c=mix(PAPER,vC,.18);c=mix(c,vC,dots(.785,6.,smoothstep(.28,-.42,l)));if(l<-.46)c=mix(vC,INK,.38);gl_FragColor=vec4(mix(c,INK,rim)*uLit,1.);}`, { uClear }));
  pfMesh.frustumCulled = false; scene.add(pfMesh); const pf = Array.from({ length: PN }, () => ({ t: 1, T: 1, s: 0 }));
  let nextPf = 0;
  function puff(p, vel, size, life, col) {
    const k = nextPf++ % PN, q = pf[k]; q.p = (q.p || new THREE.Vector3()).copy(p); q.v = (q.v || new THREE.Vector3()).copy(vel); q.t = 0; q.T = life; q.s = size; pA.iC.setXYZ(k, col.r, col.g, col.b); pA.iD.setZ(k, Math.random() * 40); pA.iC.needsUpdate = true;
  }
  function movePuffs(dt) {
    let n = 0; for (let k = 0; k < PN; k++) { const q = pf[k]; if (q.t >= 1) { if (q.s) { q.s = 0; pA.iD.setX(k, 0); } continue; } n++; q.t = Math.min(1, q.t + dt / q.T); q.v.multiplyScalar(Math.exp(-dt * 2.2)); q.v.y += dt * .7; q.p.addScaledVector(q.v, dt);
      const g = 1 - (1 - q.t) ** 4, sz = q.t >= 1 ? 0 : q.s * (.35 + .9 * g); pA.iP.setXYZ(k, q.p.x, q.p.y + sz * .5, q.p.z); pA.iD.setX(k, sz); pA.iD.setY(k, q.t); }
    pfMesh.visible = n > 0; pA.iP.needsUpdate = pA.iD.needsUpdate = true; return n;
  }

  // ---------------------------------------------------------------- lettering
  const cache = new Map();
  /** style: burst (jagged star behind) | tag (spray-paint, no star) */
  function wordTex(text, c1, c2, style) {
    const key = [text, c1, c2, style].join('|'); let t = cache.get(key); if (t) return t;
    const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), seed = [...text].reduce((a, c) => a + c.charCodeAt(0), 0), R = (i => () => hash(++i + seed))(0);
    g.lineJoin = 'round'; g.translate(W / 2, H / 2);
    const star = (k, col) => { g.beginPath(); const n = 17; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * 6.2832 - .2, o = i % 2 ? .64 + hash(i + seed) * .08 : .86 + hash(i * 3 + seed) * .14; g.lineTo(Math.cos(a) * W * .49 * o * k, Math.sin(a) * H * .49 * o * k); } g.closePath(); g.fillStyle = col; g.fill(); };
    if (style === 'burst') {
      star(1, '#09060f'); star(.955, c2); g.save(); g.beginPath(); const n = 17; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * 6.2832 - .2, o = i % 2 ? .64 + hash(i + seed) * .08 : .86 + hash(i * 3 + seed) * .14; g.lineTo(Math.cos(a) * W * .49 * o * .78, Math.sin(a) * H * .49 * o * .78); } g.closePath(); g.fillStyle = '#fff8e2'; g.fill(); g.clip();
      g.fillStyle = c2; for (let y = -H / 2; y < H / 2; y += 17) for (let x = -W / 2; x < W / 2; x += 17) { const r = Math.max(0, Math.hypot(x / W, y / H) * 15 - 1.2); if (r > .4) { g.beginPath(); g.arc(x + (y / 17 % 2 ? 8 : 0), y, Math.min(r, 8), 0, 7); g.fill(); } } g.restore();
    }
    const ch = [...text]; g.font = FONT; let ws = ch.map(c => g.measureText(c).width * .92), tot = ws.reduce((a, b) => a + b, 0), k = Math.min(1.5, W * (style === 'burst' ? .70 : .86) / tot); g.scale(k, k); let x = -tot / 2; g.textBaseline = 'middle'; g.textAlign = 'center';
    const L = ch.map((c, i) => { const q = { c, x: x + ws[i] / 2, y: (R() - .5) * 34 - (i - (ch.length - 1) / 2) * 7, r: (R() - .5) * .22 - .05, s: .92 + R() * .24 }; x += ws[i]; return q; });
    const each = f => { for (const q of L) { g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.scale(q.s, q.s); f(q.c); g.restore(); } };
    if (style === 'burst') { each(c => { g.lineWidth = 46; g.strokeStyle = '#09060f'; g.strokeText(c, 9, 12); }); each(c => { g.lineWidth = 30; g.strokeStyle = '#fff8e2'; g.strokeText(c, 0, 0); }); each(c => { g.lineWidth = 15; g.strokeStyle = '#09060f'; g.strokeText(c, 0, 0); }); } else {
      each(c => { g.lineWidth = 44; g.strokeStyle = c2; g.strokeText(c, 0, 0); }); each(c => { g.lineWidth = 20; g.strokeStyle = '#09060f'; g.strokeText(c, 0, 0); });
    }
    each(c => { const gr = g.createLinearGradient(0, -95, 0, 95); gr.addColorStop(0, '#fff8e2'); gr.addColorStop(.34, c1); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillText(c, 0, 0); });
    if (style === 'tag') { // drips and overspray
      for (const q of L) for (let i = 0; i < 2; i++) { const dx = q.x + (R() - .5) * 110, l = 30 + R() * 90; g.fillStyle = c2; g.fillRect(dx, q.y + 70, 7, l); g.beginPath(); g.arc(dx + 3.5, q.y + 70 + l, 6.5, 0, 7); g.fill(); }
      for (let i = 0; i < 150; i++) { g.globalAlpha = .5 * R(); g.beginPath(); g.arc((R() - .5) * W * .95 / k, (R() - .5) * H * .9 / k, 1 + R() * 5, 0, 7); g.fill(); } g.globalAlpha = 1;
    }
    t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.anisotropy = 8; cache.set(key, t);
    if (cache.size > 44) { const [k0, t0] = cache.entries().next().value; if (!words.some(w => w.live && w.m.material.uniforms.uMap.value === t0)) { t0.dispose(); cache.delete(k0); } }
    return t;
  }
  const words = Array.from({ length: 9 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), mat(`uniform float uBB,uRoll,uBias;uniform vec2 uSize,uNF,uRes;uniform sampler2D uDepthT;varying vec2 vU;varying float vS;
      float sz(vec2 n){vec2 u=n*.5+.5;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return 0.;float d=texelFetch(uDepthT,ivec2(u*(uRes-1.)),0).r*2.-1.;return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-d*(uNF.y-uNF.x));}
      void main(){vU=uv;vS=1.;vec4 mv;if(uBB>.5){float c=cos(uRoll),s=sin(uRoll);vec4 o=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);mv=o;vec2 q=position.xy*uSize;mv.xy+=mat2(c,s,-s,c)*q;${PUT}
        float w=max(gl_Position.w,.01);vec4 g=projectionMatrix*o;vec2 n=g.xy/w,h=vec2(uSize.x*projectionMatrix[0][0],uSize.y*.5*projectionMatrix[1][1])/w*.92;
        float hit=0.;for(int i=0;i<9;i++){vec2 k=n+vec2(float(i%3-1),float(i/3-1))*h*.55;hit+=step(vZ,sz(k)*1.004+uBias);}vS=o.z<-.5&&hit>2.5?1.:0.;
        vec2 m=n;m.x=clamp(m.x,min(-.86+h.x,0.),max(.86-h.x,0.));float side=smoothstep(.15,.45,abs(m.x)+h.x*.5);m.y=clamp(m.y,min(mix(-.62,-.18,side)+h.y,.3),max(.70-h.y,0.));gl_Position.xy+=(m-n)*w;
      }else{mv=viewMatrix*modelMatrix*vec4(position.xy*uSize,0.,1.);${PUT}}}`,
    `uniform sampler2D uMap;uniform float uAge,uWear,uBB;varying vec2 vU;varying float vS;
      void main(){if(vS<.5)discard;if(uBB<.5)hide();vec2 u=vU+(vec2(vn(vU*9.+uTick),vn(vU*9.+uTick+40.))-.5)*.010*(1.-uWear);vec4 t=texture2D(uMap,u);
        float a=t.a;if(uWear>.5)a*=smoothstep(uAge*1.25-.35,uAge*1.25-.1,vn(vU*vec2(46.,23.))*.6+vn(vU*vec2(130.,64.))*.4)*.90;else if(uAge>0.){float k=dots(.785,9.,1.-uAge);a*=k;}
        if(a<.02)discard;gl_FragColor=vec4(t.rgb/max(t.a,.001)*uLit,a);}`, { uMap: { value: null }, uBB: { value: 1 }, uRoll: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) }, uAge: { value: 0 }, uWear: { value: 0 } }, { depthWrite: false }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 5; scene.add(m); return { m, live: false, t: 0 }; });
  /** o: pos, size (m, half width), life, c1, c2, style, roll, up (Vector3: lies on that surface), fwd, vel, bias */
  function word(text, o) {
    let w = words.find(q => !q.live) || words.reduce((a, b) => a.t / a.T > b.t / b.T ? a : b); const u = w.m.material.uniforms;
    Object.assign(w, { live: true, t: 0, T: o.life || .9, size: o.size || 1, vel: o.vel || null, ground: !!o.up, roll: o.roll || 0 });
    u.uMap.value = wordTex(text, o.c1, o.c2, o.style || 'burst'); u.uBB.value = o.up ? 0 : 1; u.uWear.value = o.up ? 1 : 0; u.uBias.value = o.bias ?? (o.up ? .35 : .4); u.uAge.value = 0; w.m.position.copy(o.pos); w.m.visible = true;
    if (o.up) { const z = o.up.clone().normalize(), y = o.fwd.clone().addScaledVector(z, -o.fwd.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z); w.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
    w.m.renderOrder = o.up ? 1 : 5; return w;
  }
  function moveWords(dt, tick) {
    for (const w of words) { if (!w.live) continue; w.t += dt; const k = w.t / w.T, u = w.m.material.uniforms; if (k >= 1) { w.live = false; w.m.visible = false; continue; }
      if (w.vel) w.m.position.addScaledVector(w.vel, dt);
      if (w.ground) { const s = w.size * Math.min(1, .6 + w.t * 5); u.uSize.value.set(s, s); u.uAge.value = Math.max(0, (k - .55) / .45); continue; }
      const p = w.t / .11, pop = p < 1 ? 1.45 * p : 1 + .45 * Math.exp(-(p - 1) * 1.6) * Math.cos((p - 1) * 2.2); u.uSize.value.set(w.size * pop, w.size * pop * (1 + .06 * (hash(tick) - .5))); u.uRoll.value = w.roll + (hash(tick + 7) - .5) * .05; u.uAge.value = k > .72 ? (k - .72) / .28 : 0; }
  }

  // ---------------------------------------------------------------- brushed rings on the ground
  const rings = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(`uniform float uS;varying vec2 vQ;void main(){vQ=position.xy;vec4 mv=viewMatrix*modelMatrix*vec4(position.xy*uS,0.,1.);${PUT}}`,
    `uniform float uK;uniform vec3 uC;varying vec2 vQ;void main(){hide();float r=length(vQ);vec2 d=vQ/max(r,1e-4);float n=vn(d*2.3+uTick*.31)*.07+vn(d*6.+4.)*.03,o=.95-n,w=mix(.060,.014,uK)*(.55+.9*vn(d*3.1+9.)),dry=smoothstep(.10+.75*uK,.35+.75*uK,vn(vec2(dot(d,vec2(9.,4.)),r*46.))+.35*vn(d*2.+2.));float a1=smoothstep(w,w*.55,abs(r-o)),o2=o*.80,w2=w*.38,a2=smoothstep(w2,w2*.4,abs(r-o2))*step(.35,vn(d*4.+17.))*.8;float A=max(a1*dry,a2)*(1.-uK)*(1.-uK*.4);if(A<.02)discard;gl_FragColor=vec4(mix(PAPER,uC,step(.5,vn(d*2.+5.))*.8),A*.92);}`,
    { uS: { value: 1 }, uK: { value: 0 }, uC: { value: new THREE.Vector3() }, uBias: { value: .4 } })); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, t: 9, T: 1, s: 1 }; });
  let nextRing = 0; const Z = new THREE.Vector3(0, 0, 1);
  function ring(p, n, size, life, col) { const q = rings[nextRing++ % rings.length]; q.t = 0; q.T = life; q.s = size; q.m.position.copy(p); q.m.quaternion.setFromUnitVectors(Z, n); q.m.material.uniforms.uC.value.set(col.r, col.g, col.b); q.m.visible = true; }
  function moveRings(dt) { for (const q of rings) { if (!q.m.visible) continue; q.t += dt; const k = q.t / q.T; if (k >= 1) { q.m.visible = false; continue; } q.m.material.uniforms.uK.value = k; q.m.material.uniforms.uS.value = q.s * (.2 + .8 * (1 - (1 - k) ** 3)); } }

  return {
    scene, clear0: uClear, ribbon, tracer, trimTracers, puff, word, ring, words,
    update(dt, now, tick) { uT.value = now; writeRibbons(now); const n = movePuffs(dt); moveWords(dt, tick); moveRings(dt); this.busy = ribMesh.visible || trMesh.visible || n > 0 || words.some(w => w.live) || rings.some(r => r.m.visible); },
    clear() { for (const r of ribs) r.pts.length = 0; for (const q of pf) q.t = 1; for (const w of words) { w.live = false; w.m.visible = false; } for (const r of rings) r.m.visible = false; },
    /** compile and upload the most frequent pictures ahead of time */
    warm(list, up) { for (const a of list) { const t = wordTex(...a); up?.(t); } },
  };
}
