"""
CLIP_walk 의 발 상자(CTL_paw_*) 곡선을 표(아래 숫자)로 다시 만든다 — 실제 고양이 걷는 영상에 맞춰 보정.

참고 영상: 얼음 위를 걷는 고양이 옆모습 (youtu.be/W7PSBrzP44I, 1.6~3.9초를 1/15초 간격으로 보고 잼)
  - 한 주기 약 0.74초. 앞발·뒷발 모두 주기의 약 2/3 를 디딘다 (스윙 약 0.25초)
      ← 고치기 전 CLIP_walk: 뒷발 디딤 40% (60% 동안 떠 있음), 딛는 곳 엉덩관절 7.8cm 앞 → 떼는 곳 3.2cm 뒤
  - 뒷발: 엉덩이 조금 앞에 딛고, 다리가 뒤로 쭉 펴질 때까지 밀다가(엉덩관절 약 12cm 뒤) 뗀다. 낮게(2~3cm) 빨리 넘긴다.
      딛는 곳은 같은 쪽 앞발이 막 떠난 자리 근처
  - 앞발: 떼면 손목을 깊이 접어 발이 아래로 늘어지고(발 높이 4~5cm), 다리를 곧게 뻗어 어깨 약 9cm 앞에 딛는다
      ← 고치기 전: 발 높이 2cm, 앞으로 갔다가 3.6cm 되돌아와 디딤
  - 뒷발이 닿을 무렵 같은 쪽 앞발이 뜬다 (왼뒤 → 왼앞 → 오른뒤 → 오른앞, 1/4 주기씩) — 이건 원래 맞았다

쓰는 법:  blender -b blender/cat_tabby_rig_retopo.blend --python tools/blender_walk_paws.py     (저장까지, 그다음 클립 내보내기)
          아래 표를 고치고 다시 돌려도 된다 (발 상자 키는 통째로 새로 쓴다 — 손으로 넣은 발 상자 키는 사라진다)

만드는 것
  - CTL_paw_LF / LH: 표대로. 디딤 = 틀과 같이 뒤로 일직선(프레임마다 보폭/66), 스윙 = 키 7개를 베지어로.  RF / RH = 좌우 반전 + 반 주기(33프레임)
  - 뒷다리 뼈(허벅지·정강이·발허리·발가락)의 FK 키: 디딤/스윙 길이가 바뀐 만큼 시간축만 늘리고 줄인다
    (IK 의 출발 자세 = 무릎 방향, 발가락 말기 — 디딤 때 것은 디딤에, 스윙 때 것은 스윙에 오게)
  - 몸통·목·머리·꼬리 키는 건드리지 않는다
"""
import math
import os
import shutil
import time

import bpy
from mathutils import Euler, Quaternion

N = 66  # 한 주기 프레임 (67 = 1)

# 다리마다: t0 = 딛는 프레임, stance = 디딤 프레임 수, y_td = 딛는 순간 발 상자 위치(앞 +, m), 그 밖은 상자 로컬 값
#   x: 디딤 때 / 스윙 한가운데 더하기 (+ = 몸 가운데 쪽), z0 = 디딤 높이
#   swing_*: (스윙 진행도 u, 값) — y 는 뗀 자리(0) → 딛는 자리(1) 비율, z 는 디딤 높이 위로 (m), rx = 발 상자 기울기(°, − = 발꿈치 들림·발끝 아래)
#   stance_rx: (디딤 진행도 s, °)
HIND = dict(
    # 발허리(뒤꿈치 → 발 볼) 각도는 이 값으로 뗄 때 104°, 스윙 초반 124° (90° = 수직).
    # 11/22 에 수직을 안 넘는 값도 해 봤다: y_td 0.050 (디딤 2.5cm 앞으로), stance_rx 끝 −18, swing_rx 최저 −27 → 뗄 때 80°, 스윙 89°.
    # 게임에서 비교해 보고 지금 값(아래)이 낫다고 해서 되돌림
    t0=1, stance=44, y_td=0.025, x=0.0185, x_swing=0.005, z0=-0.0028, ry=-3.7, rz=-2.5,
    swing_y=[(0, 0), (0.15, 0.04), (0.3, 0.2), (0.5, 0.52), (0.7, 0.82), (0.85, 0.96), (1, 1)],
    swing_z=[(0, 0), (0.15, 0.012), (0.3, 0.03), (0.5, 0.034), (0.7, 0.022), (0.85, 0.008), (1, 0)],
    swing_rx=[(0, -42), (0.15, -58), (0.3, -62), (0.5, -40), (0.7, -8), (0.85, 12), (1, 7)],
    stance_rx=[(0, 7), (0.3, 0), (0.55, -6), (0.75, -15), (0.9, -28), (1, -42)],
)
FRONT = dict(
    t0=19, stance=43, y_td=0.1101, x=0.0135, x_swing=0.0, z0=-0.0029, ry=1.8, rz=0.5,
    swing_y=[(0, 0), (0.15, 0.05), (0.3, 0.25), (0.5, 0.6), (0.7, 0.88), (0.85, 0.99), (1, 1)],
    swing_z=[(0, 0), (0.15, 0.02), (0.3, 0.04), (0.5, 0.037), (0.7, 0.021), (0.85, 0.008), (1, 0)],
    swing_rx=[(0, -38), (0.15, -58), (0.3, -70), (0.5, -40), (0.7, -5), (0.85, 15), (1, 13)],
    stance_rx=[(0, 13), (0.2, 11), (0.4, 3), (0.6, -9), (0.8, -20), (1, -38)],
)
LEGS = {'LH': (HIND, 0, 1), 'RH': (HIND, 33, -1), 'LF': (FRONT, 0, 1), 'RF': (FRONT, 33, -1)}
HIND_BONES = {'LH': ['thigh_L', 'shin_L', 'foot_L', 'toes_L'], 'RH': ['thigh_R', 'shin_R', 'foot_R', 'toes_R']}
# 지금 동작에 들어 있는 뒷다리 FK 키의 박자 (딛는 프레임, 디딤 프레임 수). 한 번 돌리면 동작의 사용자 속성에 새 값이 적힌다
OLD_HIND = {'LH': (1, 26), 'RH': (35, 27)}


def curve(keys, t):
    """(t, v) 점들 사이를 코사인으로 (경계 프레임 값을 구할 때만 쓴다 — 키는 점 자리에 그대로 들어간다)"""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0)
            return v0 + (v1 - v0) * (1 - math.cos(u * math.pi)) * 0.5
    return keys[-1][1]


def paw_at(P, step, p):
    """딛는 순간부터 p 프레임 뒤의 발 상자 값 (x, y, z, rx)"""
    ns = P['stance']
    nw = N - ns
    y_lift = P['y_td'] - step * ns
    if p <= ns:
        s = p / ns
        return P['x'], P['y_td'] - step * p, P['z0'], curve(P['stance_rx'], s)
    u = (p - ns) / nw
    return (P['x'] + P['x_swing'] * math.sin(math.pi * u), y_lift + (P['y_td'] - y_lift) * curve(P['swing_y'], u),
            P['z0'] + curve(P['swing_z'], u), curve(P['swing_rx'], u))


def channelbag(act):
    for layer in act.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                return cb
    raise RuntimeError('동작에 채널이 없습니다')


def write(cb, bone, prop, index, keys, group):
    """keys: [(frame, value, 'LINEAR' | 'BEZIER')]"""
    path = f'pose.bones["{bone}"].{prop}'
    old = cb.fcurves.find(path, index=index)
    if old:
        cb.fcurves.remove(old)
    fc = cb.fcurves.new(path, index=index, group_name=group)
    fc.keyframe_points.add(len(keys))
    for kp, (f, v, interp) in zip(fc.keyframe_points, keys):
        kp.co = (f, v)
        kp.interpolation = interp
        kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
    fc.update()


def main():
    rig = bpy.data.objects['RIG_Cat']
    act = bpy.data.actions['CLIP_walk']
    cb = channelbag(act)
    stride = float(act['clip_stride'])
    if not 0.15 < stride < 0.5:
        # 패널의 보폭 칸이 실수로 끌려 2m 가 넘는 값이 저장된 적이 있다 — 그대로 쓰면 발이 몸 밖 1m 로 간다
        raise RuntimeError(f'CLIP_walk 의 보폭(clip_stride)이 {stride:.3f}m 입니다 — 고양이 걸음은 0.2~0.4m. 값을 바로잡고 다시 돌리세요')
    step = stride / N

    # --- 뒷다리 FK 키: 시간축 늘리고 줄이기
    timing = dict(OLD_HIND)
    for part in str(act.get('clip_hind_timing', '')).split(','):
        if part.count(':') == 2:
            leg, a, b = part.split(':')
            timing[leg] = (int(a), int(b))
    for leg, names in HIND_BONES.items():
        P, shift, _side = LEGS[leg]
        t_new, ns_new = P['t0'] + shift, P['stance']
        t_old, ns_old = timing[leg]
        if (t_new, ns_new) == (t_old, ns_old):
            continue
        for fc in list(cb.fcurves):
            if not any(fc.data_path.startswith(f'pose.bones["{nm}"]') for nm in names):
                continue
            vals = []
            for f in range(1, N + 2):
                p = (f - t_new) % N
                q = p * ns_old / ns_new if p <= ns_new else ns_old + (p - ns_new) * (N - ns_old) / (N - ns_new)
                g = (t_old + q - 1) % N + 1
                vals.append(fc.evaluate(g))
            vals[-1] = vals[0]
            while len(fc.keyframe_points):
                fc.keyframe_points.remove(fc.keyframe_points[0], fast=True)
            fc.keyframe_points.add(len(vals))
            co = []
            for i, v in enumerate(vals):
                co += [i + 1, v]
            fc.keyframe_points.foreach_set('co', co)
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
            fc.update()
        timing[leg] = (t_new, ns_new)
    act['clip_hind_timing'] = ','.join(f'{k}:{a}:{b}' for k, (a, b) in timing.items())

    # --- 발 상자
    for leg, (P, shift, side) in LEGS.items():
        t0 = P['t0'] + shift
        ns = P['stance']
        nw = N - ns
        # 키 자리 (딛는 순간부터 잰 프레임): 디딤 진행도 표 + 스윙 진행도 표
        ps = sorted({round(s * ns) for s, _ in P['stance_rx']} | {ns + round(u * nw) for u, _ in P['swing_y']})
        frames = {}
        for p in ps:
            f = (t0 + p - 1) % N + 1
            frames[f] = p % N
        # 한 바퀴의 처음·끝 (1 = 67) 에도 키
        frames[1] = (1 - t0) % N
        rows = sorted(frames.items()) + [(N + 1, (1 - t0) % N)]
        loc = [[], [], []]
        rot = [[], [], [], []]
        prev = None
        for f, p in rows:
            x, y, z, rx = paw_at(P, step, p)
            # 이 키에서 다음 키까지 디딤이면 직선 (디딘 발이 미끄러지지 않게), 아니면 베지어
            interp = 'LINEAR' if p < ns else 'BEZIER'
            for i, v in enumerate((x * side, y, z)):
                loc[i].append((f, v, interp))
            q = Euler((math.radians(rx), math.radians(P['ry']), math.radians(P['rz'])), 'XYZ').to_quaternion()
            if side < 0:
                q = Quaternion((q.w, q.x, -q.y, -q.z))
            if prev is not None and prev.dot(q) < 0:
                q.negate()
            prev = q
            for i in range(4):
                rot[i].append((f, q[i], 'BEZIER'))
        bone = 'CTL_paw_' + leg
        for i in range(3):
            write(cb, bone, 'location', i, loc[i], bone)
        for i in range(4):
            write(cb, bone, 'rotation_quaternion', i, rot[i], bone)
        print(f'{bone}: 딛음 {t0} · 디딤 {ns}프레임 ({ns / N * 100:.0f}%) · 키 {len(rows)}개, '
              f'발 상자 앞뒤 {P["y_td"] * 100:.1f} → {(P["y_td"] - step * ns) * 100:.1f}cm')

    # --- 확인: 다리가 얼마나 펴지는지 (엉덩관절·어깨관절 → 발목·손목 / 두 마디 길이)
    ad = rig.animation_data
    for tr in ad.nla_tracks:
        tr.mute = True
    ad.action = act
    ad.action_slot = act.slots[0]
    ad.action_blend_type = 'REPLACE'
    sc = bpy.context.scene
    chains = {'LH': ('thigh_L', 'shin_L', 'foot_L'), 'RH': ('thigh_R', 'shin_R', 'foot_R'),
              'LF': ('upperarm_L', 'forearm_L', 'hand_L'), 'RF': ('upperarm_R', 'forearm_R', 'hand_R')}
    ext = {k: [9.0, 0.0] for k in chains}
    miss = {k: 0.0 for k in chains}
    pb = rig.pose.bones
    for f in range(1, N + 1):
        sc.frame_set(f)
        bpy.context.view_layer.update()
        for k, (a, b, c) in chains.items():
            full = rig.data.bones[a].length + rig.data.bones[b].length
            e = (pb[c].matrix.translation - pb[a].matrix.translation).length / full
            ext[k] = [min(ext[k][0], e), max(ext[k][1], e)]
            mch = pb['MCH_' + c]
            miss[k] = max(miss[k], (pb[c].matrix.translation - mch.matrix.translation).length)
    for k in chains:
        print(f'  {k}: 다리 펴짐 {ext[k][0] * 100:.0f}~{ext[k][1] * 100:.0f}%, 발목이 발 상자에 못 닿은 거리 최대 {miss[k] * 1000:.1f}mm')
    sc.frame_set(1)

    if bpy.app.background and bpy.data.filepath:
        path = bpy.data.filepath
        backup = path[:-6] + '_ckpt_before_walkpaws_' + time.strftime('%m%d_%H%M') + '.blend'
        shutil.copy2(path, backup)
        bpy.ops.wm.save_mainfile(compress=True)
        print('저장:', path, '· 전 상태 사본:', os.path.basename(backup))


main()
