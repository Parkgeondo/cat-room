"""
정리된 주황 고양이(tools/blender_prep_tabby.py 의 결과)에 게임 리그(RIG_Cat)를 맞추고, 가중치를 주고,
좌우 대칭 기본 자세로 편 뒤 게임용으로 내보낸다.

실행:
  blender -b --factory-startup --python tools/blender_fit_tabby.py -- <tabby_clean.blend> <저장할.blend> <out.glb> <rig.json>

1) 뼈를 '모델 그대로'의 관절 위치에 놓는다 (아래 숫자 = 메시를 잘라 잰 값, Blender 좌표: x 왼쪽+, y 뒤+, z 위, m)
   - 원본은 오른뒷다리가 안쪽으로 모여 있고(발 x −2.4cm, 왼쪽 +5.0cm) 고개가 오른쪽으로 약 14° 돌아가 있다
   - 귀·눈·코끝은 메시에서 자동으로 찾는다
2) 몸통: 자동 가중치(열 확산, 10배로 키워서). 조각: 눈알 → eye_L/R, 수염·윗니 → head, 아랫니·혀 → jaw (딱딱하게)
3) 뒷다리는 엉덩관절을 축으로 돌려 발을 좌우 같은 폭(±3.8cm)에, 고개는 정면으로 → 그 자세를 새 기본 자세로 굳힘
4) GLB(리그 + 몸 한 덩어리, 텍스처 JPEG) + 게임 좌표 뼈 위치(rig json)
"""
import bpy
import json
import math
import os
import sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))

# ── 1) 모델 그대로의 관절 (왼쪽. 오른쪽은 R_OVERRIDE 가 없으면 x 거울) ─────────────────
LM = {
    'root': ((0, -0.03, 0), (0, -0.09, 0)),
    'pelvis': ((0, 0.125, 0.24), (0, 0.07, 0.262)),
    'spine_01': ((0, 0.07, 0.262), (0, 0.015, 0.274)),
    'spine_02': ((0, 0.015, 0.274), (0, -0.04, 0.277)),
    'spine_03': ((0, -0.04, 0.277), (0, -0.095, 0.272)),
    'chest': ((0, -0.095, 0.272), (0, -0.15, 0.262)),
    'neck_01': ((0, -0.15, 0.262), (0, -0.172, 0.29)),
    'neck_02': ((0, -0.172, 0.29), (0, -0.185, 0.316)),
    # head 꼬리 = 코끝, jaw, 귀, 눈 은 메시에서 (find_face)
    'scapula_L': ((0.028, -0.105, 0.285), (0.04, -0.165, 0.205)),
    'upperarm_L': ((0.04, -0.165, 0.205), (0.035, -0.115, 0.135)),
    'forearm_L': ((0.035, -0.115, 0.135), (0.027, -0.124, 0.04)),
    'hand_L': ((0.027, -0.124, 0.04), (0.026, -0.138, 0.012)),
    'fingers_L': ((0.026, -0.138, 0.012), (0.026, -0.162, 0.007)),
    'thigh_L': ((0.045, 0.11, 0.215), (0.045, 0.045, 0.14)),
    'shin_L': ((0.045, 0.045, 0.14), (0.046, 0.118, 0.075)),
    'foot_L': ((0.046, 0.118, 0.075), (0.05, 0.085, 0.012)),
    'toes_L': ((0.05, 0.085, 0.012), (0.052, 0.06, 0.007)),
}
# 오른뒷다리: 엉덩관절은 거의 대칭인데 다리가 안쪽으로 기울어 있다
R_OVERRIDE = {
    'thigh_R': ((-0.04, 0.11, 0.215), (-0.026, 0.045, 0.14)),
    'shin_R': ((-0.026, 0.045, 0.14), (-0.019, 0.118, 0.075)),
    'foot_R': ((-0.019, 0.118, 0.075), (-0.024, 0.085, 0.012)),
    'toes_R': ((-0.024, 0.085, 0.012), (-0.025, 0.06, 0.007)),
}
# 꼬리 중심선 대략 (엉덩이에서 거의 수직으로 내려와 바닥 근처에서 뒤·왼쪽으로 말림). 메시로 다듬는다
TAIL_GUESS = [(0, 0.158, 0.228), (0, 0.166, 0.19), (0, 0.171, 0.152), (0, 0.177, 0.117), (0.004, 0.186, 0.087),
              (0.012, 0.198, 0.062), (0.022, 0.212, 0.048), (0.032, 0.228, 0.04), (0.042, 0.245, 0.035),
              (0.051, 0.262, 0.032), (0.06, 0.28, 0.03)]
HIND_FOOT_X = 0.038   # 대칭 자세에서 뒷발바닥 관절의 |x|


def log(*a):
    print('[fit]', *a, flush=True)


def deselect_all():
    for o in bpy.context.selected_objects:
        o.select_set(False)


def activate(o):
    deselect_all()
    bpy.context.view_layer.objects.active = o
    o.select_set(True)


def mirror(p):
    return (-p[0], p[1], p[2])


def group_verts(o, name):
    gi = o.vertex_groups[name].index
    return [v.co.copy() for v in o.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)]


def find_face(body, parts):
    """코끝·눈·귀·턱을 메시에서 찾는다."""
    vs = [v.co.copy() for v in body.data.vertices]
    nose = min((v for v in vs if v.z > 0.27), key=lambda v: v.y)
    out = {}
    head_h = Vector(LM['neck_02'][1])
    out['head'] = (tuple(head_h), tuple(nose))
    # 턱: 코끝 아래 (고개가 돈 만큼 옆으로)
    out['jaw'] = (tuple(head_h.lerp(nose, 0.3) + Vector((0, 0, -0.016))), tuple(nose + Vector((0, 0.018, -0.02))))
    for side, sgn in (('L', 1), ('R', -1)):
        ev = group_verts(parts, 'part_eye_' + side)
        mn = Vector([min(v[i] for v in ev) for i in range(3)])
        mx = Vector([max(v[i] for v in ev) for i in range(3)])
        c = (mn + mx) / 2
        fwd = (nose - head_h)
        fwd.z = 0
        fwd.normalize()
        eh = c - fwd * 0.004  # 반구라 상자 가운데가 눈알 앞쪽 → 조금 뒤로
        out['eye_' + side] = (tuple(eh), tuple(eh + fwd * 0.012))
        # 귀: 이쪽 옆에서 가장 높은 꼭짓점 = 귀 끝, 그 3.5~4.5cm 아래 단면 중심 = 귀 밑동
        mid_x = (nose.x + 0) / 2
        cand = [v for v in vs if (v.x - mid_x) * sgn > 0.008 and v.y < -0.15 and v.z > 0.33]
        tip = max(cand, key=lambda v: v.z)
        ring = [v for v in cand if tip.z - 0.045 < v.z < tip.z - 0.035 and (v - tip).length < 0.06 and (v.x - mid_x) * sgn > 0.015]
        base = sum(ring, Vector()) / len(ring) if ring else tip + Vector((-0.01 * sgn, 0.01, -0.04))
        midp = base.lerp(tip, 0.55)
        out['ear_%s_01' % side] = (tuple(base), tuple(midp))
        out['ear_%s_02' % side] = (tuple(midp), tuple(tip))
    log('nose', tuple(round(x, 3) for x in nose), 'ear tips', out['ear_L_02'][1], out['ear_R_02'][1])
    return out


def refine_tail(body):
    """대략의 꼬리 점마다 반지름 1.4cm 안 꼭짓점 중심으로 두 번 옮긴다 (원통 표면의 중심 = 축)."""
    vs = [v.co.copy() for v in body.data.vertices if v.co.y > 0.14 and v.co.z < 0.24]
    pts = [Vector(p) for p in TAIL_GUESS]
    for _ in range(2):
        new = []
        for i, p in enumerate(pts):
            near = [v for v in vs if (v - p).length < 0.014]
            if i == 0 or len(near) < 6:
                new.append(p)  # 뿌리는 몸통 속이라 그대로
                continue
            new.append(sum(near, Vector()) / len(near))
        pts = new
    return [tuple(p) for p in pts]


def landmarks(body, parts):
    lm = dict(LM)
    for k, (h, t) in LM.items():
        if '_L' in k:
            lm[k.replace('_L', '_R')] = (mirror(h), mirror(t))
    lm.update(R_OVERRIDE)
    lm.update(find_face(body, parts))
    tail = refine_tail(body)
    for i in range(10):
        lm['tail_%02d' % (i + 1)] = (tail[i], tail[i + 1])
    return lm


def set_edit_bones(rig, lm):
    activate(rig)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones
    for b in eb:
        b.use_connect = False
    for name, (h, t) in lm.items():
        b = eb.get(name)
        if b is None:
            raise KeyError(name)
        b.head = Vector(h)
        b.tail = Vector(t)
    for b in eb:
        if b.parent is not None and (b.parent.tail - b.head).length < 1e-5:
            b.use_connect = True
    bpy.ops.armature.select_all(action='SELECT')
    bpy.ops.armature.calculate_roll(type='GLOBAL_POS_X')
    bpy.ops.object.mode_set(mode='OBJECT')


def auto_weights(body, rig):
    """열 확산 가중치. 실제 크기(수 cm)에서는 풀이가 실패하는 뼈가 생겨 10배로 키워 붙이고 되돌린다."""
    S = 10.0
    for o in (body, rig):
        o.scale = (S, S, S)
    bpy.context.view_layer.update()
    deselect_all()
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for o in (body, rig):
        o.scale = (1, 1, 1)
    body.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    unweighted = sum(1 for v in body.data.vertices if not any(g.weight > 1e-3 for g in v.groups))
    log('auto weights: groups', len(body.vertex_groups), 'unweighted verts', unweighted)
    return unweighted


LIMB = ('scapula', 'upperarm', 'forearm', 'hand', 'fingers', 'thigh', 'shin', 'foot', 'toes')


def is_limb(name):
    return name.split('_')[0] in LIMB


def fix_trunk_weights(body, rig, near=0.03, far=0.05):
    """열 확산은 배 아랫면을 다리뼈에 붙인다 (척추가 배에서 13cm 위라 가장 가까운 뼈가 다리) →
    다리가 움직이면 배 피부가 끌려 주머니처럼 처진다.
    다리뼈를 뺀 몸통 가중치를 한 번 더 구해, 다리뼈(선분)에서 near 안은 원래 가중치, far 밖은 몸통 가중치, 사이는 섞는다."""
    full = {v.index: {body.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight > 1e-4} for v in body.data.vertices}
    trunk_obj = body.copy()
    trunk_obj.data = body.data.copy()
    bpy.context.scene.collection.objects.link(trunk_obj)
    trunk_obj.modifiers.clear()
    trunk_obj.vertex_groups.clear()
    trunk_obj.parent = None
    for b in rig.data.bones:
        if is_limb(b.name) or b.name == 'root':
            b.use_deform = False
    auto_weights(trunk_obj, rig)
    for b in rig.data.bones:
        b.use_deform = True
    trunk = {v.index: {trunk_obj.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight > 1e-4} for v in trunk_obj.data.vertices}
    bpy.data.objects.remove(trunk_obj, do_unlink=True)

    segs = [(rig.matrix_world @ b.head_local, rig.matrix_world @ b.tail_local) for b in rig.data.bones if is_limb(b.name)]

    def seg_dist(p, a, b):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        return (p - (a + ab * t)).length

    changed = 0
    for v in body.data.vertices:
        d = min(seg_dist(v.co, a, b) for a, b in segs)
        l = max(0.0, min(1.0, (far - d) / (far - near)))
        if l >= 1.0 or not trunk[v.index]:
            continue
        w = {}
        for k, x in full[v.index].items():
            w[k] = w.get(k, 0.0) + l * x
        for k, x in trunk[v.index].items():
            w[k] = w.get(k, 0.0) + (1 - l) * x
        s = sum(w.values())
        for k in list(full[v.index]):
            body.vertex_groups[k].remove([v.index])
        for k, x in w.items():
            if x / s > 1e-3:
                body.vertex_groups[k].add([v.index], x / s, 'REPLACE')
        changed += 1
    log('trunk weights blended on', changed, 'of', len(body.data.vertices), 'verts')


def join_parts(body, parts):
    for vg in list(parts.vertex_groups):
        vg.name = vg.name[len('part_'):]
    activate(body)
    parts.select_set(True)
    bpy.ops.object.join()
    return body


def pose_neutral(rig, lm):
    """뒷다리를 엉덩관절 축(앞뒤)으로 돌려 발 폭을 맞추고, 고개를 정면으로 돌린 자세."""
    activate(rig)
    bpy.ops.object.mode_set(mode='POSE')
    pb = rig.pose.bones
    for p in pb:
        p.rotation_mode = 'QUATERNION'
        p.rotation_quaternion = (1, 0, 0, 0)
    for side, sgn in (('L', 1), ('R', -1)):
        hip = Vector(lm['thigh_' + side][0])
        mtp = Vector(lm['toes_' + side][0])
        d = mtp - hip  # 엉덩관절 → 발바닥 관절 (앞에서 본 xz)
        cur = math.atan2(d.x, -d.z)
        want = math.atan2(sgn * HIND_FOOT_X - hip.x, -d.z)
        ang = want - cur  # +면 +x 쪽으로
        # 월드 y 축 회전을 thigh 의 로컬 회전으로
        R = Matrix.Rotation(-ang, 4, 'Y')  # Blender: +y 축 기준 양의 회전은 z→x 방향 … 아래로 뻗은 다리 끝을 −x 로
        b = pb['thigh_' + side]
        rest = b.bone.matrix_local
        b.rotation_quaternion = (rest.inverted() @ R @ rest).to_quaternion()
        log('hind %s: foot x %.3f → %.3f (%.1f°)' % (side, mtp.x, sgn * HIND_FOOT_X, math.degrees(ang)))
    bpy.context.view_layer.update()
    # 고개: 코끝이 x=0 에 오도록 head 를 수직축으로
    h = pb['head']
    head_pt = rig.matrix_world @ h.head
    nose = rig.matrix_world @ h.tail
    v = nose - head_pt
    yaw = math.atan2(-v.x, -v.y)  # 코끝이 −y(정면)에서 얼마나 옆으로
    R = Matrix.Translation(head_pt) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Translation(-head_pt)
    h.matrix = R @ h.matrix
    bpy.context.view_layer.update()
    log('head yaw straightened %.1f°' % math.degrees(yaw))
    pose_tail(rig)
    # 실제로 발이 어디 갔는지
    for side in 'LR':
        log('  posed toes_%s head' % side, tuple(round(x, 3) for x in pb['toes_' + side].head))
    bpy.ops.object.mode_set(mode='OBJECT')


TAIL_BASE_DOWN = math.radians(30)  # 기본 자세 꼬리: 뒤로 뻗어 수평보다 30° 아래
TAIL_CURVE = math.radians(5)  # 마디마다 조금 더 아래로


def pose_tail(rig):
    """원본 모델은 꼬리를 엉덩이에서 수직으로 늘어뜨리고 있어, 게임에서 꼬리를 뒤로 들면(걸을 때) 꼬리 뿌리가 기본 자세보다
    94° 꺾이고 엉덩이 피부가 끌려 '말려 들어간' 모양이 됐다. 기본 자세 꼬리를 뒤로 뻗은 중간 모양으로 바꿔 굳힌다
    (걸을 때 꼬리는 수평~위, 앉으면 바닥 — 어느 쪽이든 덜 꺾인다)."""
    pb = rig.pose.bones
    back = Vector((0, 1, 0))  # Blender: 고양이 뒤 = +y
    head = rig.matrix_world @ pb['tail_01'].head
    ang = TAIL_BASE_DOWN
    for i in range(1, 11):
        b = pb['tail_%02d' % i]
        length = b.bone.length
        d = Vector((0, math.cos(ang), -math.sin(ang)))
        rest = b.bone.matrix_local.to_3x3()
        y0 = rest.col[1].normalized()
        rot = y0.rotation_difference(d).to_matrix() @ rest
        M = rot.to_4x4()
        M.translation = head
        b.matrix = M
        bpy.context.view_layer.update()
        head = head + d * length
        ang += TAIL_CURVE
    log('tail posed: base %.0f° below horizontal, +%.0f°/bone' % (math.degrees(TAIL_BASE_DOWN), math.degrees(TAIL_CURVE)))
    del back


def fix_tail_weights(body, rig, tube=0.022):
    """엉덩이 살(꼬리뼈 비중이 절반 미만이고 꼬리뼈에서 2.2cm 넘게 떨어진 꼭짓점)에 붙은 꼬리 가중치는 골반으로 옮긴다
    → 꼬리를 움직여도 엉덩이 피부가 끌려가지 않는다."""
    tail_names = ['tail_%02d' % i for i in range(1, 11)]
    segs = [(rig.matrix_world @ rig.data.bones[n].head_local, rig.matrix_world @ rig.data.bones[n].tail_local) for n in tail_names]
    idx = {n: body.vertex_groups[n].index for n in tail_names if n in body.vertex_groups}
    pel = body.vertex_groups['pelvis']

    def seg_dist(p, a, b):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        return (p - (a + ab * t)).length

    moved = 0
    for v in body.data.vertices:
        tw = [(g.group, g.weight) for g in v.groups if g.group in idx.values() and g.weight > 1e-4]
        if not tw:
            continue
        total = sum(w for _, w in tw)
        # 꼬리뼈에 절반 이상 붙은 건 꼬리 자체 (원통 반지름만으로 가르면 굵은 꼬리 뿌리·말린 끝이 잘려 꼬리가 찢어졌다)
        if total >= 0.5 or min(seg_dist(v.co, a, b) for a, b in segs) <= tube:
            continue
        for gi, _ in tw:
            body.vertex_groups[gi].remove([v.index])
        pel.add([v.index], total, 'ADD')
        moved += 1
    log('tail weights outside the tail tube moved to pelvis:', moved, 'verts')


def bake_pose_as_rest(body, rig):
    activate(body)
    mod = next(m for m in body.modifiers if m.type == 'ARMATURE')
    bpy.ops.object.modifier_apply(modifier=mod.name)
    activate(rig)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    m = body.modifiers.new('Armature', 'ARMATURE')
    m.object = rig
    body.parent = rig
    body.matrix_parent_inverse = rig.matrix_world.inverted()


def report_symmetry(rig):
    """기본 자세를 굳힌 뒤 좌우 짝 뼈가 거울에서 얼마나 벗어났는지 (게임은 좌우 뼈를 따로 읽으므로 맞추지는 않는다)."""
    activate(rig)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones
    worst = 0.0
    for b in eb:
        if not b.name.endswith('_L') and '_L_' not in b.name:
            continue
        r = eb.get(b.name.replace('_L', '_R'))
        for attr in ('head', 'tail'):
            pl = getattr(b, attr).copy()
            pr = getattr(r, attr).copy()
            avg = Vector(((pl.x - pr.x) / 2, (pl.y + pr.y) / 2, (pl.z + pr.z) / 2))
            worst = max(worst, (pl - avg).length)
    log('L/R mismatch: %.1f mm' % (worst * 1000))
    bpy.ops.object.mode_set(mode='OBJECT')
    return worst


def export(body, rig, glb, rig_json):
    deselect_all()
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_yup=True,
                              export_skins=True, export_animations=False, export_morph=False,
                              export_image_format='JPEG', export_image_quality=88, export_def_bones=False)
    bones = []
    for b in rig.data.bones:
        h = rig.matrix_world @ b.head_local
        t = rig.matrix_world @ b.tail_local
        g = lambda p: [round(p.x, 5), round(p.z, 5), round(-p.y, 5)]  # Blender → 게임(Y 위, +Z 정면)
        bones.append({'name': b.name, 'parent': b.parent.name if b.parent else None, 'head': g(h), 'tail': g(t)})
    with open(rig_json, 'w', encoding='utf-8') as f:
        json.dump({'source': 'Blender RIG_Cat fitted to Tripo orange tabby, remeshed (tools/blender_prep_tabby.py + blender_fit_tabby.py)',
                   'bones': bones}, f, indent=1)
    log('exported', glb, os.path.getsize(glb) // 1024, 'KB;', rig_json)


def main(src_blend, out_blend, glb, rig_json):
    bpy.ops.wm.open_mainfile(filepath=src_blend)
    body = bpy.data.objects['CAT_Body']
    parts = bpy.data.objects['CAT_Parts']
    # 뼈 이름·계층·두께는 걷기 동작 파일의 build_rig() 그대로 (위치는 아래에서 다시 놓는다)
    ns = {'__name__': 'build_walk_lib', '__file__': os.path.join(HERE, 'blender_build_walk.py')}
    exec(compile(open(ns['__file__'], encoding='utf-8').read(), 'blender_build_walk.py', 'exec'), ns)
    rig = ns['build_rig']()
    lm = landmarks(body, parts)
    set_edit_bones(rig, lm)
    auto_weights(body, rig)
    fix_trunk_weights(body, rig)
    fix_tail_weights(body, rig)
    join_parts(body, parts)
    pose_neutral(rig, lm)
    bake_pose_as_rest(body, rig)
    report_symmetry(rig)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    export(body, rig, glb, rig_json)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    main(*a[:4])
