"""대칭 리메시 결과(NEW_Body)에: 꼬리 고리 다시 짜기, 눈 둘레 루프 + 눈알, 수염. 한쪽(+X)만 만들고 마지막에 거울."""
import bpy, bmesh, math, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]


def log(*a):
    print('[B]', *a, flush=True)


new = bpy.data.objects['NEW_Body']
rig = bpy.data.objects['RIG_Cat']
sbm = bmesh.new()
sbm.from_mesh(bpy.data.objects['REF_Sym'].data)
bmesh.ops.triangulate(sbm, faces=sbm.faces[:])
tree = BVHTree.FromBMesh(sbm)

bm = bmesh.new()
bm.from_mesh(new.data)
L_EYE = bm.verts.layers.float.new('w_eye')      # 눈 뼈에 붙는 정도 (눈꺼풀)
L_PART = bm.faces.layers.int.new('part')        # 0 몸, 1 눈알, 2 수염, 3 눈꺼풀 안쪽, 4 꼬리
L_VPART = bm.verts.layers.int.new('vpart')      # 1 눈알, 2 수염 (가중치: 눈 뼈 / 머리 뼈)

# 사각면 둘이 모서리 둘을 같이 쓰는 곳(꼭짓점 차수 2) 정리
dv = [v for v in bm.verts if len(v.link_edges) == 2]
bmesh.ops.dissolve_verts(bm, verts=dv)
log('dissolved valence-2', len(dv))


def ordered_loop(edges):
    """경계 모서리들 → 차례대로 선 꼭짓점 목록 (고리 하나여야 한다)"""
    nxt = {}
    for e in edges:
        a, b = e.verts
        nxt.setdefault(a, []).append(b)
        nxt.setdefault(b, []).append(a)
    assert all(len(v) == 2 for v in nxt.values()), 'boundary is not a simple loop'
    start = next(iter(nxt))
    loop = [start]
    prev, cur = None, start
    while True:
        a, b = nxt[cur]
        n = a if a is not prev else b
        if n is start:
            break
        loop.append(n)
        prev, cur = cur, n
    assert len(loop) == len(nxt), 'more than one loop'
    return loop


def relax(seed, hops, iters, fixed=()):
    """seed 꼭짓점에서 hops 칸 안쪽 이웃들을 이웃 평균으로 고르게 한 뒤 원래 표면에 다시 붙인다"""
    fixed = set(fixed)
    reg = set(seed)
    fr = set(seed)
    for _ in range(hops):
        fr = set(e.other_vert(v) for v in fr for e in v.link_edges) - reg
        reg |= fr
    mv = [v for v in reg if v not in fixed and not any(e.is_boundary for e in v.link_edges)]
    for _ in range(iters):
        newp = {}
        for v in mv:
            nb = [e.other_vert(v).co for e in v.link_edges]
            p = sum(nb, Vector()) / len(nb)
            p = v.co.lerp(p, 0.6)
            q = tree.find_nearest(p)[0]
            if abs(v.co.x) < 1e-6:
                q.x = 0
            newp[v] = q
        for v, q in newp.items():
            v.co = q


# ───────────────────────── 꼬리 ─────────────────────────
pts = [rig.data.bones['tail_01'].head_local.copy()] + [rig.data.bones['tail_%02d' % i].tail_local.copy() for i in range(1, 11)]
tipv = max(sbm.verts, key=lambda v: v.co.y).co.copy()
pts.append(pts[-1] + (pts[-1] - pts[-2]).normalized() * 0.05)
cum = [0.0]
for i in range(1, len(pts)):
    cum.append(cum[-1] + (pts[i] - pts[i - 1]).length)


def chain(s):
    s = max(0.0, min(cum[-1] - 1e-6, s))
    for i in range(1, len(pts)):
        if s <= cum[i]:
            f = (s - cum[i - 1]) / (cum[i] - cum[i - 1])
            return pts[i - 1].lerp(pts[i], f)
    return pts[-1].copy()


def tangent(s):
    return (chain(s + 0.012) - chain(s - 0.012)).normalized()


def s_of(p):
    best = (1e9, 0)
    for i in range(1, len(pts)):
        d = pts[i] - pts[i - 1]
        f = max(0, min(1, (p - pts[i - 1]).dot(d) / d.length_squared))
        q = pts[i - 1] + d * f
        best = min(best, ((p - q).length, cum[i - 1] + f * d.length))
    return best[1]


S_CUT = cum[1] + 0.012
pc, tc = chain(S_CUT), tangent(S_CUT)
kill = [f for f in bm.faces if f.calc_center_median().y > 0.15 and (f.calc_center_median() - pc).dot(tc) > 0]
bmesh.ops.delete(bm, geom=kill, context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bedges = [e for e in bm.edges if e.is_boundary]
res = bmesh.ops.subdivide_edges(bm, edges=bedges, cuts=1)
mids = [g for g in res['geom_inner'] if isinstance(g, bmesh.types.BMVert)]
for mv in mids:
    f = mv.link_faces[0]
    vs = list(f.verts)
    i = vs.index(mv)
    far = vs[(i + 2) % len(vs)] if mv.co.x >= 0 else vs[(i - 2) % len(vs)]
    bmesh.utils.face_split(f, mv, far)
    q = tree.find_nearest(mv.co)[0]
    if abs(mv.co.x) < 1e-6:
        q.x = 0
    mv.co = q
loop = ordered_loop([e for e in bm.edges if e.is_boundary])
N = len(loop)
E1 = Vector((1, 0, 0))


def frame(s):
    t = tangent(s)
    return t, E1, t.cross(E1).normalized()


def ang(v, s):
    c = chain(s)
    t, e1, e2 = frame(s)
    d = v - c
    return math.atan2(d.dot(e2), d.dot(e1))


s_b = sum(s_of(v.co) for v in loop) / N
a0 = [ang(v.co, s_b) for v in loop]
# 고리 도는 방향을 각도가 늘어나는 쪽으로
if sum(((a0[(i + 1) % N] - a0[i] + math.pi) % (2 * math.pi)) - math.pi for i in range(N)) < 0:
    loop.reverse()
    a0.reverse()
ktop = min(range(N), key=lambda k: abs(loop[k].co.x) + (0 if a0[k] != 0 and math.sin(a0[k]) * frame(s_b)[2].z > 0 else 1))
log('tail boundary N', N, 'center verts', [k for k in range(N) if abs(loop[k].co.x) < 1e-6], 'ktop', ktop, 's_b', round(s_b, 4))
assert N % 2 == 0 and abs(loop[ktop].co.x) < 1e-6
# 풀어 쓴 경계 각도 (ktop 기준, 늘어나는 쪽)
ua = []
for k in range(N):
    a = a0[(ktop + k) % N]
    if k:
        while a < ua[-1]:
            a += 2 * math.pi
    ua.append(a)
loop = [loop[(ktop + k) % N] for k in range(N)]
uni = [ua[0] + 2 * math.pi * k / N for k in range(N)]
s_tip = s_of(tipv)
J = round((s_tip - 0.004 - s_b) / 0.0095)
ds = (s_tip - 0.004 - s_b) / J
rad = []
cen = []
for j in range(1, J + 1):
    s = s_b + j * ds
    c = chain(s)
    t, e1, e2 = frame(s)
    w = min(1.0, j / 3)
    th = [ua[k] * (1 - w) + uni[k] * w for k in range(N)]
    for _ in range(3):
        hits = []
        for k in range(N):
            d = e1 * math.cos(th[k]) + e2 * math.sin(th[k])
            h = tree.ray_cast(c, d)
            hits.append(h[3] if h[0] is not None and h[3] < 0.03 else None)
        ok = [(k, r) for k, r in enumerate(hits) if r is not None]
        if not ok:
            break
        off = sum((e2 * math.sin(th[k]) * r for k, r in ok), Vector()) / len(ok)
        off -= t * off.dot(t)
        off.x = 0
        c = c + off * 0.8
    med = sorted(r for _, r in ok)[len(ok) // 2] if ok else rad[-1][0] * 0.7
    hits = [r if r is not None else med for r in hits]
    cen.append((c, t, e1, e2, th))
    rad.append(hits)
# 반지름: 좌우 평균 + 고리 방향으로 부드럽게
for j in range(J):
    r = rad[j]
    sym = [(r[k] + r[(-k) % N]) / 2 for k in range(N)]
    rad[j] = sym
for _ in range(2):
    rad = [[(rad[max(j - 1, 0)][k] + 2 * rad[j][k] + rad[min(j + 1, J - 1)][k]) / 4 for k in range(N)] for j in range(J)]
rings = [loop]
for j in range(J):
    c, t, e1, e2, th = cen[j]
    ring = []
    for k in range(N):
        p = c + (e1 * math.cos(th[k]) + e2 * math.sin(th[k])) * rad[j][k]
        if k == 0 or k == N // 2:
            p.x = 0
        ring.append(bm.verts.new(p))
    rings.append(ring)
for j in range(J):
    a, b = rings[j], rings[j + 1]
    for k in range(N):
        bm.faces.new((a[k], a[(k + 1) % N], b[(k + 1) % N], b[k]))[L_PART] = 4
pole = bm.verts.new(Vector((0, tipv.y, tipv.z)))
for k in range(N):
    bm.faces.new((rings[-1][k], rings[-1][(k + 1) % N], pole))[L_PART] = 4
log('tail rings', J, 'x', N, 'ds mm', round(ds * 1000, 2), 'root r mm', round(rad[0][0] * 1000, 1), 'tip r mm', round(rad[-1][0] * 1000, 1))

# ───────────────────────── 눈 (왼쪽 = +X) ─────────────────────────
eb = rig.data.bones['eye_L']
C = eb.head_local.copy()
R = 0.0115
F = Vector((0.38, -1, 0.03)).normalized()       # 눈꺼풀 구멍이 보는 쪽 (얼굴 면을 따라 바깥으로 조금)
G = Vector((0.20, -1, 0.0)).normalized()        # 눈동자가 보는 쪽
UP = Vector((0, 0, 1))
RX = UP.cross(F).normalized()
UZ = F.cross(RX).normalized()
A_W, A_H, TILT = 0.0092, 0.0063, math.radians(9)


def almond(phi, s=1.0):
    """눈꺼풀 가장자리 모양 (눈 정면 평면 좌표). phi 0 = 바깥 눈꼬리, π = 안쪽(코 쪽)"""
    c, sn = math.cos(phi), math.sin(phi)
    x = A_W * c
    z = A_H * sn * (1 - 0.30 * abs(c) ** 3)
    if sn > 0:
        z *= 0.86       # 윗눈꺼풀이 조금 더 납작
    ct, st = math.cos(TILT), math.sin(TILT)
    return Vector((x * ct - z * st, x * st + z * ct)) * s


def planar(v):
    d = v - C
    x, z = d.dot(RX), d.dot(UZ)
    ct, st = math.cos(-TILT), math.sin(-TILT)
    return x * ct - z * st, x * st + z * ct, d.dot(F)


def on_surface(p2, lift=0.0):
    o = C + RX * p2.x + UZ * p2.y + F * 0.05
    h = tree.ray_cast(o, -F)
    return h[0] + F * lift


def inside(v, s):
    x, z, d = planar(v)
    return d > 0 and (x / (A_W * s)) ** 2 + (z / (A_H * s)) ** 2 < 1


kill = [f for f in bm.faces if any(inside(v.co, 1.85) for v in f.verts)]
before = set(e for e in bm.edges if e.is_boundary)
bmesh.ops.delete(bm, geom=kill, context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
eloop = ordered_loop([e for e in bm.edges if e.is_boundary and (e.verts[0].co - C).length < 0.05])
M = len(eloop)
phis = []
for v in eloop:
    x, z, _ = planar(v.co)
    phis.append(math.atan2(z / A_H, x / A_W))
if sum(((phis[(i + 1) % M] - phis[i] + math.pi) % (2 * math.pi)) - math.pi for i in range(M)) < 0:
    eloop.reverse()
    phis.reverse()
# 경계 꼭짓점을 고른 타원 쪽으로 반쯤 당겨 고리를 둥글게 (표면 위에 그대로)
up_ = [phis[0]]
for k in range(1, M):
    a = phis[k]
    while a < up_[-1] - math.pi:
        a += 2 * math.pi
    while a > up_[-1] + math.pi:
        a -= 2 * math.pi
    up_.append(a)
off = sum(up_[k] - 2 * math.pi * k / M for k in range(M)) / M
unif = [off + 2 * math.pi * k / M for k in range(M)]
phis = [0.35 * up_[k] + 0.65 * unif[k] for k in range(M)]
for v, ph in zip(eloop, phis):
    v.co = on_surface(almond(ph, 2.05))
relax(eloop, 3, 6, fixed=eloop)
log('eye boundary M', M, 'min x mm', round(min(v.co.x for v in eloop) * 1000, 1))
R1 = R + 0.0004


def on_ball(p2, rr):
    q = RX * p2.x + UZ * p2.y
    return C + q + F * math.sqrt(max(1e-10, rr * rr - q.length_squared))


def ring_of(fn, w):
    out = []
    for ph in phis:
        v = bm.verts.new(fn(ph))
        v[L_EYE] = w
        out.append(v)
    return out


e1 = ring_of(lambda ph: on_surface(almond(ph, 1.50)), 0.12)
e2 = ring_of(lambda ph: on_surface(almond(ph, 1.20), 0.0005), 0.5)
e3 = ring_of(lambda ph: on_ball(almond(ph, 1.0), R1), 1.0)
e4 = ring_of(lambda ph: on_ball(almond(ph, 0.99), R - 0.0015), 1.0)
erings = [eloop, e1, e2, e3, e4]
for j in range(4):
    a, b = erings[j], erings[j + 1]
    for k in range(M):
        f = bm.faces.new((a[k], a[(k + 1) % M], b[(k + 1) % M], b[k]))
        if j == 3:
            f[L_PART] = 3

# 눈알이 살을 뚫고 나오지 않게: 눈 둘레 살은 눈알 겉보다 0.8mm 이상 바깥에
skip = set(e3) | set(e4)
np_ = 0
for v in bm.verts:
    if v in skip:
        continue
    d = v.co - C
    if d.length < R + 0.0008:
        v.co = C + d.normalized() * (R + 0.0008)
        np_ += 1
log('pushed out of eyeball', np_)

# 눈알: 눈동자 쪽(G)을 극으로 한 덮개. 뒤쪽은 안 보이므로 만들지 않는다
GR = UP.cross(G).normalized()
GU = G.cross(GR).normalized()
SEG = 14
POL = [math.radians(a) for a in (12, 25, 39, 54, 70)]
TH_MAX = POL[-1]
ball_uv = {}
pv = bm.verts.new(C + G * R)
pv[L_EYE] = 1
pv[L_VPART] = 1
ball_uv[pv] = (0.5, 0.5)
brs = []
for th in POL:
    ring = []
    for k in range(SEG):
        ps = 2 * math.pi * k / SEG
        v = bm.verts.new(C + (G * math.cos(th) + (GR * math.cos(ps) + GU * math.sin(ps)) * math.sin(th)) * R)
        v[L_EYE] = 1
        v[L_VPART] = 1
        ball_uv[v] = (0.5 + 0.5 * th / TH_MAX * math.cos(ps), 0.5 + 0.5 * th / TH_MAX * math.sin(ps))
        ring.append(v)
    brs.append(ring)
for k in range(SEG):
    bm.faces.new((pv, brs[0][k], brs[0][(k + 1) % SEG]))[L_PART] = 1
for j in range(len(POL) - 1):
    for k in range(SEG):
        bm.faces.new((brs[j][k], brs[j + 1][k], brs[j + 1][(k + 1) % SEG], brs[j][(k + 1) % SEG]))[L_PART] = 1

# ───────────────────────── 수염 (왼쪽) ─────────────────────────
def whisker(root_guess, direction, length, droop, sweep, r0=0.00032):
    loc = tree.find_nearest(Vector(root_guess))[0]
    d = Vector(direction).normalized()
    side = d.cross(UP).normalized()
    up2 = side.cross(d).normalized()
    base = loc - d * 0.002
    segs = 5
    prev = None
    for i in range(segs + 1):
        t = i / segs
        c = base + d * (length * t) + Vector((0, 0, -1)) * (droop * t * t) + Vector((0, 1, 0)) * (sweep * t * t)
        r = r0 * (1 - 0.85 * t)
        ring = []
        for k in range(3):
            a = 2 * math.pi * k / 3
            v = bm.verts.new(c + (side * math.cos(a) + up2 * math.sin(a)) * r)
            v[L_VPART] = 2
            ring.append(v)
        if prev:
            for k in range(3):
                bm.faces.new((prev[k], prev[(k + 1) % 3], ring[(k + 1) % 3], ring[k]))[L_PART] = 2
        prev = ring
    bm.faces.new(prev)[L_PART] = 2


WH = [
    # 뿌리 어림 (표면으로 붙음),        방향,               길이,  처짐,   뒤로 휨
    ((0.013, -0.272, 0.3035), (1.0, -0.10, 0.22), 0.050, 0.004, 0.006),
    ((0.017, -0.270, 0.3040), (1.0, 0.02, 0.30), 0.046, 0.003, 0.007),
    ((0.021, -0.267, 0.3030), (1.0, 0.14, 0.36), 0.040, 0.003, 0.007),
    ((0.013, -0.272, 0.2995), (1.0, -0.14, 0.02), 0.056, 0.006, 0.007),
    ((0.017, -0.270, 0.2995), (1.0, -0.02, 0.05), 0.054, 0.006, 0.008),
    ((0.021, -0.267, 0.2990), (1.0, 0.12, 0.08), 0.046, 0.005, 0.008),
    ((0.013, -0.271, 0.2955), (1.0, -0.12, -0.22), 0.048, 0.007, 0.006),
    ((0.017, -0.269, 0.2952), (1.0, 0.00, -0.26), 0.044, 0.007, 0.007),
    ((0.020, -0.266, 0.2950), (1.0, 0.12, -0.32), 0.036, 0.006, 0.007),
    ((0.017, -0.268, 0.3470), (0.30, -0.55, 0.80), 0.030, 0.002, 0.004),
    ((0.024, -0.266, 0.3480), (0.55, -0.45, 0.75), 0.026, 0.002, 0.004),
]
for w in WH:
    whisker(*w)

# ───────────────────────── 거울 ─────────────────────────
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x < -1e-6], context='VERTS')
for v in bm.verts:
    if abs(v.co.x) < 1e-6:
        v.co.x = 0
bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f[L_PART] in (0, 3, 4)])
# 눈알·수염은 바깥을 보게
for f in bm.faces:
    if f[L_PART] == 1 and f.normal.dot(f.calc_center_median() - C) < 0:
        f.normal_flip()
for f in bm.faces:
    f.smooth = True
bm.to_mesh(new.data)
bm.free()
# 눈알 UV 는 꼭짓점 순서가 바뀌기 전에 저장: 임시 UV 층
me = new.data
m = new.modifiers.new('mir', 'MIRROR')
m.use_axis = (True, False, False)
m.use_clip = True
m.merge_threshold = 1e-6
m.use_mirror_merge = True
for o in bpy.context.selected_objects:
    o.select_set(False)
new.select_set(True)
bpy.context.view_layer.objects.active = new
bpy.ops.object.modifier_apply(modifier='mir')
bm = bmesh.new()
bm.from_mesh(new.data)
# 수염 뿔통은 닫힌 덩어리라 방향 다시 계산
bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f[bm.faces.layers.int['part']] == 2])
P = bm.faces.layers.int['part']
cnt = {}
for f in bm.faces:
    cnt[f[P]] = cnt.get(f[P], 0) + len(f.verts) - 2
body_faces = [f for f in bm.faces if f[P] in (0, 3, 4)]
val = {}
for v in bm.verts:
    if v[bm.verts.layers.int['vpart']] == 0:
        val[len(v.link_edges)] = val.get(len(v.link_edges), 0) + 1
log('tris by part', cnt, 'total', sum(cnt.values()), 'verts', len(bm.verts))
log('body quads', sum(1 for f in body_faces if len(f.verts) == 4), 'tris', sum(1 for f in body_faces if len(f.verts) == 3), 'valence', val)
log('boundary edges', sum(1 for e in bm.edges if e.is_boundary), 'non-manifold(>2)', sum(1 for e in bm.edges if len(e.link_faces) > 2))
bm.to_mesh(new.data)
bm.free()
new.data.update()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
