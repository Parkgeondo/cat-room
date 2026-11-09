"""
게임 고양이 뼈대 → Blender 아마추어(RIG_Cat) + 제자리걸음 한 주기 동작(Walk_InPlace) 만들기.

Blender 에서: Scripting 탭 → 이 파일 열기 → Run Script.  (이미 있으면 RIG_Cat 과 Walk_InPlace 를 새로 만든다)
뒤이어 Blender 에서 동작을 다듬고 tools/blender_export_walk.py 로 게임 키 포즈(src/cat/walk_keys.json)를 내보낸다.

- 좌표: 게임(three.js, Y 위, 고양이 +Z 정면) → Blender(Z 위, 고양이 −Y 정면, 왼쪽 = +X)
- 뼈 두께(B-Bone 표시) = 게임 캡슐 반지름 → 아마추어만으로 캡슐 고양이처럼 보인다
- 걷기: 24 프레임 한 주기, 왼뒤 0 → 왼앞 0.25 → 오른뒤 0.5 → 오른앞 0.75, 디딤 65%
  - 디딤: 발바닥이 바닥(1.2cm)을 따라 일정하게 뒤로 (러닝머신), 손/발허리 각은 게임에서 잰 값, 나머지는 IK
  - 스윙: 키 포즈(아래 FRONT_SWING/HIND_SWING) + '뗀 자리 → 착지점' 보정 후 IK (게임과 같은 방식)
  - 앞다리 견갑골은 게임과 같이 발을 따라 돌고(±) 다리가 당겨지면 아래로 미끄러진다(±1.8cm)
- 박자 정보는 RIG_Cat 사용자 속성(walk_cycle_frames, walk_duty, walk_phase_*)에 남긴다
"""
import bpy
import json
import math
from mathutils import Vector, Matrix

# 게임 CAT_BONE_DEFS 를 실행 중인 게임에서 뽑은 값 (이름, 부모, 머리, 꼬리 — 게임 좌표)
BONES = json.loads('''[["root",null,[0,0,0.0166],[0,0,0.1]],["pelvis","root",[0,0.245,-0.13],[0,0.255,-0.08]],["spine_01","pelvis",[0,0.255,-0.08],[0,0.262,-0.0237]],["spine_02","spine_01",[0,0.262,-0.0237],[0,0.264,0.0327]],["spine_03","spine_02",[0,0.264,0.0327],[0,0.26,0.085]],["chest","spine_03",[0,0.26,0.085],[0,0.255,0.15]],["neck_01","chest",[0,0.255,0.15],[0,0.276,0.188]],["neck_02","neck_01",[0,0.276,0.188],[0,0.3,0.22]],["head","neck_02",[0,0.3,0.22],[0,0.29,0.305]],["jaw","head",[0,0.284,0.232],[0,0.27,0.29]],["ear_L_01","head",[0.022,0.326,0.236],[0.03,0.35,0.234]],["ear_L_02","ear_L_01",[0.03,0.35,0.234],[0.034,0.368,0.231]],["eye_L","head",[0.021,0.309,0.282],[0.021,0.309,0.294]],["scapula_L","chest",[0.034,0.268,0.1],[0.04,0.205,0.14]],["upperarm_L","scapula_L",[0.04,0.205,0.14],[0.04,0.12,0.103]],["forearm_L","upperarm_L",[0.04,0.12,0.103],[0.038,0.032,0.118]],["hand_L","forearm_L",[0.038,0.032,0.118],[0.036,0.012,0.128]],["fingers_L","hand_L",[0.036,0.012,0.128],[0.036,0.008,0.15]],["thigh_L","pelvis",[0.045,0.226,-0.136],[0.047,0.137,-0.07]],["shin_L","thigh_L",[0.047,0.137,-0.07],[0.045,0.075,-0.165]],["foot_L","shin_L",[0.045,0.075,-0.165],[0.042,0.012,-0.14]],["toes_L","foot_L",[0.042,0.012,-0.14],[0.042,0.008,-0.115]],["ear_R_01","head",[-0.022,0.326,0.236],[-0.03,0.35,0.234]],["ear_R_02","ear_R_01",[-0.03,0.35,0.234],[-0.034,0.368,0.231]],["eye_R","head",[-0.021,0.309,0.282],[-0.021,0.309,0.294]],["scapula_R","chest",[-0.034,0.268,0.1],[-0.04,0.205,0.14]],["upperarm_R","scapula_R",[-0.04,0.205,0.14],[-0.04,0.12,0.103]],["forearm_R","upperarm_R",[-0.04,0.12,0.103],[-0.038,0.032,0.118]],["hand_R","forearm_R",[-0.038,0.032,0.118],[-0.036,0.012,0.128]],["fingers_R","hand_R",[-0.036,0.012,0.128],[-0.036,0.008,0.15]],["thigh_R","pelvis",[-0.045,0.226,-0.136],[-0.047,0.137,-0.07]],["shin_R","thigh_R",[-0.047,0.137,-0.07],[-0.045,0.075,-0.165]],["foot_R","shin_R",[-0.045,0.075,-0.165],[-0.042,0.012,-0.14]],["toes_R","foot_R",[-0.042,0.012,-0.14],[-0.042,0.008,-0.115]],["tail_01","pelvis",[0,0.25,-0.165],[0,0.244,-0.1944]],["tail_02","tail_01",[0,0.244,-0.1944],[0,0.2363,-0.2234]],["tail_03","tail_02",[0,0.2363,-0.2234],[0,0.2269,-0.2519]],["tail_04","tail_03",[0,0.2269,-0.2519],[0,0.2158,-0.2797]],["tail_05","tail_04",[0,0.2158,-0.2797],[0,0.203,-0.3069]],["tail_06","tail_05",[0,0.203,-0.3069],[0,0.1886,-0.3332]],["tail_07","tail_06",[0,0.1886,-0.3332],[0,0.1727,-0.3586]],["tail_08","tail_07",[0,0.1727,-0.3586],[0,0.1552,-0.383]],["tail_09","tail_08",[0,0.1552,-0.383],[0,0.1364,-0.4064]],["tail_10","tail_09",[0,0.1364,-0.4064],[0,0.1161,-0.4285]]]''')
RADIUS = {'root': 0.004, 'pelvis': 0.047, 'spine_01': 0.05, 'spine_02': 0.05, 'spine_03': 0.052, 'chest': 0.055, 'neck_01': 0.036,
          'neck_02': 0.032, 'head': 0.043, 'jaw': 0.013, 'scapula': 0.016, 'upperarm': 0.019, 'forearm': 0.0145, 'hand': 0.0115,
          'fingers': 0.0155, 'thigh': 0.028, 'shin': 0.0165, 'foot': 0.0115, 'toes': 0.016, 'ear': 0.012, 'eye': 0.0105}

FRONT_STANCE_C = [0.68, 0.635, 0.606, 0.578, 0.519, 0.439, 0.361, 0.292, 0.23, 0.166, 0.062, -0.073, -0.2]
HIND_STANCE_C = [0.653, 0.612, 0.574, 0.533, 0.489, 0.433, 0.363, 0.263, 0.119, -0.04, -0.197, -0.335, -0.44]
# (u, 위 마디, 가운데 마디, 손/발허리) — 처음 손으로 넣은 키 포즈 (src/cat/walkKeys.ts 의 HAND_* 와 같음)
FRONT_SWING = [(0.0, -0.7, -0.35, -0.2), (0.15, -0.95, -0.05, -1.25), (0.35, -0.9, 0.4, -1.45), (0.55, -0.5, 0.9, -0.85),
               (0.75, -0.05, 1.05, 0.15), (0.9, 0.18, 0.8, 0.7), (1.0, 0.15, 0.6, 0.68)]
HIND_SWING = [(0.0, 0.29, -1.04, -0.44), (0.2, 0.35, -1.25, -0.7), (0.45, 0.7, -1.15, -0.35), (0.7, 1.0, -0.75, 0.35),
              (0.88, 1.05, -0.4, 0.62), (1.0, 0.92, -0.42, 0.65)]
PAW_H = 0.012
TD = {'F': 0.077, 'H': 0.082}
LO = {'F': -0.096, 'H': -0.095}
CYCLE = 24
DUTY = 0.65
PHASE = {'LH': 0.0, 'LF': 0.25, 'RH': 0.5, 'RF': 0.75}
CHAINS = {'LF': ['upperarm_L', 'forearm_L', 'hand_L', 'fingers_L'], 'RF': ['upperarm_R', 'forearm_R', 'hand_R', 'fingers_R'],
          'LH': ['thigh_L', 'shin_L', 'foot_L', 'toes_L'], 'RH': ['thigh_R', 'shin_R', 'foot_R', 'toes_R']}
SCAP = {'LF': 'scapula_L', 'RF': 'scapula_R'}
DIGIT_FLAT = 1.45


def conv(p):
    return Vector((p[0], -p[2], p[1]))


def radius(n):
    if n in RADIUS:
        return RADIUS[n]
    if n.startswith('tail_'):
        i = int(n[5:])
        return 0.017 + (0.0105 - 0.017) * (i - 1) / 9
    return RADIUS.get(n.split('_')[0], 0.01)


def build_rig():
    scene = bpy.context.scene
    col = bpy.data.collections.get('CAT_RIG')
    if col is None:
        col = bpy.data.collections.new('CAT_RIG')
        scene.collection.children.link(col)
    old = bpy.data.objects.get('RIG_Cat')
    if old is not None:
        a = old.data
        bpy.data.objects.remove(old, do_unlink=True)
        if a and a.users == 0:
            bpy.data.armatures.remove(a)
    arm = bpy.data.armatures.new('RIG_Cat')
    arm.display_type = 'BBONE'
    obj = bpy.data.objects.new('RIG_Cat', arm)
    col.objects.link(obj)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for name, parent, h, t in BONES:
        b = eb.new(name)
        b.head = conv(h)
        b.tail = conv(t)
        r = radius(name)
        b.bbone_x = r
        b.bbone_z = r
    for name, parent, h, t in BONES:
        if parent:
            b = eb[name]
            p = eb[parent]
            b.parent = p
            b.use_connect = (p.tail - b.head).length < 1e-5
    bpy.ops.armature.select_all(action='SELECT')
    bpy.ops.armature.calculate_roll(type='GLOBAL_POS_X')  # 로컬 X = 옆 → X 축 회전이 앞뒤로 접기
    bpy.ops.object.mode_set(mode='POSE')
    for pb in obj.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    bpy.ops.object.mode_set(mode='OBJECT')
    return obj


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def sample_list(tab, x):
    x = max(0.0, min(len(tab) - 1.0, x))
    i = min(len(tab) - 2, int(x))
    return lerp(tab[i], tab[i + 1], x - i)


def sample_keys(keys, u):
    if u <= keys[0][0]:
        return list(keys[0][1:])
    if u >= keys[-1][0]:
        return list(keys[-1][1:])
    n = len(keys)
    i = 0
    while i < n - 2 and keys[i + 1][0] < u:
        i += 1
    k0, k1, k2, k3 = keys[max(0, i - 1)], keys[i], keys[i + 1], keys[min(n - 1, i + 2)]
    h = k2[0] - k1[0]
    t = (u - k1[0]) / h
    t2, t3 = t * t, t * t * t
    h00, h10, h01, h11 = 2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2
    out = []
    for k in (1, 2, 3):
        m1 = (k2[k] - k0[k]) / max(1e-6, k2[0] - k0[0]) * h
        m2 = (k3[k] - k1[k]) / max(1e-6, k3[0] - k1[0]) * h
        out.append(h00 * k1[k] + h10 * m1 + h01 * k2[k] + h11 * m2)
    return out


def build_walk(obj):
    arm = obj.data
    scene = bpy.context.scene
    J0, LEN, S0 = {}, {}, {}
    for leg, ch in CHAINS.items():
        hb = arm.bones[ch[0]].head_local
        J0[leg] = (-hb.y, hb.z)
        LEN[leg] = [arm.bones[n].length for n in ch[:3]]
        if leg in SCAP:
            sb = arm.bones[SCAP[leg]].head_local
            S0[leg] = (-sb.y, sb.z)

    def joint(leg, pf, pu):
        if leg not in SCAP:
            return J0[leg], None, None
        sf, su = S0[leg]
        jf, ju = J0[leg]
        slide = max(-1.0, min(1.0, (0.258 - math.hypot(pf - sf, pu - su)) / 0.06))
        su2 = su + slide * 0.018
        psi = max(-0.6, min(0.7, 3.0 * (pf - sf - 0.028)))
        vf, vu = jf - sf, ju - su
        L = math.hypot(vf, vu)
        th = math.atan2(vf, -vu) + psi
        return (sf + L * math.sin(th), su2 - L * math.cos(th)), th, (sf, su2)

    def fk(J, leg, a, b, c):
        la, lb, lc = LEN[leg]
        return (J[0] + la * math.sin(a) + lb * math.sin(b) + lc * math.sin(c),
                J[1] - la * math.cos(a) - lb * math.cos(b) - lc * math.cos(c))

    def ik(J, leg, pf, pu, c):
        la, lb, lc = LEN[leg]
        jf, ju = J
        wf, wu = pf - lc * math.sin(c), pu + lc * math.cos(c)
        df, du = wf - jf, wu - ju
        d = max(1e-6, min(la + lb - 1e-4, math.hypot(df, du)))
        phi = math.atan2(df, -du)
        al = math.acos(max(-1.0, min(1.0, (la * la + d * d - lb * lb) / (2 * la * d))))
        a = phi - al if leg.endswith('F') else phi + al  # 팔꿈치는 뒤로, 무릎은 앞으로
        ef, eu = jf + la * math.sin(a), ju - la * math.cos(a)
        return a, math.atan2(wf - ef, -(wu - eu))

    def leg_pose(leg, p):
        kind = 'F' if leg.endswith('F') else 'H'
        jf0 = J0[leg][0]
        tdf, lof = jf0 + TD[kind], jf0 + LO[kind]
        if p < DUTY:
            st = p / DUTY
            pf, pu = lerp(tdf, lof, st), PAW_H
            c = sample_list(FRONT_STANCE_C if kind == 'F' else HIND_STANCE_C, st * 12)
            J, sth, sp = joint(leg, pf, pu)
            a, b = ik(J, leg, pf, pu, c)
            return [a, b, c, DIGIT_FLAT], sth, sp
        u = (p - DUTY) / (1 - DUTY)
        keys = FRONT_SWING if kind == 'F' else HIND_SWING
        ka, kb, kc = sample_keys(keys, u)
        J, sth, sp = joint(leg, lerp(lof, tdf, smooth(u)), PAW_H + 0.03)
        A, A0, A1 = fk(J, leg, ka, kb, kc), fk(J, leg, *keys[0][1:]), fk(J, leg, *keys[-1][1:])
        w = smooth(u)
        pf = A[0] + (lof - A0[0]) * (1 - w) + (tdf - A1[0]) * w
        pu = max(PAW_H, A[1] + (PAW_H - A0[1]) * (1 - w) + (PAW_H - A1[1]) * w)
        a, b = ik(J, leg, pf, pu, kc)
        return [a, b, kc, lerp(DIGIT_FLAT, kc + 0.9, math.sin(math.pi * u))], sth, sp

    X = Vector((1, 0, 0))

    def set_dir(pb, th, head=None):
        y = Vector((0.0, -math.sin(th), -math.cos(th)))
        x = (X - y * X.dot(y)).normalized()
        z = x.cross(y)
        m = Matrix(((x.x, y.x, z.x, 0), (x.y, y.y, z.y, 0), (x.z, y.z, z.z, 0), (0, 0, 0, 1)))
        m.translation = head if head is not None else pb.matrix.translation
        pb.matrix = m
        bpy.context.view_layer.update()

    act = bpy.data.actions.get('Walk_InPlace')
    if act is not None:
        bpy.data.actions.remove(act)
    if obj.animation_data is None:
        obj.animation_data_create()
    act = bpy.data.actions.new('Walk_InPlace')
    act.use_fake_user = True
    obj.animation_data.action = act
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in obj.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()
    for f in range(CYCLE + 1):
        p0 = (f % CYCLE) / CYCLE
        for leg, chain in CHAINS.items():
            angs, sth, sp = leg_pose(leg, (p0 - PHASE[leg]) % 1.0)
            if sth is not None:
                spb = obj.pose.bones[SCAP[leg]]
                set_dir(spb, sth, Vector((arm.bones[SCAP[leg]].head_local.x, -sp[0], sp[1])))
                spb.keyframe_insert('rotation_quaternion', frame=f + 1, group=SCAP[leg])
                spb.keyframe_insert('location', frame=f + 1, group=SCAP[leg])
            for name, th in zip(chain, angs):
                pb = obj.pose.bones[name]
                set_dir(pb, th)
                pb.keyframe_insert('rotation_quaternion', frame=f + 1, group=name)
    bpy.ops.object.mode_set(mode='OBJECT')
    fcs = []
    try:
        fcs = list(act.fcurves)
    except Exception:  # Blender 5 의 레이어 동작
        for layer in getattr(act, 'layers', []):
            for strip in layer.strips:
                for cb in strip.channelbags:
                    fcs.extend(cb.fcurves)
    for fc in fcs:
        if not any(m.type == 'CYCLES' for m in fc.modifiers):
            fc.modifiers.new('CYCLES')
    scene.frame_start = 1
    scene.frame_end = CYCLE
    scene.render.fps = 24
    obj['walk_cycle_frames'] = CYCLE
    obj['walk_duty'] = DUTY
    for k, v in PHASE.items():
        obj['walk_phase_' + k] = v
    scene.frame_set(1)


if __name__ == '__main__':
    rig = build_rig()
    build_walk(rig)
    print('RIG_Cat + Walk_InPlace 완료')
