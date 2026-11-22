"""
키프레임 클립 내보내기: CLIP_<이름> 동작들 → src/cat/clips.json (게임 src/cat/clip.ts 가 읽어 그대로 재생).

쓰는 법: '고양이' 패널의 [클립 내보내기], 또는 Scripting 탭에서 이 파일 Run Script,
        또는 blender -b blender/cat_tabby_rig_retopo.blend --python tools/blender_export_clip.py   (파일은 저장하지 않는다)

- 동작마다 그 동작만 켜고(NLA 끔, 발 상자 IK 켬) 프레임 1 ~ N−1 의 포즈를 읽는다 (N = 첫 프레임과 같은 마지막 프레임)
  → 블렌더 화면에 보이는 그대로 (제약·IK 까지 계산된 변형 뼈 자세)
- 뼈마다 '쉬는 자세 → 지금'의 변형 D 를 게임 좌표로 보낸다 (root 기준). 게임은 이걸 자기 쉬는 자세에 곱한다
  → 뼈 축 약속이 달라도 메시가 블렌더와 똑같이 움직인다 (굽기 가져오기 tools/blender_bake_import.py 의 반대 방향)
- root 는 제자리 틀이다: root 를 움직여도 게임으로 안 간다 (몸의 흔들림은 pelvis 에)
- 걷기: 보폭 = 동작의 사용자 속성 clip_stride (m). 디딘 발이 프레임마다 보폭/(N−1) 씩 뒤로 가야 게임에서 안 미끄러진다
  → 발마다 디딤 구간과 미끄러진 양을 찍어 준다
"""
import json
import math
import os

import bpy
from mathutils import Matrix, Vector

T4 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4()  # 게임 (x, y, z) → 블렌더 (x, -z, y)
T4i = T4.inverted()
PAWS = {'LF': 'fingers_L', 'RF': 'fingers_R', 'LH': 'toes_L', 'RH': 'toes_R'}


def project_dir():
    if bpy.data.filepath:
        return os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), '..'))
    return os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))


def main():
    root_dir = project_dir()
    rig = bpy.data.objects['RIG_Cat']
    sc = bpy.context.scene
    bones = rig.data.bones
    deform = [b.name for b in bones if b.use_deform]  # 부모가 먼저
    W = rig.matrix_world
    rest_w = {nm: W @ bones[nm].matrix_local for nm in deform}

    # 게임 뼈대(쉬는 자세)가 이 리그와 같은지 — 다르면 게임에서 자세가 어긋난다
    rig_json = os.path.join(root_dir, 'src', 'cat', 'rig_tabby.json')
    if os.path.exists(rig_json):
        game = {b['name']: b for b in json.load(open(rig_json, encoding='utf-8'))['bones']}
        worst = 0.0
        for nm in deform:
            if nm in game:
                h = game[nm]['head']
                worst = max(worst, (rest_w[nm].translation - Vector((h[0], -h[2], h[1]))).length)
        if worst > 0.002:
            print(f'  ! 쉬는 자세 뼈 위치가 게임(rig_tabby.json)과 {worst * 100:.1f}cm 다릅니다 — [모델 내보내기]를 먼저 하세요')

    ad = rig.animation_data_create()
    saved = {
        'action': ad.action, 'slot': ad.action_slot, 'blend': ad.action_blend_type, 'infl': ad.action_influence,
        'mute': [t.mute for t in ad.nla_tracks], 'frame': sc.frame_current,
        'ik': {pb.name: pb['ik'] for pb in rig.pose.bones if pb.name.startswith('CTL_paw_') and 'ik' in pb.keys()},
    }
    body = bpy.data.objects.get('CAT_Body')
    body_hidden = body.hide_viewport if body else None
    if body:
        body.hide_viewport = True  # 메시는 계산 안 해도 된다 (빠르게)

    clips = {}
    try:
        for act in sorted(bpy.data.actions, key=lambda a: a.name):
            if not act.name.startswith('CLIP_'):
                continue
            clip = act.name[5:]
            cyclic = bool(act.get('clip_cyclic', True))
            n = int(act.get('clip_frames', round(act.frame_range[1])))
            count = n - 1 if cyclic else n
            stride = float(act.get('clip_stride', 0.0))
            for t in ad.nla_tracks:
                t.mute = True
            ad.action = act
            if len(act.slots):
                ad.action_slot = act.slots[0]
            ad.action_blend_type = 'REPLACE'
            ad.action_influence = 1.0
            for nm in saved['ik']:
                rig.pose.bones[nm]['ik'] = 1.0
            frames = []
            poses = []
            for f in range(1, n + 1):
                sc.frame_set(f)
                bpy.context.view_layer.update()
                P = {nm: W @ rig.pose.bones[nm].matrix for nm in deform}
                poses.append(P)
                if f > count:
                    continue
                root_inv = (P['root'] @ rest_w['root'].inverted()).inverted()
                row = []
                for nm in deform:
                    D = T4i @ root_inv @ P[nm] @ rest_w[nm].inverted() @ T4
                    t, q, _s = D.decompose()
                    if q.w < 0:
                        q.negate()
                    row += [round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5), round(t.x, 5), round(t.y, 5), round(t.z, 5)]
                frames.append(row)

            print(f'{act.name}: {count} 프레임' + (f' (한 바퀴), 보폭 {stride * 100:.2f}cm' if cyclic else ''))
            if cyclic:
                def turn(nm):
                    a = poses[0][nm].to_quaternion().rotation_difference(poses[-1][nm].to_quaternion()).angle
                    return min(a, 2 * math.pi - a)

                gap = max((poses[0][nm].translation - poses[-1][nm].translation).length for nm in deform)
                bad = sorted(((turn(nm), nm) for nm in deform), reverse=True)
                if gap > 0.0005 or bad[0][0] > math.radians(0.3):
                    who = ', '.join(f'{nm} {math.degrees(a):.1f}°' for a, nm in bad[:4] if a > math.radians(0.3))
                    print(f'  ! 마지막 프레임({n})이 첫 프레임과 다릅니다: {gap * 1000:.1f}mm / {who} — 게임에서 한 바퀴마다 튑니다')
            # 발 디딤 (root 기준): 발 볼이 낮고, 보폭에 맞는 속도로 뒤(+Y)로 가는 동안
            contact = {}
            step = stride / count if cyclic and stride > 0 else 0.0
            for leg, bn in PAWS.items():
                ps = [((poses[i]['root'] @ rest_w['root'].inverted()).inverted() @ poses[i][bn]).translation for i in range(n)]
                low = min(p.z for p in ps)
                on = []
                for i in range(count):
                    j = i + 1 if i + 1 < n else 0
                    on.append(1 if ps[i].z < low + 0.004 and abs((ps[j].y - ps[i].y) - step) < 0.0012 else 0)
                contact[leg] = on
                slip = 0.0
                run0 = None
                for i in range(count):
                    if on[i]:
                        if run0 is None:
                            run0 = i
                        j = i + 1 if i + 1 < n else 0
                        slip = max(slip, Vector((ps[j].x - ps[run0].x, ps[j].y - ps[run0].y - step * (i + 1 - run0))).length)
                    else:
                        run0 = None
                if cyclic and stride > 0:
                    print(f'  {leg}: 디딤 {sum(on)}/{count} ({"".join("#" if o else "." for o in on)}) 미끄러짐 최대 {slip * 1000:.1f}mm')
            clips[clip] = {
                'fps': sc.render.fps, 'frames': count, 'cyclic': cyclic, 'stride': round(stride, 5),
                'bones': deform, 'd': frames, 'contact': contact, 'from': act.name,
            }
    finally:
        if body:
            body.hide_viewport = body_hidden
        for t, m in zip(ad.nla_tracks, saved['mute']):
            t.mute = m
        ad.action = saved['action']
        if saved['slot'] is not None:
            ad.action_slot = saved['slot']
        ad.action_blend_type = saved['blend']
        ad.action_influence = saved['infl']
        for nm, v in saved['ik'].items():
            rig.pose.bones[nm]['ik'] = v
        sc.frame_set(saved['frame'])

    out = {
        'source': 'tools/blender_export_clip.py 가 씀 (블렌더 CLIP_ 동작 → 게임 키프레임 클립)',
        'coords': '게임 좌표 (Y 위, +Z 정면). d = 프레임마다 뼈 순서대로 [qx, qy, qz, qw, x, y, z] — root 기준 쉬는 자세 → 지금 변형',
        'clips': clips,
    }
    out_path = os.path.join(root_dir, 'src', 'cat', 'clips.json')
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('클립 내보내기 →', out_path, f'({os.path.getsize(out_path) // 1024}KB)')
    if not clips:
        print('   (CLIP_ 동작 없음)')


main()
