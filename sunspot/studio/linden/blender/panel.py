# '호두' 판 (3D 화면에서 N 키 → 호두 탭). 행동을 돌려 보고, 고칠 곳으로 바로 가고, 고친 모델을 앱에 넣는다.
import os
import subprocess
import tempfile

import bpy

FACE = 'Basis'


def find():
    rig = bpy.data.objects.get('RIG_Cat')
    cat = next((o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys and 'Blink' in o.data.shape_keys.key_blocks), None)
    return rig, cat


def leave():
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')


def pick(*objects):
    leave()
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objects)
    bpy.context.view_layer.objects.active = objects[0]


def aim():
    """고른 점이 화면에 차게 한다"""
    area = bpy.context.area
    region = area and area.type == 'VIEW_3D' and next((r for r in area.regions if r.type == 'WINDOW'), None)
    if region:
        with bpy.context.temp_override(region=region):
            bpy.ops.view3d.view_selected()


def bones(show):
    """얼굴을 고칠 때는 뼈대 선이 가리지 않게 숨긴다"""
    space = bpy.context.space_data
    if space and space.type == 'VIEW_3D':
        space.overlay.show_bones = show


def play(name):
    rig, cat = find()
    action = bpy.data.actions[name]
    for owner, slot in ((rig, 0), (cat.data.shape_keys, 1)):
        ad = owner.animation_data or owner.animation_data_create()
        ad.action = action
        ad.action_slot = action.slots[slot]
    rig.data.pose_position = 'POSE'
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, int(action['칸'])
    scene.timeline_markers.clear()
    for m in action.pose_markers:
        scene.timeline_markers.new(m.name, frame=m.frame)


def rest():
    """네 발로 선 처음 모양. 셰이프 키도 모두 끈다"""
    rig, cat = find()
    rig.data.pose_position = 'REST'
    keys = cat.data.shape_keys
    if keys.animation_data:
        keys.animation_data.action = None
    for k in keys.key_blocks[1:]:
        k.value = 0
    cat.active_shape_key_index = 0
    cat.show_only_shape_key = False


class Move(bpy.types.Operator):
    bl_idname = 'hodu.move'
    bl_label = '행동 보기'
    bl_description = '이 행동을 불러온다. 스페이스 키로 돌려 본다'
    bl_options = {'UNDO'}
    name: bpy.props.StringProperty()

    def execute(self, context):
        play(self.name)
        bones(True)
        context.scene.frame_set(1)
        return {'FINISHED'}


class Weights(bpy.types.Operator):
    bl_idname = 'hodu.weights'
    bl_label = '웨이트 칠하기'
    bl_description = '지금 보이는 자세 그대로 웨이트를 칠한다. Alt 를 누른 채 뼈를 누르면 그 뼈의 웨이트로 바뀐다'
    bl_options = {'UNDO'}

    def execute(self, context):
        rig, cat = find()
        pick(cat, rig)
        bones(True)
        bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
        # 처음 들어오면 허리뼈부터 보여 준다. 입안 표시 같은 것은 뼈가 아니라 온몸이 까맣게 보인다
        if cat.vertex_groups.active.name not in rig.data.bones:
            cat.vertex_groups.active_index = cat.vertex_groups['spine_02'].index
        tools = context.scene.tool_settings
        tools.use_auto_normalize = True
        tools.vertex_group_user = 'ACTIVE'
        return {'FINISHED'}


class Face(bpy.types.Operator):
    bl_idname = 'hodu.face'
    bl_label = '얼굴 모양 고치기'
    bl_description = '처음 모양으로 되돌리고 조각 모드로 들어간다. 바꾼 모양은 모든 행동에 그대로 쓰인다'
    bl_options = {'UNDO'}

    def execute(self, context):
        _, cat = find()
        leave()
        rest()
        pick(cat)
        bones(False)
        bpy.ops.object.mode_set(mode='SCULPT')
        return {'FINISHED'}


class Mouth(bpy.types.Operator):
    bl_idname = 'hodu.mouth'
    bl_label = '입안 고치기'
    bl_description = '입을 끝까지 벌린 채 편집 모드로 들어가 입 둘레만 남긴다. 숨긴 곳은 Alt+H 로 다시 보인다'
    bl_options = {'UNDO'}

    def execute(self, context):
        _, cat = find()
        name = next(a.name for a in bpy.data.actions if a.name.endswith('하품'))
        leave()
        play(name)
        context.scene.frame_set(int(bpy.data.actions[name]['벌린 칸']))
        cat.active_shape_key_index = 0
        pick(cat)
        mesh, group = cat.data, cat.vertex_groups['입안'].index
        inside = [any(g.group == group and g.weight > .5 for g in v.groups) for v in mesh.vertices]
        near = list(inside)
        for _ in range(7):
            grown = list(near)
            for e in mesh.edges:
                a, b = e.vertices
                if near[a] or near[b]:
                    grown[a] = grown[b] = True
            near = grown
        for part in (mesh.polygons, mesh.edges):
            part.foreach_set('select', [False] * len(part))
        mesh.vertices.foreach_set('select', inside)
        mesh.vertices.foreach_set('hide', [not n for n in near])
        mesh.edges.foreach_set('hide', [not (near[e.vertices[0]] and near[e.vertices[1]]) for e in mesh.edges])
        mesh.polygons.foreach_set('hide', [not all(near[v] for v in p.vertices) for p in mesh.polygons])
        bpy.ops.object.mode_set(mode='EDIT')
        aim()
        return {'FINISHED'}


class Photo(bpy.types.Operator):
    bl_idname = 'hodu.photo'
    bl_label = '사진에 맞춰 보기'
    bl_description = '사진과 겹치게 얼굴을 똑바로 본다. 자세를 잡고 있었으면 처음 모양으로 되돌린다. 화면을 돌리면 사진은 사라진다'
    side: bpy.props.BoolProperty()

    def execute(self, context):
        if find()[0].data.pose_position == 'POSE':
            rest()
        view = context.space_data.region_3d
        # 원근 화면에서 시작해야 손으로 돌렸을 때 원근으로 돌아가고 사진도 함께 사라진다
        view.view_perspective = 'PERSP'
        view.view_location = (0, -.22, .325)
        view.view_distance = .32
        bpy.ops.view3d.view_axis(type='RIGHT' if self.side else 'FRONT')
        bones(False)
        return {'FINISHED'}


def photos():
    return [o for o in bpy.data.objects if o.type == 'EMPTY' and o.name.startswith('사진 ')]


def fade(scene, context):
    for o in photos():
        o.color[3] = scene.hodu_photo
        o.hide_viewport = scene.hodu_photo == 0


def export(path):
    """앱에 넣을 GLB 를 쓴다. 보고 있던 행동과 모드는 그대로 돌려 놓는다"""
    rig, cat = find()
    leave()
    keys, scene = cat.data.shape_keys, bpy.context.scene
    held = rig.animation_data and rig.animation_data.action
    frame, posing = scene.frame_current, rig.data.pose_position
    values = [k.value for k in keys.key_blocks]
    groups = {n: cat.vertex_groups[n].index for n in ('입안', '윗입술 들림')}
    rest()
    mesh = cat.data
    try:
        for attr, name in (('_MOUTH', '입안'), ('_LIFT', '윗입술 들림')):
            if attr in mesh.attributes:
                mesh.attributes.remove(mesh.attributes[attr])
            a = mesh.attributes.new(attr, 'FLOAT', 'POINT')
            a.data.foreach_set('value', [next((g.weight for g in v.groups if g.group == groups[name]), 0.0) for v in mesh.vertices])
        pick(cat, rig, *[o for o in bpy.data.objects if o.name.startswith(('Hodu_Tongue', 'Hodu_Tooth'))])
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False,
                                  export_rest_position_armature=True, export_morph=True, export_morph_normal=False,
                                  export_attributes=True, export_apply=False, export_extras=False,
                                  export_influence_nb=4, export_image_format='AUTO', export_yup=True)
    finally:
        for attr in ('_MOUTH', '_LIFT'):
            if attr in mesh.attributes:
                mesh.attributes.remove(mesh.attributes[attr])
        for k, v in zip(keys.key_blocks, values):
            k.value = v
        if held:
            play(held.name)
            scene.frame_set(frame)
        rig.data.pose_position = posing


def tool(*args):
    """node studio/linden/model.mjs 를 돌리고 (잘 됐는지, 나온 글) 을 돌려준다"""
    folder = os.path.dirname(bpy.data.filepath)
    flags = {'creationflags': subprocess.CREATE_NO_WINDOW} if os.name == 'nt' else {}
    try:
        r = subprocess.run(['node', os.path.join(folder, 'model.mjs'), *args], capture_output=True, text=True, encoding='utf-8', **flags)
    except FileNotFoundError:
        return False, 'Node.js 를 찾지 못했습니다'
    return r.returncode == 0, (r.stdout + r.stderr).strip()


class Send(bpy.types.Operator):
    bl_idname = 'hodu.send'
    bl_label = '앱에 넣기'
    bl_description = '작업 파일을 저장하고, 고친 모델을 검사해 cat.glb 에 넣는다. 바로 전 모델은 cat.prev.glb 로 남는다'

    def execute(self, context):
        if not bpy.data.filepath:
            self.report({'ERROR'}, '먼저 파일을 저장해 주세요')
            return {'CANCELLED'}
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, 'hodu.glb')
            export(path)
            args = ['take', path] + (['--fold'] if context.scene.hodu_fold else [])
            ok, said = tool(*args)
        bpy.ops.wm.save_mainfile()
        context.scene['호두 결과'] = said
        self.report({'INFO' if ok else 'ERROR'}, said)
        return {'FINISHED'} if ok else {'CANCELLED'}


class Look(bpy.types.Operator):
    bl_idname = 'hodu.look'
    bl_label = '앱에서 보기'
    bl_description = '지금 cat.glb 로 앱을 만들어 브라우저로 연다. 공개된 사이트는 바뀌지 않는다'

    def execute(self, context):
        ok, said = tool('look')
        self.report({'INFO' if ok else 'ERROR'}, said)
        return {'FINISHED'} if ok else {'CANCELLED'}


class Panel(bpy.types.Panel):
    bl_idname = 'HODU_PT_main'
    bl_label = '호두'
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = '호두'

    def draw(self, context):
        box = self.layout
        rig, _ = find()
        now = rig and rig.animation_data and rig.animation_data.action
        box.label(text='행동 (스페이스: 돌려 보기)')
        col = box.column(align=True)
        for a in bpy.data.actions:
            if '칸' in a:
                col.operator('hodu.move', text=a.name[3:], depress=a == now).name = a.name
        box.label(text='고치기')
        col = box.column(align=True)
        col.operator('hodu.weights', icon='WPAINT_HLT')
        col.operator('hodu.face', icon='SCULPTMODE_HLT')
        col.operator('hodu.mouth', icon='EDITMODE_HLT')
        if photos():
            box.label(text='얼굴 사진')
            row = box.row(align=True)
            row.operator('hodu.photo', text='앞').side = False
            row.operator('hodu.photo', text='옆').side = True
            box.prop(context.scene, 'hodu_photo', slider=True)
        box.label(text='앱')
        box.prop(context.scene, 'hodu_fold')
        col = box.column(align=True)
        col.operator('hodu.send', icon='EXPORT')
        col.operator('hodu.look', icon='URL')
        for line in str(context.scene.get('호두 결과', '')).splitlines()[:8]:
            box.label(text=line)


CLASSES = (Move, Weights, Face, Mouth, Photo, Send, Look, Panel)


def register():
    for c in CLASSES:
        old = getattr(bpy.types, c.bl_idname if c is Panel else c.bl_idname.replace('hodu.', 'HODU_OT_'), None)
        if old:
            bpy.utils.unregister_class(old)
        bpy.utils.register_class(c)
    bpy.types.Scene.hodu_fold = bpy.props.BoolProperty(
        name='식빵 살 다시 빚기', default=False,
        description='몸통이나 다리의 모양, 웨이트를 고쳤을 때 켠다. 손으로 고친 Fold 키는 새로 빚은 것으로 바뀐다')

    bpy.types.Scene.hodu_photo = bpy.props.FloatProperty(
        name='진하기', default=.5, min=0, max=1, update=fade, description='사진이 비치는 정도. 0 이면 숨긴다')


register()
