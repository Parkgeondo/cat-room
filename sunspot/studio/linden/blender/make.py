# cat.glb 와 녹화한 행동으로 작업 파일을 만든다. model.mjs open 이 부른다: blender -b --python make.py -- cat.glb moves.json hodu.blend
import json
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

glb, moves_file, out = sys.argv[sys.argv.index('--') + 1:]
here = os.path.dirname(os.path.abspath(__file__))

bpy.ops.wm.read_homefile(use_factory_startup=True, use_empty=False)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=glb, merge_vertices=True, disable_bone_shape=True)
rig = bpy.data.objects['RIG_Cat']
cat = next(o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys)
for o in list(bpy.data.objects):
    if o not in (rig, cat) and not o.name.startswith('Hodu_'):
        bpy.data.objects.remove(o)
mesh = cat.data
scene = bpy.context.scene

# 입안과 윗입술 들림은 웨이트처럼 칠할 수 있게 점 그룹으로 바꾼다
for attr, name in (('_MOUTH', '입안'), ('_LIFT', '윗입술 들림')):
    a = mesh.attributes[attr]
    values = [0.0] * len(mesh.vertices)
    a.data.foreach_get('value', values)
    group = cat.vertex_groups.new(name=name)
    for i, v in enumerate(values):
        if v > 1e-6:
            group.add([i], v, 'REPLACE')
    mesh.attributes.remove(mesh.attributes[attr])

# 앱이 입술 선과 콧등을 칠하는 자리. 살갗을 옮기면 같이 따라간다 (모델 좌표)
if '_PAINT' in mesh.attributes:
    kept = [0.0] * (len(mesh.vertices) * 3)
    mesh.attributes['_PAINT'].data.foreach_get('vector', kept)
else:
    kept = None
    mesh.attributes.new('_PAINT', 'FLOAT_VECTOR', 'POINT')
paint = [c for i, v in enumerate(mesh.vertices)
         for c in (kept[i * 3:i * 3 + 3] if kept and any(kept[i * 3:i * 3 + 3]) else (v.co.x, v.co.z, -v.co.y))]
mesh.attributes['_PAINT'].data.foreach_set('vector', paint)

# 각막은 앱에서 반사만 더하는 투명한 덮개다. 여기서는 눈동자가 보이게 비운다
for m in mesh.materials:
    if m.name == 'CAT_Cornea':
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Alpha'].default_value = 0.0
        m.surface_render_method = 'BLENDED'

# 살의 면 방향은 모양에서 바로 나오게 한다. 적혀 있던 값을 두면 조각한 뒤에도 예전 빛이 남는다.
# 눈알은 납작하게 앉아 있어도 빛은 둥글게 받아야 하므로 적혀 있던 값을 지킨다 (0 은 모양에서 구하라는 뜻이다)
eyes = {i for i, m in enumerate(mesh.materials) if m.name in ('CAT_Eye', 'CAT_Cornea')}
normals = [Vector() for _ in mesh.loops]
for p in mesh.polygons:
    if p.material_index in eyes:
        for i in p.loop_indices:
            normals[i] = mesh.corner_normals[i].vector.copy()
bpy.context.view_layer.objects.active = cat
bpy.ops.mesh.customdata_custom_splitnormals_clear()
mesh.shade_smooth()
mesh.normals_split_custom_set(normals)

# 붙어 있는 뼈는 자리를 옮기는 움직임을 무시하므로 (어깨뼈의 미끄러짐) 모두 떼어 둔다
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for b in rig.data.edit_bones:
    b.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')

mod = next(m for m in cat.modifiers if m.type == 'ARMATURE')
mod.use_deform_preserve_volume = False
mod.show_in_editmode = mod.show_on_cage = True
mesh.use_mirror_x = True
cat.use_mesh_mirror_x = True
mesh.use_mirror_vertex_groups = True
rig.show_in_front = True
rig.data.display_type = 'STICK'

# 행동: 앱에서 녹화한 뼈의 움직임을 이 뼈대의 축으로 옮긴다
data = json.load(open(moves_file, encoding='utf-8'))
turn = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
back = turn.inverted()
order = [data['bones'].index(b.name) for b in rig.data.bones]
bones = list(rig.data.bones)
place = {b.name: i for i, b in enumerate(bones)}
rest = [b.matrix_local.copy() for b in bones]
local = [(rest[place[b.parent.name]].inverted() @ rest[i]).inverted() if b.parent else rest[i].inverted()
         for i, b in enumerate(bones)]
for pb in rig.pose.bones:
    pb.rotation_mode = 'QUATERNION'
keys = mesh.shape_keys


def curves(action, slot):
    layer = action.layers[0] if action.layers else action.layers.new('행동')
    strip = layer.strips[0] if layer.strips else layer.strips.new(type='KEYFRAME')
    return strip.channelbag(slot, ensure=True).fcurves


def fill(fc, values, first=1):
    fc.keyframe_points.add(len(values))
    fc.keyframe_points.foreach_set('co', [c for k, v in enumerate(values) for c in (first + k, v)])
    fc.keyframe_points.foreach_set('interpolation', [1] * len(values))
    fc.update()


rig.animation_data_create()
keys.animation_data_create()
actions = []
for number, move in enumerate(data['moves'], 1):
    action = bpy.data.actions.new(f"{number:02d} {move['name']}")
    action.use_fake_user = True
    body, face = action.slots.new('OBJECT', '몸'), action.slots.new('KEY', '표정')
    track = [[[] for _ in range(7)] for _ in bones]
    last = [None] * len(bones)
    for frame in move['frames']:
        pose = []
        for i, b in enumerate(bones):
            v = frame[order[i] * 7:order[i] * 7 + 7]
            d = Matrix.LocRotScale(Vector(v[:3]), Quaternion((v[6], *v[3:6])), None)
            pose.append(turn @ d @ back @ rest[i])
            above = pose[place[b.parent.name]].inverted() if b.parent else Matrix()
            loc, rot, _ = (local[i] @ above @ pose[i]).decompose()
            if last[i] and last[i].dot(rot) < 0:
                rot.negate()
            last[i] = rot
            for c, value in enumerate((*loc, *rot)):
                track[i][c].append(value)
    fc = curves(action, body)
    for b, t in zip(bones, track):
        path = f'pose.bones["{b.name}"].'
        for c in range(7):
            what, k = ('location', c) if c < 3 else ('rotation_quaternion', c - 3)
            fill(fc.new(path + what, index=k), t[c])
    fc = curves(action, face)
    for k, name in enumerate(data['forms']):
        values = [f[k] for f in move['keys']]
        fill(fc.new(f'key_blocks["{name}"].value'), values)
    for name, at in move['marks'].items():
        action.pose_markers.new(name).frame = at
    action['설명'] = move['note']
    action['칸'] = len(move['frames'])
    # 턱이 가장 많이 돌아간 칸. '입안 고치기' 가 여기서 멈춘다
    jaw = track[next(i for i, b in enumerate(bones) if b.name == 'jaw')][3]
    action['벌린 칸'] = min(range(len(jaw)), key=lambda i: abs(jaw[i])) + 1
    actions.append(action)

scene.render.fps = data['fps']
scene.frame_start = 1
rig.location = (0, 0, 0)

# 조명과 화면
sun = bpy.data.objects.new('햇빛', bpy.data.lights.new('햇빛', 'SUN'))
sun.data.energy = 3
sun.rotation_euler = (0.8, 0.1, 0.6)
scene.collection.objects.link(sun)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type != 'VIEW_3D':
            continue
        space = area.spaces.active
        space.shading.type = 'MATERIAL'
        space.clip_start = .002
        space.show_region_ui = True
        space.overlay.show_relationship_lines = False
        r3d = space.region_3d
        r3d.view_location = (0, -.03, .17)
        r3d.view_distance = .95
        r3d.view_rotation = Quaternion((.82, .44, .17, .32)).normalized()
        r3d.view_perspective = 'PERSP'

# 단추를 모아 둔 판을 파일 안에 넣어 둔다
text = bpy.data.texts.load(os.path.join(here, 'panel.py'), internal=True)
text.name = 'panel.py'
text.use_module = True
exec(compile(text.as_string(), 'panel.py', 'exec'), {'__name__': 'panel'})
photos = {'__name__': 'photos'}
exec(compile(open(os.path.join(here, 'photos.py'), encoding='utf-8').read(), 'photos.py', 'exec'), photos)
photos['place'](os.path.join(here, '../photos'))
exec(compile(open(os.path.join(here, 'eyes.py'), encoding='utf-8').read(), 'eyes.py', 'exec'), {'__name__': 'make'})
bpy.context.view_layer.objects.active = cat
bpy.ops.hodu.move(name=actions[0].name)
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
print('만듦', len(mesh.vertices), '점', len(mesh.polygons), '면', len(actions), '행동')
