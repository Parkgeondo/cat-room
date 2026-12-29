# 창밖 풍경: 볕 드는 언덕 마을. 방 좌표계(미터) 그대로 창 뒤 y>1.5에 놓는다.
import bpy, math
import numpy as np

rng = np.random.default_rng(7)
HAZE = (.98, .86, .66)
EYE = (-.08, -1.45)  # 첫 화면 카메라 위치. 거리 계산에 쓴다.
# 카메라에서 떨어진 거리별 땅 높이. 창으로 내려다보이는 완만한 골짜기다.
DIST = [0, 5, 9, 16, 30, 55, 85, 130, 200]
HIGH = [-1.3, -1.45, -2.3, -3.9, -6.3, -9.0, -10.6, -13.2, -40]


def wave(x, y, f, s):
    return (np.sin(x * f + s) * np.cos(y * f * 1.13 - s * 1.7) + .5 * np.sin(x * f * 2.3 - y * f * 1.9 + s * 3)) / 1.5


def ground(x, y):
    d = np.hypot(np.asarray(x) - EYE[0], np.asarray(y) - EYE[1])
    z = np.interp(d, DIST, HIGH)
    roll = np.interp(d, [6, 30, 80, 140], [.05, .5, 1.0, 2.6])
    return z + roll * wave(x, y, .055, 1.4) + roll * .3 * wave(x, y, .17, 4)


def material(name, lo, hi, scale, rough=.8, through=0, bump=0, per_object=False, haze=1.):
    m = bpy.data.materials.new('Out_' + name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new
    b, out = N('ShaderNodeBsdfPrincipled'), N('ShaderNodeOutputMaterial')
    n, r = N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB')
    L(N('ShaderNodeNewGeometry').outputs['Position'], n.inputs['Vector'])
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, 4
    e = r.color_ramp.elements
    e[0].position, e[1].position = .32, .68
    e[0].color, e[1].color = (*lo, 1), (*hi, 1)
    fac = n.outputs[0]
    if per_object:  # 나무마다 색을 조금씩 다르게
        add, info = N('ShaderNodeMath'), N('ShaderNodeObjectInfo')
        mul = N('ShaderNodeMath')
        mul.operation = 'MULTIPLY_ADD'
        L(info.outputs['Random'], mul.inputs[0])
        mul.inputs[1].default_value, mul.inputs[2].default_value = .5, -.25
        L(fac, add.inputs[0])
        L(mul.outputs[0], add.inputs[1])
        fac = add.outputs[0]
    L(fac, r.inputs[0])
    L(r.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    if bump:
        u = N('ShaderNodeBump')
        u.inputs['Distance'].default_value = bump
        L(n.outputs[0], u.inputs['Height'])
        L(u.outputs[0], b.inputs['Normal'])
    sh = b.outputs[0]
    if through:
        tr, mix = N('ShaderNodeBsdfTranslucent'), N('ShaderNodeMixShader')
        L(r.outputs[0], tr.inputs[0])
        mix.inputs[0].default_value = through
        L(sh, mix.inputs[1])
        L(tr.outputs[0], mix.inputs[2])
        sh = mix.outputs[0]
    # 멀수록 볕에 물든 공기색으로 옅어진다.
    cam, mp, em, mix = N('ShaderNodeCameraData'), N('ShaderNodeMapRange'), N('ShaderNodeEmission'), N('ShaderNodeMixShader')
    L(cam.outputs['View Distance'], mp.inputs[0])
    for i, v in enumerate((14, 135, .03, .7 * haze)):
        mp.inputs[i + 1].default_value = v
    em.inputs[0].default_value = (*HAZE, 1)
    em.inputs[1].default_value = .8
    L(mp.outputs[0], mix.inputs[0])
    L(sh, mix.inputs[1])
    L(em.outputs[0], mix.inputs[2])
    L(mix.outputs[0], out.inputs[0])
    return m


def mesh(name, v, f, mats, ids=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist() if isinstance(f, np.ndarray) else f)
    for m in mats:
        me.materials.append(m)
    if ids is not None:
        me.polygons.foreach_set('material_index', np.asarray(ids, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    me.update()
    return me


def place(me, loc, rot=0, scale=(1, 1, 1)):
    o = bpy.data.objects.new(me.name, me)
    o.location, o.rotation_euler.z, o.scale = loc, rot, scale
    bpy.context.scene.collection.objects.link(o)
    return o


def leaves(centers, normals, size):
    """가운데가 살짝 접힌 잎. 점 6개, 면 2개."""
    k = len(centers)
    a = rng.normal(size=(k, 3))
    n = normals + rng.normal(size=(k, 3)) * .55
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    a -= n * (a * n).sum(1, keepdims=True)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(n, a)
    s = (size * rng.uniform(.65, 1.3, k))[:, None]
    pts = [centers - a * s, centers - a * s * .1 + b * s * .5 - n * s * .16, centers + a * s * .55 + b * s * .34 - n * s * .12,
           centers + a * s, centers + a * s * .55 - b * s * .34 - n * s * .12, centers - a * s * .1 - b * s * .5 - n * s * .16]
    v = np.stack(pts, 1).reshape(-1, 3)
    i = np.arange(k)[:, None] * 6
    return v, np.concatenate([i + [0, 1, 2, 3], i + [0, 3, 4, 5]])


def tree(name, height, spread, count, size, leaf, bark):
    """뭉게뭉게 모인 가지 덩어리마다 잎을 붙인다."""
    puffs = 15
    ang = np.arange(puffs) * 2.4
    t = (np.arange(puffs) + .5) / puffs
    rad = spread * np.sin(np.pi * (t * .8 + .16)) * rng.uniform(.4, .8, puffs)
    c = np.stack([np.cos(ang) * rad, np.sin(ang) * rad, height * (.34 + .56 * t)], 1)
    r = spread * rng.uniform(.34, .56, puffs) * (1.12 - .45 * t)
    pick = rng.integers(0, puffs, count)
    d = rng.normal(size=(count, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    p = c[pick] + d * (r[pick] * rng.uniform(.72, 1.08, count))[:, None] * [1, 1, .82]
    v, f = leaves(p, d, size)
    # 줄기
    ring, tv, tf = 7, [], []
    for j, (z, w) in enumerate([(-.3, .075), (.12, .05), (.45, .036), (.8, .012)]):
        for q in range(ring):
            an = q / ring * math.tau
            tv.append([math.cos(an) * w * height + .03 * height * math.sin(z * 5), math.sin(an) * w * height, z * height])
            if j:
                o = (j - 1) * ring
                tf.append([o + q, o + (q + 1) % ring, o + ring + (q + 1) % ring, o + ring + q])
    base = len(v)
    return mesh(name, np.concatenate([v, tv]), f.tolist() + [[base + i for i in q] for q in tf], [leaf, bark],
                [0] * len(f) + [1] * len(tf))


def house(name, w, d, h, wall, roof, dark):
    v, f, ids = [], [], []

    def box(x0, x1, y0, y1, z0, z1, m):
        o = len(v)
        v.extend([[x, y, z] for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))])
        f.extend([[o + i for i in q] for q in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7))])
        ids.extend([m] * 5)

    box(-w / 2, w / 2, -d / 2, d / 2, -1.5, h, 0)
    top = h + d * .42
    o = len(v)
    v.extend([[s * w / 2, y, z] for s in (-1, 1) for y, z in ((-d / 2, h), (d / 2, h), (0, top))])
    f.extend([[o, o + 1, o + 2], [o + 3, o + 4, o + 5]])
    ids.extend([0, 0])
    # 기와: 지붕면을 층층이 겹친다.
    rows = 9
    for side in (-1, 1):
        for i in range(rows):
            a, b = i / rows, (i + 1.35) / rows
            ya, yb = side * (d / 2 * 1.16) * (1 - a), side * (d / 2 * 1.16) * (1 - min(b, 1))
            za, zb = h - .07 * d + (top - h + .07 * d) * a, h - .07 * d + (top - h + .07 * d) * min(b, 1)
            cols = 16
            for c in range(cols):
                x0, x1 = -w * .56 + w * 1.12 * c / cols, -w * .56 + w * 1.12 * (c + .93) / cols
                j = rng.uniform(0, .012) * w
                o = len(v)
                v.extend([[x0, ya, za + .035 * d + j], [x1, ya, za + .035 * d + j], [x1, yb, zb + .012 * d], [x0, yb, zb + .012 * d],
                          [x0, ya, za - .01 * d], [x1, ya, za - .01 * d]])
                f.extend([[o, o + 1, o + 2, o + 3], [o + 4, o + 5, o + 1, o]])
                ids.extend([1, 1])
    box(w * .2, w * .32, -d * .02, d * .16, h, top + .16 * d, 0)
    for x in (-.28, .02, .3):
        box(w * (x - .055), w * (x + .055), -d / 2 - .012 * d, -d / 2, h * .42, h * .78, 2)
    return mesh(name, v, f, [wall, roof, dark], ids)


def build():
    for o in list(bpy.data.objects):
        if o.name.startswith(('Garden_', 'Village_')):
            bpy.data.objects.remove(o, do_unlink=True)
    grass = material('Grass', (.15, .2, .045), (.38, .39, .1), .5, .95, bump=.05)
    blade = material('Blade', (.2, .27, .05), (.62, .56, .16), .8, .7, through=.4)
    green = material('Green', (.11, .2, .04), (.38, .46, .1), .7, .6, through=.42, per_object=True)
    gold = material('Gold', (.5, .36, .05), (.95, .66, .14), .7, .6, through=.45, per_object=True)
    rust = material('Rust', (.5, .19, .05), (.88, .4, .1), .7, .6, through=.42, per_object=True)
    bark = material('Bark', (.09, .05, .03), (.2, .12, .07), 3, .9)
    wall = material('Wall', (.72, .58, .42), (.9, .77, .59), 2, .9)
    roof = material('Roof', (.36, .1, .045), (.66, .24, .11), 3, .8)
    dark = material('Pane', (.09, .1, .1), (.2, .19, .16), 2, .25)

    # 땅: 가까울수록 촘촘한 부채꼴 격자
    rr = np.geomspace(2.5, 175, 240)
    aa = np.linspace(math.radians(-82), math.radians(62), 260)
    R, A = np.meshgrid(rr, aa, indexing='ij')
    X, Y = EYE[0] + R * np.sin(A), EYE[1] + R * np.cos(A)
    keep = Y > .95
    Z = ground(X, Y) + .03 * wave(X, Y, 2.1, 2)
    Z = np.where(keep, Z, -3)
    lane = np.abs(A - (math.radians(-19) + .11 * np.sin(np.log(R) * 3.1)))
    n, k = R.shape
    i = (np.arange(n - 1)[:, None] * k + np.arange(k - 1)).ravel()
    f = np.stack([i, i + 1, i + k + 1, i + k], 1)
    half = .2 + R * .009 + .05 * wave(X, Y, 3.1, 1)
    on = np.clip((half - lane * R) / (.07 + R * .004) + .5, 0, 1) * (R < 60)
    land = mesh('Out_Ground', np.stack([X, Y, Z], -1).reshape(-1, 3), f, [grass], None, True)
    at = land.color_attributes.new('Lane', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.repeat(on.ravel()[:, None], 4, 1).astype(np.float32).ravel())
    t = grass.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    turf = b.inputs['Base Color'].links[0].from_socket
    a, mx, dirt = (t.nodes.new(k) for k in ('ShaderNodeAttribute', 'ShaderNodeMix', 'ShaderNodeRGB'))
    a.attribute_name = 'Lane'
    dirt.outputs[0].default_value = (.56, .41, .24, 1)
    mx.data_type = 'RGBA'
    t.links.new(a.outputs['Fac'], mx.inputs['Factor'])
    t.links.new(turf, mx.inputs[6])
    t.links.new(dirt.outputs[0], mx.inputs[7])
    t.links.new(mx.outputs[2], b.inputs['Base Color'])
    place(land, (0, 0, 0))

    # 가까운 풀
    k = 230000
    d = 2.7 + 42 * rng.random(k) ** 1.9
    a = np.radians(rng.uniform(-66, 40, k))
    patchy = wave(EYE[0] + d * np.sin(a), EYE[1] + d * np.cos(a), .8, 5) + rng.normal(size=k) * .5 > np.interp(d, [3, 16, 44], [-1.4, -.6, 1.1])
    d, a = d[patchy], a[patchy]
    off = np.abs(a - (math.radians(-19) + .11 * np.sin(np.log(d) * 3.1))) * d > .2 + d * .008 + rng.exponential(.05, len(d))
    d, a = d[off], a[off]
    x, y = EYE[0] + d * np.sin(a), EYE[1] + d * np.cos(a)
    p = np.stack([x, y, ground(x, y)], 1)
    h = rng.uniform(.05, .15, len(p)) * (1 + d / 22) * np.interp(d, [20, 44], [1, .4])
    lean = rng.normal(size=(len(p), 2)) * h[:, None] * .4
    th = rng.uniform(0, math.tau, len(p))
    w = np.stack([np.cos(th), np.sin(th), 0 * th], 1) * (h * .1)[:, None]
    tip = p + np.stack([lean[:, 0], lean[:, 1], h], 1)
    i = np.arange(len(p))[:, None] * 3
    place(mesh('Out_Blades', np.stack([p - w, p + w, tip], 1).reshape(-1, 3), i + [0, 1, 2], [blade]), (0, 0, 0))

    kinds = [tree(f'Out_Tree{j}', 3.2, s, 7000, .085, m, bark) for j, (s, m) in
             enumerate([(1.15, green), (1.3, green), (1.0, gold), (1.25, gold), (1.05, rust)])]
    bushes = [tree(f'Out_Bush{j}', 1.3, .8, 3200, .05, m, bark) for j, m in enumerate([green, gold, green])]
    far = [tree(f'Out_Far{j}', 3.2, 1.35, 900, .24, m, bark) for j, m in enumerate([green, green, gold, rust])]

    def plant(me, deg, dist, s):
        x, y = EYE[0] + dist * math.sin(math.radians(deg)), EYE[1] + dist * math.cos(math.radians(deg))
        place(me, (x, y, float(ground(x, y)) - .05), rng.uniform(0, 6.3), (s, s, s * rng.uniform(.9, 1.15)))

    # 앞쪽 나무는 양옆에 두고 가운데로 마을을 연다.
    for j, deg, dist, s in [(3, -7.4, 13, .7), (1, -31, 13, .85), (2, -27.5, 19, .8), (0, -6, 20, 1), (3, -10.6, 27, .62),
                            (0, -24.5, 30, .75), (3, -39, 21, .75), (1, -46, 14, 1.15), (4, -52, 23, .8), (0, -58, 17, 1.2),
                            (2, 3, 24, .7), (1, 11, 16, 1.15), (3, 17, 26, .85), (0, 25, 18, 1.2)]:
        plant(kinds[j], deg, dist, s)
    for _ in range(46):
        plant(bushes[rng.integers(3)], rng.uniform(-62, 34), rng.uniform(8, 27), rng.uniform(.14, .46))
    homes = [(-17.2, 37, 24), (-14.1, 42, -18), (-19.4, 45, -30), (-16.2, 50, 10), (-22.6, 40, 32), (-12.2, 50, 28), (-24.6, 49, -12),
             (-27, 62, -10), (-32, 56, 18), (-6, 58, -16)]
    for deg, dist, turn in homes:
        x, y = EYE[0] + dist * math.sin(math.radians(deg)), EYE[1] + dist * math.cos(math.radians(deg))
        w = rng.uniform(1.9, 2.5)
        place(house('Out_House', w, w * .72, w * .52, wall, roof, dark), (x, y, float(ground(x, y)) + .1), math.radians(turn))
    for _ in range(1500):
        deg, dist = rng.uniform(-60, 25), 26 + 112 * rng.random() ** .72
        if any(abs(deg - q[0]) * dist * .01745 < 3 and -14 < dist - q[1] < 2 for q in homes):
            continue
        if dist < 85 and float(wave(deg * 1.7, dist * .3, .9, 2)) < .16:
            continue  # 군데군데 밭과 풀밭을 남긴다
        plant(far[rng.choice(4, p=[.42, .32, .18, .08])], deg, dist, rng.uniform(.42, .85) * (1 + dist / 260))

    # 하늘: 지평선 쪽이 밝은 옅은 색. 해를 가리지 않도록 그림자는 만들지 않는다.
    m = bpy.data.materials.new('Out_Sky')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new
    sep, mp, r, em = N('ShaderNodeSeparateXYZ'), N('ShaderNodeMapRange'), N('ShaderNodeValToRGB'), N('ShaderNodeEmission')
    L(N('ShaderNodeNewGeometry').outputs['Position'], sep.inputs[0])
    L(sep.outputs[2], mp.inputs[0])
    mp.inputs[1].default_value, mp.inputs[2].default_value = -19, 30
    e = r.color_ramp.elements
    e[0].color, e[1].color = (1, .89, .7, 1), (.47, .69, .82, 1)
    L(mp.outputs[0], r.inputs[0])
    # 옆으로 길게 누운 옅은 구름
    st, cl, cr, mx = N('ShaderNodeVectorMath'), N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB'), N('ShaderNodeMix')
    st.operation = 'MULTIPLY'
    st.inputs[1].default_value = (.012, 0, .045)
    L(sep.inputs[0].links[0].from_socket, st.inputs[0])
    L(st.outputs[0], cl.inputs['Vector'])
    cl.inputs['Scale'].default_value, cl.inputs['Detail'].default_value = 1, 5
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = .5, .8
    L(cl.outputs[0], cr.inputs[0])
    mx.data_type = 'RGBA'
    L(cr.outputs[0], mx.inputs['Factor'])
    L(r.outputs[0], mx.inputs[6])
    mx.inputs[7].default_value = (1, .95, .86, 1)
    L(mx.outputs[2], em.inputs[0])
    em.inputs[1].default_value = .95
    L(em.outputs[0], N('ShaderNodeOutputMaterial').inputs[0])
    s = place(mesh('Out_Sky', [[-260, 175, -60], [260, 175, -60], [260, 175, 160], [-260, 175, 160]], [[0, 1, 2, 3]], [m]), (0, 0, 0))
    s.visible_shadow = s.visible_diffuse = s.visible_glossy = False
