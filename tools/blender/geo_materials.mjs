// Geometry of the eight ground/wall materials, modelled with three.js at real scale (metres, tile centred on 0, +Z = out of the surface).
import { rng, pfbm, pridged, pworley, clamp, lerp, smoothstep } from './lib/noise.mjs';
import { ROCK_L, rockField, rockSoup } from './geo_rock.mjs';
import { Soup, writeGeo, stoneProto, stoneSoup, Settle, Instances, rot9, gridSoup } from './lib/geo.mjs';

const pick = (r, table) => { let t = r() * table.reduce((a, e) => a + e[0], 0); for (const e of table) { t -= e[0]; if (t <= 0) return e[1]; } return table[table.length - 1][1]; };
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function protos(n, seed, shape, look) {
  return Array.from({ length: n }, (_, i) => { const p = stoneProto(seed + i * 13, shape); return { p, soup: stoneSoup(p, seed + i * 13, look), inst: null }; });
}
function groupsOf(set, flat = true) { return set.filter(s => s.inst && s.inst.count).map(s => ({ soup: s.soup, inst: s.inst.data(), flat })); }

/** pull the brightest 0.5 % of the stones of all layers down to the 99.5th percentile (and the big ones to p98) */
function capBright(sets) {
  const lum = (a, i) => a[i + 12] * 0.2126 + a[i + 13] * 0.7152 + a[i + 14] * 0.0722;
  const all = [];
  for (const set of sets) for (const e of set) if (e.inst) { const a = e.inst.a; for (let i = 0; i < a.length; i += 16) all.push(lum(a, i)); }
  all.sort((x, y) => x - y);
  const q = p => all[Math.min(all.length - 1, Math.floor(all.length * p))];
  sets.forEach((set, k) => {
    const cap = k === 0 ? q(0.975) : k === 1 ? q(0.985) : q(0.995); // sets are ordered large -> small
    for (const e of set) if (e.inst) { const a = e.inst.a; for (let i = 0; i < a.length; i += 16) { const l = lum(a, i); if (l > cap) { const s = cap / l; a[i + 12] *= s; a[i + 13] *= s; a[i + 14] *= s; } } }
  });
}

/** scatter `count` stones on a jittered grid (even coverage, no visible clumps), largest radii first */
function scatter(set, L, { count, rmin, rmax, pow = 1.6, seed, place, order = false }) {
  const r = rng(seed), side = Math.ceil(Math.sqrt(count)), cell = L / side, list = [];
  const cells = Array.from({ length: side * side }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [cells[i], cells[j]] = [cells[j], cells[i]]; }
  for (let k = 0; k < count; k++) {
    const c = cells[k], x = ((c % side) + r()) * cell - L / 2, y = (((c / side) | 0) + r()) * cell - L / 2;
    list.push({ x, y, s: rmin + (rmax - rmin) * Math.pow(r(), pow) });
  }
  if (order) list.sort((a, b) => b.s - a.s);
  for (const q of list) {
    const e = set[(r() * set.length) | 0];
    e.inst ||= new Instances(L);
    const u = (q.x / L + 0.5 + 1) % 1, v = (q.y / L + 0.5 + 1) % 1;
    const o = place(q, e.p, r, u, v);
    if (o) e.inst.add(rot9(o.yaw ?? r() * 6.283, o.tx ?? 0, o.ty ?? 0, q.s * (o.sx ?? 1), q.s * (o.sy ?? 1), q.s * (o.sz ?? 1)), [q.x, q.y, o.z], o.tint, o.rough ?? 0, q.s * 1.15);
  }
}

// ---------------------------------------------------------------------------------------------------- test (normal/orientation check)
const test = {
  L: 1, bake: { res: 1024, spp: 8 }, post: {},
  build(file) {
    const grid = gridSoup(1, 256, (u, v, x, y) => { const d = Math.hypot(x, y) / 0.25; const h = d < 1 ? 0.12 * Math.sqrt(1 - d * d) : 0; return { h: h + (Math.abs(x - 0.35) < 0.05 && Math.abs(y - 0.35) < 0.05 ? 0.05 : 0), c: [0.2 + 0.6 * u, 0.2 + 0.6 * v, 0.2], r: 0.5 }; });
    writeGeo(file, { L: 1 }, [{ soup: grid }]);
  },
};

// ---------------------------------------------------------------------------------------------------- asphalt, 4 m
// aged asphalt concrete: dark binder, 4-18 mm crushed aggregate with traffic-polished flat tops, open pores.
const asphalt = {
  L: 4,
  bake: { res: 2048, spp: 16 },
  post: { albedo_mean: 0.12, nstrength: 1.25, ao_radius: 0.012, cavity: 0.35, flatten: 0.6, flatten_cycles: 6, micro: [[380, 0.00018, 3]] },
  build(file) {
    const L = 4, w = {};
    const mott = (u, v) => 1 + 0.14 * pfbm(u, v, 4, 4, 4, 0.55, 11) + 0.07 * pfbm(u, v, 23, 23, 2, 0.5, 12);
    const hb = (u, v) => 0.001 * pfbm(u, v, 110, 110, 3, 0.6, 5) + 0.0022 * pfbm(u, v, 14, 14, 3, 0.5, 6);
    const grid = gridSoup(L, 1024, (u, v) => {
      pworley(u, v, 200, 200, L / 200, L / 200, 21, w);
      const pore = w.id < 0.16 ? smoothstep(0.0095, 0.002, w.f1) : 0;
      const k = mott(u, v) * (1 - 0.55 * pore);
      return { h: hb(u, v) - 0.004 * pore, c: mul([0.046, 0.045, 0.044], k), r: 0.9, g: 0.9 };
    }, { grainFreq: 240 });
    const big = protos(20, 100, { detail: 1, cuts: 10, cutMin: 0.55, cutMax: 0.82, rough: 0.28, sy: 0.82, sz: 0.55 }, { mottle: 0.28, speck: 0.14, rough: 0.8, grain: 0.6, grainFreq: 5 });
    const small = protos(14, 700, { detail: 0, cuts: 4, cutMin: 0.6, cutMax: 0.9, rough: 0.2, sy: 0.85, sz: 0.6 }, { mottle: 0.2, speck: 0.1, rough: 0.83, grain: 0.45, grainFreq: 3 });
    const pal = [[30, [0.115, 0.113, 0.11]], [25, [0.078, 0.077, 0.077]], [20, [0.17, 0.164, 0.153]], [10, [0.215, 0.187, 0.15]], [7, [0.15, 0.102, 0.077]], [3, [0.33, 0.32, 0.3]], [8, [0.05, 0.05, 0.052]]];
    const lay = (set, count, rmin, rmax, seed, prot, pow) => scatter(set, L, {
      count, rmin, rmax, seed, pow,
      place: (q, p, r, u, v) => {
        const sz = 0.75 + r() * 0.35, top = prot[0] + (prot[1] - prot[0]) * r();
        const film = r();
        let t = pick(r, pal);
        t = film < 0.28 ? mix3(t, [0.05, 0.049, 0.048], 0.6) : t; // still coated in binder
        return { z: hb(u, v) + top - p.zmax * q.s * sz, sz, tx: (r() - 0.5) * 0.35, ty: (r() - 0.5) * 0.35, tint: mul(t, mott(u, v) * (0.85 + r() * 0.3)), rough: film < 0.28 ? 0.07 : (r() < 0.3 ? -0.15 : 0) };
      },
    });
    lay(big, 78000, 0.0046, 0.0105, 41, [0.0012, 0.0038], 2.0);
    lay(small, 150000, 0.0024, 0.0048, 42, [0.0001, 0.0017], 1);
    writeGeo(file, { L }, [{ soup: grid }, ...groupsOf(big), ...groupsOf(small)]);
  },
};

// ---------------------------------------------------------------------------------------------------- gravel, 3 m
// crushed mountain-road gravel: sandy fines, 4-80 mm angular stones resting on each other.
const gravel = {
  L: 3,
  bake: { res: 2048, spp: 16 },
  post: { albedo_mean: 0.19, nstrength: 0.95, ao_radius: 0.03, cavity: 0.45, flatten: 0.6, flatten_cycles: 5, micro: [[360, 0.00035, 4]] },
  build(file) {
    const L = 3;
    const mott = (u, v) => 1 + 0.13 * pfbm(u, v, 4, 4, 4, 0.55, 211) + 0.06 * pfbm(u, v, 19, 19, 2, 0.5, 212);
    const hb = (u, v) => 0.006 * pfbm(u, v, 7, 7, 4, 0.55, 213) + 0.0018 * pfbm(u, v, 80, 80, 3, 0.6, 214);
    const grid = gridSoup(L, 1024, (u, v) => {
      const k = mott(u, v) * (1 + 0.18 * pfbm(u, v, 160, 160, 2, 0.6, 215));
      return { h: hb(u, v), c: mul([0.115, 0.096, 0.072], k), r: 0.94, g: 0.9 };
    }, { grainFreq: 210 });
    const st = new Settle(L, 768, (x, y) => hb((x / L + 0.5) % 1, (y / L + 0.5) % 1));
    const huge = protos(10, 1200, { detail: 3, cuts: 13, cutMin: 0.55, cutMax: 0.86, rough: 0.28, sy: 0.75, sz: 0.55 }, { mottle: 0.3, speck: 0.06, lichen: 0.22, rough: 0.86, grain: 0.55, grainFreq: 6 });
    const mid = protos(22, 1500, { detail: 2, cuts: 11, cutMin: 0.55, cutMax: 0.85, rough: 0.25, sy: 0.76, sz: 0.58 }, { mottle: 0.3, speck: 0.08, rough: 0.87, grain: 0.55, grainFreq: 5 });
    const small = protos(18, 1900, { detail: 1, cuts: 8, cutMin: 0.55, cutMax: 0.85, rough: 0.22, sy: 0.8, sz: 0.62 }, { mottle: 0.25, speck: 0.1, rough: 0.88, grain: 0.5, grainFreq: 4 });
    const fine = protos(12, 2300, { detail: 0, cuts: 4, cutMin: 0.6, cutMax: 0.9, rough: 0.2, sy: 0.85, sz: 0.65 }, { mottle: 0.2, speck: 0.1, rough: 0.9, grain: 0.4, grainFreq: 3 });
    const pal = [[28, [0.25, 0.22, 0.175]], [24, [0.175, 0.166, 0.15]], [16, [0.34, 0.29, 0.215]], [14, [0.115, 0.112, 0.108]], [7, [0.45, 0.42, 0.37]], [9, [0.23, 0.148, 0.092]], [4, [0.15, 0.165, 0.14]]];
    const lay = (set, count, rmin, rmax, seed, embed, dust, pow) => scatter(set, L, {
      count, rmin, rmax, seed, pow, order: true,
      place: (q, p, r, u, v) => {
        const sz = 0.75 + r() * 0.4, hz = (p.zmax - p.zmin) * 0.5 * q.s * sz;
        const z = st.place(q.x, q.y, q.s, hz, embed + r() * 0.25);
        let t = mul(pick(r, pal), 0.82 + r() * 0.36);
        t = mix3(t, [0.22, 0.18, 0.128], dust * r() * r()); // road dust settled on some stones
        return { z: z - (p.zmax + p.zmin) * 0.5 * q.s * sz, sz, tx: (r() - 0.5) * 0.6, ty: (r() - 0.5) * 0.6, tint: mul(t, mott(u, v)) };
      },
    });
    lay(huge, 330, 0.026, 0.045, 51, 0.45, 0.6, 1.6);
    lay(mid, 4200, 0.0125, 0.027, 52, 0.36, 0.6, 1.7);
    lay(small, 17000, 0.0058, 0.013, 53, 0.36, 0.7, 1.6);
    lay(fine, 46000, 0.0028, 0.006, 54, 0.4, 0.8, 1.2);
    capBright([huge, mid, small, fine]);
    writeGeo(file, { L }, [{ soup: grid }, ...groupsOf(huge), ...groupsOf(mid), ...groupsOf(small), ...groupsOf(fine)]);
  },
};

// ---------------------------------------------------------------------------------------------------- rock, 8 m
// weathered Tianshan bedrock; the continuous fractured height field lives in geo_rock.mjs. Image up = world up.
const rock = {
  L: ROCK_L,
  bake: { res: 2048, spp: 16 },
  post: { albedo_mean: 0.19, nstrength: 0.85, ao_radius: 0.12, cavity: 0.12, flatten: 0.7, flatten_cycles: 2.5, height_blur: 0.8, normal_blur: 0.55, micro: [[300, 0.0012, 6], [140, 0.002, 7]] },
  build(file) { writeGeo(file, { L: ROCK_L }, [{ soup: rockSoup(rockField(2048)), flat: true }]); },
};

// ---------------------------------------------------------------------------------------------------- shared stone layer
function stoneLayer(set, L, st, mott, { count, rmin, rmax, seed, embed, dust, dustCol, pal, pow, tilt = 0.6 }) {
  scatter(set, L, {
    count, rmin, rmax, seed, pow, order: true,
    place: (q, p, r, u, v) => {
      const sz = 0.75 + r() * 0.4, hz = (p.zmax - p.zmin) * 0.5 * q.s * sz;
      const z = st.place(q.x, q.y, q.s, hz, embed + r() * 0.25);
      let t = mul(pick(r, pal), 0.82 + r() * 0.36);
      t = mix3(t, dustCol, dust * r() * r());
      return { z: z - (p.zmax + p.zmin) * 0.5 * q.s * sz, sz, tx: (r() - 0.5) * tilt, ty: (r() - 0.5) * tilt, tint: mul(t, mott(u, v)) };
    },
  });
}

// ---------------------------------------------------------------------------------------------------- scree, 5 m
// frost-shattered slabs and splinters lying loosely on each other, dark gaps, some lichen.
const scree = {
  L: 5,
  bake: { res: 2048, spp: 16 },
  post: { albedo_mean: 0.185, nstrength: 1.0, ao_radius: 0.07, cavity: 0.5, flatten: 0.6, flatten_cycles: 5, micro: [[320, 0.0005, 4]] },
  build(file) {
    const L = 5;
    const mott = (u, v) => 1 + 0.12 * pfbm(u, v, 4, 4, 4, 0.55, 311);
    const hb = (u, v) => 0.018 * pfbm(u, v, 6, 6, 4, 0.55, 313);
    const grid = gridSoup(L, 768, (u, v) => ({ h: hb(u, v), c: mul([0.085, 0.075, 0.062], mott(u, v) * (1 + 0.2 * pfbm(u, v, 170, 170, 2, 0.6, 315))), r: 0.95, g: 0.9 }), { grainFreq: 180 });
    const st = new Settle(L, 768, (x, y) => hb((x / L + 0.5) % 1, (y / L + 0.5) % 1));
    const slab = { cuts: 12, cutMin: 0.45, cutMax: 0.84, rough: 0.2, sy: 0.62, sz: 0.38 }, look = { mottle: 0.26, speck: 0.05, lichen: 0.26, rough: 0.88, grain: 0.6, grainFreq: 7 };
    const big = protos(14, 3100, { ...slab, detail: 3 }, look), mid = protos(18, 3400, { ...slab, detail: 2, sy: 0.68, sz: 0.46 }, look);
    const small = protos(16, 3700, { ...slab, detail: 1, cuts: 8, sy: 0.72, sz: 0.52 }, { ...look, lichen: 0 }), fine = protos(10, 3900, { detail: 0, cuts: 4, cutMin: 0.55, cutMax: 0.9, rough: 0.2, sy: 0.8, sz: 0.6 }, { mottle: 0.2, speck: 0.08, rough: 0.92, grain: 0.4, grainFreq: 3 });
    const pal = [[30, [0.20, 0.188, 0.165]], [26, [0.145, 0.14, 0.13]], [18, [0.27, 0.25, 0.212]], [12, [0.10, 0.098, 0.096]], [8, [0.215, 0.158, 0.112]], [6, [0.33, 0.31, 0.275]]];
    const o = { dustCol: [0.17, 0.148, 0.115], pal };
    stoneLayer(big, L, st, mott, { ...o, count: 230, rmin: 0.09, rmax: 0.19, seed: 61, embed: 0.34, dust: 0.45, pow: 1.7, tilt: 0.75 });
    stoneLayer(mid, L, st, mott, { ...o, count: 2300, rmin: 0.034, rmax: 0.09, seed: 62, embed: 0.32, dust: 0.5, pow: 1.7, tilt: 0.9 });
    stoneLayer(small, L, st, mott, { ...o, count: 11000, rmin: 0.013, rmax: 0.034, seed: 63, embed: 0.34, dust: 0.6, pow: 1.5, tilt: 0.9 });
    stoneLayer(fine, L, st, mott, { ...o, count: 30000, rmin: 0.006, rmax: 0.014, seed: 64, embed: 0.4, dust: 0.7, pow: 1.2 });
    capBright([big, mid, small, fine]);
    writeGeo(file, { L }, [{ soup: grid }, ...groupsOf(big), ...groupsOf(mid), ...groupsOf(small), ...groupsOf(fine)]);
  },
};

// ---------------------------------------------------------------------------------------------------- dirt, 3 m
// compacted silty soil of the verge: crumbs, shallow drying cracks, scattered grit.
const dirt = {
  L: 3,
  bake: { res: 2048, spp: 16 },
  post: { albedo_mean: 0.165, nstrength: 1.1, ao_radius: 0.02, cavity: 0.4, flatten: 0.6, flatten_cycles: 5, micro: [[340, 0.0005, 5]] },
  build(file) {
    const L = 3, w = {};
    const mott = (u, v) => 1 + 0.18 * pfbm(u, v, 4, 4, 5, 0.55, 411);
    const hb = (u, v) => {
      const du = 0.022 * pfbm(u, v, 14, 14, 5, 0.62, 421), dv = 0.022 * pfbm(u, v, 14, 14, 5, 0.62, 422);
      pworley((u + du + 1) % 1, (v + dv + 1) % 1, 30, 30, L / 30, L / 30, 417, w);
      const crack = 0.6 * smoothstep(0.009, 0.001, w.f2 - w.f1) * smoothstep(0.05, 0.4, pfbm(u, v, 5, 5, 3, 0.5, 418));
      return [0.012 * pfbm(u, v, 6, 6, 5, 0.55, 413) + 0.007 * pfbm(u, v, 44, 44, 5, 0.62, 414) - 0.007 * crack, crack];
    };
    const grid = gridSoup(L, 1024, (u, v) => { const [h, cr] = hb(u, v), k = mott(u, v) * (1 + 0.16 * pfbm(u, v, 140, 140, 2, 0.6, 415)) * (1 - 0.5 * cr); return { h, c: mul([0.172, 0.132, 0.09], k), r: 0.95, g: 1 }; }, { grainFreq: 230 });
    const st = new Settle(L, 768, (x, y) => hb((x / L + 0.5) % 1, (y / L + 0.5) % 1)[0]);
    const peb = protos(16, 4100, { detail: 2, cuts: 9, cutMin: 0.55, cutMax: 0.88, rough: 0.22, sy: 0.8, sz: 0.58 }, { mottle: 0.28, speck: 0.07, rough: 0.9, grain: 0.5, grainFreq: 5 });
    const crumb = protos(12, 4500, { detail: 1, cuts: 3, cutMin: 0.7, cutMax: 0.95, rough: 0.35, sy: 0.85, sz: 0.7 }, { mottle: 0.3, speck: 0, rough: 0.96, grain: 0.9, grainFreq: 4 });
    const pal = [[30, [0.24, 0.2, 0.15]], [24, [0.17, 0.155, 0.13]], [16, [0.32, 0.275, 0.21]], [12, [0.12, 0.112, 0.1]], [8, [0.22, 0.145, 0.092]]], soil = [[1, [0.178, 0.136, 0.093]], [1, [0.145, 0.108, 0.073]], [1, [0.205, 0.16, 0.112]]];
    stoneLayer(peb, L, st, mott, { count: 5200, rmin: 0.006, rmax: 0.03, seed: 71, embed: 0.4, dust: 0.6, dustCol: [0.19, 0.146, 0.1], pal, pow: 2.4 });
    stoneLayer(crumb, L, st, mott, { count: 26000, rmin: 0.0025, rmax: 0.0095, seed: 72, embed: 0.45, dust: 0.3, dustCol: [0.19, 0.146, 0.1], pal: soil, pow: 2.2 });
    writeGeo(file, { L }, [{ soup: grid }, ...groupsOf(peb), ...groupsOf(crumb)]);
  },
};

// ---------------------------------------------------------------------------------------------------- alpine turf, 3 m (seen from above)
function blade(seed, { len = 1, w = 0.055, arc = 1, seg = 5 } = {}) {
  const r = rng(seed), s = new Soup(), a0 = 0.25 + r() * 0.35, side = (r() - 0.5) * 0.5; let x = 0, z = 0;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, el = 1.45 - a0 - arc * t * (0.8 + r() * 0.15), hw = w * 0.5 * (1 - t * t * 0.92), k = 0.5 + 0.62 * Math.min(1, t * 1.5), y = side * t * t;
    const c = [k * (1 + 0.12 * t), k, k * (1 - 0.1 * t)];
    s.vert([x, y - hw, z], c, 0.72, [x * 9, y * 9, 0], 0.25); s.vert([x, y, z - hw * 0.35], mul(c, 0.86), 0.72, [x * 9, y * 9, 1], 0.25); s.vert([x, y + hw, z], c, 0.72, [x * 9, y * 9, 2], 0.25);
    if (i) { const b = i * 3; s.quad(b - 3, b - 2, b + 1, b); s.quad(b - 2, b - 1, b + 2, b + 1); }
    x += Math.cos(el) * len / seg; z += Math.sin(el) * len / seg;
  }
  return s;
}
function rosette(seed, n = 6) { // small round-leaved herb
  const r = rng(seed), s = new Soup();
  for (let q = 0; q < n; q++) { const a = q / n * 6.283 + r() * 0.5, ca = Math.cos(a), sa = Math.sin(a), L = 0.8 + r() * 0.4, c0 = s.vert([ca * 0.16, sa * 0.16, 0.05], [0.7, 0.7, 0.7], 0.7), ring = [];
    for (let i = 0; i <= 8; i++) { const b = -2.4 + 4.8 * i / 8, rr = 0.3 * L, px = 0.62 * L + Math.cos(b) * rr * 1.25, py = Math.sin(b) * rr; ring.push(s.vert([ca * px - sa * py, sa * px + ca * py, 0.12 + 0.12 * Math.cos(b)], [1, 1.02, 0.95], 0.68)); }
    for (let i = 0; i < 8; i++) s.tri(c0, ring[i], ring[i + 1]); }
  return s;
}
const grass = {
  L: 3,
  bake: { res: 2048, spp: 24 },
  post: { albedo_mean: 0.105, nstrength: 0.8, ao_radius: 0.03, cavity: 0.55, flatten: 0.65, flatten_cycles: 5, micro: [] },
  build(file) {
    const L = 3, mott = (u, v) => 1 + 0.16 * pfbm(u, v, 4, 4, 4, 0.55, 511), dryF = (u, v) => clamp(0.42 + 1.1 * pfbm(u, v, 5, 5, 4, 0.55, 512), 0, 1);
    const hb = (u, v) => 0.012 * pfbm(u, v, 8, 8, 4, 0.55, 513);
    const grid = gridSoup(L, 512, (u, v) => ({ h: hb(u, v), c: mul([0.062, 0.05, 0.03], mott(u, v) * (1 + 0.3 * pfbm(u, v, 120, 120, 2, 0.6, 515))), r: 0.96, g: 1 }), { grainFreq: 200 });
    const long = Array.from({ length: 14 }, (_, i) => ({ p: null, soup: blade(5100 + i, { arc: 0.7 + i * 0.09, w: 0.05 + (i % 3) * 0.012 }), inst: null })), thatch = Array.from({ length: 8 }, (_, i) => ({ p: null, soup: blade(5200 + i, { arc: 1.75, w: 0.04 }), inst: null })), herb = Array.from({ length: 6 }, (_, i) => ({ p: null, soup: rosette(5300 + i, 4 + (i % 4)), inst: null }));
    const lay = (set, count, rmin, rmax, seed, zoff, dry, pow) => scatter(set, L, { count, rmin, rmax, seed, pow, place: (q, p, r, u, v) => {
      const d = clamp(dryF(u, v) * 0.75 + (r() - 0.5) * 0.7 + dry, 0, 1), g = mix3([0.062, 0.098, 0.022], [0.12, 0.145, 0.04], r()), y = mix3([0.225, 0.185, 0.078], [0.31, 0.262, 0.135], r());
      return { z: hb(u, v) + zoff * r(), tx: (r() - 0.5) * 0.5, ty: (r() - 0.5) * 0.5, tint: mul(mix3(g, y, smoothstep(0.45, 0.85, d)), mott(u, v) * (0.8 + r() * 0.4)) }; } });
    lay(thatch, 26000, 0.03, 0.06, 81, 0.004, 0.45, 1);
    lay(long, 62000, 0.028, 0.085, 82, 0.006, 0, 1.3);
    scatter(herb, L, { count: 900, rmin: 0.012, rmax: 0.03, seed: 83, pow: 1.4, place: (q, p, r, u, v) => ({ z: hb(u, v) + 0.012 + 0.02 * r(), tint: mul(mix3([0.05, 0.095, 0.03], [0.1, 0.14, 0.05], r()), mott(u, v)) }) });
    writeGeo(file, { L }, [{ soup: grid }, ...groupsOf(thatch, false), ...groupsOf(long, false), ...groupsOf(herb, false)]);
  },
};

// ---------------------------------------------------------------------------------------------------- snow, 5 m
const snow = {
  L: 5,
  bake: { res: 2048, spp: 12 },
  post: { albedo_mean: 0.82, nstrength: 0.9, ao_radius: 0.05, cavity: 0.1, flatten: 0.5, flatten_cycles: 4, micro: [[420, 0.0006, 6], [180, 0.0008, 7]] },
  build(file) {
    const L = 5;
    writeGeo(file, { L }, [{ soup: gridSoup(L, 1536, (u, v) => {
      const wx = u + 0.03 * pfbm(u, v, 5, 5, 3, 0.5, 611), wv = v + 0.03 * pfbm(u, v, 5, 5, 3, 0.5, 612);
      const drift = pfbm(wx, wv, 5, 3, 4, 0.5, 613), rip = pridged((wx + 1) % 1, (wv + 1) % 1, 11, 46, 3, 0.5, 614), fine = pfbm(u, v, 150, 150, 3, 0.6, 615), crust = smoothstep(0.12, 0.3, pfbm(u, v, 13, 9, 4, 0.55, 616));
      const h = 0.035 * drift + 0.012 * rip * (0.4 + 0.6 * smoothstep(-0.2, 0.3, drift)) + 0.0016 * fine + 0.006 * crust, k = 1 + 0.03 * drift + 0.02 * fine - 0.02 * crust;
      return { h, c: [0.80 * k, 0.825 * k, 0.86 * k], r: 0.55 + 0.2 * crust, g: 0.35 }; }, { grainFreq: 260 }) }]);
  },
};

// ---------------------------------------------------------------------------------------------------- concrete, 4 m (board-marked, weathered)
const concrete = {
  L: 4,
  bake: { res: 2048, spp: 12 },
  post: { albedo_mean: 0.27, nstrength: 1.2, ao_radius: 0.012, cavity: 0.3, flatten: 0.45, flatten_cycles: 4, micro: [[420, 0.0003, 6]] },
  build(file) {
    const L = 4, w = {}, board = Array.from({ length: 20 }, (_, i) => { const r = rng(700 + i); return [(r() - 0.5) * 0.004, 0.92 + r() * 0.16, r()]; });
    writeGeo(file, { L }, [{ soup: gridSoup(L, 1536, (u, v) => {
      const b = v * 20, i = Math.floor(b) % 20, f = b - Math.floor(b), B = board[i], joint = Math.max(smoothstep(0.06, 0, f), smoothstep(0.94, 1, f)), gr = pfbm((u + B[2]) % 1, v, 7, 260, 3, 0.6, 711);
      pworley(u, v, 96, 96, L / 96, L / 96, 712, w); const pore = w.id < 0.24 ? smoothstep(0.012 * (0.35 + w.id * 2.4), 0.001, w.f1) : 0;
      const cu = u + 0.02 * pfbm(u, v, 6, 6, 4, 0.55, 713), cv = v + 0.02 * pfbm(u, v, 6, 6, 4, 0.55, 714); pworley((cu + 1) % 1, (cv + 1) % 1, 3, 3, L / 3, L / 3, 715, w); const crack = smoothstep(0.006, 0.0005, w.f2 - w.f1) * smoothstep(0.0, 0.25, pfbm(u, v, 4, 4, 3, 0.5, 716));
      const stain = smoothstep(0.0, 0.5, pfbm(u, v, 9, 2, 5, 0.6, 717)), m = 1 + 0.13 * pfbm(u, v, 5, 5, 5, 0.55, 718);
      const h = B[0] + 0.0012 * gr + 0.0045 * joint * (0.5 + 0.5 * pfbm(u, v, 30, 20, 2, 0.5, 719)) - 0.008 * pore - 0.006 * crack + 0.002 * pfbm(u, v, 40, 40, 4, 0.6, 720);
      const k = m * B[1] * (1 + 0.06 * gr) * (1 - 0.55 * pore) * (1 - 0.6 * crack) * (1 - 0.22 * stain);
      return { h, c: [0.275 * k, 0.268 * k * (1 - 0.01 * stain), 0.25 * k * (1 - 0.05 * stain)], r: 0.88 - 0.05 * joint, g: 0.7 }; }, { grainFreq: 240 }) }]);
  },
};

export const MATERIALS = { test, asphalt, gravel, rock, scree, dirt, grass, snow, concrete };
