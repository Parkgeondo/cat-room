"""
키프레임 클립 만들기: 지금까지 고친 걷기 (BAKE_walk + FIX_walk) → 제자리 걷기 한 주기 CLIP_walk (끊김 없는 루프).

왜: 구운 동작 위에 보정을 얹는 방식은 루프가 안 맞고(끝 ≠ 시작) 블렌더에서 보이는 대로 게임에 안 나온다.
    CLIP_ 동작은 혼자 서는 동작(아래에 BAKE 없음)이고, 게임이 그대로 재생한다 (tools/blender_export_clip.py → src/cat/clips.json).

쓰는 법 (한 번만 — 그 뒤로는 CLIP_walk 를 블렌더에서 직접 고친다)
  blender -b blender/cat_tabby_rig_retopo.blend --python tools/blender_make_clip.py            (저장까지 한다)
  이미 CLIP_walk 가 있으면 그만둔다. 버리고 다시 만들려면 끝에  -- --force

하는 일
  1. BAKE_walk 스트립을 Scale 1.1 (1~67 프레임 — FIX_walk 키를 넣었던 때의 상태)로 놓고 프레임마다 포즈를 읽는다
  2. 제자리로: 몸이 간 방향·거리(한 주기 = 보폭)를 재서, 프레임마다 '일정한 속도로 가는 틀'을 빼 준다
     → root 는 제자리(쉬는 자세), 몸의 앞뒤·좌우·위아래 흔들림은 pelvis 가 갖고, 디딘 발은 일정한 속도로 뒤로 간다
  3. 루프 닫기: 67프레임 − 1프레임 차이를 한 주기에 고르게 나눠 뺀다 (67 = 1 이 정확히 같아진다)
  4. 키: 변형 뼈 전부(다리 뼈는 IK 의 출발 자세 = 무릎·팔꿈치 방향) + 발 상자 CTL_paw_*. 직선으로 이어도 되는 키는 솎아 낸다
  5. 확인: CLIP_walk 만 켜고 다시 읽어 — 루프 차이, 디딘 발이 미끄러진 양, 원래 동작과의 차이를 찍는다

CLIP_walk 의 약속
  - 프레임 1 ~ N (N = 마지막 = 첫 프레임과 같은 자세). 게임은 1 ~ N−1 을 한 바퀴로 돈다
  - root 는 건드리지 않는다 (제자리). 고양이 정면은 −Y
  - 디딘 발은 +Y(뒤)로 프레임마다 보폭/(N−1) 씩 가야 게임에서 안 미끄러진다. 보폭 = 동작의 사용자 속성 clip_stride
"""
import math
import os
import shutil
import sys
import time

import bpy
from mathutils import Matrix, Quaternion, Vector

CLIP = 'walk'
SCALE = 1.1  # FIX_walk 를 만들 때 쓴 BAKE 스트립 배율 (61 → 67 프레임)
LOC_TOL = 0.0002  # 키 솎기: 위치 0.2mm
ROT_TOL = 0.0005  # 회전(쿼터니언 성분) ≈ 0.06°
LEGS = {
    'LH': ('thigh_L', 'shin_L', 'foot_L', 'toes_L'),
    'RH': ('thigh_R', 'shin_R', 'foot_R', 'toes_R'),
    'LF': ('upperarm_L', 'forearm_L', 'hand_L', 'fingers_L'),
    'RF': ('upperarm_R', 'forearm_R', 'hand_R', 'fingers_R'),
}


def rdp(vals, tol):
    """직선으로 이었을 때 tol 안에 드는 점은 버린다 → 남길 번호 집합"""
    n = len(vals)
    keep = {0, n - 1}
    stack = [(0, n - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        worst, wi = 0.0, -1
        for i in range(a + 1, b):
            e = abs(vals[i] - (vals[a] + (vals[b] - vals[a]) * (i - a) / (b - a)))
            if e > worst:
                worst, wi = e, i
        if worst > tol:
            keep.add(wi)
            stack += [(a, wi), (wi, b)]
    return keep


def channelbag(action, owner):
    slot = action.slots.new(id_type='OBJECT', name=owner.name)
    layer = action.layers.new('Layer')
    strip = layer.strips.new(type='KEYFRAME')
    return strip.channelbags.new(slot)


def read_poses(rig, names, frames):
    sc = bpy.context.scene
    out = []
    for f in frames:
        sc.frame_set(f)
        bpy.context.view_layer.update()
        out.append({n: rig.pose.bones[n].matrix.copy() for n in names})
    return out


def solo(rig, act):
    """이 동작만 (NLA 끔, 덮어쓰기)"""
    ad = rig.animation_data_create()
    for tr in ad.nla_tracks:
        tr.mute = True
    ad.action = act
    if len(act.slots):
        ad.action_slot = act.slots[0]
    ad.action_blend_type = 'REPLACE'
    ad.action_influence = 1.0


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    force = '--force' in argv
    rig = bpy.data.objects['RIG_Cat']
    sc = bpy.context.scene
    name = 'CLIP_' + CLIP
    if bpy.data.actions.get(name) and not force:
        print(f'{name} 가 이미 있습니다 — 그대로 둡니다 (다시 만들려면 -- --force)')
        return
    bake = bpy.data.actions['BAKE_' + CLIP]
    fix = bpy.data.actions['FIX_' + CLIP]
    bones = rig.data.bones
    rest = {b.name: b.matrix_local.copy() for b in bones}
    names = [b.name for b in bones if not b.name.startswith(('CTL_', 'MCH_'))]  # 부모가 먼저
    if (rig.matrix_world - Matrix.Identity(4)).to_3x3().median_scale > 1e-6 or rig.matrix_world.translation.length > 1e-6:
        raise RuntimeError('RIG_Cat 이 원점·기본 방향에 있어야 합니다')

    # --- 1. 원래 보던 상태로 읽기: BAKE 스트립(Scale 1.1) + FIX (Combine)
    ad = rig.animation_data_create()
    saved = {
        'action': ad.action, 'slot': ad.action_slot, 'blend': ad.action_blend_type, 'infl': ad.action_influence,
        'frame': sc.frame_current, 'start': sc.frame_start, 'end': sc.frame_end,
    }
    for tr in list(ad.nla_tracks):
        if tr.name == 'BAKE':
            ad.nla_tracks.remove(tr)
    tr = ad.nla_tracks.new()
    tr.name = 'BAKE'
    st = tr.strips.new(bake.name, 1, bake)
    if getattr(st, 'action_slot', None) is None and len(bake.slots):
        st.action_slot = bake.slots[0]
    st.blend_type = 'REPLACE'
    st.extrapolation = 'HOLD'
    st.scale = SCALE
    n = int(round(st.frame_end))  # 67
    ad.action = fix
    if len(fix.slots):
        ad.action_slot = fix.slots[0]
    ad.action_blend_type = 'COMBINE'
    ad.action_influence = 1.0
    for leg in LEGS:
        rig.pose.bones['CTL_paw_' + leg]['ik'] = 1.0
    src = read_poses(rig, names, range(1, n + 1))

    # --- 2. 제자리로
    travel = src[-1]['root'].translation - src[0]['root'].translation
    travel.z = 0
    stride = travel.length
    d = travel.normalized()
    R = Matrix.Rotation(math.atan2(d.x, -d.y), 4, 'Z')  # 쉬는 자세 정면(−Y) → 간 방향
    c = Vector()
    for i in range(n - 1):
        c += src[i]['root'].translation - d * (stride * i / (n - 1))
    c /= n - 1
    c.z = 0
    flat = []
    for i in range(n):
        Fi = (Matrix.Translation(c + d * (stride * i / (n - 1))) @ R).inverted()
        flat.append({nm: Fi @ src[i][nm] for nm in names})

    # 뼈마다 부모 기준 값 (root 는 쉬는 자세 그대로), 발 상자는 발허리 자리에서
    loc = {}
    rot = {}

    def push(nm, basis):
        t, q, _s = basis.decompose()
        rs = rot.setdefault(nm, [])
        if rs and rs[-1].dot(q) < 0:
            q.negate()
        rs.append(q)
        loc.setdefault(nm, []).append(t)

    for i in range(n):
        P = flat[i]
        for nm in names:
            if nm == 'root':
                continue
            par = bones[nm].parent
            if par is None or par.name == 'root':
                push(nm, rest[nm].inverted() @ P[nm])
            else:
                push(nm, rest[nm].inverted() @ rest[par.name] @ P[par.name].inverted() @ P[nm])
        for leg, (_up, _lo, mt, _toe) in LEGS.items():
            pn = 'CTL_paw_' + leg
            push(pn, rest[pn].inverted() @ (P[mt] @ rest[mt].inverted() @ rest[pn]))

    # --- 3. 루프 닫기
    print(f'{name}: {n} 프레임 (마지막 = 첫 프레임), 보폭 {stride * 100:.2f}cm, 속도 {stride / ((n - 1) / sc.render.fps) * 100:.1f}cm/s')
    gaps = []
    for nm in rot:
        qs, ts = rot[nm], loc[nm]
        dq = qs[-1].inverted() @ qs[0]
        if dq.w < 0:
            dq.negate()
        dt_ = ts[-1] - ts[0]
        gaps.append((2 * math.degrees(math.acos(min(1.0, abs(dq.w)))), dt_.length * 1000, nm))
        ident = Quaternion()
        for i in range(n):
            k = i / (n - 1)
            qs[i] = qs[i] @ ident.slerp(dq, k)
            ts[i] = ts[i] - dt_ * k
        qs[-1] = qs[0].copy()
        ts[-1] = ts[0].copy()
    gaps.sort(reverse=True)
    print('  루프 닫기 전 끝−시작 차이 (큰 것):', ', '.join(f'{nm} {a:.1f}°/{p:.1f}mm' for a, p, nm in gaps[:6]))

    # --- 4. 동작 쓰기
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    cb = channelbag(act, rig)
    total = 0

    def write(nm, prop, series, tol, group):
        nonlocal total
        dim = len(series[0])
        comps = [[v[k] for v in series] for k in range(dim)]
        keep = set()
        for vals in comps:
            keep |= rdp(vals, tol)
        idx = sorted(keep)
        for k in range(dim):
            fc = cb.fcurves.new(f'pose.bones["{nm}"].{prop}', index=k, group_name=group)
            fc.keyframe_points.add(len(idx))
            co = []
            for i in idx:
                co += [i + 1, comps[k][i]]
            fc.keyframe_points.foreach_set('co', co)
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
            fc.update()
        total += len(idx)
        return len(idx)

    # 키가 없는 채널은 마지막에 보던 동작의 값이 남는다 → root(제자리)와 모든 위치 채널에도 키를 넣어 둔다
    write('root', 'location', [Vector()] * n, LOC_TOL, 'root')
    write('root', 'rotation_quaternion', [Quaternion()] * n, ROT_TOL, 'root')
    counts = {}
    for nm in rot:
        ctl = nm.startswith('CTL_')  # 발 상자는 디딘 발이 미끄러지지 않게 촘촘히, 나머지는 손으로 고치기 좋게 성기게
        if not bones[nm].use_connect:
            write(nm, 'location', loc[nm], LOC_TOL if ctl else LOC_TOL * 2, nm)
        counts[nm] = write(nm, 'rotation_quaternion', rot[nm], ROT_TOL if ctl else ROT_TOL * 3, nm)
    act['clip_name'] = CLIP
    act['clip_frames'] = n
    act['clip_cyclic'] = True
    act['clip_stride'] = stride
    act.frame_range = (1, n)
    act.use_frame_range = True
    act.use_cyclic = True
    print(f'  키: 뼈 {len(rot)}개, 회전 키 평균 {sum(counts.values()) / len(counts):.0f}개/뼈 (발 상자 '
          + ', '.join(f'{k[-2:]} {v}' for k, v in counts.items() if k.startswith('CTL_')) + ')')

    # --- 5. 확인: CLIP 만 켜고 다시 읽기
    solo(rig, act)
    got = read_poses(rig, names, range(1, n + 1))
    worst_p = worst_a = 0.0
    wn = ''
    for nm in names:
        a, b = got[0][nm], got[-1][nm]
        p = (a.translation - b.translation).length
        ang = a.to_quaternion().rotation_difference(b.to_quaternion()).angle
        if p > worst_p:
            worst_p, wn = p, nm
        worst_a = max(worst_a, min(ang, 2 * math.pi - ang))
    print(f'  루프: 마지막 ↔ 첫 프레임 최대 {worst_p * 1000:.3f}mm ({wn}) / {math.degrees(worst_a):.3f}°')
    dev_p = dev_a = 0.0
    dn = ''
    for i in range(n):
        for nm in names:
            if nm == 'root':
                continue  # root 는 일부러 제자리에 둔 것
            a, b = got[i][nm], flat[i][nm]
            tip = Vector((0, bones[nm].length, 0))
            p = max((a.translation - b.translation).length, (a @ tip - b @ tip).length)
            if p > dev_p:
                dev_p, dn = p, f'{nm} f{i + 1}'
            ang = a.to_quaternion().rotation_difference(b.to_quaternion()).angle
            dev_a = max(dev_a, min(ang, 2 * math.pi - ang))
    print(f'  원래 동작(제자리로 옮긴 것)과 차이: 최대 {dev_p * 1000:.1f}mm ({dn}) / {math.degrees(dev_a):.1f}° (루프를 닫느라 나눠 뺀 만큼)')
    step = stride / (n - 1)
    for leg, (_up, _lo, _mt, toe) in LEGS.items():
        ys = [got[i][toe].translation for i in range(n)]
        # 디딤 = 발 볼이 낮고, 틀과 같이 뒤로(+Y) 가는 동안
        on = [ys[i].z < min(p.z for p in ys) + 0.004 and abs((ys[i + 1].y - ys[i].y) - step) < 0.0012 for i in range(n - 1)]
        slip = 0.0
        run0 = None
        for i in range(n - 1):
            if on[i]:
                if run0 is None:
                    run0 = i
                e = Vector((ys[i + 1].x - ys[run0].x, ys[i + 1].y - ys[run0].y - step * (i + 1 - run0)))
                slip = max(slip, e.length)
            else:
                run0 = None
        print(f'  {leg}: 디딤 {sum(on)}/{n - 1} 프레임 ({"".join("#" if o else "." for o in on)}), 디딘 동안 미끄러짐 최대 {slip * 1000:.2f}mm, '
              f'발 볼 높이 {min(p.z for p in ys) * 1000:.1f}~{max(p.z for p in ys) * 1000:.1f}mm')

    # --- 보던 상태로 되돌리기 (BAKE 스트립은 패널의 [보기]가 만드는 것과 같게 Scale 1)
    st.scale = 1.0
    tr.lock = True
    for t in ad.nla_tracks:
        t.mute = False
    ad.action = saved['action']
    if saved['slot'] is not None:
        ad.action_slot = saved['slot']
    ad.action_blend_type = saved['blend']
    ad.action_influence = saved['infl']
    sc.frame_start, sc.frame_end = saved['start'], saved['end']
    sc.frame_set(saved['frame'])

    # 파일 안의 '고양이' 패널도 새 것으로 (키프레임 클립 보기·내보내기 단추)
    panel = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blender_cat_panel.py')
    txt = bpy.data.texts.get('cat_panel.py')
    if txt and os.path.exists(panel):
        txt.from_string(open(panel, encoding='utf-8').read())

    if bpy.app.background and bpy.data.filepath:
        path = bpy.data.filepath
        backup = path[:-6] + '_ckpt_before_clip_' + time.strftime('%m%d_%H%M') + '.blend'
        if not old:  # 다시 만들 때(--force)는 사본을 또 뜨지 않는다
            shutil.copy2(path, backup)
            print('전 상태 사본:', os.path.basename(backup))
        bpy.ops.wm.save_mainfile(compress=True)
        print('저장:', path)


main()
