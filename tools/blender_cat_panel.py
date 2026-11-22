"""
'고양이' 패널 (3D 화면 → N 키 → 고양이 탭). tools/blender_bake_import.py 가 .blend 안에 cat_panel.py 텍스트로 넣고 등록한다.
파일을 다시 열 때 자동으로 켜지려면 블렌더가 스크립트 자동 실행을 허락해야 한다
(파일을 열 때 위에 뜨는 'Allow Execution', 또는 Preferences ▸ Save & Load ▸ Auto Run Python Scripts).
안 켜졌으면 Scripting 탭에서 cat_panel.py 를 열고 Run Script.

- 키프레임 클립 (CLIP_<이름>): 게임이 그대로 재생하는 동작. [<이름> 보기] → 컨트롤을 움직이고 키(I) → [클립 내보내기]
  → src/cat/clips.json (tools/blender_export_clip.py). 처음 만들기: tools/blender_make_clip.py
- 클립 고르기: 게임에서 구운 동작(BAKE_) 위에 보정 동작(FIX_)이 겹쳐 재생된다 (NLA: BAKE 트랙 + 그 위 FIX, Combine)
- 고치기: 포즈 모드에서 컨트롤(발 상자, 몸·꼬리 원)을 움직이고 키(I)를 넣으면 FIX_<클립>에 들어간다.
  BAKE_ 는 다시 구우면 덮어써지니 건드리지 않는다. 컨트롤 리그: tools/blender_control_rig.py
- 게임으로: '보정 내보내기' → src/cat/corrections.json. 개발 서버가 떠 있으면 게임이 다시 불러온다
- 모델: 메시·가중치·뼈 위치를 고쳤으면 '모델 내보내기' (tools/blender_export_tabby.py). 뼈 위치를 바꿨으면 게임에서 다시 구울 것
"""
import os

import bpy

LABELS = [
    ('x', '보정 진행도 x'),
    ('speed_cms', '속도 cm/s'),
    ('gait_phase', '걸음 위상'),
    ('gait_hz', '걸음 주기 Hz'),
    ('duty', '디딤 비율'),
    ('bend_deg', '척추 휨 (가슴 쪽) °'),
    ('rear_bend_deg', '척추 휨 (엉덩이 쪽) °'),
    ('yaw_deg', '몸 방향 °'),
    ('front_y_cm', '가슴 높이 cm'),
    ('rear_y_cm', '엉덩이 높이 cm'),
    ('jump_progress', '점프 진행도 (0 재기~5 끝, 기어오르기는 ~6)'),
    ('sit_progress', '앉기 진행도 (0~1 앉음, ~2 일어섬)'),
]
LEGS = [('LF', '왼앞'), ('RF', '오른앞'), ('LH', '왼뒤'), ('RH', '오른뒤')]
CORR_NOTE = {
    'walk': '걷기 (걸음 위상으로 한 바퀴 반복)',
    'stand': '서 있기 (프레임 평균 하나)',
    'sit': '앉기 (진행도 0~2)',
    'loaf': '식빵 (진행도 0~2)',
    'jump_up': '뛰어오르기 (진행도 0~5)',
    'jump_down': '뛰어내리기 (진행도 0~5)',
    'climb': '모서리 기어오르기 (진행도 0~6)',
}


def project_dir():
    return os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), '..'))


def run_tool(name):
    path = os.path.join(project_dir(), 'tools', name)
    code = compile(open(path, encoding='utf-8').read(), path, 'exec')
    exec(code, {'__name__': '__main__', '__file__': path})


def clip_items(self, context):
    out = []
    for a in sorted(bpy.data.actions, key=lambda a: a.name):
        if a.name.startswith('BAKE_'):
            c = a.name[5:]
            out.append((c, c, CORR_NOTE.get(a.get('bake_corr', ''), '보기 전용 (게임으로 안 감)')))
    return out or [('none', '(구운 동작 없음)', '')]


def show_clip(clip):
    rig = bpy.data.objects['RIG_Cat']
    bake = bpy.data.actions['BAKE_' + clip]
    fix = bpy.data.actions.get('FIX_' + clip) or bpy.data.actions.new('FIX_' + clip)
    fix.use_fake_user = True
    ad = rig.animation_data_create()
    for tr in list(ad.nla_tracks):
        if tr.name == 'BAKE':
            ad.nla_tracks.remove(tr)
    tr = ad.nla_tracks.new()
    tr.name = 'BAKE'
    st = tr.strips.new('BAKE_' + clip, 1, bake)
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
    ad.action_influence = 1.0
    num = bpy.data.objects.get('BAKE_수치')
    na = bpy.data.actions.get('NUM_' + clip)
    if num and na:
        nad = num.animation_data_create()
        nad.action = na
        if len(na.slots) and nad.action_slot is None:
            nad.action_slot = na.slots[0]
    sc = bpy.context.scene
    n = int(bake.get('bake_frames', bake.frame_range[1]))
    sc.frame_start = 1
    sc.frame_end = n
    sc.frame_set(1)
    sc['cat_clip'] = clip
    sc['cat_keyclip'] = ''


def keyclips():
    return [a.name[5:] for a in sorted(bpy.data.actions, key=lambda a: a.name) if a.name.startswith('CLIP_')]


def show_keyclip(clip):
    """키프레임 클립(CLIP_<이름>)만 본다: 아래에 구운 동작 없이 이 동작 그대로 = 게임에 나오는 그대로"""
    rig = bpy.data.objects['RIG_Cat']
    act = bpy.data.actions['CLIP_' + clip]
    ad = rig.animation_data_create()
    for tr in list(ad.nla_tracks):
        if tr.name == 'BAKE':
            ad.nla_tracks.remove(tr)
    ad.action = act
    if len(act.slots):
        ad.action_slot = act.slots[0]
    ad.action_blend_type = 'REPLACE'
    ad.action_extrapolation = 'HOLD'
    ad.action_influence = 1.0
    for pb in rig.pose.bones:
        if pb.name.startswith('CTL_paw_') and 'ik' in pb.keys():
            pb['ik'] = 1.0
    sc = bpy.context.scene
    n = int(act.get('clip_frames', round(act.frame_range[1])))
    sc.frame_start = 1
    # 한 바퀴 도는 클립은 마지막 프레임(= 첫 프레임과 같은 자세)을 빼고 재생해야 끊김 없이 돈다
    sc.frame_end = n - 1 if act.get('clip_cyclic', True) else n
    sc.frame_set(1)
    sc['cat_clip'] = ''
    sc['cat_keyclip'] = clip


class CAT_OT_show_keyclip(bpy.types.Operator):
    bl_idname = 'cat.show_keyclip'
    bl_label = '키프레임 클립 보기'
    bl_description = 'CLIP_ 동작만 본다 (게임이 그대로 재생하는 동작). 여기서 넣는 키는 CLIP_ 에 바로 들어간다'
    clip: bpy.props.StringProperty()

    def execute(self, context):
        if not bpy.data.actions.get('CLIP_' + self.clip):
            self.report({'ERROR'}, f'CLIP_{self.clip} 동작이 없습니다')
            return {'CANCELLED'}
        show_keyclip(self.clip)
        return {'FINISHED'}


class CAT_OT_export_clips(bpy.types.Operator):
    bl_idname = 'cat.export_clips'
    bl_label = '클립 내보내기 (게임으로)'
    bl_description = 'CLIP_ 동작들 → src/cat/clips.json (디딘 발이 미끄러진 양은 시스템 콘솔에 찍힌다)'

    def execute(self, context):
        run_tool('blender_export_clip.py')
        self.report({'INFO'}, '클립을 src/cat/clips.json 에 썼습니다')
        return {'FINISHED'}


def draw_keyclips(lay, context):
    names = keyclips()
    if not names:
        return
    sc = context.scene
    box = lay.box()
    box.label(text='키프레임 클립 (게임이 그대로 재생)')
    row = box.row(align=True)
    for c in names:
        row.operator('cat.show_keyclip', text=c + ' 보기', depress=sc.get('cat_keyclip', '') == c).clip = c
    cur = sc.get('cat_keyclip', '')
    act = bpy.data.actions.get('CLIP_' + cur) if cur else None
    if act:
        n = int(act.get('clip_frames', round(act.frame_range[1])))
        box.label(text=f'지금: CLIP_{cur}  ({sc.frame_current} / {n - 1} 프레임)')
        if act.get('clip_cyclic', True):
            box.label(text=f'프레임 {n} 은 1 과 같게 (한 바퀴의 끝 = 처음)')
        stride = act.get('clip_stride', 0.0)
        if stride:
            # (값을 바꾸는 칸은 두지 않는다 — 실수로 끌려 2m 가 넘는 값이 저장된 적이 있다. 바꾸려면 동작의 사용자 속성 clip_stride)
            box.label(text=f'보폭 {stride * 100:.1f}cm — 디딘 발은 프레임마다 {stride / (n - 1) * 1000:.2f}mm 씩 뒤로')
    box.operator('cat.export_clips', icon='EXPORT')


class CAT_OT_show_clip(bpy.types.Operator):
    bl_idname = 'cat.show_clip'
    bl_label = '이 클립 보기'
    clip: bpy.props.StringProperty()

    def execute(self, context):
        clip = self.clip or context.scene.cat_clip_pick
        if not bpy.data.actions.get('BAKE_' + clip):
            self.report({'ERROR'}, f'BAKE_{clip} 동작이 없습니다')
            return {'CANCELLED'}
        show_clip(clip)
        return {'FINISHED'}


class CAT_OT_export_fix(bpy.types.Operator):
    bl_idname = 'cat.export_fix'
    bl_label = '보정 내보내기 (게임으로)'
    bl_description = 'FIX_ 동작들 → src/cat/corrections.json'

    def execute(self, context):
        run_tool('blender_export_fix.py')
        self.report({'INFO'}, '보정을 src/cat/corrections.json 에 썼습니다')
        return {'FINISHED'}


class CAT_OT_reimport(bpy.types.Operator):
    bl_idname = 'cat.reimport'
    bl_label = '구운 동작 다시 가져오기'
    bl_description = 'blender/bake/*.json → BAKE_ 동작 (FIX_ 는 그대로)'

    def execute(self, context):
        run_tool('blender_bake_import.py')
        return {'FINISHED'}


class CAT_OT_export_model(bpy.types.Operator):
    bl_idname = 'cat.export_model'
    bl_label = '모델 내보내기 (게임으로)'
    bl_description = '메시·가중치·뼈 위치 → public/models/tabby.* + src/cat/rig_tabby.json'

    def execute(self, context):
        rig = bpy.data.objects['RIG_Cat']
        was = rig.data.pose_position
        rig.data.pose_position = 'REST'
        try:
            run_tool('blender_export_tabby.py')
        finally:
            rig.data.pose_position = was
        self.report({'INFO'}, '모델을 내보냈습니다')
        return {'FINISHED'}


class CAT_OT_control_rig(bpy.types.Operator):
    bl_idname = 'cat.control_rig'
    bl_label = '컨트롤 리그 다시 만들기'
    bl_description = '발 상자·몸 원 위젯을 새로 만들고 모든 BAKE_ 에 발 상자 키를 다시 넣는다 (tools/blender_control_rig.py)'

    def execute(self, context):
        run_tool('blender_control_rig.py')
        self.report({'INFO'}, '컨트롤 리그를 다시 만들었습니다')
        return {'FINISHED'}


def draw_controls(lay, context):
    rig = bpy.data.objects.get('RIG_Cat')
    if rig is None:
        return
    box = lay.box()
    if not rig.pose.bones.get('CTL_paw_LF'):
        box.label(text='컨트롤 리그 없음')
        box.operator('cat.control_rig', icon='ARMATURE_DATA')
        return
    box.label(text='다리: 1 = 발 상자(IK), 0 = 뼈 직접(FK)')
    row = box.row(align=True)
    for lid, lname in LEGS:
        pb = rig.pose.bones.get('CTL_paw_' + lid)
        if pb is not None and 'ik' in pb.keys():
            row.prop(pb, '["ik"]', text=lname, slider=True)
    cols = rig.data.collections
    row = box.row(align=True)
    for nm in ('몸 (FK)', '다리 IK', '다리 FK'):
        c = cols.get(nm)
        if c:
            row.prop(c, 'is_visible', text=nm, toggle=True)
    box.operator('cat.control_rig', icon='ARMATURE_DATA')


class CAT_PT_panel(bpy.types.Panel):
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = '고양이'
    bl_label = '고양이 동작'

    def draw(self, context):
        sc = context.scene
        lay = self.layout
        row = lay.row(align=True)
        row.prop(sc, 'cat_clip_pick', text='')
        row.operator('cat.show_clip', text='보기').clip = ''
        clip = sc.get('cat_clip', '')
        bake = bpy.data.actions.get('BAKE_' + clip) if clip else None
        draw_controls(lay, context)
        draw_keyclips(lay, context)
        if not bake:
            if not sc.get('cat_keyclip', ''):
                lay.label(text='클립을 고르고 [보기]')
            return
        corr = bake.get('bake_corr', '')
        box = lay.box()
        box.label(text=f'지금: {clip}  ({sc.frame_current} / {sc.frame_end} 프레임)')
        box.label(text='보정 → 게임: ' + (CORR_NOTE.get(corr, corr) if corr else '없음 (보기 전용)'))
        fix = bpy.data.actions.get('FIX_' + clip)
        nkeys = 0
        if fix:
            for layer in fix.layers:
                for strip in layer.strips:
                    for cb in strip.channelbags:
                        nkeys += sum(len(fc.keyframe_points) for fc in cb.fcurves)
        box.label(text=f'FIX_{clip} 키 {nkeys}개 — 포즈 모드에서 발 상자·원을 움직이고 I')

        num = bpy.data.objects.get('BAKE_수치')
        if num:
            ev = num.evaluated_get(context.evaluated_depsgraph_get())
            col = lay.box().column(align=True)
            col.label(text='게임 수치 (이 프레임)')
            for key, label in LABELS:
                if key in ev.keys():
                    col.label(text=f'{label}: {ev[key]:.3g}')
            for lid, lname in LEGS:
                if f'{lid}_planted' in ev.keys():
                    st = '디딤' if ev[f'{lid}_planted'] > 0.5 else f'스윙 {ev[lid + "_swing"]:.2f}'
                    col.label(text=f'{lname}: {st} · 다리 오차 {ev[lid + "_ik_cm"]:.1f}cm · 발 높이 {ev[lid + "_paw_y_cm"]:.1f}cm')
            lay.label(text='곡선: BAKE_수치 선택 → Graph Editor')
        col = lay.column(align=True)
        col.operator('cat.export_fix', icon='EXPORT')
        col.operator('cat.export_model', icon='MESH_DATA')
        col.operator('cat.reimport', icon='IMPORT')


CLASSES = (CAT_OT_show_clip, CAT_OT_show_keyclip, CAT_OT_export_clips, CAT_OT_export_fix, CAT_OT_reimport, CAT_OT_export_model,
           CAT_OT_control_rig, CAT_PT_panel)


def register():
    for c in CLASSES:
        try:
            bpy.utils.unregister_class(getattr(bpy.types, c.__name__))
        except Exception:
            pass
        bpy.utils.register_class(c)
    bpy.types.Scene.cat_clip_pick = bpy.props.EnumProperty(name='클립', items=clip_items)


register()
