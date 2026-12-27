# 얼굴을 고칠 때 비춰 볼 고양이 사진을 앞과 옆에 얹는다. make.py 가 부르고, 열려 있는 파일에 따로 돌려도 된다.
import math
import os

import bpy
from mathutils import Matrix, Vector

# 사진마다 (가로, 세로) 와 눈 가운데의 자리는 화소, 크기는 화소 하나의 길이(m), 기울기는 고개를 숙이는 각도다.
# 앞 사진은 두 눈 사이의 거리로 크기를 맞췄다. 그러면 얼굴 너비와 귀 높이도 맞는다. 옆 사진은 눈에서 귀 끝까지로 맞췄다
PHOTOS = {
    'front': dict(name='사진 앞', size=(1250, 1140), eye=(621.6, 611.5), at=(0, -.2634, .3265), scale=.051 / 386,
                  turn=Matrix.Rotation(math.pi / 2, 4, 'X'), tilt=0, side='FRONT'),
    'side': dict(name='사진 옆', size=(1400, 1407), eye=(555.6, 522.9), at=(0, -.2634, .3265), scale=5.9e-5 * 2308 / 1400,
                 turn=Matrix.Rotation(math.pi / 2, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'), tilt=29, side='DOUBLE_SIDED'),
}


def place(folder):
    scene = bpy.context.scene
    group = bpy.data.collections.get('얼굴 사진')
    if not group:
        group = bpy.data.collections.new('얼굴 사진')
        scene.collection.children.link(group)
    for file, p in PHOTOS.items():
        old = bpy.data.objects.get(p['name'])
        if old:
            bpy.data.objects.remove(old)
        image = bpy.data.images.load(os.path.join(folder, file + '.jpg'), check_existing=True)
        image.name = p['name']
        image.pack()
        image.filepath = f'//photos/{file}.jpg'
        o = bpy.data.objects.new(p['name'], None)
        group.objects.link(o)
        o.empty_display_type = 'IMAGE'
        o.data = image
        o.empty_display_size = max(p['size']) * p['scale']
        turn = p['turn'] @ Matrix.Rotation(math.radians(p['tilt']), 4, 'Z')
        eye = Vector((p['eye'][0] - p['size'][0] / 2, p['size'][1] / 2 - p['eye'][1], 0)) * p['scale']
        o.matrix_world = Matrix.Translation(Vector(p['at']) - turn @ eye) @ turn
        # 똑바로 앞이나 옆에서 볼 때만 고양이 위에 비친다. 고를 수도 그려 낼 수도 없다
        o.empty_image_depth = 'FRONT'
        o.empty_image_side = p['side']
        o.show_empty_image_perspective = False
        o.show_empty_image_only_axis_aligned = True
        o.use_empty_image_alpha = True
        o.color[3] = .5
        o.hide_select = o.hide_render = True
