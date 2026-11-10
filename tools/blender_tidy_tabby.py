"""
모델 정리: blender/cat_tabby_rig.blend 의 몸(CAT_Body)과 뼈대(RIG_Cat)를 기본 자세에서 다듬는다.
꼭짓점 수·면·UV·가중치는 그대로 두고 꼭짓점 위치와 뼈 위치만 바꾼다 (텍스처가 그대로 맞는다).

  1. 뼈 좌우 맞추기: 왼쪽·오른쪽 뼈를 서로의 거울상과 평균 낸 자리로, 가운데 뼈는 x = 0 으로.
     몸은 그 뼈를 따라 움직인 모양으로 굳힌다 (한쪽으로 모인 다리·휜 몸통이 펴진다)
  2. 꼬리: 단면 중심을 뼈 줄(x = 0)에 맞추고, 끝이 갈고리처럼 꺾인 것을 곧게 펴고, 굵기가 끝으로 고르게 가늘어지게
  3. 겉면 좌우 맞추기: 꼭짓점마다 '거울에 비친 반대쪽 겉면'과의 가운데로 (몇 번 반복)
  4. 엉덩이: 등선 끝이 뚝 끊기고 꼬리가 그 아래에서 나오는 턱을 둥글게 (그 둘레만 매끈하게)

쓰는 법 (블렌더는 닫고):
  blender -b blender/cat_tabby_rig.blend --python tools/blender_tidy_tabby.py            # 저장까지
  blender -b blender/cat_tabby_rig.blend --python tools/blender_tidy_tabby.py -- --dry   # 저장 안 함
그다음 모델 내보내기(tools/blender_export_tabby.py) → 게임에서 다시 굽기(__cat.bake()) → tools/blender_bake_import.py
여러 번 돌려도 된다 (이미 맞으면 거의 안 움직인다).
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry' in ARGS
STAGES = next((a.split('=')[1] for a in ARGS if a.startswith('--stages=')), '1234')

TAIL_DROP = 0.022
MIRROR = Matrix.Diagonal((-1, 1, 1))
FLIPX = Matrix.Diagonal((-1, 1, 1))


def smoothstep(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def mirror_name(n):
    if n.endswith('_L'):
        return n[:-2] + '_R'
    if n.endswith('_R'):
        return n[:-2] + '_L'
    if '_L_' in n:
        return n.replace('_L_', '_R_')
    if '_R_' in n:
        return n.replace('_R_', '_L_')
    return None


def body_island(me):
    """가장 큰 이어진 조각(몸통)의 꼭짓점 번호 집합 — 수염·눈알·이빨은 뺀다"""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    seen = set()
    best = set()
    for v in bm.verts:
        if v.index in seen:
            continue
        comp = set()
        stack = [v]
        while stack:
            a = stack.pop()
            if a.index in comp:
                continue
            comp.add(a.index)
            for e in a.link_edges:
                o = e.other_vert(a)
                if o.index not in comp:
                    stack.append(o)
        seen |= comp
        if len(comp) > len(best):
            best = comp
    bm.free()
    return best


def group_weight(obj, prefix):
    """꼭짓점마다 이름이 prefix 로 시작하는 뼈 가중치의 합"""
    idx = {g.index for g in obj.vertex_groups if g.name.startswith(prefix)}
    out = [0.0] * len(obj.data.vertices)
    for v in obj.data.vertices:
        tot = sum(g.weight for g in v.groups)
        if tot > 0:
            out[v.index] = sum(g.weight for g in v.groups if g.group in idx) / tot
    return out


# ───────────────────────────────────────────── 1. 뼈 좌우 맞추기
def symmetrize_bones(rig, body):
    bones = rig.data.bones
    target = {}
    twist = 0.0
    for b in bones:
        mn = mirror_name(b.name)
        o = bones[mn] if mn and mn in bones else b
        h = (b.head_local + MIRROR @ o.head_local) / 2
        t = (b.tail_local + MIRROR @ o.tail_local) / 2
        # 방향만 새 머리 → 꼬리로 돌린다 (뼈 축 둘레 롤은 제 것 그대로 — 좌우 롤 약속이 뼈마다 달라 평균 내면 살이 비틀린다)
        qa = b.matrix_local.to_3x3().normalized().to_quaternion()
        sw = (b.tail_local - b.head_local).normalized().rotation_difference((t - h).normalized())
        q = sw @ qa
        twist = max(twist, math.degrees(sw.angle))
        target[b.name] = (h, t, q)
    worst = max((target[b.name][0] - b.head_local).length for b in bones)
    print(f'  1. 뼈 좌우 맞추기: 가장 많이 옮긴 뼈 {worst * 1000:.1f}mm, 방향 변화 최대 {twist:.1f}°')
    if worst < 1e-5:
        return
    # 포즈로 그 자리에 놓고 → 몸을 그 모양으로 굳힌다
    rig.data.pose_position = 'POSE'
    ad = rig.animation_data
    saved = None
    if ad:
        saved = (ad.action, [(t, t.mute) for t in ad.nla_tracks])
        ad.action = None
        for t in ad.nla_tracks:
            t.mute = True
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    order = []

    def visit(b):
        order.append(b.name)
        for c in b.children:
            visit(c)

    for b in bones:
        if b.parent is None:
            visit(b)
    for n in order:
        h, t, q = target[n]
        y = t - h
        R = q.to_matrix()
        # 뼈 방향(Y)을 정확히 머리 → 꼬리로
        ydir = y.normalized()
        x = (R.col[0] - ydir * R.col[0].dot(ydir)).normalized()
        z = x.cross(ydir)
        s = y.length / bones[n].length
        M = Matrix((x, ydir * s, z)).transposed().to_4x4()
        M.translation = h
        rig.pose.bones[n].matrix = M
        bpy.context.view_layer.update()
        target[n] = (h, t, Matrix((x, ydir, z)).transposed())
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    co = [v.co.copy() for v in ev.data.vertices]
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
    for v in body.data.vertices:
        v.co = co[v.index]
    body.data.update()
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for n in order:
        eb = rig.data.edit_bones[n]
        h, t, R = target[n]
        eb.head = h
        eb.tail = t
    for n in order:
        eb = rig.data.edit_bones[n]
        eb.align_roll(target[n][2].col[2])
    bpy.ops.object.mode_set(mode='OBJECT')
    if saved:
        ad.action = saved[0]
        for t, m in saved[1]:
            t.mute = m


# ───────────────────────────────────────────── 2. 꼬리
def tidy_tail(rig, body):
    me = body.data
    bones = [rig.data.bones['tail_%02d' % i] for i in range(1, 11)]
    P = [b.head_local.copy() for b in bones] + [bones[-1].tail_local.copy()]
    ext = (P[-1] - P[-2]).normalized()
    P.append(P[-1] + ext * 0.08)  # 끝 너머 (꼬리 끝 살)
    seg = [(P[i + 1] - P[i]).length for i in range(len(P) - 1)]
    cum = [0.0]
    for L in seg:
        cum.append(cum[-1] + L)
    bone_len = cum[10]

    def param(p):
        best = (1e9, 0.0, 0)
        for i in range(len(seg)):
            d = P[i + 1] - P[i]
            u = (p - P[i]).dot(d) / d.length_squared
            if i == 0:
                u = min(u, 1.0)  # 뿌리 앞쪽으로는 이어서 잰다
            else:
                u = min(1.0, max(0.0, u))
            q = P[i] + d * u
            dist = (p - q).length
            if dist < best[0]:
                best = (dist, cum[i] + u * seg[i], i)
        return best[1]

    tw = group_weight(body, 'tail_')
    S = {}
    for v in me.vertices:
        if tw[v.index] > 0.02:
            S[v.index] = param(v.co)
    # 단면 중심과 굵기 (1cm 칸)
    BIN = 0.01
    nb = int(cum[-1] / BIN) + 2
    acc = [[Vector((0, 0, 0)), 0] for _ in range(nb)]
    for i, s in S.items():
        if tw[i] > 0.9 and s > 0:
            k = int(s / BIN)
            acc[k][0] += me.vertices[i].co
            acc[k][1] += 1
    cs = [(k + 0.5) * BIN for k in range(nb) if acc[k][1] >= 4]
    cc = [acc[k][0] / acc[k][1] for k in range(nb) if acc[k][1] >= 4]
    if len(cs) < 5:
        print('  2. 꼬리: 꼭짓점이 모자라 건너뜀')
        return
    for _ in range(2):  # 가볍게 고르기
        cc = [cc[0]] + [(cc[i - 1] + cc[i] * 2 + cc[i + 1]) / 4 for i in range(1, len(cc) - 1)] + [cc[-1]]

    def interp(xs, ys, x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        for i in range(len(xs) - 1):
            if x <= xs[i + 1]:
                f = (x - xs[i]) / (xs[i + 1] - xs[i])
                return ys[i] * (1 - f) + ys[i + 1] * f
        return ys[-1]

    rad = [[0.0, 0] for _ in range(nb)]
    for i, s in S.items():
        if tw[i] > 0.9 and s > 0:
            k = int(s / BIN)
            rad[k][0] += (me.vertices[i].co - interp(cs, cc, s)).length
            rad[k][1] += 1
    rs = [(k + 0.5) * BIN for k in range(nb) if rad[k][1] >= 4]
    rr = [rad[k][0] / rad[k][1] for k in range(nb) if rad[k][1] >= 4]
    # 굵기 목표: 끝으로 갈수록 가늘어지기만 (뒤에서부터 훑어 '뒤쪽 최대값보다 굵지 않게'의 반대 — 앞쪽 최소값보다 굵지 않게)
    tgt = rr[:]
    for i in range(1, len(tgt)):
        tgt[i] = min(tgt[i], tgt[i - 1])
    for _ in range(3):
        tgt = [tgt[0]] + [(tgt[i - 1] + tgt[i] * 2 + tgt[i + 1]) / 4 for i in range(1, len(tgt) - 1)] + [tgt[-1]]
    fac = [min(1.15, max(0.55, t / r)) if r > 1e-5 else 1.0 for t, r in zip(tgt, rr)]

    # 새 중심선: 뿌리에서 첫 마디 방향 그대로 곧게 (옆으로는 x = 0). 끝으로 갈수록 아주 조금만 처진다
    d0 = (P[1] - P[0])
    d0.x = 0
    d0.normalize()
    # 꼬리 뿌리 높이: 등선 끝(꼬리 뿌리 10~4cm 앞 등 꼭대기)보다 TAIL_DROP 만큼만 아래에 오게 올린다
    # (원본은 등이 뚝 끊기고 6cm 아래에서 꼬리가 나와 엉덩이가 턱처럼 보였다. 고양이 꼬리는 등선 끝에서 거의 이어져 나온다)
    back_top = max((v.co.z for v in me.vertices if abs(v.co.x) < 0.02 and P[0].y - 0.10 < v.co.y < P[0].y - 0.04), default=P[0].z)
    top_now = max((me.vertices[i].co.z for i, s0 in S.items() if tw[i] > 0.9 and 0.0 < s0 < 0.03), default=P[0].z)
    lift = max(0.0, min(0.05, (back_top - TAIL_DROP) - top_now))
    root = Vector((0, P[0].y, P[0].z + lift))
    SAG = 0.12  # 전체 길이에 걸쳐 아래로 숙는 각 (rad)

    def new_center(s):
        # 곡률 일정한 호: 각 = SAG × s/len
        n = 12
        p = root.copy()
        if s <= 0:
            return root + d0 * s, d0
        ds = s / n
        ang0 = math.atan2(d0.z, d0.y)
        for i in range(n):
            a = ang0 - SAG * ((i + 0.5) * ds) / bone_len
            p += Vector((0, math.cos(a), math.sin(a))) * ds
        a = ang0 - SAG * s / bone_len
        return p, Vector((0, math.cos(a), math.sin(a)))

    def old_tangent(s):
        a = interp(cs, cc, s - 0.008)
        b = interp(cs, cc, s + 0.008)
        t = b - a
        if t.length < 1e-6:
            return d0
        return t.normalized()

    moved = 0.0
    for i, s in S.items():
        v = me.vertices[i]
        c_old = interp(cs, cc, s)
        if s < cs[0]:
            c_old = c_old + old_tangent(cs[0]) * (s - cs[0])
        if s > cs[-1]:
            c_old = c_old + old_tangent(cs[-1]) * (s - cs[-1])
        o = v.co - c_old
        t_old = old_tangent(min(max(s, cs[0]), cs[-1]))
        c_new, t_new = new_center(s)
        q = t_old.rotation_difference(t_new)
        f = interp(rs, fac, s) if s > 0 else 1.0
        new = c_new + (q @ o) * f
        w = smoothstep((tw[i] - 0.05) / 0.9)
        d = (new - v.co) * w
        moved = max(moved, d.length)
        v.co = v.co + d
    me.update()
    # 뼈를 새 중심선 위에 (마디 길이는 그대로)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    s = 0.0
    for i in range(10):
        eb = rig.data.edit_bones['tail_%02d' % (i + 1)]
        L = seg[i]
        h, _ = new_center(s)
        t, _ = new_center(s + L)
        eb.head = h
        eb.tail = t
        eb.align_roll(Vector((0, 0, 1)) if abs((t - h).normalized().z) < 0.9 else Vector((0, -1, 0)))
        s += L
    bpy.ops.object.mode_set(mode='OBJECT')
    print(f'  2. 꼬리: 뿌리 {lift * 1000:.0f}mm 올림 (등선 끝 {back_top:.3f}, 꼬리 윗면 {top_now:.3f}), 꼭짓점 {len(S)}개, 가장 많이 옮긴 곳 {moved * 1000:.1f}mm, 굵기 조정 {min(fac):.2f}~{max(fac):.2f}배')


# ───────────────────────────────────────────── 3. 겉면 좌우 맞추기
def symmetrize_surface(body, island, iters=4):
    me = body.data
    polys = [tuple(p.vertices) for p in me.polygons if all(v in island for v in p.vertices)]
    for it in range(iters):
        co = [v.co.copy() for v in me.vertices]
        bvh = BVHTree.FromPolygons(co, polys)
        worst = 0.0
        tot = 0.0
        for i in island:
            p = co[i]
            hit = bvh.find_nearest(MIRROR @ p)
            if hit[0] is None:
                continue
            m = MIRROR @ hit[0]
            d = (m - p) / 2
            # 엉뚱한 곳(반대쪽 다리 등)을 집었으면 조금만
            if d.length > 0.012:
                d *= 0.012 / d.length
            worst = max(worst, d.length)
            tot += d.length
            me.vertices[i].co = p + d
        me.update()
        print(f'  3. 겉면 좌우 맞추기 {it + 1}회: 평균 {tot / len(island) * 1000:.2f}mm, 최대 {worst * 1000:.1f}mm')


# ───────────────────────────────────────────── 4. 엉덩이
def round_rump(rig, body, island):
    me = body.data
    root = rig.data.bones['tail_01'].head_local
    pel = rig.data.bones['pelvis'].head_local
    tw = group_weight(body, 'tail_')
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    # 꼬리 뿌리 둘레(등 쪽 위주): 꼬리 뿌리에서 9cm 안, 엉덩관절보다 위. 다리 쪽으로는 번지지 않게
    R = 0.09
    wt = {}
    for v in bm.verts:
        if v.index not in island:
            continue
        d = (v.co - root).length
        if d > R:
            continue
        up = smoothstep((v.co.z - (root.z - 0.07)) / 0.05)  # 꼬리 뿌리 7cm 아래부터는 안 건드림
        w = smoothstep(1 - d / R) * up
        if w > 0.01:
            wt[v.index] = w
    for _ in range(14):
        new = {}
        for i, w in wt.items():
            v = bm.verts[i]
            nb = [e.other_vert(v).co for e in v.link_edges]
            if not nb:
                continue
            avg = sum(nb, Vector((0, 0, 0))) / len(nb)
            new[i] = v.co.lerp(avg, 0.5 * w)
        for i, c in new.items():
            bm.verts[i].co = c
    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f'  4. 엉덩이: 꼬리 뿌리 둘레 꼭짓점 {len(wt)}개 매끈하게 (골반 {pel.z:.3f} / 꼬리 뿌리 {root.z:.3f})')
    _ = tw


def main():
    rig = bpy.data.objects['RIG_Cat']
    body = bpy.data.objects['CAT_Body']
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    if body.data.shape_keys:
        raise RuntimeError('CAT_Body 에 shape key 가 있으면 이 스크립트를 쓸 수 없습니다')
    island = body_island(body.data)
    print(f'모델 정리 (몸통 꼭짓점 {len(island)} / 전체 {len(body.data.vertices)})')
    if '1' in STAGES:
        symmetrize_bones(rig, body)
    if '2' in STAGES:
        tidy_tail(rig, body)
    if '3' in STAGES:
        symmetrize_surface(body, island)
    if '4' in STAGES:
        round_rump(rig, body, island)
        if '3' in STAGES:
            symmetrize_surface(body, island, 1)
    rig.data.pose_position = 'POSE'
    if not DRY and bpy.data.filepath:
        bpy.ops.wm.save_mainfile(compress=True)
        print('저장:', bpy.data.filepath)


main()
