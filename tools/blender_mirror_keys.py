"""
CLIP_walk 에서 한쪽 뼈에 넣은 키를 반대쪽 뼈에 옮긴다: 좌우 반전 + 반 주기(33프레임) 밀기.

걷기는 좌우가 반 박자 어긋난 같은 동작이므로, 한쪽 다리만 손으로 고친 뒤 이걸로 반대쪽에 복사한다.

쓰는 법 (블렌더를 닫고):
  blender -b blender/cat_tabby_rig_retopo.blend --python tools/blender_mirror_keys.py -- toes_R
  blender -b ... --python tools/blender_mirror_keys.py -- CTL_paw_RH thigh_R shin_R foot_R toes_R     (여러 개)
  이름은 '고친 쪽' 뼈. 반대쪽(_R ↔ _L, RH ↔ LH, RF ↔ LF)의 위치·회전 키를 통째로 새로 쓴다 (저장까지)

- 고친 쪽의 67프레임이 1프레임과 다르면(1프레임만 고친 경우) 먼저 그 차이를 마지막 16프레임에 서서히 나눠 넣어 루프를 닫는다
- 키 자리는 그대로 옮긴다 (고친 쪽 키 프레임 + 33, 한 바퀴를 넘으면 앞으로 돌아옴). 1·67 프레임에는 그 자리 값으로 키를 더 넣는다
- 반전은 뼈의 쉬는 자세로 계산한다 (좌우 뼈의 롤이 달라도 된다)
"""
import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

N = 66
HALF = 33
CLOSE_SPAN = 16  # 끝−처음 차이를 나눠 넣는 프레임 수
S = Matrix(((-1, 0, 0), (0, 1, 0), (0, 0, 1)))  # 좌우(X) 반전


def other(name):
    for a, b in (('_R', '_L'), ('_L', '_R')):
        if name.endswith(a):
            return name[:-2] + b
        if a + '_' in name:
            return name.replace(a + '_', b + '_')
    for a, b in (('RH', 'LH'), ('LH', 'RH'), ('RF', 'LF'), ('LF', 'RF')):
        if name.endswith(a):
            return name[:-2] + b
    raise RuntimeError(f'{name}: 반대쪽 뼈 이름을 모르겠습니다')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not argv:
        raise RuntimeError('고친 쪽 뼈 이름을 주세요 (예: -- toes_R)')
    rig = bpy.data.objects['RIG_Cat']
    act = bpy.data.actions['CLIP_walk']
    cb = [c for layer in act.layers for st in layer.strips for c in st.channelbags][0]
    bones = rig.data.bones
    for src in argv:
        dst = other(src)
        Rs = bones[src].matrix_local.to_3x3()
        Rd = bones[dst].matrix_local.to_3x3()
        C = Rd.inverted() @ S @ Rs  # 고친 쪽 뼈 로컬 → 반대쪽 뼈 로컬 (반전 포함)
        Ci = C.inverted()
        get = lambda prop, i: cb.fcurves.find(f'pose.bones["{src}"].{prop}', index=i)
        rot = [get('rotation_quaternion', i) for i in range(4)]
        loc = [get('location', i) for i in range(3)]
        done = []
        # 먼저 고친 쪽의 한 바퀴 끝을 처음에 맞춘다: 1프레임만 고치고 67프레임을 안 고쳤으면 그 차이를 마지막 16프레임 키에 서서히 나눠 넣는다
        if all(rot):
            q1 = Quaternion([fc.evaluate(1) for fc in rot]).normalized()
            q_end = Quaternion([fc.evaluate(N + 1) for fc in rot]).normalized()
            dq = q_end.inverted() @ q1
            if dq.w < 0:
                dq.negate()
            gap = 2 * math.degrees(math.acos(min(1.0, abs(dq.w))))
            if gap > 0.2:
                frames = sorted({round(k.co[0]) for fc in rot for k in fc.keyframe_points} | {N + 1})
                fixed = {}
                for f in frames:
                    q = Quaternion([fc.evaluate(f) for fc in rot]).normalized()
                    t = min(1.0, max(0.0, (f - (N + 1 - CLOSE_SPAN)) / CLOSE_SPAN))
                    fixed[f] = q @ Quaternion().slerp(dq, t * t * (3 - 2 * t))
                fixed[N + 1] = q1.copy()
                prev = None
                for f in frames:
                    if prev is not None and prev.dot(fixed[f]) < 0:
                        fixed[f].negate()
                    prev = fixed[f]
                for i, fc in enumerate(rot):
                    have = {round(k.co[0]): k for k in fc.keyframe_points}
                    for f in frames:
                        if f > N + 1 - CLOSE_SPAN:
                            if f in have:
                                d = fixed[f][i] - have[f].co[1]
                                have[f].co[1] += d
                                have[f].handle_left[1] += d
                                have[f].handle_right[1] += d
                            else:
                                fc.keyframe_points.insert(f, fixed[f][i], options={'FAST'})
                    fc.update()
                done.append(f'{src} 의 끝−처음 차이 {gap:.1f}° 를 마지막 {CLOSE_SPAN}프레임에 나눠 넣음')
        for prop, curves, dim in (('rotation_quaternion', rot, 4), ('location', loc, 3)):
            if not all(curves):
                continue
            frames = sorted({round(k.co[0]) for fc in curves for k in fc.keyframe_points})
            bez = sum(k.interpolation == 'BEZIER' for fc in curves for k in fc.keyframe_points) * 2 > sum(len(fc.keyframe_points) for fc in curves)

            def value(f):
                """반대쪽 뼈의 프레임 f 값 = 고친 쪽의 반 주기 전 값을 반전"""
                g = (f - HALF - 1) % N + 1
                v = [fc.evaluate(g) for fc in curves]
                if dim == 4:
                    m = C @ Quaternion(v).normalized().to_matrix() @ Ci
                    return m.to_quaternion()
                return C @ Vector(v)

            out_frames = sorted({(f + HALF - 1) % N + 1 for f in frames} | {1}) + [N + 1]
            vals = []
            prev = None
            for f in out_frames:
                v = value(f)
                if dim == 4:
                    if prev is not None and prev.dot(v) < 0:
                        v.negate()
                    prev = v
                vals.append(v)
            vals[-1] = vals[0].copy()  # 67 = 1
            for i in range(dim):
                path = f'pose.bones["{dst}"].{prop}'
                old = cb.fcurves.find(path, index=i)
                if old:
                    cb.fcurves.remove(old)
                fc = cb.fcurves.new(path, index=i, group_name=dst)
                fc.keyframe_points.add(len(out_frames))
                for kp, f, v in zip(fc.keyframe_points, out_frames, vals):
                    kp.co = (f, v[i])
                    kp.interpolation = 'BEZIER' if bez else 'LINEAR'
                    kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
                fc.update()
            done.append(f'{prop.split("_")[0]} 키 {len(out_frames)}개')
        print(f'{src} → {dst}: ' + (', '.join(done) if done else '옮길 키가 없습니다'))
    if bpy.app.background and bpy.data.filepath:
        bpy.ops.wm.save_mainfile(compress=True)
        print('저장:', bpy.data.filepath)


main()
