"""
Blender 의 걷기 동작(RIG_Cat / Walk_InPlace) → 게임 스윙 키 포즈(src/cat/walk_keys.json).

Blender 에서: Scripting 탭 → 이 파일 열기 → Run Script.
(또는 Claude 가 Blender 연결로 실행)

- 박자 정보는 RIG_Cat 의 사용자 속성에서 읽는다: walk_cycle_frames, walk_duty, walk_phase_LF / walk_phase_LH
  (동작의 길이·디딤 비율·발 순서를 Blender 에서 바꿨다면 이 속성도 같이 고친다)
- 왼앞·왼뒤 다리의 스윙(발이 떠 있는 구간)을 11 지점으로 나눠, 각 지점의 마디 각도를 잰다
  (옆에서 본 평면, 수직 기준, + = 아래 끝이 앞쪽 — 게임 walkKeys.ts 와 같은 약속)
- 디딤 구간은 게임이 절차적으로 하므로 가져가지 않는다
"""
import bpy
import json
import math
import os

# 게임 프로젝트의 키 포즈 파일 (이 스크립트 파일 기준 ../src/cat/walk_keys.json, 못 찾으면 아래 경로)
FALLBACK_OUT = r"C:\Users\USER\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\scratch-workspaces\6f5ef32c-5a9d-4d89-aad5-20ad58322adf\d497d83f-a02a-4533-918a-d497b1fe27e2\scratch-2026-11-05-dee570\src\cat\walk_keys.json"
SAMPLES = 11

LEGS = {
    'front': ('LF', ['upperarm_L', 'forearm_L', 'hand_L']),
    'hind': ('LH', ['thigh_L', 'shin_L', 'foot_L']),
}


def out_path():
    try:
        here = os.path.dirname(os.path.abspath(__file__))
        p = os.path.normpath(os.path.join(here, '..', 'src', 'cat', 'walk_keys.json'))
        if os.path.isdir(os.path.dirname(p)):
            return p
    except NameError:
        pass
    return FALLBACK_OUT


def seg_angle(a, b):
    """a→b 마디의 각도: 옆에서 본 평면(앞 = −Y, 위 = +Z), 수직 아래 기준, + = b 가 앞쪽"""
    df = -(b.y - a.y)
    du = b.z - a.z
    return math.atan2(df, -du)


def export(write=True):
    scene = bpy.context.scene
    obj = bpy.data.objects['RIG_Cat']
    cycle = float(obj.get('walk_cycle_frames', 24))
    duty = float(obj.get('walk_duty', 0.65))
    start = scene.frame_start
    keep = scene.frame_current
    data = {'source': 'Blender ' + (obj.animation_data.action.name if obj.animation_data and obj.animation_data.action else '?'),
            'cycleFrames': cycle, 'duty': duty}
    for kind, (leg, chain) in LEGS.items():
        phase = float(obj.get('walk_phase_' + leg, 0.0))
        keys = []
        for i in range(SAMPLES):
            u = i / (SAMPLES - 1)
            p_leg = duty + u * (1 - duty)                 # 이 다리의 주기 위상 (0 = 딛는 순간)
            p0 = (p_leg + phase) % 1.0                    # 동작 전체 주기 위상
            fr = start + p0 * cycle
            scene.frame_set(int(math.floor(fr)), subframe=fr - math.floor(fr))
            pts = [obj.matrix_world @ obj.pose.bones[n].head for n in chain]
            pts.append(obj.matrix_world @ obj.pose.bones[chain[-1]].tail)
            a = seg_angle(pts[0], pts[1])
            b = seg_angle(pts[1], pts[2])
            c = seg_angle(pts[2], pts[3])
            keys.append({'u': round(u, 3), 'a': round(a, 4), 'b': round(b, 4), 'c': round(c, 4)})
        data[kind] = keys
    scene.frame_set(keep)
    if write:
        path = out_path()
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
        data['written'] = path
    return data


if __name__ == '__main__':
    r = export()
    print('walk keys →', r.get('written'))
