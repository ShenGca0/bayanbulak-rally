# Runs inside Blender (through the MCP add-on). Builds meshes exported by three.js, renders emission-only data passes
# with Cycles (no lights -> no baked directional light) and packs the PBR maps with numpy.
import bpy, json, math, os, time
import numpy as np
import OpenImageIO as oiio

SCENE = 'bake_rally'
Z_OFF = 10.0


def scene():
    s = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.device = 'GPU'
    c.use_adaptive_sampling = False
    c.use_denoising = False
    c.max_bounces = 0
    c.transparent_max_bounces = 8
    c.filter_width = 1.2
    c.sample_clamp_indirect = 0
    s.view_settings.view_transform = 'Raw'
    s.view_settings.look = 'None'
    s.view_settings.exposure = 0
    s.view_settings.gamma = 1
    r = s.render
    r.resolution_percentage = 100
    try:
        r.image_settings.media_type = 'IMAGE'
    except Exception:
        pass
    r.image_settings.file_format = 'OPEN_EXR'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '32'
    r.use_compositing = False
    r.use_sequencer = False
    return s


def clear():
    s = bpy.data.scenes.get(SCENE)
    if not s:
        return
    for o in list(s.collection.objects):
        d = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if d is None:
            continue
        if d.users == 0:
            if isinstance(d, bpy.types.Mesh):
                bpy.data.meshes.remove(d)
            elif isinstance(d, bpy.types.Camera):
                bpy.data.cameras.remove(d)
            elif isinstance(d, bpy.types.Light):
                bpy.data.lights.remove(d)
    for m in list(bpy.data.materials):
        if m.name.startswith('bk_') and m.users == 0:
            bpy.data.materials.remove(m)


def remove_scene():
    clear()
    s = bpy.data.scenes.get(SCENE)
    if s and len(bpy.data.scenes) > 1:
        bpy.data.scenes.remove(s)
    w = bpy.data.worlds.get('bk_world')
    if w and w.users == 0:
        bpy.data.worlds.remove(w)


# ---------------------------------------------------------------- material with switchable output pass
def material(name, ao=0.0, ao_dist=0.5, ao_local=False, custom_normal=False):
    m = bpy.data.materials.new('bk_' + name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new

    def attr(n):
        a = N('ShaderNodeAttribute')
        a.attribute_name = n
        return a

    def math_(op, a, b=None):
        n = N('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        return n.outputs[0]

    def vmath(op, a, b=None, scale=None):
        n = N('ShaderNodeVectorMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (tuple, list)):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        if scale is not None:
            if isinstance(scale, (int, float)):
                n.inputs['Scale'].default_value = scale
            else:
                L(scale, n.inputs['Scale'])
        return n.outputs[0]

    col, rgh, lp, gr = attr('col'), attr('rgh'), attr('lp'), attr('grain')
    noise = N('ShaderNodeTexNoise')
    noise.noise_dimensions = '3D'
    noise.inputs['Scale'].default_value = 1.0
    noise.inputs['Detail'].default_value = 2.0
    noise.inputs['Roughness'].default_value = 0.65
    L(lp.outputs['Vector'], noise.inputs['Vector'])
    k = math_('ADD', 1.0, math_('MULTIPLY', math_('SUBTRACT', noise.outputs['Fac'], 0.5), math_('MULTIPLY', gr.outputs['Fac'], 2.0)))
    albedo = vmath('SCALE', col.outputs['Color'], scale=k)
    if ao > 0:
        aon = N('ShaderNodeAmbientOcclusion')
        aon.samples = 16
        aon.only_local = ao_local
        aon.inputs['Distance'].default_value = ao_dist
        f = math_('ADD', 1.0 - ao, math_('MULTIPLY', aon.outputs['AO'], ao))
        albedo = vmath('SCALE', albedo, scale=f)
    geo = N('ShaderNodeNewGeometry')
    sep = N('ShaderNodeSeparateXYZ')
    L(geo.outputs['Position'], sep.inputs[0])
    data = N('ShaderNodeCombineXYZ')
    L(math_('ADD', sep.outputs['Z'], Z_OFF), data.inputs[0])
    L(rgh.outputs['Fac'], data.inputs[1])
    nsrc = attr('cn').outputs['Vector'] if custom_normal else geo.outputs['Normal']
    if custom_normal:
        nsrc = vmath('NORMALIZE', nsrc)
    nn = N('ShaderNodeVectorMath')
    nn.operation = 'MULTIPLY_ADD'
    L(nsrc, nn.inputs[0])
    nn.inputs[1].default_value = (0.5, 0.5, 0.5)
    nn.inputs[2].default_value = (0.5, 0.5, 0.5)
    em = N('ShaderNodeEmission')
    out = N('ShaderNodeOutputMaterial')
    L(em.outputs[0], out.inputs['Surface'])
    m['_sock'] = 0
    socks = [albedo, data.outputs[0], nn.outputs[0]]

    def set_pass(p):
        for l in list(em.inputs['Color'].links):
            nt.links.remove(l)
        nt.links.new(socks[p], em.inputs['Color'])

    set_pass(0)
    return m, set_pass


# ---------------------------------------------------------------- mesh loading
class Blob:
    def __init__(self, path):
        self.meta = json.load(open(path + '.json'))
        self.raw = np.memmap(path + '.bin', dtype=np.uint8, mode='r')

    def get(self, rec, dtype):
        off, n = rec
        return np.frombuffer(self.raw[off:off + n * np.dtype(dtype).itemsize].tobytes(), dtype=dtype)


def make_mesh(name, V, F, attrs, flat):
    me = bpy.data.meshes.new(name)
    nv, nf = len(V), len(F)
    me.vertices.add(nv)
    me.loops.add(nf * 3)
    me.polygons.add(nf)
    me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel())
    me.polygons.foreach_set('loop_start', np.arange(0, nf * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.full(nf, not flat, dtype=bool))
    for an, arr in attrs.items():
        if an == 'col':
            a = me.attributes.new(an, 'FLOAT_COLOR', 'POINT')
            rgba = np.ones((nv, 4), np.float32)
            rgba[:, :3] = arr
            a.data.foreach_set('color', rgba.ravel())
        elif arr.ndim == 2:
            a = me.attributes.new(an, 'FLOAT_VECTOR', 'POINT')
            a.data.foreach_set('vector', arr.astype(np.float32).ravel())
        else:
            a = me.attributes.new(an, 'FLOAT', 'POINT')
            a.data.foreach_set('value', arr.astype(np.float32).ravel())
    me.update()
    return me


def group_arrays(blob, g):
    V = blob.get(g['v'], np.float32).reshape(-1, 3)
    F = blob.get(g['f'], np.uint32).reshape(-1, 3).astype(np.int64)
    A = {'col': blob.get(g['c'], np.float32).reshape(-1, 3), 'rgh': blob.get(g['r'], np.float32),
         'lp': blob.get(g['lp'], np.float32).reshape(-1, 3), 'grain': blob.get(g['g'], np.float32)}
    if 'cn' in g:
        A['cn'] = blob.get(g['cn'], np.float32).reshape(-1, 3)
    if 'inst' in g:
        I = blob.get(g['inst'], np.float32).reshape(-1, 16)
        n, nv = len(I), len(V)
        M = I[:, :9].reshape(n, 3, 3)
        T = I[:, 9:12]
        V2 = (np.einsum('nij,vj->nvi', M, V, optimize=True) + T[:, None, :]).reshape(-1, 3)
        F2 = (F[None, :, :] + (np.arange(n) * nv)[:, None, None]).reshape(-1, 3)
        col = (A['col'][None, :, :] * I[:, None, 12:15]).reshape(-1, 3)
        rgh = np.clip(A['rgh'][None, :] + I[:, 15:16], 0.02, 1).reshape(-1)
        lp = np.broadcast_to(A['lp'][None], (n, nv, 3)).reshape(-1, 3)
        # decorrelate the grain between instances, identically for wrapped copies (keyed on tint)
        h = np.modf(np.abs(np.sin(I[:, 12] * 911.7 + I[:, 13] * 377.3 + I[:, 14] * 135.1) * 43758.5))[0]
        lp = lp + np.repeat(h.astype(np.float32) * 97.0, nv)[:, None]
        gr = np.broadcast_to(A['grain'][None], (n, nv)).reshape(-1)
        A = {'col': col, 'rgh': rgh, 'lp': lp, 'grain': gr}
        V, F = V2, F2
    return V, F, A


def load(path, mat, yup=False):
    blob = Blob(path)
    s = scene()
    objs = []
    for gi, g in enumerate(blob.meta['groups']):
        V, F, A = group_arrays(blob, g)
        if yup:  # three.js (x, y, z) -> blender (x, -z, y)
            V = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
        me = make_mesh(f'm{gi}', V, F, A, g['flat'])
        me.materials.append(mat)
        o = bpy.data.objects.new(f'o{gi}', me)
        s.collection.objects.link(o)
        objs.append(o)
    return blob.meta, objs


def camera(loc, rot, ortho_scale):
    s = scene()
    cam = bpy.data.cameras.new('bk_cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = ortho_scale
    cam.clip_start = 0.01
    cam.clip_end = 2000
    o = bpy.data.objects.new('bk_cam', cam)
    o.location = loc
    o.rotation_euler = rot
    s.collection.objects.link(o)
    s.camera = o
    return o


def render(path, w, h, samples, transparent=False):
    s = scene()
    s.render.resolution_x, s.render.resolution_y = w, h
    s.cycles.samples = samples
    s.render.film_transparent = transparent
    s.render.filepath = path
    w_ = bpy.data.worlds.get('bk_world') or bpy.data.worlds.new('bk_world')
    w_.use_nodes = True
    bg = w_.node_tree.nodes.get('Background')
    if bg:
        bg.inputs['Color'].default_value = (0, 0, 0, 1)
    s.world = w_
    bpy.ops.render.render(write_still=True, scene=s.name)


def read_exr(path):
    buf = oiio.ImageBuf(path)
    a = buf.get_pixels(oiio.FLOAT)
    return np.ascontiguousarray(a)


def write_png(path, arr):
    a = np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)
    if a.ndim == 2:
        a = a[:, :, None]
    h, w, c = a.shape
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = oiio.ImageOutput.create(path)
    spec = oiio.ImageSpec(w, h, c, oiio.UINT8)
    if c == 4:
        spec.attribute('oiio:UnassociatedAlpha', 1)
    out.open(path, spec)
    out.write_image(a)
    out.close()


# ---------------------------------------------------------------- numpy post-processing
def down(a, f=2):
    if f == 1:
        return a
    h, w = a.shape[:2]
    return a.reshape(h // f, f, w // f, f, *a.shape[2:]).mean(axis=(1, 3))


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1 / 2.4) - 0.055)


def norm(n):
    return n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)


def horizon_ao(H, px, radius, dirs=12, steps=10):
    """sky visibility of a periodic height field H (metres, pixel size px)"""
    R = max(2.0, radius / px)
    radii = np.unique(np.round(np.geomspace(1, R, steps)).astype(int))
    acc = np.zeros_like(H)
    for k in range(dirs):
        ang = (k + 0.37) / dirs * math.tau
        mt = np.zeros_like(H)
        for r in radii:
            dx, dy = int(round(math.cos(ang) * r)), int(round(math.sin(ang) * r))
            if dx == 0 and dy == 0:
                continue
            sh = np.roll(H, (dy, dx), axis=(0, 1))
            mt = np.maximum(mt, (sh - H) / (math.hypot(dx, dy) * px))
        acc += 1.0 / (1.0 + mt * mt)  # cos^2 of the horizon angle
    return acc / dirs


def lowpass(a, cycles):
    """periodic Gaussian low-pass keeping features larger than tile/cycles"""
    h, w = a.shape
    fy = np.fft.fftfreq(h) * h
    fx = np.fft.rfftfreq(w) * w
    g = np.exp(-(fx[None, :] ** 2 + fy[:, None] ** 2) / (2 * cycles ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape)


def periodic_detail(n, cycles_lo, seed):
    """band-limited periodic noise field (unit std) via FFT"""
    rs = np.random.RandomState(seed)
    w = rs.standard_normal((n, n))
    f = np.fft.fftfreq(n) * n
    r = np.hypot(f[None, :], f[:, None])
    g = np.exp(-((r - cycles_lo) / (cycles_lo * 0.6)) ** 2)
    a = np.real(np.fft.ifft2(np.fft.fft2(w) * g))
    return a / a.std()


def normal_from_height(H, px):
    dx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * px)
    dy = (np.roll(H, 1, 0) - np.roll(H, -1, 0)) / (2 * px)  # image row 0 is +Y
    return norm(np.stack([-dx, -dy, np.ones_like(H)], 2))


def combine_normals(n1, n2):
    """reoriented normal mapping"""
    t = n1 * np.array([1, 1, 1]) + np.array([0, 0, 1])
    u = n2 * np.array([-1, -1, 1])
    r = t * (np.sum(t * u, axis=2, keepdims=True) / t[:, :, 2:3]) - u
    return norm(r)


# ---------------------------------------------------------------- material bake (one short call per step)
def bake_load(name, root, L, opt):
    t0 = time.time()
    clear()
    scene()
    mat, set_pass = material(name)
    meta, objs = load(os.path.join(root, 'work/render/geo', name), mat)
    camera((0, 0, 50), (0, 0, 0), L)
    bpy.app.driver_namespace['bk_set_pass'] = set_pass
    scene().render.use_persistent_data = True
    print(f"loaded {sum(len(o.data.polygons) for o in objs)} tris in {time.time() - t0:.1f}s")


def bake_pass(name, root, p, opt):
    t0 = time.time()
    res = opt.get('res', 2048)
    bpy.app.driver_namespace['bk_set_pass'](p)
    render(os.path.join(root, 'work/render/exr', f'{name}_p{p}.exr'), res, res, opt.get('spp', 16))
    print(f'pass {p} {time.time() - t0:.1f}s')


def bake_done():
    scene().render.use_persistent_data = False
    bpy.app.driver_namespace.pop('bk_set_pass', None)
    clear()


def gauss(a, sigma):
    """periodic Gaussian blur, sigma in pixels"""
    if sigma <= 0:
        return a
    h, w = a.shape
    fy = np.fft.fftfreq(h)
    fx = np.fft.rfftfreq(w)
    g = np.exp(-2 * (math.pi * sigma) ** 2 * (fx[None, :] ** 2 + fy[:, None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape)


def post_material(name, root, L, opt):
    exr = os.path.join(root, 'work/render/exr', name)
    A = read_exr(exr + '_p0.exr')[:, :, :3].astype(np.float64)
    D = read_exr(exr + '_p1.exr')[:, :, :3].astype(np.float64)
    Nm = read_exr(exr + '_p2.exr')[:, :, :3].astype(np.float64) * 2 - 1
    f = A.shape[0] // 1024
    A = down(A, f)
    H = down(D[:, :, 0], f) - Z_OFF
    R = down(D[:, :, 1], f)
    # steep slivers seen from above would turn into black/inverted normals: clamp before averaging
    Nm[:, :, 2] = np.maximum(Nm[:, :, 2], opt.get('nzmin', 0.3))
    Nm = down(norm(Nm), f)
    Nm = norm(Nm)
    n = A.shape[0]
    px = L / n
    # micro grain finer than the geometry (normal only)
    for cyc, amp, seed in opt.get('micro', []):
        d = periodic_detail(n, cyc, seed) * amp
        Nm = combine_normals(Nm, normal_from_height(d, px))
    st = opt.get('nstrength', 1.0)
    Nm = norm(np.stack([Nm[:, :, 0] * st, Nm[:, :, 1] * st, Nm[:, :, 2]], 2))
    nb = opt.get('normal_blur', 0.45)  # less aliasing in game and a much smaller file
    if nb > 0:
        Nm = norm(np.stack([gauss(Nm[:, :, k], nb) for k in range(3)], 2))
    ao = horizon_ao(H, px, opt.get('ao_radius', 0.05))
    ao2 = horizon_ao(H, px, opt.get('ao_radius', 0.05) * 4, dirs=8, steps=7)
    ao = np.clip(ao * (0.55 + 0.45 * ao2), 0, 1) ** opt.get('ao_gamma', 1.0)
    ao /= max(np.percentile(ao, 98), 1e-3)
    ao = np.clip(ao, 0, 1)
    # albedo: a touch of cavity darkening, optional removal of very-low-frequency variation (repetition)
    A = A * (1 - opt.get('cavity', 0.2) * (1 - ao))[:, :, None]
    flat = opt.get('flatten', 0.0)
    if flat > 0:
        lum = A @ np.array([0.2126, 0.7152, 0.0722])
        lo = lowpass(lum, opt.get('flatten_cycles', 3.0))
        A = A * (1 + flat * (lum.mean() / np.maximum(lo, 1e-4) - 1))[:, :, None]
    target = opt.get('albedo_mean')
    lum = A @ np.array([0.2126, 0.7152, 0.0722])
    if target:
        A = A * (target / lum.mean())
        lum = lum * (target / lum.mean())
    A = np.clip(A, 0, 1)
    # soft knee over the brightest 0.5 % of texels: a few near-white stones would give the repeat away
    knee = opt.get('knee', 99.5)
    if knee:
        lum = A @ np.array([0.2126, 0.7152, 0.0722])
        thr = np.percentile(lum, knee)
        over = np.maximum(lum - thr, 0)
        lim = thr * opt.get('knee_room', 0.12)
        new = np.where(over > 0, thr + lim * (1 - np.exp(-over / max(lim, 1e-6))), lum)
        A = A * (new / np.maximum(lum, 1e-6))[:, :, None]
    h0, h1 = np.percentile(H, 0.3), np.percentile(H, 99.7)
    Hn = np.clip((H - h0) / max(h1 - h0, 1e-6), 0, 1)
    R = np.clip(R + opt.get('rough_cavity', 0.0) * (1 - ao), 0.02, 1)
    out = os.path.join(root, 'work/render/out')
    rs = np.random.RandomState(5)
    dith = lambda shape: (rs.random_sample(shape) - 0.5) / 255.0
    write_png(f'{out}/{name}_albedo.png', srgb(A))
    write_png(f'{out}/{name}_normal.png', Nm * 0.5 + 0.5)
    # AO/roughness/height are slightly smoothed: lossy chroma coding would otherwise turn pixel noise into blocks
    orh = np.stack([gauss(ao, 0.6), gauss(R, opt.get('rough_blur', 0.9)), gauss(Hn, opt.get('height_blur', 1.1))], 2)
    write_png(f'{out}/{name}_orh.png', np.clip(orh, 0, 1))
    lum = A @ np.array([0.2126, 0.7152, 0.0722])
    st = {'albedo_lin_mean': float(lum.mean()), 'albedo_lin_p5': float(np.percentile(lum, 5)),
          'albedo_lin_p95': float(np.percentile(lum, 95)), 'rgb_lin_mean': [float(v) for v in A.mean((0, 1))],
          'height_range_m': float(h1 - h0), 'ao_mean': float(ao.mean()), 'ao_p5': float(np.percentile(ao, 5)),
          'rough_mean': float(R.mean()), 'normal_mean': [float(v) for v in Nm.mean((0, 1))],
          'normal_nz_p5': float(np.percentile(Nm[:, :, 2], 5)), 'normal_nz_mean': float(Nm[:, :, 2].mean())}
    # repeat-visibility check: the brightest 8x8 block against the mean
    blk = lum.reshape(128, 8, 128, 8).mean((1, 3))
    st['block_max_over_mean'] = float(blk.max() / blk.mean())
    st['block_p999_over_mean'] = float(np.percentile(blk, 99.9) / blk.mean())
    print(json.dumps(st))


# ---------------------------------------------------------------- sprites (RGBA cards)
def dilate(rgb, a, iters=64):
    """push colour into transparent texels (keeps alpha), then fill what is left with the mean colour"""
    known = a > 0.02
    c = np.where(known[:, :, None], rgb, 0)
    w = known.astype(np.float64)
    for _ in range(iters):
        if w.all():
            break
        sc = np.zeros_like(c)
        sw = np.zeros_like(w)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sc += np.roll(c * w[:, :, None], (dy, dx), (0, 1))
            sw += np.roll(w, (dy, dx), (0, 1))
        new = (w == 0) & (sw > 0)
        c[new] = sc[new] / sw[new][:, None]
        w[new] = 1
    if not w.all():
        c[w == 0] = c[w > 0].mean(0)
    return c


def unpremult(img):
    a = np.clip(img[:, :, 3], 0, 1)
    rgb = img[:, :, :3] / np.maximum(a, 1e-4)[:, :, None]
    return rgb, a
