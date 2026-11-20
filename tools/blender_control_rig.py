"""
컨트롤 리그: RIG_Cat 위에 애니메이션용 손잡이(원·상자·구)를 얹는다. 게임으로 가는 뼈(변형 뼈)는 이름·부모·위치 그대로.

쓰는 법
  A) Blender 화면: Scripting 탭 → 이 파일 열기 → Run Script → 저장
  B) 명령줄: blender -b blender/cat_tabby_rig_retopo.blend --python tools/blender_control_rig.py   (저장까지 한다)
  다시 돌려도 된다 (CTL_/MCH_ 뼈와 위젯을 지우고 새로 만든 뒤, 모든 BAKE_ 동작의 컨트롤 키를 다시 굽는다)

만드는 것
  - 몸·머리·꼬리·견갑골·귀·턱·발가락: 변형 뼈 자체에 몸 둘레 원 위젯 (FK — 돌리면 그대로 게임 뼈가 돈다)
  - root: 바닥 큰 원 + 앞쪽 화살표 (고양이 전체)
  - 네 다리 IK: CTL_paw_<LF|RF|LH|RH> = 발바닥 상자 (발 볼에서 돈다 → 돌리면 뒤꿈치/손목이 들린다)
      위·아래 뼈(허벅지·정강이, 위팔·아래팔)는 IK, 발허리(손허리)는 발 상자를 따라간다
      극 목표(무릎 구)는 없다: IK 가 지금 자세에서 출발해 가장 적게 움직이므로, 발 상자가 게임 자리에 있으면
      게임 포즈와 똑같다. 무릎·팔꿈치 방향은 허벅지/위팔 원을 돌려서 바꾼다
      IK ↔ FK: CTL_paw_<다리> 의 'ik' 값 (1 = 발 상자, 0 = 변형 뼈 직접). '고양이' 패널에 스위치
  - 색: 왼쪽 파랑, 오른쪽 주황, 가운데 청록 (사진 속 Rigify 처럼)
  - 뼈 모음: 몸 (FK) / 다리 IK / 다리 FK (숨김) / 도우미 (숨김) / 눈 (숨김)
  - BAKE_<클립> 마다 CTL_paw 키를 넣는다 (게임 포즈의 발허리 자리). 구운 동작을 다시 가져오면 다시 넣는다

보정(FIX)
  FIX_<클립> 에 컨트롤 키를 넣는다 (발 상자 옮기기·돌리기, 몸 원 돌리기). 위치 키는 발 상자에만 의미가 있다
  내보낼 때(blender_export_fix.py)는 FIX 를 켠 포즈와 끈 포즈의 변형 뼈 회전 차이를 게임으로 보낸다
"""
import math
import os

import bpy
from mathutils import Matrix, Quaternion, Vector

COL_L = (0.20, 0.45, 1.00)
COL_R = (1.00, 0.45, 0.10)
COL_C = (0.10, 0.80, 0.85)
LEGS = {
    # 다리: (위, 아래, 발허리, 발가락)  — 고양이 정면은 −Y
    'LH': ('thigh_L', 'shin_L', 'foot_L', 'toes_L'),
    'RH': ('thigh_R', 'shin_R', 'foot_R', 'toes_R'),
    'LF': ('upperarm_L', 'forearm_L', 'hand_L', 'fingers_L'),
    'RF': ('upperarm_R', 'forearm_R', 'hand_R', 'fingers_R'),
}
BODY_FK = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'chest', 'neck_01', 'neck_02', 'head', 'jaw',
           'ear_L_01', 'ear_L_02', 'ear_R_01', 'ear_R_02', 'scapula_L', 'scapula_R'] + [f'tail_{i:02d}' for i in range(1, 11)]
COLLS = ['몸 (FK)', '다리 IK', '다리 FK', '도우미', '눈']


def side_color(name):
    if name.endswith('_L') or '_L_' in name or name[-2:] in ('LF', 'LH'):
        return COL_L
    if name.endswith('_R') or '_R_' in name or name[-2:] in ('RF', 'RH'):
        return COL_R
    return COL_C


# ---------------------------------------------------------------- 위젯 (뼈 로컬 좌표, 미터)

def circle_pts(center, axis, r, n=32):
    axis = axis.normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    return [center + (u * math.cos(2 * math.pi * i / n) + v * math.sin(2 * math.pi * i / n)) * r for i in range(n)]


def loop_edges(start, n):
    return [(start + i, start + (i + 1) % n) for i in range(n)]


def make_widget(name, loops, segs=()):
    """loops: 닫힌 점 목록들, segs: (a, b) 선분들 — 모두 월드 좌표(쉬는 자세)"""
    verts, edges = [], []
    for pts in loops:
        s = len(verts)
        verts += pts
        edges += loop_edges(s, len(pts))
    for a, b in segs:
        s = len(verts)
        verts += [a, b]
        edges.append((s, s + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], edges, [])
    ob = bpy.data.objects.new(name, me)
    wcol().objects.link(ob)
    return ob


def wcol():
    col = bpy.data.collections.get('WGT_위젯')
    if col is None:
        col = bpy.data.collections.new('WGT_위젯')
        bpy.context.scene.collection.children.link(col)
    col.hide_viewport = True
    col.hide_render = True
    return col


def to_local(ob, M):
    inv = M.inverted()
    for v in ob.data.vertices:
        v.co = inv @ v.co


def box_pts(lo, hi):
    c = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    loops = [[c[0], c[2], c[6], c[4]], [c[1], c[3], c[7], c[5]]]
    segs = [(c[0], c[1]), (c[2], c[3]), (c[6], c[7]), (c[4], c[5])]
    return loops, segs


# ---------------------------------------------------------------- 몸 둘레 재기

class BodyRadius:
    def __init__(self, body):
        self.pts = [body.matrix_world @ v.co for v in body.data.vertices] if body else []

    def around(self, p, axis, slab=0.012, cap=0.08, default=0.03):
        """p 를 지나고 axis 에 수직인 얇은 판 안, 뼈에서 cap 안쪽 꼭짓점들의 거리 (90% 값).
        cap 이 없으면 같은 판에 걸친 다리·머리까지 잡혀 원이 커진다"""
        axis = axis.normalized()
        ds = []
        for q in self.pts:
            d = q - p
            a = d.dot(axis)
            if abs(a) < slab:
                r = (d - axis * a).length
                if r < cap:
                    ds.append(r)
        if not ds:
            return default
        ds.sort()
        return ds[int(len(ds) * 0.9) - 1 if len(ds) > 1 else 0]


# ---------------------------------------------------------------- 만들기

def clear_old(rig):
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones
    for b in list(eb):
        if b.name.startswith(('CTL_', 'MCH_')):
            eb.remove(b)
    bpy.ops.object.mode_set(mode='POSE')
    for pb in rig.pose.bones:
        for c in list(pb.constraints):
            if c.name.startswith('CR_'):
                pb.constraints.remove(c)
        pb.custom_shape = None
    bpy.ops.object.mode_set(mode='OBJECT')
    col = bpy.data.collections.get('WGT_위젯')
    if col:
        for o in list(col.objects):
            me = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if me and me.users == 0:
                bpy.data.meshes.remove(me)
    ad = rig.animation_data
    if ad:
        for d in list(ad.drivers):
            if 'CR_' in d.data_path:
                ad.drivers.remove(d)


def build(rig):
    body = bpy.data.objects.get('CAT_Body')
    for o in bpy.context.selected_objects:
        o.select_set(False)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    if bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    clear_old(rig)
    arm = rig.data
    for nm in COLLS:
        if arm.collections.get(nm) is None:
            arm.collections.new(nm)

    # --- 편집 모드: 컨트롤·도우미 뼈
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for leg, (up, lo, mt, toe) in LEGS.items():
        e_mt, e_toe, e_up, e_lo = eb[mt], eb[toe], eb[up], eb[lo]
        ball = e_toe.head.copy()
        paw = eb.new('CTL_paw_' + leg)
        paw.head = Vector((ball.x, ball.y, ball.z))
        paw.tail = paw.head + Vector((0, -0.05, 0))  # 발 상자는 앞(−Y)을 향한다
        paw.roll = 0
        paw.parent = eb['root']
        paw.use_deform = False
        mch = eb.new('MCH_' + mt)  # 발허리 자리 (발 상자 자식) — IK 목표 + 발허리 회전
        mch.head, mch.tail, mch.roll = e_mt.head.copy(), e_mt.tail.copy(), e_mt.roll
        mch.parent = paw
        mch.use_deform = False
    bpy.ops.object.mode_set(mode='POSE')

    rest = {b.name: b.matrix_local.copy() for b in arm.bones}
    pbs = rig.pose.bones
    for pb in pbs:
        pb.rotation_mode = 'QUATERNION'
    R = BodyRadius(body)

    def assign(name, coll, ob=None, color=None):
        b = arm.bones[name]
        for c in list(b.collections):
            c.unassign(b)
        arm.collections[coll].assign(b)
        pb = pbs[name]
        if ob is not None:
            to_local(ob, rest[name])
            pb.custom_shape = ob
            pb.use_custom_shape_bone_size = False
            if hasattr(pb, 'custom_shape_wire_width'):
                pb.custom_shape_wire_width = 2.0
            b.show_wire = True
        col = color or side_color(name)
        for target in (b.color, pb.color):
            target.palette = 'CUSTOM'
            target.custom.normal = col
            target.custom.select = tuple(min(1.0, c * 0.5 + 0.6) for c in col)
            target.custom.active = (1.0, 1.0, 1.0)

    # --- 몸통·목·머리·꼬리 원 (몸 둘레에 맞춤)
    for nm in BODY_FK:
        b = arm.bones[nm]
        h, t = b.head_local, b.tail_local
        ax = (t - h).normalized()
        mid = (h + t) / 2
        if nm == 'root':
            loops = [circle_pts(Vector((0, -0.03, 0.002)), Vector((0, 0, 1)), 0.32, 64)]
            arrow = [(Vector((0, -0.36, 0.002)), Vector((0.03, -0.32, 0.002))), (Vector((0, -0.36, 0.002)), Vector((-0.03, -0.32, 0.002)))]
            ob = make_widget('WGT_' + nm, loops, arrow)
        elif nm == 'head':
            r = R.around(h + ax * 0.03, ax, 0.01, cap=0.06) * 1.15
            ob = make_widget('WGT_' + nm, [circle_pts(h + ax * 0.03, ax, r)])
        elif nm in ('jaw',):
            ob = make_widget('WGT_' + nm, [circle_pts(t, ax, 0.012, 16)])
        elif nm.startswith('ear'):
            ob = make_widget('WGT_' + nm, [circle_pts(t, ax, 0.008, 12)])
        elif nm.startswith('scapula'):
            # 견갑골: 어깨 위 납작한 상자
            s = 1 if nm.endswith('_L') else -1
            c = h + Vector((s * 0.015, 0, 0.012))
            loops, segs = box_pts(c - Vector((0.012, 0.025, 0.004)), c + Vector((0.012, 0.025, 0.004)))
            ob = make_widget('WGT_' + nm, loops, segs)
        elif nm.startswith('tail'):
            r = max(0.008, R.around(mid, ax, 0.006, cap=0.025) * 1.3)
            ob = make_widget('WGT_' + nm, [circle_pts(mid, ax, r, 20)])
        else:
            scale = 1.25 if nm in ('pelvis', 'chest') else 1.12
            r = R.around(mid, ax, 0.008, cap=0.06 if nm.startswith('neck') else 0.075) * scale
            ob = make_widget('WGT_' + nm, [circle_pts(mid, ax, r)])
        assign(nm, '몸 (FK)', ob)
    for nm in ('eye_L', 'eye_R'):
        assign(nm, '눈')

    # --- 다리
    for leg, (up, lo, mt, toe) in LEGS.items():
        side = COL_L if leg[0] == 'L' else COL_R
        for nm in (up, lo, mt):
            b = arm.bones[nm]
            h, t = b.head_local, b.tail_local
            ax = (t - h).normalized()
            r = R.around((h + t) / 2, ax, 0.006, cap=0.035) * 1.2
            # 허벅지·위팔은 IK 에서도 보인다: 돌리면 무릎/팔꿈치 방향이 바뀐다 (IK 가 그 자세에서 출발)
            assign(nm, '다리 IK' if nm == up else '다리 FK', make_widget('WGT_' + nm, [circle_pts((h + t) / 2, ax, r, 20)]))
        b = arm.bones[toe]
        assign(toe, '다리 IK', make_widget('WGT_' + toe, [circle_pts(b.tail_local, b.tail_local - b.head_local, 0.012, 16)]))
        # 발 상자: 발 볼 아래 바닥까지
        pn = 'CTL_paw_' + leg
        ball = arm.bones[pn].head_local
        lo3 = Vector((ball.x - 0.022, ball.y - 0.035, 0.0))
        hi3 = Vector((ball.x + 0.022, ball.y + 0.03, ball.z + 0.022))
        loops, segs = box_pts(lo3, hi3)
        assign(pn, '다리 IK', make_widget('WGT_' + pn, loops, segs), side)
        assign('MCH_' + mt, '도우미')

        # 제약: 아래 뼈 IK (2마디, 극 목표 없음 — 지금 FK 자세에서 출발해 가장 적게 움직인다.
        #   그래서 발 상자가 게임 자리에 있으면 게임 포즈 그대로), 발허리는 MCH 를 그대로 따름
        pb_lo = pbs[lo]
        ik = pb_lo.constraints.new('IK')
        ik.name = 'CR_IK'
        ik.target, ik.subtarget = rig, 'MCH_' + mt
        ik.chain_count = 2
        ik.use_stretch = False
        ik.iterations = 500
        ct = pbs[mt].constraints.new('COPY_TRANSFORMS')
        ct.name = 'CR_발'
        ct.target, ct.subtarget = rig, 'MCH_' + mt
        pbp = pbs[pn]
        pbp['ik'] = 1.0
        ui = pbp.id_properties_ui('ik')
        ui.update(min=0.0, max=1.0, soft_min=0.0, soft_max=1.0, description='1 = 발 상자(IK), 0 = 변형 뼈 직접(FK)')
        for con in (ik, ct):
            d = con.driver_add('influence').driver
            d.type = 'AVERAGE'
            var = d.variables.new()
            var.name = 'ik'
            var.targets[0].id = rig
            var.targets[0].data_path = f'pose.bones["{pn}"]["ik"]'
        pbp.lock_scale = (True, True, True)

    arm.collections['도우미'].is_visible = False
    arm.collections['다리 FK'].is_visible = False
    arm.collections['눈'].is_visible = False
    arm.display_type = 'WIRE'
    rig.show_in_front = True
    arm.show_bone_colors = True


# ---------------------------------------------------------------- BAKE_ → 컨트롤 키

def action_cb(act):
    for layer in act.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                return cb
    return None


def bone_fcurves(cb):
    curves = {}
    for fc in cb.fcurves:
        p = fc.data_path
        if p.startswith('pose.bones["'):
            nm = p.split('"')[1]
            prop = p.rsplit('.', 1)[1]
            curves.setdefault(nm, {})[(prop, fc.array_index)] = fc
    return curves


def fk_world(rig, curves, frame, rest, order, connected):
    """BAKE 곡선만으로 변형 뼈 포즈(아마추어 공간)를 계산 (제약 없음 = 게임 포즈)"""
    out = {}
    for nm in order:
        c = curves.get(nm, {})
        ev = lambda prop, i, d: c[(prop, i)].evaluate(frame) if (prop, i) in c else d
        q = Quaternion([ev('rotation_quaternion', i, 1.0 if i == 0 else 0.0) for i in range(4)]).normalized()
        loc = Vector([ev('location', i, 0.0) for i in range(3)])
        if connected[nm]:
            loc = Vector()
        basis = Matrix.Translation(loc) @ q.to_matrix().to_4x4()
        par = rig.data.bones[nm].parent
        if par:
            out[nm] = out[par.name] @ rest[par.name].inverted() @ rest[nm] @ basis
        else:
            out[nm] = rest[nm] @ basis
    return out


def bake_controls(rig, act):
    cb = action_cb(act)
    if cb is None:
        return
    for fc in list(cb.fcurves):
        if fc.data_path.startswith(('pose.bones["CTL_', 'pose.bones["MCH_')):
            cb.fcurves.remove(fc)
    bones = rig.data.bones
    rest = {b.name: b.matrix_local.copy() for b in bones}
    order = [b.name for b in bones if not b.name.startswith(('CTL_', 'MCH_'))]  # bones 는 부모가 먼저 나온다
    connected = {b.name: b.use_connect for b in bones}
    n = int(act.get('bake_frames', act.frame_range[1]))
    keys = {}  # (뼈, 속성, 축) → 값들
    prevq = {}
    curves = bone_fcurves(cb)
    for f in range(1, n + 1):
        W = fk_world(rig, curves, f, rest, order, connected)
        root_w = W['root']
        for leg, (up, lo, mt, toe) in LEGS.items():
            pn = 'CTL_paw_' + leg
            # 발 상자: MCH(=발허리 자리)가 발허리 포즈와 같도록
            paw_w = W[mt] @ rest[mt].inverted() @ rest[pn]
            basis = (root_w @ rest['root'].inverted() @ rest[pn]).inverted() @ paw_w
            t, q, _s = basis.decompose()
            if pn in prevq and prevq[pn].dot(q) < 0:
                q.negate()
            prevq[pn] = q
            for i in range(3):
                keys.setdefault((pn, 'location', i), []).append(t[i])
            for i in range(4):
                keys.setdefault((pn, 'rotation_quaternion', i), []).append(q[i])
    for (nm, prop, i), vals in keys.items():
        fc = cb.fcurves.new(f'pose.bones["{nm}"].{prop}', index=i, group_name='CTL_' + nm.split('_')[-1])
        if max(vals) - min(vals) < 1e-7:
            vals = vals[:1]
        fc.keyframe_points.add(len(vals))
        co = []
        for j, v in enumerate(vals):
            co += [j + 1, v]
        fc.keyframe_points.foreach_set('co', co)
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
        fc.update()


def check(rig, act, frames):
    """IK 로 만든 포즈가 게임 포즈(IK 끔)와 얼마나 다른지"""
    ad = rig.animation_data_create()
    old = (ad.action, list(t.mute for t in ad.nla_tracks))
    for t in ad.nla_tracks:
        t.mute = True
    ad.action = act
    if len(act.slots):
        ad.action_slot = act.slots[0]
    paws = ['CTL_paw_' + k for k in LEGS]
    sc = bpy.context.scene
    worst_p, worst_a = 0.0, 0.0
    for f in frames:
        res = []
        for v in (0.0, 1.0):
            for pn in paws:
                rig.pose.bones[pn]['ik'] = v
            rig.update_tag()
            sc.frame_set(f)
            bpy.context.view_layer.update()
            res.append({nm: rig.pose.bones[nm].matrix.copy() for nm in sum((list(x[:4]) for x in LEGS.values()), [])})
        for nm in res[0]:
            a, b = res[0][nm], res[1][nm]
            tip = Vector((0, rig.data.bones[nm].length, 0))
            worst_p = max(worst_p, (a.translation - b.translation).length, (a @ tip - b @ tip).length)
            ang = a.to_quaternion().rotation_difference(b.to_quaternion()).angle
            worst_a = max(worst_a, min(ang, 2 * math.pi - ang))
    for pn in paws:
        rig.pose.bones[pn]['ik'] = 1.0
    ad.action = old[0]
    for t, m in zip(ad.nla_tracks, old[1]):
        t.mute = m
    return worst_p, math.degrees(worst_a)


def bake_all(rig, verbose=True):
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if act.name.startswith('BAKE_'):
            bake_controls(rig, act)
            if verbose:
                n = int(act.get('bake_frames', act.frame_range[1]))
                p, a = check(rig, act, sorted({1, n // 4, n // 2, 3 * n // 4, n}))
                print(f'  {act.name}: 컨트롤 키 {n} 프레임, IK 포즈 ↔ 게임 포즈 최대 {p * 100:.2f}cm / {a:.2f}°')


def main():
    rig = bpy.data.objects.get('RIG_Cat')
    if rig is None:
        raise RuntimeError('RIG_Cat 이 없습니다')
    print('컨트롤 리그 만들기:')
    build(rig)
    bake_all(rig)
    # 파일 안의 '고양이' 패널도 새 것으로 (IK 스위치)
    src = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blender_cat_panel.py')
    txt = bpy.data.texts.get('cat_panel.py')
    if txt and os.path.exists(src):
        txt.from_string(open(src, encoding='utf-8').read())
        try:
            exec(compile(txt.as_string(), 'cat_panel.py', 'exec'), {'__name__': '__main__'})
        except Exception as e:
            print('  패널 등록 실패:', e)
    clip = bpy.context.scene.get('cat_clip')
    if clip:
        try:
            bpy.ops.cat.show_clip(clip=clip)
        except Exception:
            pass  # 패널이 아직 안 켜졌으면 (명령줄) 넘어간다
    if bpy.app.background and bpy.data.filepath:
        bpy.ops.wm.save_mainfile(compress=True)
        print('저장:', bpy.data.filepath)


if __name__ == '__main__':
    main()
