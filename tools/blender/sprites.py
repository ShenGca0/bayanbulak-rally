# Sprite renders (alpha + data passes) of geometry written by geo_spruce.mjs / smoke volume. Uses bake_lib.
import bpy, math, os
import numpy as np
import bake_lib as B


def shoot(path, w, h, loc, target_z, az, scale, set_pass, passes, spp, key):
    out = []
    s = B.scene()
    for o in [o for o in s.collection.objects if o.type == 'CAMERA']:
        bpy.data.objects.remove(o, do_unlink=True)
    # three.js view direction (sin a, 0, cos a) from subject to camera -> blender (x, -z, y)
    d = np.array([math.sin(az), -math.cos(az), 0.0])
    B.camera(tuple(d * 20 + np.array([0, 0, target_z])), (math.pi / 2, 0, az), scale)
    for p in passes:
        set_pass(p)
        f = f'{path}_{key}_{p}.exr'
        B.render(f, w, h, spp, transparent=True)
        out.append(B.read_exr(f))
    return out


def impostors(root, names, H=1.0, cw=256, ch=512, views=8):
    os.makedirs(os.path.join(root, 'work/render/exr'), exist_ok=True)
    rows_a, rows_n = [], []
    for name in names:
        B.clear(); B.scene()
        mat, set_pass = B.material(name, ao=0.85, ao_dist=0.09, custom_normal=True)
        B.load(os.path.join(root, 'work/render/geo', name), mat)
        ca, cn = [], []
        for v in range(views):
            ext = H / 0.96
            a, n = shoot(os.path.join(root, 'work/render/exr', name), cw * 2, ch * 2, None, ext / 2, v * math.pi * 2 / views, ext, set_pass, (0, 2), 24, f'v{v}')
            a, n = B.down(a, 2), B.down(n, 2)
            rgb, al = B.unpremult(a)
            nrm, _ = B.unpremult(n)
            rgb, nrm = B.dilate(rgb, al, 24), B.dilate(nrm, al, 24)
            ca.append(np.dstack([B.srgb(rgb), al])); cn.append(nrm)
        rows_a.append(np.concatenate(ca, 1)); rows_n.append(np.concatenate(cn, 1))
    A, N = np.concatenate(rows_a, 0), np.concatenate(rows_n, 0)
    B.write_png(os.path.join(root, 'work/render/out/spruce_imp_albedo.png'), A)
    B.write_png(os.path.join(root, 'work/render/out/spruce_imp_normal.png'), N)
    B.clear()
    print('impostor coverage', float(A[:, :, 3].mean()))


def branch(root, name, w=512, h=1024):
    B.clear(); B.scene()
    mat, set_pass = B.material(name, ao=0.7, ao_dist=0.05, custom_normal=True)
    B.load(os.path.join(root, 'work/render/geo', name), mat)
    s = B.scene()
    B.camera((0, 0.5, 20), (0, 0, 0), 1.0)
    set_pass(0)
    f = os.path.join(root, 'work/render/exr', name + '.exr')
    B.render(f, w * 2, h * 2, 32, transparent=True)
    a = B.down(B.read_exr(f), 2)
    rgb, al = B.unpremult(a)
    B.write_png(os.path.join(root, f'work/render/out/{name}.png'), np.dstack([B.srgb(B.dilate(rgb, al, 40)), al]))
    B.clear()
    print('branch coverage', float(al.mean()))
