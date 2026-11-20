"""
blender/cat_tabby_rig.blend 를 직접 고친 뒤(가중치 칠하기, 뼈 위치 옮기기) 게임으로 내보내기만 한다.
리그를 다시 맞추지 않으므로 손으로 고친 것이 그대로 남는다. (처음부터 다시 맞추는 건 tools/blender_fit_tabby.py)

쓰는 법
  A) Blender 화면에서: blender/cat_tabby_rig.blend 를 열고 → Scripting 탭 → 이 파일 열기 → Run Script
  B) 명령줄:  blender -b blender/cat_tabby_rig.blend --python tools/blender_export_tabby.py
그러면
  public/models/tabby.glb   (리그 + 몸, 텍스처 JPEG)
  public/models/tabby.json  (같은 내용을 한 파일 glTF 로 — 게임이 읽는 파일)
  src/cat/rig_tabby.json    (게임 좌표 뼈 위치 — 뼈를 옮겼으면 게임 뼈대도 따라 바뀐다)
를 다시 쓴다. 개발 서버가 떠 있으면 브라우저가 알아서 다시 불러온다.

주의
  - 오브젝트 이름은 CAT_Body(몸) / RIG_Cat(뼈대) 그대로 둔다. 뼈 이름·부모 관계도 바꾸지 않는다 (게임 코드가 이름으로 찾는다)
  - 가중치는 Weight Paint 모드에서 칠한다. 한 꼭짓점에 4개 넘는 뼈가 붙으면 glTF 가 큰 4개만 남긴다
  - 기본 자세(Edit 모드 뼈 위치)를 바꾸면 메시도 그 자세여야 한다. 자세를 바꾸려면 Pose 모드에서 돌린 뒤
    몸의 Armature 모디파이어를 Apply → Pose 모드에서 Apply ▸ Apply Pose as Rest Pose → 몸에 Armature 모디파이어 다시 추가
"""
import base64
import json
import os
import struct

import bpy


def project_dir():
    blend = bpy.data.filepath
    if not blend:
        raise RuntimeError('먼저 blender/cat_tabby_rig.blend 를 열어 주세요 (저장된 파일이어야 경로를 알 수 있다)')
    return os.path.abspath(os.path.join(os.path.dirname(blend), '..'))


def glb_to_embedded_json(glb_path, json_path):
    """GLB → 버퍼를 base64 로 품은 glTF JSON 한 파일 (tools/glb_to_json.cjs 와 같은 일)"""
    data = open(glb_path, 'rb').read()
    assert data[:4] == b'glTF', 'not a GLB'
    off = 12
    js = None
    binc = None
    while off < len(data):
        ln, typ = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + ln]
        if typ == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        elif typ == 0x004E4942:
            binc = chunk
        off += 8 + ln
    js['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(binc).decode('ascii')
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(js, f, separators=(',', ':'))


def main():
    root = project_dir()
    body = bpy.data.objects.get('CAT_Body')
    rig = bpy.data.objects.get('RIG_Cat')
    if body is None or rig is None:
        raise RuntimeError('CAT_Body 와 RIG_Cat 오브젝트가 있어야 합니다')
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    glb = os.path.join(root, 'public', 'models', 'tabby.glb')
    for o in bpy.context.selected_objects:
        o.select_set(False)
    body.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_yup=True,
                              export_skins=True, export_animations=False, export_morph=False,
                              export_image_format='JPEG', export_image_quality=88,
                              export_def_bones=True)  # 컨트롤(CTL_)·도우미(MCH_) 뼈는 게임으로 안 보낸다
    glb_to_embedded_json(glb, os.path.join(root, 'public', 'models', 'tabby.json'))
    bones = []
    for b in rig.data.bones:
        if not b.use_deform:
            continue
        h = rig.matrix_world @ b.head_local
        t = rig.matrix_world @ b.tail_local
        g = lambda p: [round(p.x, 5), round(p.z, 5), round(-p.y, 5)]  # Blender → 게임(Y 위, +Z 정면)
        bones.append({'name': b.name, 'parent': b.parent.name if b.parent else None, 'head': g(h), 'tail': g(t)})
    with open(os.path.join(root, 'src', 'cat', 'rig_tabby.json'), 'w', encoding='utf-8') as f:
        json.dump({'source': 'blender/cat_tabby_rig.blend (tools/blender_export_tabby.py)', 'bones': bones}, f, indent=1)
    print('[export] tabby.glb / tabby.json / rig_tabby.json 을 다시 썼습니다:', root)


main()
