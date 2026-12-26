# 창밖 풍경의 겨울 모습: 볕 드는 눈 덮인 언덕 마을. 땅의 모양과 마을의 자리는 landscape.py와 같다.
import bpy, math
import numpy as np
import landscape as ls
from landscape import EYE, ground, wave, mesh, place

rng = np.random.default_rng(12)
ls.HAZE = (.93, .88, .86)
UP = np.array([0, 0, 1.])


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def tubes(a, b, ra, rb, sides=5):
    """선분마다 관 하나. a, b 는 양 끝, ra, rb 는 굵기."""
    k = len(a)
    d = unit(b - a)
    u = unit(np.cross(d, np.where(np.abs(d[:, 2:3]) > .9, [[1., 0, 0]], [[0, 0, 1.]])))
    w = np.cross(d, u)
    q = np.arange(sides) / sides * math.tau
    ring = u[:, None] * np.cos(q)[None, :, None] + w[:, None] * np.sin(q)[None, :, None]
    v = np.concatenate([a[:, None] + ring * ra[:, None, None], b[:, None] + ring * rb[:, None, None]], 1).reshape(-1, 3)
    i = np.arange(sides)
    f = np.stack([i, (i + 1) % sides, sides + (i + 1) % sides, sides + i], 1)
    return v, (np.arange(k)[:, None, None] * sides * 2 + f[None]).reshape(-1, 4)


def bare(name, height, spread, depth, bark, snow, sides=5):
    """잎이 진 나무. 가지를 거듭 나누고, 누운 가지 위에는 눈을 얹는다."""
    a, b, ra, rb = [], [], [], []

    def grow(p, d, length, r, k):
        steps = 3 if k else 5
        for s in range(steps):
            d2 = unit(d + rng.normal(size=3) * (.10 if not k else .2) + UP * .05)
            q = p + d2 * length / steps
            r2 = r * (.88 if not k else .82)
            a.append(p), b.append(q), ra.append(r), rb.append(r2)
            p, d, r = q, d2, r2
            if k < depth and (k or s > 0):
                for _ in range(2 if k < 2 else 1):
                    side = unit(np.cross(d, rng.normal(size=3)))
                    out = unit(d * rng.uniform(.45, .85) + side * rng.uniform(.6, 1.) * spread + UP * .16)
                    grow(p, out, length * rng.uniform(.5, .74), r * rng.uniform(.5, .68), k + 1)
    grow(np.array([0, 0, -.2]), np.array([.03, .02, 1.]), height * .55, height * .036, 0)
    a, b, ra, rb = map(np.array, (a, b, ra, rb))
    ra, rb = np.maximum(ra, height * .0024), np.maximum(rb, height * .0020)
    v, f = tubes(a, b, ra, rb, sides)
    # 눈: 옆으로 누운 가지일수록 두껍게
    flat = 1 - np.abs(unit(b - a)[:, 2])
    on = flat > .28
    lift = UP * (ra[on] * .75 + height * .0012)[:, None]
    sv, sf = tubes(a[on] + lift, b[on] + lift, ra[on] * .82 + height * .0022, rb[on] * .82 + height * .0020, 5)
    return mesh(name, np.concatenate([v, sv]), np.concatenate([f, sf + len(v)]), [bark, snow], [0] * len(f) + [1] * len(sf), True)


def fir(name, height, needles, size, green, bark, snow):
    """눈 얹힌 전나무. 층층이 처진 가지마다 바늘잎 묶음과 눈 덩이."""
    c, n, sc, sn, a, b = [], [], [], [], [], []
    tiers = 15
    for t in range(tiers):
        h = .12 + .86 * t / tiers
        r = height * .30 * (1 - h) ** .82 + .03
        for k in range(max(5, int(13 * (1 - h) + 4))):
            an = k * 2.4 + t * 1.3 + rng.normal() * .2
            o = np.array([math.cos(an), math.sin(an), 0])
            reach = r * rng.uniform(.8, 1.12)
            p0, p1 = np.array([0, 0, h * height]), np.array([0, 0, h * height - reach * .36]) + o * reach
            a.append(p0), b.append(p1)
            m = max(3, int(needles * (reach / height) * .30))
            s = rng.uniform(.12, 1.03, m)[:, None]
            w = np.cross(UP, o) * rng.normal(size=(m, 1)) * reach * .19 * (1.15 - s * .7)
            q = p0 + (p1 - p0) * s + w
            c.append(q - UP * height * .010), n.append(np.tile(o * .5 + UP * .5, (m, 1)))
            j = rng.random(m) < .72
            sc.append(q[j] + UP * height * .006), sn.append(np.tile(UP + o * .25, (j.sum(), 1)))
    ls.rng = rng
    v, f = ls.leaves(np.concatenate(c), np.concatenate(n), size)
    sv, sf = ls.leaves(np.concatenate(sc), np.concatenate(sn) * 2.4, size * 1.25)
    a, b = np.array(a + [[0, 0, -.2]]), np.array(b + [[0, 0, height]])
    r = np.full(len(a), height * .005)
    r[-1] = height * .03
    tv, tf = tubes(a, b, r, r * .3)
    return mesh(name, np.concatenate([v, sv, tv]), np.concatenate([f, sf + len(v), tf + len(v) + len(sv)]), [green, snow, bark],
                [0] * len(f) + [1] * len(sf) + [2] * len(tf))


def mound(name, snow, bark):
    """눈에 덮인 덤불: 둥근 눈 더미 위로 잔가지가 삐죽 나온다."""
    n, k = 9, 20
    v = []
    for i in range(n):
        t = i / (n - 1) * math.pi / 2
        for j in range(k):
            q = j / k * math.tau
            r = math.cos(t) * (1 + .16 * math.sin(q * 3 + 1) + .09 * math.sin(q * 5 + t * 4))
            v.append([r * math.cos(q), r * math.sin(q), math.sin(t) * (.62 + .08 * math.sin(q * 2)) - .05])
    f = [[i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j] for i in range(n - 1) for j in range(k)]
    m = 26
    an, r = rng.uniform(0, math.tau, m), rng.uniform(.1, .85, m)
    a = np.stack([np.cos(an) * r, np.sin(an) * r, np.full(m, .2)], 1)
    b = a + np.stack([np.cos(an) * .3, np.sin(an) * .3, rng.uniform(.5, .9, m) * (1.1 - r * .5)], 1)
    tv, tf = tubes(a, b, np.full(m, .012), np.full(m, .005), 4)
    return mesh(name, np.concatenate([v, tv]), np.concatenate([f, tf + len(v)]), [snow, bark], [0] * len(f) + [1] * len(tf), True)


def cover(w, d, h, snow):
    """지붕에 도톰하게 쌓인 눈. 처마 끝은 고르지 않아 기와가 조금 보인다."""
    top, n, m = h + d * .42, 26, 9
    v, f = [], []
    for side in (-1, 1):
        o = len(v)
        for layer in (0, 1):
            for j in range(m):
                for i in range(n):
                    t, x = j / (m - 1), -w * .565 + w * 1.13 * i / (n - 1)
                    end = .06 + .05 * math.sin(i * 1.1 + side) + .03 * math.sin(i * 2.7)
                    a = end + (1 - end) * t
                    edge = min(1, j / 1.6, i / 1.2, (n - 1 - i) / 1.2)
                    thick = .035 * d + (.105 * d * math.sqrt(max(0, edge)) if layer else 0)
                    v.append([x, side * (d / 2 * 1.16) * (1 - a), h - .07 * d + (top - h + .07 * d) * a + thick])
        for j in range(m - 1):
            for i in range(n - 1):
                q = o + m * n + j * n + i
                f.append([q, q + 1, q + n + 1, q + n])
        for i in range(n - 1):
            f.append([o + i, o + i + 1, o + m * n + i + 1, o + m * n + i])
        for j in range(m - 1):
            for i in (0, n - 1):
                f.append([o + j * n + i, o + (j + 1) * n + i, o + m * n + (j + 1) * n + i, o + m * n + j * n + i])
    return mesh('Out_Cover', v, f, [snow], None, True)


def build():
    for o in list(bpy.data.objects):
        if o.name.startswith(('Garden_', 'Village_')):
            bpy.data.objects.remove(o, do_unlink=True)
    M = ls.material
    field = M('Field', (.30, .36, .47), (.41, .45, .53), .35, .75, bump=.05)
    snow = M('Snow', (.40, .45, .56), (.50, .53, .59), 2, .7, through=.12)
    stalk = M('Stalk', (.22, .15, .08), (.40, .30, .17), .8, .8, through=.3)
    pine = M('Pine', (.035, .075, .05), (.10, .16, .085), .7, .75, through=.15, per_object=True)
    bark = M('Bark', (.075, .050, .038), (.19, .13, .09), 3, .9, per_object=True)
    wall = M('Wall', (.66, .50, .36), (.86, .70, .52), 2, .9)
    roof = M('Roof', (.30, .085, .04), (.56, .20, .10), 3, .8)
    lamp = M('Pane', (1, .62, .22), (1, .74, .36), 2, .4)
    b = next(n for n in lamp.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (1, .58, .20, 1), 1.5

    # 땅: 바람에 쓸린 눈 물결과, 사람이 다녀 다져진 오솔길
    rr, aa = np.geomspace(2.5, 175, 300), np.linspace(math.radians(-82), math.radians(62), 420)
    R, A = np.meshgrid(rr, aa, indexing='ij')
    X, Y = EYE[0] + R * np.sin(A), EYE[1] + R * np.cos(A)
    path = math.radians(-19) + .11 * np.sin(np.log(R) * 3.1)
    half = .2 + R * .009 + .04 * wave(X, Y, 3.1, 1)
    away = np.abs(A - path) * R
    on = np.clip((half - away) / (.10 + R * .005) + .5, 0, 1) * (R < 60)
    drift = .055 * wave(X, Y, .9, 3) + .022 * wave(X + .6 * np.sin(Y), Y, 3.4, 1)
    bank = .03 * np.exp(-((away - half - .12) / .13) ** 2) * (R < 60)
    Z = ground(X, Y) + drift * np.interp(R, [2.5, 60, 100], [1, 1, .3]) + bank - on * (.045 + .012 * wave(X, Y, 6, 2))
    n, k = R.shape
    i = (np.arange(n - 1)[:, None] * k + np.arange(k - 1)).ravel()
    land = mesh('Out_Ground', np.stack([X, Y, Z], -1).reshape(-1, 3), np.stack([i, i + 1, i + k + 1, i + k], 1), [field], None, True)
    at = land.color_attributes.new('Lane', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.repeat(on.ravel()[:, None], 4, 1).astype(np.float32).ravel())
    t = field.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    white = b.inputs['Base Color'].links[0].from_socket
    a, mx, dirt = (t.nodes.new(k) for k in ('ShaderNodeAttribute', 'ShaderNodeMix', 'ShaderNodeRGB'))
    a.attribute_name = 'Lane'
    dirt.outputs[0].default_value = (.30, .27, .26, 1)
    mx.data_type = 'RGBA'
    t.links.new(a.outputs['Fac'], mx.inputs['Factor'])
    t.links.new(white, mx.inputs[6])
    t.links.new(dirt.outputs[0], mx.inputs[7])
    t.links.new(mx.outputs[2], b.inputs['Base Color'])
    place(land, (0, 0, 0))

    # 눈 위로 군데군데 나온 마른 풀
    k = 26000
    d, a = 3 + 30 * rng.random(k) ** 1.6, np.radians(rng.uniform(-66, 40, k))
    ok = wave(EYE[0] + d * np.sin(a), EYE[1] + d * np.cos(a), 1.1, 5) + rng.normal(size=k) * .18 > .62
    ok &= np.abs(a - (math.radians(-19) + .11 * np.sin(np.log(d) * 3.1))) * d > .45 + d * .012
    d, a = d[ok], a[ok]
    x, y = EYE[0] + d * np.sin(a), EYE[1] + d * np.cos(a)
    p = np.stack([x, y, ground(x, y)], 1)
    h = rng.uniform(.10, .26, len(p)) * (1 + d / 30)
    th = rng.uniform(0, math.tau, len(p))
    w = np.stack([np.cos(th), np.sin(th), 0 * th], 1) * (h * .03)[:, None]
    tip = p + np.stack([rng.normal(size=len(p)) * h * .4, rng.normal(size=len(p)) * h * .4, h], 1)
    place(mesh('Out_Stalks', np.stack([p - w, p + w, tip], 1).reshape(-1, 3), np.arange(len(p))[:, None] * 3 + [0, 1, 2], [stalk]), (0, 0, 0))

    trees = [bare(f'Out_Bare{j}', h, s, 4, bark, snow) for j, (h, s) in enumerate([(3.6, 1.), (3.3, 1.15), (3.8, .85)])]
    firs = [fir(f'Out_Fir{j}', h, 260, .085, pine, bark, snow) for j, h in enumerate([3.6, 3.1])]
    mounds = [mound(f'Out_Mound{j}', snow, bark) for j in range(3)]
    farb = [bare(f'Out_FarBare{j}', 3.4, 1.1, 3, bark, snow, 3) for j in range(3)]
    farf = [fir(f'Out_FarFir{j}', 3.4, 60, .17, pine, bark, snow) for j in range(2)]

    def plant(me, deg, dist, s, sink=.05):
        x, y = EYE[0] + dist * math.sin(math.radians(deg)), EYE[1] + dist * math.cos(math.radians(deg))
        place(me, (x, y, float(ground(x, y)) - sink), rng.uniform(0, 6.3), (s, s, s * rng.uniform(.92, 1.12)))

    # 가까운 나무의 자리는 가을 풍경과 같다
    for me, deg, dist, s in [(trees[0], -7.4, 13, .62), (firs[0], -31, 13, .74), (trees[1], -27.5, 19, .85), (firs[1], -6, 20, 1.),
                             (trees[2], -10.6, 27, .8), (firs[0], -24.5, 30, .8), (trees[0], -39, 21, .8), (trees[2], -46, 14, 1.05),
                             (firs[1], -52, 23, .9), (firs[0], -58, 17, 1.1), (trees[1], 3, 24, .8), (firs[0], 11, 16, .95),
                             (trees[2], 17, 26, .9), (trees[1], 25, 18, 1.1)]:
        plant(me, deg, dist, s)
    for _ in range(40):
        plant(mounds[rng.integers(3)], rng.uniform(-62, 34), rng.uniform(8, 27), rng.uniform(.14, .42), .02)
    homes = [(-17.2, 37, 24), (-14.1, 42, -18), (-19.4, 45, -30), (-16.2, 50, 10), (-22.6, 40, 32), (-12.2, 50, 28), (-24.6, 49, -12),
             (-27, 62, -10), (-32, 56, 18), (-6, 58, -16)]
    for deg, dist, turn in homes:
        x, y = EYE[0] + dist * math.sin(math.radians(deg)), EYE[1] + dist * math.cos(math.radians(deg))
        w = rng.uniform(1.9, 2.5)
        at = (x, y, float(ground(x, y)) + .1)
        place(ls.house('Out_House', w, w * .72, w * .52, wall, roof, lamp), at, math.radians(turn))
        place(cover(w, w * .72, w * .52, snow), at, math.radians(turn))
    for _ in range(1500):
        deg, dist = rng.uniform(-60, 25), 26 + 112 * rng.random() ** .72
        if any(abs(deg - q[0]) * dist * .01745 < 3 and -14 < dist - q[1] < 2 for q in homes):
            continue
        if dist < 85 and float(wave(deg * 1.7, dist * .3, .9, 2)) < .22:
            continue
        me = farf[rng.integers(2)] if rng.random() < .46 else farb[rng.integers(3)]
        plant(me, deg, dist, rng.uniform(.42, .85) * (1 + dist / 260))
    sky()


def sky():
    """겨울 하늘: 지평선은 옅은 살구빛, 위는 맑고 옅은 파랑, 얇은 구름."""
    m = bpy.data.materials.new('Out_Sky')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new
    pos = N('ShaderNodeNewGeometry').outputs['Position']
    sep, mp, r, em = N('ShaderNodeSeparateXYZ'), N('ShaderNodeMapRange'), N('ShaderNodeValToRGB'), N('ShaderNodeEmission')
    L(pos, sep.inputs[0]), L(sep.outputs[2], mp.inputs[0])
    mp.inputs[1].default_value, mp.inputs[2].default_value = -19, 62
    e = r.color_ramp.elements
    e[0].color, e[1].color = (.98, .84, .74, 1), (.40, .60, .80, 1)
    q = e.new(.30)
    q.color = (.80, .84, .90, 1)
    L(mp.outputs[0], r.inputs[0])
    st, cl, cr, mx = N('ShaderNodeVectorMath'), N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB'), N('ShaderNodeMix')
    st.operation = 'MULTIPLY'
    st.inputs[1].default_value = (.010, 0, .036)
    L(pos, st.inputs[0]), L(st.outputs[0], cl.inputs['Vector'])
    cl.inputs['Scale'].default_value, cl.inputs['Detail'].default_value = 1, 6
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = .46, .78
    L(cl.outputs[0], cr.inputs[0])
    mx.data_type = 'RGBA'
    L(cr.outputs[0], mx.inputs['Factor']), L(r.outputs[0], mx.inputs[6])
    mx.inputs[7].default_value = (.98, .93, .90, 1)
    L(mx.outputs[2], em.inputs[0])
    em.inputs[1].default_value = .95
    L(em.outputs[0], N('ShaderNodeOutputMaterial').inputs[0])
    s = place(mesh('Out_Sky', [[-260, 175, -60], [260, 175, -60], [260, 175, 160], [-260, 175, 160]], [[0, 1, 2, 3]], [m]), (0, 0, 0))
    s.visible_shadow = s.visible_diffuse = s.visible_glossy = False
