# 목표 그림을 만든다. 원본 Study.blend는 읽기만 하고 저장하지 않는다.
# blender -b <Study.blend> -P target.py -- <출력.png> [샘플 수] [window]  (window: 창 부분만 두 배 크기로)
import bpy, sys
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out, samples = args[0], int(args[1]) if len(args) > 1 else 128
sc = bpy.context.scene
sc.frame_set(55)
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import look, landscape
landscape.build()

# 볕이 지나는 길이 은은하게 보이도록 방 안에 아주 옅은 공기를 채운다.
bpy.ops.mesh.primitive_cube_add(size=1, location=(-.1, -.37, .8))
air = bpy.context.object
air.scale = (3.6, 1.9, 1.8)  # 뒷면은 y=.58. 벽(.60)과 겹치면 검게 나온다
am = bpy.data.materials.new('Air')
am.use_nodes = True
am.node_tree.nodes.clear()
vs = am.node_tree.nodes.new('ShaderNodeVolumeScatter')
vs.inputs['Density'].default_value = .036
vs.inputs['Anisotropy'].default_value = .55
vs.inputs['Color'].default_value = (1, .93, .82, 1)
am.node_tree.links.new(vs.outputs[0], am.node_tree.nodes.new('ShaderNodeOutputMaterial').inputs['Volume'])
air.data.materials.append(am)

# --- 카메라: 앱의 첫 화면과 같은 구도 ------------------------------------
cam = sc.camera
cam.location = (-.0826, -1.453, .828)
aim = Vector((.012, 0, .318))
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'VERTICAL'
cam.data.angle = .5585054
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = 1.46
cam.data.dof.aperture_fstop = 3.2

look.use_gpu()
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Khronos PBR Neutral'  # 앱의 NeutralToneMapping과 같다
sc.view_settings.look = 'None'
sc.view_settings.exposure = 0
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1440, 900, 100
sc.render.image_settings.file_format = 'PNG'
if 'window' in args:
    sc.render.resolution_percentage = 200
    sc.render.use_border = sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = 0, .42, .44, 1
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
