"""
Tripo 주황 고양이(CAT_Body)에 게임 리그(RIG_Cat)를 맞추고 자동 가중치로 붙인다.

전제: CAT_Body 는 이미 0.76 배로 줄여 −Y 정면으로 돌려 바닥(z=0)에 놓여 있고(가져오기 단계),
      RIG_Cat 은 tools/blender_build_walk.py 의 build_rig() 로 만들어져 있다.

1) 실제 고양이 몸길이(코끝~꼬리뿌리 약 46cm)에 맞춰 몸과 관절을 K 배 더 줄인다
2) 메시를 잘라 잰 관절 위치(아래 LANDMARKS, 0.76 배 기준 좌표)로 리그 뼈를 옮긴다 (오른쪽은 x 를 뒤집어 거울)
3) 자동 가중치(열 확산)로 몸을 리그에 붙인다
"""
import bpy
from mathutils import Vector

K = 0.737  # 0.76 → 약 0.56 배

# Blender 좌표 (x 옆·왼쪽 +, y 뒤 +, z 위). 0.76 배 기준. 왼쪽만 — 오른쪽은 x 거울
LANDMARKS = {
    'root': ((0, -0.0166, 0), (0, -0.1, 0)),
    'pelvis': ((0, 0.21, 0.33), (0, 0.11, 0.37)),
    'spine_01': ((0, 0.11, 0.37), (0, 0.045, 0.38)),
    'spine_02': ((0, 0.045, 0.38), (0, -0.02, 0.38)),
    'spine_03': ((0, -0.02, 0.38), (0, -0.085, 0.372)),
    'chest': ((0, -0.085, 0.372), (0, -0.15, 0.355)),
    'neck_01': ((0, -0.15, 0.355), (0, -0.19, 0.40)),
    'neck_02': ((0, -0.19, 0.40), (0, -0.22, 0.44)),
    'head': ((0, -0.22, 0.44), (0, -0.33, 0.43)),
    'jaw': ((0, -0.25, 0.415), (0, -0.32, 0.405)),
    'ear_L_01': ((0.035, -0.265, 0.49), (0.042, -0.282, 0.52)),
    'ear_L_02': ((0.042, -0.282, 0.52), (0.045, -0.292, 0.55)),
    'eye_L': ((0.03, -0.305, 0.465), (0.03, -0.32, 0.465)),
    'scapula_L': ((0.035, -0.10, 0.34), (0.04, -0.164, 0.208)),
    'upperarm_L': ((0.04, -0.164, 0.208), (0.035, -0.145, 0.115)),
    'forearm_L': ((0.035, -0.145, 0.115), (0.03, -0.165, 0.048)),
    'hand_L': ((0.03, -0.165, 0.048), (0.027, -0.188, 0.016)),
    'fingers_L': ((0.027, -0.188, 0.016), (0.027, -0.212, 0.01)),
    'thigh_L': ((0.056, 0.133, 0.223), (0.055, 0.075, 0.165)),
    'shin_L': ((0.055, 0.075, 0.165), (0.052, 0.185, 0.105)),
    'foot_L': ((0.052, 0.185, 0.105), (0.058, 0.118, 0.016)),
    'toes_L': ((0.058, 0.118, 0.016), (0.058, 0.095, 0.01)),
}
# 꼬리: 엉덩이에서 거의 수직으로 내려와 바닥 근처에서 뒤로 말린다 (y, z)
TAIL_PTS = [(0.235, 0.325), (0.27, 0.31), (0.295, 0.275), (0.305, 0.235), (0.307, 0.19), (0.307, 0.145),
            (0.31, 0.105), (0.322, 0.075), (0.34, 0.058), (0.365, 0.05), (0.395, 0.055)]


def mirror(p):
    return (-p[0], p[1], p[2])


def fit():
    body = bpy.data.objects['CAT_Body']
    rig = bpy.data.objects['RIG_Cat']
    # 1) 몸을 K 배 (원점 기준 — 바닥 z=0 은 그대로)
    body.parent = None
    body.scale = (K, K, K)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # 2) 뼈 옮기기
    lm = dict(LANDMARKS)
    for k, (h, t) in list(LANDMARKS.items()):
        if '_L' in k:
            lm[k.replace('_L', '_R')] = (mirror(h), mirror(t))
    for i in range(10):
        lm['tail_%02d' % (i + 1)] = ((0, *TAIL_PTS[i]), (0, *TAIL_PTS[i + 1]))
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones
    for b in eb:
        b.use_connect = False
    for name, (h, t) in lm.items():
        b = eb.get(name)
        if b is None:
            continue
        b.head = Vector(h) * K
        b.tail = Vector(t) * K
    # 이어진 사슬은 다시 잇는다 (부모 꼬리 = 자식 머리)
    for b in eb:
        if b.parent is not None and (b.parent.tail - b.head).length < 1e-5:
            b.use_connect = True
    bpy.ops.armature.select_all(action='SELECT')
    bpy.ops.armature.calculate_roll(type='GLOBAL_POS_X')
    bpy.ops.object.mode_set(mode='OBJECT')
    # 3) 자동 가중치
    for o in bpy.context.selected_objects:
        o.select_set(False)
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    groups = {vg.index: vg.name for vg in body.vertex_groups}
    weighted = 0
    for v in body.data.vertices:
        if any(g.weight > 0.001 for g in v.groups):
            weighted += 1
    return {'vertex_groups': len(groups), 'weighted_verts': weighted, 'verts': len(body.data.vertices)}


if __name__ == '__main__':
    print(fit())
