"""
보정 레이어 내보내기: FIX_<클립> 동작들 → src/cat/corrections.json (게임 src/cat/corrections.ts 가 읽음).

쓰는 법: '고양이' 패널의 [보정 내보내기], 또는 Scripting 탭에서 이 파일 Run Script,
        또는 blender -b blender/cat_tabby_rig_retopo.blend --python tools/blender_export_fix.py

- 프레임마다 포즈를 두 번 계산한다: BAKE 만 (FIX 끔) / BAKE + FIX. 변형 뼈마다 두 포즈의 로컬 회전 차이가 보정이다.
  그래서 FIX 키가 변형 뼈에 있든 컨트롤(발 상자 CTL_paw_*, tools/blender_control_rig.py)에 있든 똑같이 게임으로 간다
- 회전만 내보낸다 (root·pelvis 를 옮긴 위치 변화는 게임으로 안 간다 — 알려 준다)
- 그 회전을 그 프레임의 게임 진행도 x (구울 때 기록, blender/bake/<클립>.json)에 묶는다.
  같은 x 가 여러 프레임이면(앉아 있는 동안 x = 1 등) 평균. 'stand' 는 전체 평균 하나
- 블렌더 뼈 축 → 게임 뼈 축: C = (T·R_game)ᵀ·R_blender (쉬는 자세 기준), 게임 회전 = C·q·C⁻¹
- 보정 동작(FIX)이 비어 있는 클립은 빼고, 보정이 들어가는 곳이 없는 클립(uturn 등 보기 전용)도 뺀다
"""
import json
import math
import os

import bpy
from mathutils import Matrix, Quaternion

T3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # 게임 → 블렌더


def project_dir():
    if bpy.data.filepath:
        return os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), '..'))
    return os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))


def action_fcurves(action):
    out = []
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out.extend(cb.fcurves)
    return out


def keyed_bones(action):
    """키가 있는 뼈 이름 → 위치 키가 있는지"""
    res = {}
    for fc in action_fcurves(action):
        p = fc.data_path
        if not p.startswith('pose.bones["') or not len(fc.keyframe_points):
            continue
        name = p[len('pose.bones["'):p.index('"]')]
        prop = p[p.index('"]') + 3:]
        res[name] = res.get(name, False) or prop == 'location'
    return res


def avg_quat(qs):
    ref = qs[0]
    acc = [0.0, 0.0, 0.0, 0.0]
    for q in qs:
        s = 1 if q.dot(ref) >= 0 else -1
        for i in range(4):
            acc[i] += s * q[i]
    return Quaternion(acc).normalized()


def set_clip(rig, bake, fix):
    """'고양이' 패널의 클립 보기와 같은 배치: NLA BAKE 트랙 + 그 위 FIX (Combine)"""
    ad = rig.animation_data_create()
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
    tr.lock = True
    ad.action = fix
    if len(fix.slots) and ad.action_slot is None:
        ad.action_slot = fix.slots[0]
    ad.action_blend_type = 'COMBINE'
    ad.action_extrapolation = 'HOLD'
    return ad


def local_rotations(rig, names, rest_rel):
    """변형 뼈의 (제약까지 계산된) 부모 기준 로컬 회전"""
    pbs = rig.pose.bones
    out = {}
    for nm in names:
        pb = pbs[nm]
        if pb.parent:
            base = pb.parent.matrix @ rest_rel[nm]
        else:
            base = rest_rel[nm]
        out[nm] = (base.inverted() @ pb.matrix).to_quaternion()
    return out


def main():
    root = project_dir()
    rig = bpy.data.objects['RIG_Cat']
    out_path = os.path.join(root, 'src', 'cat', 'corrections.json')
    bones = rig.data.bones
    deform = [b.name for b in bones if b.use_deform]
    rest_rel = {}
    for b in bones:
        rest_rel[b.name] = (b.parent.matrix_local.inverted() @ b.matrix_local) if b.parent else b.matrix_local.copy()

    sc = bpy.context.scene
    ad0 = rig.animation_data
    saved = {
        'frame': sc.frame_current,
        'clip': sc.get('cat_clip'),
        'action': ad0.action if ad0 else None,
        'infl': ad0.action_influence if ad0 else 1.0,
    }
    body = bpy.data.objects.get('CAT_Body')
    body_hidden = body.hide_viewport if body else None
    if body:
        body.hide_viewport = True  # 메시는 계산 안 해도 된다 (빠르게)

    clips = {}
    report = []
    try:
        for act in sorted(bpy.data.actions, key=lambda a: a.name):
            if not act.name.startswith('FIX_'):
                continue
            clip = act.name[4:]
            bake_file = os.path.join(root, 'blender', 'bake', clip + '.json')
            bake = bpy.data.actions.get('BAKE_' + clip)
            if not bake or not os.path.exists(bake_file):
                continue
            corr = bake.get('bake_corr', '')
            keyed = keyed_bones(act)
            if not keyed:
                continue
            if not corr:
                report.append(f'{clip}: 보기 전용 클립이라 게임으로 안 감 (키 {len(keyed)}뼈)')
                continue
            for nm, has_loc in keyed.items():
                if has_loc and not nm.startswith('CTL_') and bones.get(nm) and bones[nm].use_deform:
                    report.append(f'{clip}/{nm}: 위치 키는 게임으로 안 감 (회전만)')
            data = json.load(open(bake_file, encoding='utf-8'))
            xs = [f['x'] for f in data['frames']]
            n = len(xs)
            ad = set_clip(rig, bake, act)
            # 프레임마다 FIX 끔 / 켬 포즈의 로컬 회전 차이
            delta = []
            for f in range(1, n + 1):
                sc.frame_set(f)
                ad.action_influence = 0.0
                rig.update_tag()
                bpy.context.view_layer.update()
                base = local_rotations(rig, deform, rest_rel)
                ad.action_influence = 1.0
                rig.update_tag()
                bpy.context.view_layer.update()
                full = local_rotations(rig, deform, rest_rel)
                delta.append({nm: base[nm].rotation_difference(full[nm]) for nm in deform})
            groups = {}  # x → 프레임 번호들 (0부터)
            for i, x in enumerate(xs):
                key = 0.0 if corr == 'stand' else round(x, 4)
                groups.setdefault(key, []).append(i)
            xkeys = sorted(groups)
            bones_out = {}
            for name in deform:
                if name not in data['rest']:
                    continue
                b = bones[name]
                rq = data['rest'][name]['q']  # 게임 쉬는 자세 회전 [x, y, z, w]
                Rg = Quaternion((rq[3], rq[0], rq[1], rq[2])).to_matrix()
                Rb = (rig.matrix_world.to_3x3() @ b.matrix_local.to_3x3()).normalized()
                C = ((T3 @ Rg).transposed() @ Rb).to_quaternion()
                Ci = C.inverted()
                series = []
                biggest = 0.0
                for x in xkeys:
                    q = avg_quat([delta[i][name] for i in groups[x]])
                    g = C @ q @ Ci
                    biggest = max(biggest, 2 * math.degrees(math.acos(min(1.0, abs(g.w)))))
                    series.append([round(g.x, 6), round(g.y, 6), round(g.z, 6), round(g.w, 6)])
                if biggest < 0.05:
                    continue
                bones_out[name] = series
                report.append(f'{clip}/{name}: 최대 {biggest:.1f}°')
            if bones_out:
                clips[corr] = {'x': xkeys, 'cyclic': bool(bake.get('bake_cyclic', False)), 'bones': bones_out, 'from': act.name, 'frames': n}
    finally:
        if body:
            body.hide_viewport = body_hidden
        ad = rig.animation_data
        if ad:
            ad.action_influence = saved['infl']
        clip = saved['clip']
        if clip and bpy.data.actions.get('BAKE_' + clip) and bpy.data.actions.get('FIX_' + clip):
            set_clip(rig, bpy.data.actions['BAKE_' + clip], bpy.data.actions['FIX_' + clip])
        elif ad:
            ad.action = saved['action']
        sc.frame_set(saved['frame'])

    out = {'source': 'tools/blender_export_fix.py 가 씀 (블렌더 FIX_ 동작 → 게임 보정 레이어)', 'clips': clips}
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('보정 내보내기 →', out_path)
    for r in report:
        print('  ', r)
    if not clips:
        print('   (보정 없음 — 게임은 절차적 동작 그대로)')


main()
