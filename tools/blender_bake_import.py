"""
게임 동작 굽기(blender/bake/*.json) → blender/cat_tabby_rig.blend 의 동작으로 가져오기.

먼저 게임에서 굽는다: 개발 서버(npm run dev)로 게임을 열고 브라우저 콘솔에서  await __cat.bake()
  (클립 하나만: await __cat.bake(['walk']))  → blender/bake/<클립>.json

쓰는 법
  A) Blender 화면: blender/cat_tabby_rig.blend 열기 → Scripting 탭 → 이 파일 열기 → Run Script → 파일 저장
  B) 명령줄: blender -b blender/cat_tabby_rig.blend --python tools/blender_bake_import.py   (저장까지 한다)

만드는 것
  - 동작 BAKE_<클립>: 게임이 계산한 포즈 (프레임 1 부터, 초당 60). 다시 가져오면 덮어쓴다 — 고치지 말 것
  - 동작 FIX_<클립>: 보정 레이어 (처음엔 비어 있음). 여기에 키를 넣어 고친다. 다시 가져와도 그대로 둔다
  - 빈 오브젝트 BAKE_수치 + 동작 NUM_<클립>: 프레임마다 게임 수치 (Graph Editor / '고양이' 패널에서 본다)
  - 컬렉션 BAKE_방: 가구 상자와 바닥 (게임 방 그대로)
  - 텍스트 cat_panel.py: 3D 화면 옆 'N' 패널의 '고양이' 탭 (클립 고르기, 수치, 게임으로 내보내기)

포즈를 옮기는 방법
  게임 뼈와 블렌더 뼈는 축 방향이 다를 수 있다. 그래서 회전 값을 그대로 옮기지 않고, 뼈마다 '쉬는 자세 → 지금'의 변형 D
  (게임 좌표)를 블렌더 좌표로 바꿔 쉬는 자세에 곱한다:  M = T·D·T⁻¹ · M_rest.  스킨 메시는 이 변형만 보므로 게임과 똑같이 움직인다.
"""
import glob
import json
import os

import bpy
from mathutils import Matrix, Quaternion, Vector

T3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # 게임 (x, y, z) → 블렌더 (x, -z, y)
T4 = T3.to_4x4()
T4i = T4.inverted()


def project_dir():
    if bpy.data.filepath:
        return os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), '..'))
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.abspath(os.path.join(here, '..'))


def g2b(p):
    return Vector((p[0], -p[2], p[1]))


def channelbag(action, owner):
    """layered action(블렌더 4.4+): 슬롯 하나 + 층 하나 + 키 스트립 하나의 채널 묶음"""
    slot = action.slots.new(id_type='OBJECT', name=owner.name)
    layer = action.layers.new('Layer')
    strip = layer.strips.new(type='KEYFRAME')
    return strip.channelbags.new(slot)


def fcurve(cb, path, index, group):
    return cb.fcurves.new(path, index=index, group_name=group)


def fill(fc, values):
    # 값이 내내 같으면 키 하나 (대부분의 뼈 위치는 고정이다 — 파일 크기를 줄인다)
    if max(values) - min(values) < 1e-6:
        values = values[:1]
    n = len(values)
    fc.keyframe_points.add(n)
    co = []
    for i, v in enumerate(values):
        co += [i + 1, v]
    fc.keyframe_points.foreach_set('co', co)
    for kp in fc.keyframe_points:
        kp.interpolation = 'LINEAR'
    fc.update()


def new_action(name):
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    a = bpy.data.actions.new(name)
    a.use_fake_user = True
    return a


def import_clip(path, rig, num_obj):
    data = json.load(open(path, encoding='utf-8'))
    clip = data['clip']
    names = data['bones']
    frames = data['frames']
    n = len(frames)
    bones = rig.data.bones
    # 쉬는 자세가 같은지 (게임 뼈대는 rig_tabby.json = 이 파일에서 내보낸 것)
    worst = 0.0
    for nm in names:
        b = bones.get(nm)
        if b is None:
            raise RuntimeError(f'리그에 뼈 {nm} 이 없습니다')
        worst = max(worst, (rig.matrix_world @ b.head_local - g2b(data['rest'][nm]['head'])).length)
    if worst > 0.002:
        print(f'  ! 쉬는 자세 뼈 위치가 게임과 {worst * 100:.1f}cm 다릅니다 — 리그를 고쳤다면 모델을 내보내고 게임에서 다시 구우세요')

    rest = {nm: bones[nm].matrix_local.copy() for nm in names}
    order = []  # 부모가 먼저
    seen = set()

    def visit(b):
        if b.name in seen:
            return
        if b.parent:
            visit(b.parent)
        seen.add(b.name)
        order.append(b.name)

    for nm in names:
        visit(bones[nm])
    idx = {nm: i for i, nm in enumerate(names)}
    rwi = rig.matrix_world.inverted()

    loc = {nm: [[], [], []] for nm in names}
    rot = {nm: [[], [], [], []] for nm in names}
    prev_q = {}
    for f in frames:
        d = f['d']
        posed = {}
        for nm in order:
            k = idx[nm] * 7
            q = Quaternion((d[k + 3], d[k], d[k + 1], d[k + 2]))
            D = Matrix.Translation(Vector((d[k + 4], d[k + 5], d[k + 6]))) @ q.to_matrix().to_4x4()
            M = rwi @ T4 @ D @ T4i @ rig.matrix_world @ rest[nm]
            posed[nm] = M
            par = bones[nm].parent
            if par:
                basis = rest[nm].inverted() @ rest[par.name] @ posed[par.name].inverted() @ M
            else:
                basis = rest[nm].inverted() @ M
            t, bq, _s = basis.decompose()
            if nm in prev_q and prev_q[nm].dot(bq) < 0:
                bq.negate()
            prev_q[nm] = bq
            for i in range(3):
                loc[nm][i].append(t[i])
            for i in range(4):
                rot[nm][i].append(bq[i])

    act = new_action('BAKE_' + clip)
    cb = channelbag(act, rig)
    for nm in names:
        pb = f'pose.bones["{nm}"]'
        for i in range(3):
            fill(fcurve(cb, pb + '.location', i, nm), loc[nm][i])
        for i in range(4):
            fill(fcurve(cb, pb + '.rotation_quaternion', i, nm), rot[nm][i])
    act['bake_clip'] = clip
    act['bake_frames'] = n
    act['bake_corr'] = data.get('corr') or ''
    act['bake_cyclic'] = bool(data.get('cyclic'))
    act.frame_range = (1, n)
    act.use_frame_range = True

    if bpy.data.actions.get('FIX_' + clip) is None:
        fix = bpy.data.actions.new('FIX_' + clip)
        fix.use_fake_user = True

    # 수치: 빈 오브젝트의 사용자 속성 곡선
    numa = new_action('NUM_' + clip)
    ncb = channelbag(numa, num_obj)
    for key, vals in data['channels'].items():
        if key not in num_obj:
            num_obj[key] = 0.0
        fill(fcurve(ncb, f'["{key}"]', 0, key.split('_')[0]), vals)
    # 진행도 x (보정이 게임 어디에 들어가는지)
    if 'x' not in num_obj:
        num_obj['x'] = 0.0
    fill(fcurve(ncb, '["x"]', 0, 'x'), [fr['x'] for fr in frames])
    numa.use_fake_user = True
    print(f'  {clip}: {n} 프레임, 뼈 {len(names)}개' + (f', 보정 → 게임 {data["corr"]}' if data.get('corr') else ' (보기 전용)'))
    return clip, data


def build_room(data):
    col = bpy.data.collections.get('BAKE_방')
    if col is None:
        col = bpy.data.collections.new('BAKE_방')
        bpy.context.scene.collection.children.link(col)
    for o in list(col.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    mat = bpy.data.materials.get('BAKE_가구') or bpy.data.materials.new('BAKE_가구')
    mat.diffuse_color = (0.55, 0.5, 0.45, 1)

    def box(name, mn, mx):
        a = g2b(mn)
        b = g2b(mx)
        lo = Vector((min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)))
        hi = Vector((max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)))
        me = bpy.data.meshes.new(name)
        v = [(x, y, z) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        me.from_pydata(v, [], faces)
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        o.hide_select = True
        col.objects.link(o)

    for b in data['boxes']:
        box('방_' + b['name'], b['min'], b['max'])
    box('방_바닥', [-2.0, -0.02, -1.5], [2.0, 0.0, 1.5])


def install_panel(root):
    src = os.path.join(root, 'tools', 'blender_cat_panel.py')
    txt = bpy.data.texts.get('cat_panel.py') or bpy.data.texts.new('cat_panel.py')
    txt.from_string(open(src, encoding='utf-8').read())
    txt.use_module = True  # 파일을 열 때 자동 실행 (블렌더가 스크립트 자동 실행을 허락해야 함)
    exec(compile(txt.as_string(), 'cat_panel.py', 'exec'), {'__name__': '__main__'})


def main():
    root = project_dir()
    rig = bpy.data.objects.get('RIG_Cat')
    if rig is None:
        raise RuntimeError('RIG_Cat 오브젝트가 없습니다 (blender/cat_tabby_rig.blend 를 여세요)')
    files = sorted(glob.glob(os.path.join(root, 'blender', 'bake', '*.json')))
    if not files:
        raise RuntimeError('blender/bake/*.json 이 없습니다. 게임 콘솔에서 await __cat.bake() 를 먼저 하세요')
    num = bpy.data.objects.get('BAKE_수치')
    if num is None:
        num = bpy.data.objects.new('BAKE_수치', None)
        num.empty_display_size = 0.02
        num.hide_select = False
        bpy.context.scene.collection.objects.link(num)
    scene = bpy.context.scene
    scene.render.fps = 60
    rig.rotation_mode = 'QUATERNION'
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    print('굽기 가져오기:')
    last = None
    for f in files:
        last = import_clip(f, rig, num)
    build_room(last[1])
    if any(b.name.startswith('CTL_') for b in rig.data.bones):
        # 컨트롤 리그가 있으면 새 BAKE_ 에 발 상자 키를 다시 넣는다 (tools/blender_control_rig.py)
        path = os.path.join(root, 'tools', 'blender_control_rig.py')
        ns = {'__name__': 'control_rig', '__file__': path}
        exec(compile(open(path, encoding='utf-8').read(), path, 'exec'), ns)
        print('컨트롤 키 다시 굽기:')
        ns['bake_all'](rig)
    install_panel(root)
    first = 'walk' if bpy.data.actions.get('BAKE_walk') else last[0]
    bpy.ops.cat.show_clip(clip=first) if hasattr(bpy.ops.cat, 'show_clip') else None
    if bpy.app.background and bpy.data.filepath:
        bpy.ops.wm.save_mainfile(compress=True)
        print('저장:', bpy.data.filepath)


main()
