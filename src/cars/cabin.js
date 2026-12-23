// Everything in the cockpit that is alive: working mirrors (a real rear view, rendered small), instrument and trip-computer screens,
// switch legends, and the glow of dash, trip meter and map light on crew and trim at night.
// Coordinates are the car's design frame (x left, y up from the road, z forward), like crew.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fabric } from './crewbody.js';

const V3 = THREE.Vector3, PI = Math.PI, clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** three small lamps in view space, shared by crew and trim shaders (one car is on stage at a time) */
import { WATER } from './water.js';
export const CAB = { ...WATER.uniforms, uCabV: { value: [new V3(), new V3(), new V3(), new V3()] }, uCabC: { value: [new V3(), new V3(), new V3(), new V3()] }, uFab: { value: null }, uScr: { value: null }, uScrP: { value: new THREE.Vector4(1, 1, 0, 0) }, uRun: { value: 0 }, uBeadT: { value: 0 } };
{ const t = new THREE.DataTexture(new Uint8Array([40, 44, 50, 255]), 1, 1); t.needsUpdate = true; CAB.uScr.value = t; }
export const cabUniforms = () => { CAB.uFab.value ??= fabric(); return CAB; };
export const CAB_PARS = `uniform vec3 uCabV[4];uniform vec3 uCabC[4];
/** under a roof the light comes from the windows: heavily shaded from straight above, sky blue mostly gone */
vec3 cabAmb(vec3 ind,vec3 n){float u=dot(n,(viewMatrix*vec4(0.,1.,0.,0.)).xyz),L=dot(ind,vec3(.2126,.7152,.0722));return mix(vec3(L)*vec3(1.02,1.,.96),ind,.30)*mix(.76,.40,smoothstep(-.2,.95,u));}
vec3 cabGlow(vec3 vp,vec3 n){vec3 s=vec3(0.);for(int i=0;i<4;i++){vec3 l=uCabV[i]-vp;float d2=dot(l,l);s+=uCabC[i]*(.22+.78*max(0.,dot(n,l)/sqrt(d2+1e-5)))/(d2+.03)*smoothstep(1.3,.5,sqrt(d2));}return s;}`;
/** grain for interior trim: flock on the dash, moulded plastic, leather; p and n in object space */
export const TRIM_GRAIN = `uniform highp sampler2DArray uFab;
vec4 trimGrain(vec3 p,vec3 n,float k){vec3 a=abs(n);vec2 q=a.y>a.x&&a.y>a.z?p.xz:a.x>a.z?p.zy:p.xy;return texture(uFab,vec3(q*k,2.));}`;

export { BEADS } from './water.js';

const F = '"Bahnschrift","DIN Alternate","Arial Narrow",Arial,"Microsoft YaHei",sans-serif', CN = '"Microsoft YaHei","PingFang SC",sans-serif';
const canvasTex = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [c.getContext('2d'), t]; };
const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor(t * 10 % 10)}`;

/** o: {eye:[x,h,z], mirror:{c,w,h}, sides:[{s,c,w,h,yaw}], trip:{c,w,h,rx}, legend:{c,w,h,rx,cols,rows,dx,dy,x0,y0}, glow:{dash:[p,color], trip:[p,color], map:[p,color]}, tft:bool, ink} */
export function createCabin(o) {
  const group = new THREE.Group(), own = [], keep = (x) => (own.push(x), x); group.name = 'cabin'; const E = new V3(...o.eye);
  // ── mirrors: one target, three crops
  const RW = 384, RH = 192, rt = keep(new THREE.WebGLRenderTarget(RW, RH, { type: THREE.HalfFloatType, generateMipmaps: false, samples: 0 })), views = [], cam = new THREE.PerspectiveCamera(30, 3, .6, 2200), jit = { value: new THREE.Vector2() };
  const glass = (crop) => { const m = keep(new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false, fog: false })); m.onBeforeCompile = (sh) => { sh.uniforms.uCrop = { value: new THREE.Vector4(crop[0] / RW, crop[1] / RH, crop[2] / RW, crop[3] / RH) }; sh.uniforms.uJit = jit; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uCrop;uniform vec2 uJit;').replace('#include <map_fragment>', `vec2 q=vec2(1.-vMapUv.x,vMapUv.y);vec2 e=smoothstep(vec2(0.),vec2(.02,.06),q)*smoothstep(vec2(0.),vec2(.02,.06),1.-q);
      q=clamp(q+uJit,.004,.996);diffuseColor.rgb*=texture2D(map,uCrop.xy+q*uCrop.zw).rgb*mix(.25,.82,e.x*e.y)+.0006;`); }; m.customProgramCacheKey = () => 'cab-mirror'; return m; };
  const shellMat = keep(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: .55, metalness: .1 }));
  const plane = (c, w, h, m, yaw = 0, rx = 0) => { const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), m); p.position.set(...c); p.rotation.set(rx, PI + yaw, 0, 'YXZ'); group.add(p); return p; };
  if (o.mirror) {
    const { c, w, h } = o.mirror, C = new V3(...c), n = E.clone().sub(C).normalize().add(new V3(0, -.03, -1).normalize()).normalize(), house = new THREE.Mesh(keep(new RoundedBoxGeometry(w + .018, h + .018, .026, 3, .011)), shellMat), hold = new THREE.Group(); hold.position.copy(C); hold.quaternion.setFromUnitVectors(new V3(0, 0, 1), n); { const x = new V3(0, 1, 0).cross(n).normalize(); hold.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n.clone().cross(x), n)); }
    house.position.z = -.0145; const g = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), glass([0, 84, 384, 108])); hold.add(house, g); const arm = new THREE.Mesh(keep(new THREE.CylinderGeometry(.006, .008, .07, 10)), shellMat); arm.position.set(0, h / 2 + .028, -.022); arm.rotation.x = -.35; hold.add(arm); group.add(hold); house.castShadow = true;
    views.push({ p: C.clone().add(new V3(0, 0, -.1)), d: new V3(0, -.055, -1), fov: 2 * Math.atan(Math.tan(23 * PI / 180) * h / w) * 180 / PI, a: w / h, r: [0, 84, 384, 108] });
  }
  for (const [i, m] of (o.sides || []).entries()) { const r = [i * 192, 0, 192, 84]; plane(m.c, m.w, m.h, glass(r), m.yaw || 0); views.push({ p: new V3(...m.c).add(new V3(m.s * .12, 0, -.1)), d: new V3(m.s * .13, -.075, -1), fov: 2 * Math.atan(Math.tan(17 * PI / 180) * m.h / m.w) * 180 / PI, a: m.w / m.h, r }); }
  const fine = [], away = []; // small parts drawn only from the seats, and parts that cannot be seen from there
  // ── screens
  const screen = (tex, k) => keep(new THREE.MeshPhysicalMaterial({ color: 0x030406, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: k, roughness: .32, metalness: 0, envMapIntensity: .18, specularIntensity: .07 }));
  const [tg, tTex] = canvasTex(256, 96); keep(tTex); const tripMat = screen(tTex, .5); if (o.trip) plane(o.trip.c, o.trip.w, o.trip.h, tripMat, 0, o.trip.rx || 0);
  let dg = null, dTex = null; if (o.tft) { [dg, dTex] = canvasTex(512, 256); keep(dTex); }
  if (o.legend) { // printed switch legends
    const l = o.legend, [g, t] = canvasTex(512, Math.round(512 * l.h / l.w)); keep(t); const k = 512 / l.w; g.clearRect(0, 0, 512, 999); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(232,232,224,.92)'; const N = ['主电源', '油泵', '点火', '起动', '大灯', '长灯', '雨刮', '除雾', '风扇', '通话', '灭火', '喇叭']; let i = 0; for (let r = 0; r < l.rows; r++) for (let c = 0; c < l.cols; c++) { const x = 256 - (l.x0 + c * l.dx) * k, y = t.image.height / 2 - (l.y0 - r * l.dy) * k; g.font = `600 ${Math.round(.0092 * k)}px ${CN}`; g.fillText(N[i++ % N.length], x, y); }
    plane(l.c, l.w, l.h, keep(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .7, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .02 })), 0, l.rx || 0);
  }
  // ── radio: a slim head unit above the switch panel
  const rd = o.radio || (o.legend ? { c: [o.legend.c[0] - (o.tft ? 0 : .115), o.legend.c[1] + o.legend.h / 2 + .016, o.legend.c[2] - .012], w: .165, h: .04, rx: o.legend.rx || 0 } : null); let rg = null, rTex = null, rMat = null, roll = 0, rollKey = '';
  if (rd) {
    const unit = new THREE.Group(); unit.position.set(...rd.c); unit.rotation.set(rd.rx || 0, PI - (rd.yaw || 0), 0, 'YXZ'); group.add(unit);
    const box = new THREE.Mesh(keep(new RoundedBoxGeometry(rd.w + .062, rd.h + .014, .034, 3, .005)), shellMat); box.position.z = -.0155; box.castShadow = true; unit.add(box); [rg, rTex] = canvasTex(660, 160); keep(rTex); rMat = screen(rTex, .8);
    const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(rd.w, rd.h)), rMat); face.position.z = .0018; unit.add(face); const knurl = keep(new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: .38, metalness: .85 })), kg = keep(new THREE.CylinderGeometry(.0098, .0108, .015, 28)), tip = keep(new THREE.BoxGeometry(.0016, .0014, .008)), white = keep(new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: .6 }));
    for (const s of [-1, 1]) { const k = new THREE.Mesh(kg, knurl); k.rotation.x = PI / 2; k.position.set(s * (rd.w / 2 + .0155), 0, .009); unit.add(k); const t = new THREE.Mesh(tip, white); t.rotation.set(PI / 2, 0, s * .6); t.position.set(s * (rd.w / 2 + .0155) - Math.sin(s * .6) * .005, Math.cos(s * .6) * .005, .0168); unit.add(t); }
  }
  function drawRadio(ctx, dt) {
    const R = ctx?.mods?.audio?.radio, n = R?.now, g = rg, amber = o.ink === 'amber', on = amber ? '#ffb347' : '#7fe9ff', dim = amber ? 'rgba(255,179,71,.16)' : 'rgba(127,233,255,.14)'; g.fillStyle = amber ? '#1a0d02' : '#031018'; g.fillRect(0, 0, 660, 160); g.textBaseline = 'alphabetic';
    if (!n?.on) { g.fillStyle = dim; g.font = `700 84px ${F}`; g.textAlign = 'center'; g.fillText('RADIO  OFF', 330, 108); rTex.needsUpdate = true; return; }
    g.fillStyle = on; g.font = `700 30px ${F}`; g.textAlign = 'left'; g.fillText((n.live ? n.state === 'error' ? 'NO SIGNAL' : n.state === 'play' ? 'ON AIR' : 'TUNING' : 'MY TAPE') , 18, 38); g.textAlign = 'right'; const tm = Math.floor(n.t); g.font = '700 32px Consolas,monospace'; g.fillText(n.live ? 'WEB' : `${Math.floor(tm / 60)}:${String(tm % 60).padStart(2, '0')}`, 642, 38);
    const txt = n.live && n.state !== 'error' && !n.song ? `${n.channel}  ·  ${n.genre}` : n.artist ? `${n.title}  —  ${n.artist}` : n.title; if (txt !== rollKey) { rollKey = txt; roll = -1.6; } g.save(); g.beginPath(); g.rect(16, 46, 628, 58); g.clip(); g.font = `700 46px ${F}`; g.textAlign = 'left'; const w = g.measureText(txt).width; roll += dt; if (w <= 628) g.fillText(txt, 16, 92); else { const L = w + 90, x = Math.max(0, roll) * 62 % L; g.fillText(txt, 16 - x, 92); g.fillText(txt, 16 - x + L, 92); } g.restore();
    for (let i = 0; i < 24; i++) { const a = i / 23 * 7, b = Math.floor(a), v = R.levels[b] * (1 - a + b) + R.levels[Math.min(7, b + 1)] * (a - b), lit = Math.round(v * 6); for (let k = 0; k < 6; k++) { g.fillStyle = k < lit ? k > 4 ? '#ff5a4a' : on : dim; g.fillRect(18 + i * 26.1, 148 - k * 7.6, 22, 5.4); } } rTex.needsUpdate = true;
  }
  function drawTrip(car, ctx) {
    const g = tg, amber = o.ink === 'amber', on = amber ? '#ffb347' : '#8dffb0'; g.fillStyle = amber ? '#1c0f02' : '#04170b'; g.fillRect(0, 0, 256, 96); g.fillStyle = on; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.font = `700 15px ${F}`; g.fillText('TOTAL km', 10, 18); g.fillText('SPEED', 178, 18); const d = Math.max(0, (car.s || 0) / 1000);
    g.font = `700 50px Consolas,monospace`; g.fillText(d.toFixed(2).padStart(5, ' '), 4, 64); g.font = `700 38px Consolas,monospace`; g.textAlign = 'right'; g.fillText(String(Math.round(Math.abs(car.speed || 0) * 3.6)), 250, 60); g.font = `700 18px Consolas,monospace`; g.textAlign = 'left'; g.fillText(clock(ctx?.game?.time || 0), 10, 88); g.textAlign = 'right'; g.fillText('G217', 250, 88); tTex.needsUpdate = true;
  }
  function drawDash(car, ctx) {
    const g = dg, e = car.spec?.engine || { limiter: 8500, redline: 8000 }, r = (car.rpm || 0) / e.limiter, W = 512; g.fillStyle = '#04060a'; g.fillRect(0, 0, W, 256); const n = 26, lit = Math.round(clamp((r - .28) / .7, 0, 1) * n), flash = r > .97 && Math.floor(performance.now() / 60) % 2;
    for (let i = 0; i < n; i++) { g.fillStyle = i < lit ? flash ? '#ffffff' : i < 14 ? '#28d86a' : i < 20 ? '#ffc021' : '#ff3524' : '#141a22'; g.fillRect(14 + i * 18.7, 12, 15.5, i > 19 ? 34 : 28); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = r > .93 ? '#ff5140' : '#ffffff'; g.font = `700 150px ${F}`; g.fillText(car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : String(car.gear ?? 1), 256, 142);
    g.textAlign = 'left'; g.fillStyle = '#7f93a8'; g.font = `600 17px ${F}`; g.fillText('km/h', 20, 72); g.fillText('SS2 km', 20, 160); g.fillText('STAGE', 366, 72); g.fillText('WATER', 366, 160); g.fillText('OIL', 440, 160); g.fillStyle = '#f2f6fa'; g.font = `700 58px ${F}`; g.fillText(String(Math.round(Math.abs(car.speed || 0) * 3.6)), 18, 112); g.font = `700 38px ${F}`; g.fillText(Math.max(0, (car.s || 0) / 1000).toFixed(2), 18, 194); g.fillText(clock(ctx?.game?.time || 0), 362, 108); g.font = `700 32px ${F}`; g.fillStyle = '#6fe0ff'; g.fillText(String(Math.round(86 + r * 7)), 366, 194); g.fillText(String(Math.round(98 + r * 9)), 440, 194);
    g.fillStyle = '#101822'; g.fillRect(0, 224, W, 32); g.fillStyle = car.handbrake > .3 ? '#ff5140' : '#5f7387'; g.font = `700 17px ${F}`; g.fillText('HYD HB', 20, 241); g.fillStyle = car.lights ? '#4aa8ff' : '#5f7387'; g.fillText('LAMPS', 120, 241); g.fillStyle = '#5f7387'; g.fillText('MAP 2   DIFF 5', 220, 241); g.fillStyle = '#28d86a'; g.fillText(((car.rpm || 0) / 1000).toFixed(1) + 'k rpm', 412, 241); dTex.needsUpdate = true;
  }
  // ── per frame
  const sz = new THREE.Vector2(); let ta = 9, frame = 0, near = false, night = 0; const v = new V3(), m4 = new THREE.Matrix4(), inv = new THREE.Matrix4(), hidden = [], gl = { fill: [[E.x * .45, E.y + .12, E.z + .2], '#ffcf9a', .013], ...o.glow }, // spill of the map light: just enough to find the rim and the levers
     lamps = ['dash', 'trip', 'map', 'fill'].map((k) => gl[k] ? [new V3(...gl[k][0]), new V3(...new THREE.Color(gl[k][1]).toArray()).multiplyScalar(gl[k][2] ?? 1)] : [new V3(), new V3()]);
  function update(dt, car, ctx) {
    const env = ctx?.env, k = env ? clamp(Math.max(env.night || 0, (env.inTunnel || 0) * .22), 0, 1) : 0; night += (k - night) * (dt > 0 ? 1 - Math.exp(-dt * 3) : 1); ta += dt; if (ta > 1 / 14) { ta = 0; if (dg) drawDash(car, ctx); drawTrip(car, ctx); if (rg) drawRadio(ctx, 1 / 14); } if (rMat) rMat.emissiveIntensity = .95 - .5 * night; tripMat.emissiveIntensity = .75 - .45 * night;
    const b = clamp((car.rpm || 0) / 8000, 0, 1) * .0035; jit.value.set(Math.sin(frame * 2.1) * b, Math.cos(frame * 2.9) * b * 2.2);
  }
  /** called when the camera is final, right before the frame is drawn */
  function prerender(ctx) {
    const { camera, scene, renderer } = ctx; group.updateWorldMatrix(true, false); near = group.worldToLocal(v.copy(camera.position)).distanceTo(E) < .5; frame++; for (const m of fine) m.visible = near; for (const m of away) m.visible = !near;
    camera.updateMatrixWorld(); m4.multiplyMatrices(inv.copy(camera.matrixWorld).invert(), group.matrixWorld); for (let i = 0; i < 4; i++) { CAB.uCabV.value[i].copy(lamps[i][0]).applyMatrix4(m4); CAB.uCabC.value[i].copy(lamps[i][1]).multiplyScalar(night); }
    { const s = ctx.mods?.sky?.prevFrame; if (s) CAB.uScr.value = s; const c = renderer.getDrawingBufferSize(sz); CAB.uScrP.value.set(1 / c.x, 1 / c.y, 0, 0); }
    WATER.cabin(renderer, ctx.dt ?? 1 / 60, ctx);
    if (!near || !views.length) return; if (frame > 4 && (frame & 1)) return; const seq = views.length === 3 ? [0, 1, 0, 2] : [0, 1], slot = frame <= 4 ? (frame - 1) % views.length : seq[(frame >> 1) % seq.length] % views.length, w = views[slot]; if (camera.getWorldDirection(v).dot(new V3(0, 0, 1).transformDirection(group.matrixWorld)) < .2) return;
    cam.fov = w.fov; cam.aspect = w.a; cam.updateProjectionMatrix(); cam.position.copy(w.p).applyMatrix4(group.matrixWorld); cam.up.set(0, 1, 0).transformDirection(group.matrixWorld); cam.lookAt(v.copy(w.d).transformDirection(group.matrixWorld).add(cam.position)); cam.updateMatrixWorld();
    hidden.length = 0; for (const c of scene.children) if (c.visible && (c === ctx.visual?.root || c.name === 'sky.background' || (/^fx-/.test(c.name) && c.name !== 'fx-marks') || c.name === 'ui-ghost')) { c.visible = false; hidden.push(c); }
    const props = ctx.mods?.props?.group; if (props) for (const c of props.children) { if (c.visible && (c.name === 'grass' || c.name === 'rocks' || c.name === 'animals')) { c.visible = false; hidden.push(c); } else if (c.visible && c.name === 'trees') { for (const t of c.children) if (t.visible && (t.name === 'spruce-near' || t.name === 'spruce-1')) { t.visible = false; hidden.push(t); } } }
    const bg = scene.background, au = renderer.shadowMap.autoUpdate, cur = renderer.getRenderTarget(); scene.background = scene.environment; renderer.shadowMap.autoUpdate = false; rt.viewport.set(...w.r); rt.scissor.set(...w.r); rt.scissorTest = true; renderer.setRenderTarget(rt); try { renderer.render(scene, cam); } finally { renderer.setRenderTarget(cur); renderer.shadowMap.autoUpdate = au; scene.background = bg; for (const c of hidden) c.visible = true; }
  }
  return { group, update, prerender, fine, away, dashTexture: dTex, rt, dispose() { for (const x of own) x.dispose(); group.removeFromParent(); } };
}
