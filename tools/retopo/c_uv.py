"""NEW_Body: 심 → 펼치기 → 배치, 눈·수염 UV, 옛 텍스처를 새 UV 로 옮겨 굽기 + 눈 그리기."""
import bpy, bmesh, math, sys, heapq
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, PNG = argv[0], argv[1]
TEX = 2048


def log(*a):
    print('[C]', *a, flush=True)


new = bpy.data.objects['NEW_Body']
me = new.data
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()
P = bm.faces.layers.int['part']
VP = bm.verts.layers.int['vpart']
REG = bm.faces.layers.int.new('region')   # 0 몸통, 1 머리, 2 꼬리, 3~6 다리(왼앞, 오른앞, 왼뒤, 오른뒤), 7 눈알, 8 수염

NP, NN = Vector((0, -0.200, 0.290)), Vector((0, -0.75, 0.66)).normalized()
ZCUT = 0.132
for f in bm.faces:
    c = f.calc_center_median()
    if f[P] == 1:
        f[REG] = 7
    elif f[P] == 2:
        f[REG] = 8
    elif f[P] == 4:
        f[REG] = 2
    elif f[P] == 3 or (c - NP).dot(NN) > 0:
        f[REG] = 1
    elif c.z < ZCUT:
        f[REG] = (3 if c.y < 0 else 5) + (0 if c.x > 0 else 1)
    else:
        f[REG] = 0
for sx, base in ((1, 5), (-1, 6)):
    kb = bpy.data.objects['RIG_Cat'].data.bones['shin_L']
    k0 = Vector((kb.head_local.x * sx, kb.head_local.y, kb.head_local.z))
    k1 = Vector((kb.tail_local.x * sx, kb.tail_local.y, kb.tail_local.z))
    dsh = (k1 - k0).normalized()
    pk = k0 + (k1 - k0) * 0.22
    ok = lambda f: f[P] == 0 and f.calc_center_median().y > 0 and f.calc_center_median().x * sx > 0 and f.calc_center_median().z < 0.146 and ((f.calc_center_median() - pk).dot(dsh) > 0 or f.calc_center_median().z < 0.07)
    cand = [f for f in bm.faces if ok(f)]
    seedf = min(cand, key=lambda f: f.calc_center_median().z)
    seen = {seedf}
    st = [seedf]
    while st:
        f = st.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g not in seen and ok(g):
                    seen.add(g)
                    st.append(g)
    for f in bm.faces:
        if f[REG] in (5, 6) and f.calc_center_median().x * sx > 0:
            f[REG] = 0
    for f in seen:
        f[REG] = base
for e in bm.edges:
    e.seam = False
    if len(e.link_faces) == 2 and e.link_faces[0][REG] != e.link_faces[1][REG]:
        e.seam = True


def center_chains(reg):
    """가운데 선(x=0) 모서리 중 이 영역 안에 있는 것들을 이어진 사슬로 나눈다"""
    es = [e for e in bm.edges if abs(e.verts[0].co.x) < 1e-6 and abs(e.verts[1].co.x) < 1e-6
          and all(f[REG] == reg for f in e.link_faces)]
    left = set(es)
    chains = []
    while left:
        st = [left.pop()]
        ch = []
        while st:
            e = st.pop()
            ch.append(e)
            for v in e.verts:
                for e2 in v.link_edges:
                    if e2 in left:
                        left.discard(e2)
                        st.append(e2)
        chains.append(ch)
    return chains


def mean_z(ch):
    return sum((e.verts[0].co.z + e.verts[1].co.z) / 2 for e in ch) / len(ch)


# 몸통: 가운데 선이 등 쪽·배 쪽 두 사슬 → 배 쪽을 심으로
ch = sorted(center_chains(0), key=len, reverse=True)[:2]
belly = min(ch, key=mean_z)
for e in belly:
    e.seam = True
# 꼬리: 아래쪽 가운데 선
rigo = bpy.data.objects['RIG_Cat']
tp = [rigo.data.bones['tail_01'].head_local.copy()] + [rigo.data.bones['tail_%02d' % i].tail_local.copy() for i in range(1, 11)]
tp.append(tp[-1] + (tp[-1] - tp[-2]) * 3)


def tail_line_z(y):
    for i in range(1, len(tp)):
        if y <= tp[i].y:
            f = (y - tp[i - 1].y) / (tp[i].y - tp[i - 1].y)
            return tp[i - 1].z + (tp[i].z - tp[i - 1].z) * f
    return tp[-1].z


nt_ = 0
for c in center_chains(2):
    for e in c:
        m = (e.verts[0].co + e.verts[1].co) / 2
        if m.z < tail_line_z(m.y):
            e.seam = True
            nt_ += 1
log('tail seam edges', nt_)
# 머리: 가운데 선 중 턱 아래(목 심 ~ 아랫입술 아래)
hc = [e for c in center_chains(1) for e in c]
nchin = 0
for e in hc:
    m = (e.verts[0].co + e.verts[1].co) / 2
    nz = sum((f.normal.z for f in e.link_faces)) / 2
    if m.z < 0.289 and nz < 0.3 and m.y > -0.272:
        e.seam = True
        nchin += 1
log('belly seam edges', len(belly), 'chin', nchin)


# 다리: 고리 심의 가장 안쪽 꼭짓점에서 발바닥 가운데까지, 안쪽 면을 따라 내려가는 길
def leg_seam(reg):
    fs = [f for f in bm.faces if f[REG] == reg]
    vs = set(v for f in fs for v in f.verts)
    es = set(e for f in fs for e in f.edges if all(ff[REG] == reg for ff in e.link_faces))
    ring = [v for v in vs if any(e.seam for e in v.link_edges)]
    sgn = 1 if reg in (3, 5) else -1
    xin = min(sgn * v.co.x for v in vs)
    xw = max(sgn * v.co.x for v in vs) - xin
    start = min(ring, key=lambda v: sgn * v.co.x)
    zmin = min(v.co.z for v in vs)
    low = [v for v in vs if v.co.z < zmin + 0.004]
    cen = sum((v.co for v in low), Vector()) / len(low)
    goal = min(low, key=lambda v: (v.co - cen).length)
    dist = {}
    prev = {}
    pq = []
    for rv in ring:
        d0 = 0.3 * (sgn * rv.co.x - xin) / xw
        dist[rv] = d0
        heapq.heappush(pq, (d0, rv.index, rv))
    while pq:
        d, _, v = heapq.heappop(pq)
        if v is goal:
            break
        if d > dist.get(v, 1e9):
            continue
        for e in v.link_edges:
            if e not in es:
                continue
            o = e.other_vert(v)
            if o not in vs:
                continue
            mx = sgn * (v.co.x + o.co.x) / 2
            w = e.calc_length() * (1 + 10 * (mx - xin) / xw)
            if d + w < dist.get(o, 1e9):
                dist[o] = d + w
                prev[o] = (v, e)
                heapq.heappush(pq, (d + w, o.index, o))
    log('leg', reg, 'faces', len(fs), 'ring', len(ring), 'reached', len(dist), 'of', len(vs), 'goal reached', goal in prev, 'start', tuple(round(c, 3) for c in start.co), 'goal', tuple(round(c, 3) for c in goal.co))
    n = 0
    v = goal
    while v in prev:
        v, e = prev[v]
        e.seam = True
        n += 1
    return n


log('leg seam edges', [leg_seam(r) for r in (3, 4, 5, 6)])
# 귀: 귀 뒤쪽 뿌리를 반 바퀴 끊어 귀가 덜 늘어나게 — (지금은 머리와 한 장으로 둔다)

uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    f.select = f[REG] <= 6
bm.to_mesh(me)
bm.free()

for o in bpy.context.selected_objects:
    o.select_set(False)
new.select_set(True)
bpy.context.view_layer.objects.active = new
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_mode(type='FACE')
try:
    r = bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', margin=0.002, iterations=30)
except Exception as ex:
    log('MINIMUM_STRETCH unavailable', ex)
    r = bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.002)
log('unwrap', r)
bpy.ops.object.mode_set(mode='OBJECT')

# ── 섬 크기: 실제 넓이에 맞추고(텍셀 밀도 고르게), 머리 ×1.35, 눈알 ×4. 눈알·수염 UV 는 직접 놓는다
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()
P = bm.faces.layers.int['part']
REG = bm.faces.layers.int['region']
uv = bm.loops.layers.uv.verify()


def uv_area(f):
    ps = [l[uv].uv for l in f.loops]
    return abs(sum(ps[i].x * ps[(i + 1) % len(ps)].y - ps[(i + 1) % len(ps)].x * ps[i].y for i in range(len(ps)))) / 2


SCALE = {0: 1.0, 1: 1.35, 2: 1.0, 3: 1.0, 4: 1.0, 5: 1.0, 6: 1.0}
dens = {}
for r in range(7):
    fs = [f for f in bm.faces if f[REG] == r]
    a3 = sum(f.calc_area() for f in fs)
    a2 = sum(uv_area(f) for f in fs)
    k = math.sqrt(a3 / a2) * SCALE[r]
    for f in fs:
        for l in f.loops:
            l[uv].uv *= k
    dens[r] = (len(fs), round(a3 * 1e4, 1))
log('regions (faces, cm2)', dens)

# 눈알: 원판. 왼쪽·오른쪽 따로 (반짝임 방향이 다르므로). 반지름 = 실제 크기의 4배
rig = bpy.data.objects['RIG_Cat']
EYE_UV_R = 0.0115 * math.radians(70) * 4.0 / 2 * 1.0
G = Vector((0.20, -1, 0.0)).normalized()
UPV = Vector((0, 0, 1))
for side, sx in (('L', 1), ('R', -1)):
    C = rig.data.bones['eye_' + side].head_local
    g = Vector((G.x * sx, G.y, G.z))
    gr = UPV.cross(Vector((G.x, G.y, G.z))).normalized()
    gr = Vector((gr.x * sx, gr.y, gr.z))          # 거울: 바깥쪽이 +u
    gu = Vector((0, 0, 1))
    gu = (gu - g * gu.dot(g)).normalized()
    for f in bm.faces:
        if f[REG] != 7 or f.calc_center_median().x * sx < 0:
            continue
        for l in f.loops:
            d = (l.vert.co - C).normalized()
            th = math.acos(max(-1, min(1, d.dot(g))))
            ps = math.atan2(d.dot(gu), d.dot(gr))
            rr = EYE_UV_R * th / math.radians(70)
            l[uv].uv = Vector((10 + sx * 2 + rr * math.cos(ps), 10 + rr * math.sin(ps)))
# 수염: 전부 작은 흰 네모 한 칸 (겹쳐 둠)
WH = EYE_UV_R * 0.5
for f in bm.faces:
    if f[REG] == 8:
        for i, l in enumerate(f.loops):
            l[uv].uv = Vector((20 + (0.25 + 0.5 * (i % 2)) * WH, 20 + (0.25 + 0.5 * ((i // 2) % 2)) * WH))
# 수염 섬이 네모 한 칸을 차지하도록 귀퉁이를 잡아 주는 면이 필요 → 첫 수염 면 넷을 네모 귀퉁이로
wf = [f for f in bm.faces if f[REG] == 8 and len(f.verts) == 4][:1]
for f in wf:
    for l, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = Vector((20 + c[0] * WH, 20 + c[1] * WH))
for f in bm.faces:
    f.select = True
bm.to_mesh(me)
bm.free()

bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
try:
    r = bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='ANY', scale=True, merge_overlap=True,
                                margin_method='FRACTION', margin=0.006, shape_method='CONCAVE')
except Exception as ex:
    log('pack fallback', ex)
    r = bpy.ops.uv.pack_islands(rotate=True, margin=0.006)
log('pack', r)
bpy.ops.object.mode_set(mode='OBJECT')

# ── 굽기: 새 텍셀 → 새 표면 위 위치 → 옛 표면의 가장 가까운 점 → 옛 텍스처 색
old = bpy.data.objects['REF_Main']
oimg = old.data.materials[0].node_tree.nodes
oimg = next(n.image for n in oimg if n.type == 'TEX_IMAGE')
ow, oh = oimg.size
opx = np.array(oimg.pixels[:], dtype=np.float32).reshape(oh, ow, 4)
obm = bmesh.new()
obm.from_mesh(old.data)
bmesh.ops.triangulate(obm, faces=obm.faces[:])
obm.faces.ensure_lookup_table()
otree = BVHTree.FromBMesh(obm)
ouv = obm.loops.layers.uv.active
OV = np.array([[l.vert.co[:] for l in f.loops] for f in obm.faces], dtype=np.float64)       # (F,3,3)
OUV = np.array([[l[ouv].uv[:] for l in f.loops] for f in obm.faces], dtype=np.float64)      # (F,3,2)

me.calc_loop_triangles()
uvl = me.uv_layers.active.data
regA = me.attributes['region'].data
pos = np.zeros((TEX, TEX, 3), dtype=np.float64)
reg = np.full((TEX, TEX), -1, dtype=np.int8)
for lt in me.loop_triangles:
    r = regA[lt.polygon_index].value
    a, b, c = (np.array(uvl[i].uv[:]) * TEX for i in lt.loops)
    pa, pb, pc = (np.array(me.vertices[v].co[:]) for v in lt.vertices)
    x0, x1 = int(max(0, math.floor(min(a[0], b[0], c[0])))), int(min(TEX - 1, math.ceil(max(a[0], b[0], c[0]))))
    y0, y1 = int(max(0, math.floor(min(a[1], b[1], c[1])))), int(min(TEX - 1, math.ceil(max(a[1], b[1], c[1]))))
    if x1 < x0 or y1 < y0:
        continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-12:
        continue
    w0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
    w1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
    w2 = 1 - w0 - w1
    eps = -0.02
    m = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
    if not m.any():
        continue
    yy, xx = np.nonzero(m)
    pos[y0 + yy, x0 + xx] = w0[m][:, None] * pa + w1[m][:, None] * pb + w2[m][:, None] * pc
    reg[y0 + yy, x0 + xx] = r
out = np.zeros((TEX, TEX, 4), dtype=np.float32)
out[..., 3] = 1
ys, xs = np.nonzero((reg >= 0) & (reg <= 6))
log('body texels', len(ys), 'coverage %', round(100 * (reg >= 0).mean(), 1))
fi = np.zeros(len(ys), dtype=np.int64)
loc = np.zeros((len(ys), 3))
P3 = pos[ys, xs].copy()
# 눈 둘레: 옛 텍스처엔 이 자리에 눈이 그려져 있다 → 바깥쪽 털을 안으로 접어 와 칠하고, 눈꺼풀 테로 갈수록 어둡게
A_W, A_H, TILT = 0.0092, 0.0063, math.radians(9)
shade = np.ones(len(ys))
for sx in (1, -1):
    eb_ = rig.data.bones['eye_L'].head_local
    Ce = np.array((eb_.x * sx, eb_.y, eb_.z))
    Fe = Vector((0.38, -1, 0.03)).normalized()
    RXe = Vector((0, 0, 1)).cross(Fe).normalized()
    UZe = Fe.cross(RXe).normalized()
    Fe, RXe, UZe = (np.array((v.x * sx, v.y, v.z)) for v in (Fe, RXe, UZe))
    d = P3 - Ce
    x, z, dep = d @ RXe, d @ UZe, d @ Fe
    ct, st = math.cos(-TILT), math.sin(-TILT)
    xr, zr = x * ct - z * st, x * st + z * ct
    s = np.hypot(xr / A_W, zr / A_H)
    msk = (s < 1.6) & (dep > 0) & (np.linalg.norm(d, axis=1) < 0.03)
    s2 = 1.6 + (1.6 - s[msk]) * 0.7
    k = s2 / np.maximum(s[msk], 1e-3)
    P3[msk] = Ce + RXe * (x[msk] * k)[:, None] + UZe * (z[msk] * k)[:, None] + Fe * dep[msk][:, None]
    t = np.clip((s[msk] - 1.0) / 0.2, 0, 1)
    shade[msk] = 0.34 + 0.66 * (t * t * (3 - 2 * t))
    log('eye-zone texels', int(msk.sum()))
fn = otree.find_nearest
for i in range(len(ys)):
    h = fn(P3[i])
    loc[i] = h[0]
    fi[i] = h[2]
A, Bv, Cv = OV[fi, 0], OV[fi, 1], OV[fi, 2]
v0, v1, v2 = Bv - A, Cv - A, loc - A
d00 = (v0 * v0).sum(1); d01 = (v0 * v1).sum(1); d11 = (v1 * v1).sum(1); d20 = (v2 * v0).sum(1); d21 = (v2 * v1).sum(1)
dn = d00 * d11 - d01 * d01
dn[dn == 0] = 1e-20
bv = (d11 * d20 - d01 * d21) / dn
bw = (d00 * d21 - d01 * d20) / dn
bu = 1 - bv - bw
tuv = bu[:, None] * OUV[fi, 0] + bv[:, None] * OUV[fi, 1] + bw[:, None] * OUV[fi, 2]
fx = np.clip(tuv[:, 0] * ow - 0.5, 0, ow - 1.001)
fy = np.clip(tuv[:, 1] * oh - 0.5, 0, oh - 1.001)
ix, iy = fx.astype(int), fy.astype(int)
tx, ty = (fx - ix)[:, None], (fy - iy)[:, None]
col = (opx[iy, ix] * (1 - tx) * (1 - ty) + opx[iy, ix + 1] * tx * (1 - ty) + opx[iy + 1, ix] * (1 - tx) * ty + opx[iy + 1, ix + 1] * tx * ty)
out[ys, xs, :3] = col[:, :3] * shade[:, None]
np.save(PNG + '.reg.npy', reg)

# 눈꺼풀 안쪽 면(눈알에 닿는 테)은 어두운 갈색으로
filled = (reg >= 0) & (reg <= 6)


def dilate(img, mask, n):
    for _ in range(n):
        acc = np.zeros_like(img[..., :3])
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sm = np.roll(mask, (dy, dx), (0, 1))
            acc += np.roll(img[..., :3], (dy, dx), (0, 1)) * sm[..., None]
            cnt += sm
        newm = (~mask) & (cnt > 0)
        img[newm, :3] = acc[newm] / cnt[newm][:, None]
        mask = mask | newm
    return mask


dilate(out, filled.copy(), 16)

# ── 눈 그리기 (눈알 원판: 가운데 = 눈동자 방향, 반지름 = 70°)
def srgb(c):
    return np.array([((x / 255) ** 2.2) for x in c], dtype=np.float32)


rng = np.random.default_rng(7)
for side, sx in (('L', 1), ('R', -1)):
    m = (reg == 7)
    C = rig.data.bones['eye_' + side].head_local
    sel = m & ((pos[..., 0] * sx) > 0)
    yy, xx = np.nonzero(sel)
    cx, cy = xx.mean(), yy.mean()
    rad = max(xx.max() - xx.min(), yy.max() - yy.min()) / 2 + 0.5
    # 원판이 돌아가 놓였을 수 있으므로 텍셀의 실제 위치로 각도를 구한다
    Y0, Y1, X0, X1 = max(0, int(cy - rad - 14)), min(TEX, int(cy + rad + 14)), max(0, int(cx - rad - 14)), min(TEX, int(cx + rad + 14))
    gy, gx = np.mgrid[Y0:Y1, X0:X1]
    du, dv = (gx + 0.5 - cx) / rad, (gy + 0.5 - cy) / rad
    # UV 축 → 눈 좌표 (바깥, 위) 로 가는 회전: 텍셀 표본으로 최소제곱
    g = Vector((G.x * sx, G.y, G.z))
    gr = UPV.cross(Vector((G.x, G.y, G.z))).normalized()
    gr = np.array((gr.x * sx, gr.y, gr.z))
    gu = Vector((0, 0, 1))
    gu = np.array((gu - g * gu.dot(g)).normalized())
    d3 = pos[yy, xx] - np.array(C)
    d3 /= np.linalg.norm(d3, axis=1)[:, None]
    th = np.arccos(np.clip(d3 @ np.array(g), -1, 1)) / math.radians(70)
    ex, ey = th * np.cos(np.arctan2(d3 @ gu, d3 @ gr)), th * np.sin(np.arctan2(d3 @ gu, d3 @ gr))
    Aq = np.stack([(xx + 0.5 - cx) / rad, (yy + 0.5 - cy) / rad], 1)
    Mx, _, _, _ = np.linalg.lstsq(Aq, np.stack([ex, ey], 1), rcond=None)
    E = np.stack([du, dv], -1) @ Mx
    ex, ey = E[..., 0], E[..., 1]          # 눈 좌표: +x 바깥, +y 위, 1 = 70°
    rho = np.hypot(ex, ey)
    psi = np.arctan2(ey, ex)
    IR = 47 / 70
    img = np.zeros(ex.shape + (3,), dtype=np.float32)
    img[:] = srgb((26, 17, 12))
    t = np.clip(rho / IR, 0, 1)
    inner, mid, outer = srgb((196, 204, 96)), srgb((214, 170, 58)), srgb((168, 104, 30))
    irc = np.where((t < 0.55)[..., None], inner + (mid - inner) * (t / 0.55)[..., None], mid + (outer - mid) * ((t - 0.55) / 0.45)[..., None])
    fib = np.zeros_like(rho)
    for k in range(9):
        fib += np.sin(psi * rng.integers(9, 60) + rng.uniform(0, 6.28)) * rng.uniform(0.3, 1.0)
    fib = fib / 9
    irc = irc * (1 + 0.22 * fib * np.clip(t * 1.6, 0, 1))[..., None]
    limb = np.clip((t - 0.86) / 0.14, 0, 1) ** 1.5
    irc = irc * (1 - 0.8 * limb)[..., None]
    edge = np.clip((IR - rho) / 0.02, 0, 1)[..., None]
    img = img * (1 - edge) + irc * edge
    # 세로로 긴 눈동자
    pw, ph = 10.5 / 70, 27 / 70
    pd = np.hypot(ex / pw, ey / ph)
    pm = np.clip((1.0 - pd) / 0.07, 0, 1)[..., None]
    img = img * (1 - pm) + srgb((6, 6, 8)) * pm
    # 반짝임: 보는 사람 기준 왼쪽 위 (고양이 왼눈은 안쪽, 오른눈은 바깥쪽)
    hx = -0.20 * sx
    for (ox, oy, rr, a) in ((hx, 0.24, 0.085, 0.95), (-hx * 0.8, -0.2, 0.04, 0.45)):
        hd = np.hypot(ex - ox, ey - oy)
        hm = (np.clip((rr - hd) / (rr * 0.5), 0, 1) * a)[..., None]
        img = img * (1 - hm) + srgb((255, 252, 245)) * hm
    out[Y0:Y1, X0:X1, :3] = np.where((np.hypot(du, dv) < 1 + 12 / rad)[..., None], img, out[Y0:Y1, X0:X1, :3])
    log('eye', side, 'center px', round(cx), round(cy), 'radius px', round(rad))
# 수염 네모: 따뜻한 흰색
yy, xx = np.nonzero(reg == 8)
if len(yy):
    out[max(0, yy.min() - 6):yy.max() + 7, max(0, xx.min() - 6):xx.max() + 7, :3] = srgb((244, 240, 230))
    log('whisker patch px', xx.min(), yy.min(), xx.max() - xx.min() + 1)

img = bpy.data.images.new('tabby_retopo_basecolor', TEX, TEX, alpha=False)
img.pixels.foreach_set(out.ravel())
img.filepath_raw = PNG
img.file_format = 'PNG'
img.save()
img.pack()
mat = bpy.data.materials.new('CAT_Fur_New')
mat.use_nodes = True
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
tex = nt.nodes.new('ShaderNodeTexImage')
tex.image = img
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.85
mat.use_backface_culling = False
me.materials.clear()
me.materials.append(mat)

# UV 품질: 면마다 넓이 비 (UV/실제) 분포
bm = bmesh.new()
bm.from_mesh(me)
uv = bm.loops.layers.uv.active
REG = bm.faces.layers.int['region']
names = ['body', 'head', 'tail', 'legLF', 'legRF', 'legLH', 'legRH']
for r in range(7):
    fs = [f for f in bm.faces if f[REG] == r and f.calc_area() > 1e-9]
    ra = sorted(uv_area(f) / f.calc_area() for f in fs)
    med = ra[len(ra) // 2]
    log('stretch', names[r], 'texel/cm', round(math.sqrt(med) * TEX / 100, 1), 'area ratio p5/p95 vs median', round(ra[len(ra) // 20] / med, 2), round(ra[-len(ra) // 20] / med, 2))
# UV 그림 (선) 저장
lay = np.clip(out[..., :3] ** (1 / 2.2), 0, 1).copy()
for e in bm.edges:
    for l in e.link_loops:
        a = np.array(l[uv].uv[:]) * TEX
        b = np.array(l.link_loop_next[uv].uv[:]) * TEX
        n = int(max(abs(b - a).max(), 1))
        t = np.linspace(0, 1, n + 1)[:, None]
        p = (a + (b - a) * t).astype(int)
        p = p[(p[:, 0] >= 0) & (p[:, 0] < TEX) & (p[:, 1] >= 0) & (p[:, 1] < TEX)]
        lay[p[:, 1], p[:, 0]] = (1.0, 0.1, 0.1) if e.seam else (0.05, 0.05, 0.05)
bm.free()
li = bpy.data.images.new('uvlayout', TEX, TEX, alpha=False)
li.pixels.foreach_set(np.concatenate([lay ** 2.2, np.ones((TEX, TEX, 1), dtype=np.float32)], -1).astype(np.float32).ravel())
li.filepath_raw = PNG.replace('.png', '_layout.png')
li.file_format = 'PNG'
li.save()
bpy.data.images.remove(li)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
