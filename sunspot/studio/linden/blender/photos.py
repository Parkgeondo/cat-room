# 모델을 고칠 때 비춰 볼 고양이 사진을 앞과 옆에 얹는다. make.py 가 부르고, 열려 있는 파일에 따로 돌려도 된다.
import math
import os

import bpy
from mathutils import Matrix, Vector

# 사진마다 (가로, 세로) 와 눈 가운데의 자리는 화소, 크기는 화소 하나의 길이(m), 기울기는 고개를 숙이는 각도다.
# 앞 사진은 두 눈 사이의 거리로 크기를 맞췄다. 그러면 얼굴 너비와 귀 높이도 맞는다. 옆 사진은 눈에서 귀 끝까지로 맞췄다
# 진짜 고양이 사진은 왼쪽 옆모습이고, 그려 만든 사진(calm, yawn, loaf)은 오른쪽 옆모습이다. 식빵은 눈이 아니라 바닥에 높이를 맞춘다
UP = Matrix.Rotation(math.pi / 2, 4, 'X')
LEFT, RIGHT = (Matrix.Rotation(a, 4, 'Z') @ UP for a in (math.pi / 2, -math.pi / 2))
EYES = (0, -.2634, .3265)
PHOTOS = {
    'front': dict(name='사진 진짜 앞', size=(1250, 1140), eye=(621.6, 611.5), scale=.051 / 386, turn=UP),
    'side': dict(name='사진 진짜 옆', size=(1400, 1407), eye=(555.6, 522.9), scale=5.9e-5 * 2308 / 1400, turn=LEFT, tilt=29),
    'calm-front': dict(name='사진 평소 앞', eye=(700, 542), scale=.051 / 312, turn=UP),
    'calm-side': dict(name='사진 평소 옆', eye=(970, 574), scale=.0664 / 424, turn=RIGHT),
    'yawn-front': dict(name='사진 하품 앞', eye=(700, 460), scale=.051 / 312, turn=UP),
    'yawn-side': dict(name='사진 하품 옆', eye=(962, 498), scale=.0664 / 424, turn=RIGHT),
    'loaf-front': dict(name='사진 식빵 앞', eye=(700, 1134), scale=3.4e-4, turn=UP),
    'loaf-side': dict(name='사진 식빵 옆', eye=(1226, 1104), scale=3.4e-4, turn=RIGHT),
}


def place(folder):
    scene = bpy.context.scene
    group = bpy.data.collections.get('얼굴 사진')
    if not group:
        group = bpy.data.collections.new('얼굴 사진')
        scene.collection.children.link(group)
    for old in [o for o in group.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(old)
    for file, p in PHOTOS.items():
        size = p.get('size', (1400, 1400))
        image = bpy.data.images.load(os.path.join(folder, file + '.jpg'), check_existing=True)
        image.name = p['name']
        image.pack()
        image.filepath = f'//photos/{file}.jpg'
        o = bpy.data.objects.new(p['name'], None)
        group.objects.link(o)
        o.empty_display_type = 'IMAGE'
        o.data = image
        o.empty_display_size = max(size) * p['scale']
        turn = p['turn'] @ Matrix.Rotation(math.radians(p.get('tilt', 0)), 4, 'Z')
        eye = Vector((p['eye'][0] - size[0] / 2, size[1] / 2 - p['eye'][1], 0)) * p['scale']
        # 자세에 따라 얼굴이 옮겨 가면 panel.py 가 이 거리만큼 띄워 다시 맞춘다
        o['눈까지'] = turn @ eye
        o.matrix_world = Matrix.Translation(Vector(EYES) - turn @ eye) @ turn
        # 똑바로 앞이나 옆에서 볼 때만 고양이 위에 비친다. 고를 수도 그려 낼 수도 없다
        o.empty_image_depth = 'FRONT'
        o.empty_image_side = 'DOUBLE_SIDED' if p['turn'] == LEFT else 'FRONT'
        o.show_empty_image_perspective = False
        o.show_empty_image_only_axis_aligned = True
        o.use_empty_image_alpha = True
        o.color[3] = .5
        o.hide_select = o.hide_render = True
        o.hide_viewport = not file in ('front', 'side')
