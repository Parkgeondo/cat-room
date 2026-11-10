"""
보정 레이어 내보내기: FIX_<클립> 동작들 → src/cat/corrections.json (게임 src/cat/corrections.ts 가 읽음).

쓰는 법: '고양이' 패널의 [보정 내보내기], 또는 Scripting 탭에서 이 파일 Run Script,
        또는 blender -b blender/cat_tabby_rig.blend --python tools/blender_export_fix.py

- 회전만 내보낸다 (FIX 에 넣은 위치 키는 무시하고 알려 준다)
- 프레임마다 FIX 회전을 그 프레임의 게임 진행도 x (구울 때 기록, blender/bake/<클립>.json)에 묶는다.
  같은 x 가 여러 프레임이면(앉아 있는 동안 x = 1 등) 평균. 'stand' 는 전체 평균 하나
- 블렌더 뼈 축 → 게임 뼈 축: C = (T·R_game)ᵀ·R_blender (쉬는 자세 기준), 게임 회전 = C·q·C⁻¹
- 보정 동작(FIX)이 비어 있는 클립은 빼고, 보정이 들어가는 곳이 없는 클립(uturn 등 보기 전용)도 뺀다
"""
import json
import math
import os

import bpy
from mathutils import Euler, Matrix, Quaternion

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


def bone_curves(action):
    """뼈 이름 → {'q': [fc×4], 'e': [fc×3], 'loc': bool}"""
    res = {}
    for fc in action_fcurves(action):
        p = fc.data_path
        if not p.startswith('pose.bones["'):
            continue
        name = p[len('pose.bones["'):p.index('"]')]
        prop = p[p.index('"]') + 3:]
        e = res.setdefault(name, {'q': [None] * 4, 'e': [None] * 3, 'loc': False})
        if prop == 'rotation_quaternion':
            e['q'][fc.array_index] = fc
        elif prop == 'rotation_euler':
            e['e'][fc.array_index] = fc
        elif prop == 'location' and len(fc.keyframe_points):
            e['loc'] = True
    return res


def quat_at(e, frame, mode):
    if any(e['q']):
        v = [fc.evaluate(frame) if fc else (1.0 if i == 0 else 0.0) for i, fc in enumerate(e['q'])]
        return Quaternion(v).normalized()
    if any(e['e']):
        v = [fc.evaluate(frame) if fc else 0.0 for fc in e['e']]
        return Euler(v, mode if mode in ('XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX') else 'XYZ').to_quaternion()
    return Quaternion()


def avg_quat(qs):
    ref = qs[0]
    acc = [0.0, 0.0, 0.0, 0.0]
    for q in qs:
        s = 1 if q.dot(ref) >= 0 else -1
        for i in range(4):
            acc[i] += s * q[i]
    return Quaternion(acc).normalized()


def main():
    root = project_dir()
    rig = bpy.data.objects['RIG_Cat']
    out_path = os.path.join(root, 'src', 'cat', 'corrections.json')
    clips = {}
    report = []
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if not act.name.startswith('FIX_'):
            continue
        clip = act.name[4:]
        bake_file = os.path.join(root, 'blender', 'bake', clip + '.json')
        bake = bpy.data.actions.get('BAKE_' + clip)
        if not bake or not os.path.exists(bake_file):
            continue
        corr = bake.get('bake_corr', '')
        curves = bone_curves(act)
        if not curves:
            continue
        if not corr:
            report.append(f'{clip}: 보기 전용 클립이라 게임으로 안 감 (키 {len(curves)}뼈)')
            continue
        data = json.load(open(bake_file, encoding='utf-8'))
        xs = [f['x'] for f in data['frames']]
        n = len(xs)
        groups = {}  # x → 프레임들
        for i, x in enumerate(xs):
            key = 0.0 if corr == 'stand' else round(x, 4)
            groups.setdefault(key, []).append(i + 1)
        xkeys = sorted(groups)
        bones_out = {}
        for name, e in curves.items():
            b = rig.data.bones.get(name)
            if b is None or name not in data['rest']:
                continue
            if e['loc']:
                report.append(f'{clip}/{name}: 위치 키는 무시 (회전만 내보냄)')
            rq = data['rest'][name]['q']  # 게임 쉬는 자세 회전 [x, y, z, w]
            Rg = Quaternion((rq[3], rq[0], rq[1], rq[2])).to_matrix()
            Rb = (rig.matrix_world.to_3x3() @ b.matrix_local.to_3x3()).normalized()
            C = ((T3 @ Rg).transposed() @ Rb).to_quaternion()
            Ci = C.inverted()
            mode = rig.pose.bones[name].rotation_mode
            series = []
            biggest = 0.0
            for x in xkeys:
                q = avg_quat([quat_at(e, f, mode) for f in groups[x]])
                g = C @ q @ Ci
                biggest = max(biggest, 2 * math.degrees(math.acos(min(1.0, abs(g.w)))))
                series.append([round(g.x, 6), round(g.y, 6), round(g.z, 6), round(g.w, 6)])
            if biggest < 0.05:
                continue
            bones_out[name] = series
            report.append(f'{clip}/{name}: 최대 {biggest:.1f}°')
        if bones_out:
            clips[corr] = {'x': xkeys, 'cyclic': bool(bake.get('bake_cyclic', False)), 'bones': bones_out, 'from': act.name, 'frames': n}
    out = {'source': 'tools/blender_export_fix.py 가 씀 (블렌더 FIX_ 동작 → 게임 보정 레이어)', 'clips': clips}
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('보정 내보내기 →', out_path)
    for r in report:
        print('  ', r)
    if not clips:
        print('   (보정 없음 — 게임은 절차적 동작 그대로)')


main()
