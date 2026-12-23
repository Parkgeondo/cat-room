# 앱이 쓰는 빛, 질감, 풍경을 Blender에서 뽑는다. 원본 Study.blend는 읽기만 하고 저장하지 않는다.
# blender -b --factory-startup <Study.blend> -P bake.py -- [room] [tiles] [view]   (비우면 모두)
#   room  : room.glb, light.webp       움직이지 않는 빛을 입힌 방
#   tiles : wood/linen/plaster(.webp, _n.webp)   반복해서 까는 질감
#   view  : view.webp, env.hdr         창밖 풍경, 반사에 쓰는 주변 환경
import bpy, sys, math, time
import numpy as np
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parents[1] / 'design' / 'miniature'))
jobs = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
jobs = jobs or ['room', 'tiles', 'view']
sc = bpy.context.scene
sc.frame_set(55)
import look

look.use_gpu()
B = sc.render.bake  # 원본에 남아 있는 굽기 설정에 기대지 않는다
B.use_selected_to_active = B.use_cage = B.use_multires = False
B.normal_space = 'TANGENT'
RANGE = 4.  # 빛 1을 넘는 값도 담으려고 sqrt(빛/4)로 저장한다. study.ts의 LIGHT_RANGE와 같아야 한다.
for o in list(bpy.data.objects):
    if o.name.startswith(('Garden_', 'Village_')) or o.name in ('Hodu', 'RIG_Cat'):
        bpy.data.objects.remove(o, do_unlink=True)


def encode(a):
    return np.sqrt(np.clip(a / RANGE, 0, 1))


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def save(name, rgb, quality):
    """0~1 배열(아래 줄부터)을 그대로 8비트 WebP로 저장한다."""
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = rgb[..., :3]
    im.pixels.foreach_set(px.ravel())
    im.file_format = 'WEBP'
    im.save(filepath=str(HERE / (name + '.webp')), quality=quality)
    print('저장', name, w, h, (HERE / (name + '.webp')).stat().st_size)


def blank(name, w, h):
    im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    return im


def read(im):
    a = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)[..., :3]


def aim(o, im=None):
    """굽는 결과가 들어갈 그림을 모든 재질에 지정하고 이 물체만 고른다."""
    for s in o.material_slots:
        t = s.material.node_tree
        n = t.nodes.get('BakeTo') or t.nodes.new('ShaderNodeTexImage')
        n.name = 'BakeTo'
        n.image = im
        t.nodes.active = n
    bpy.context.view_layer.update()
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


SUN = bpy.data.objects['Sun']
OTHERS = [o for o in bpy.data.objects if o.type == 'LIGHT' and o != SUN]
BG = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[1]
AIR = BG.default_value


def lights(sun, others):
    SUN.hide_render = not sun
    for o in OTHERS:
        o.hide_render = not others
    BG.default_value = AIR if others else 0


def bake(kind, passes, samples, **kw):
    t = time.time()
    sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, pass_filter=passes, use_clear=True, margin=6, **kw)
    print('굽기', kind, sorted(passes), round(time.time() - t, 1), '초')


# --- 방 ---------------------------------------------------------------
MAP = ('Studio_', 'Window_Walnut', 'Window_Birch', 'Window_Oak', 'Library_Paper', 'Library_Clay', 'Library_Enamel', 'Library_Oak')
CLOTH = ('Window_LinenDrape',)
HANG = ('Vignettes_',)
FULL = ('Window_Ivory', 'Vines_', 'Flowers_', 'Gallery_')
SOLID = ('Flowers_Celadon',)  # 유약 반사가 필요해서 해와 함께 실시간으로 그린다


def group_of(n):
    if n.startswith(MAP):
        return 'Lit_Map'
    if n.startswith(CLOTH):
        return 'Full_Map'
    if n.startswith(HANG):
        return 'Full_Hanging'
    if n.startswith(FULL) and n not in SOLID:
        return 'Full_Vertex'
    return 'Lit_Vertex'


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def blur_once(a):
    """남은 계산 잡티만 누르는 작은 흐림. 빈 칸은 섞지 않는다."""
    w = (a.sum(-1, keepdims=True) > 0).astype(np.float32)
    s, k = np.zeros_like(a), np.zeros_like(w)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            g = (2 - abs(dx)) * (2 - abs(dy))
            s += np.roll(a * w, (dy, dx), (0, 1)) * g
            k += np.roll(w, (dy, dx), (0, 1)) * g
    return np.where(w > 0, s / np.maximum(k, 1e-6), 0)


def grain(me):
    """판자마다 긴 쪽으로 나뭇결이 흐르도록 반복 질감 좌표를 만든다. 크기는 study.ts의 질감 크기와 같다."""
    n = len(me.vertices)
    part = np.arange(n)
    e = np.empty(len(me.edges) * 2, int)
    me.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    while True:  # 이어진 점끼리 같은 번호로
        low = np.minimum(part[e[:, 0]], part[e[:, 1]])
        new = part.copy()
        np.minimum.at(new, e[:, 0], low)
        np.minimum.at(new, e[:, 1], low)
        new = new[new]
        if (new == part).all():
            break
        part = new
    co = np.empty(n * 3)
    me.vertices.foreach_get('co', co)
    x, y, z = co.reshape(-1, 3).T
    x, y, z = x, z, -y  # 앱의 축
    uv = np.empty((n, 2))
    rng = np.random.default_rng(4)
    for k in np.unique(part):
        i = part == k
        long = np.argmax([np.ptp(x[i]) * 1.001, np.ptp(y[i]), np.ptp(z[i])])
        a, b = ((x, z - y * .83), (y, x + z * .83), (z, x - y * .83))[long]
        uv[i] = np.stack([a[i], b[i]], 1) + rng.uniform(0, 2, 2)
    slot = np.empty(len(me.polygons), int)
    me.polygons.foreach_get('material_index', slot)
    size = np.array([(1.4, 1.4) if 'Plaster' in m.name else (2., .8) for m in me.materials])
    v = np.empty(len(me.loops), int)
    me.loops.foreach_get('vertex_index', v)
    count = np.empty(len(me.polygons), int)
    me.polygons.foreach_get('loop_total', count)
    out = uv[v] / size[np.repeat(slot, count)]
    me.uv_layers.new(name='Tile').data.foreach_set('uv', out.astype(np.float32).ravel())


def fill_buried(me, light):
    """다른 면 속에 파묻혀 까맣게 구워진 점을 같은 재질의 가까운 점 값으로 채운다."""
    from mathutils.kdtree import KDTree
    owner = np.zeros(len(me.vertices), int)
    for p in me.polygons:
        for i in p.vertices:
            owner[i] = p.material_index
    ok = light.mean(1) > .03
    filled = 0
    for k in set(owner):
        good, bad = np.where((owner == k) & ok)[0], np.where((owner == k) & ~ok)[0]
        if not len(good) or not len(bad):
            continue
        tree = KDTree(len(good))
        for i in good:
            tree.insert(me.vertices[i].co, int(i))
        tree.balance()
        for i in bad:
            near = [(j, d) for _, j, d in tree.find_n(me.vertices[i].co, 6) if d < .025]
            if near:
                w = np.array([1 / (d + .001) for _, d in near])
                light[i] = (light[[j for j, _ in near]] * w[:, None]).sum(0) / w.sum()
                filled += 1
    # 방석: 실밥에 눌려 까맣거나 황동 실의 빛이 몰려 붉은 점은 얼룩이 되므로 둘레의 가운데값으로 맞춘다.
    for k in [k for k in set(owner) if 'Linen' in me.materials[k].name]:
        ids = np.where(owner == k)[0]
        tree = KDTree(len(ids))
        for i in ids:
            tree.insert(me.vertices[i].co, int(i))
        tree.balance()
        for _ in range(2):
            old = light.copy()
            for i in ids:
                near = old[[j for _, j, d in tree.find_n(me.vertices[i].co, 24) if d < .04]]
                mid = np.median(near, 0)
                if old[i].mean() < mid.mean() * .8 or (old[i] > mid * 1.25).any():
                    light[i] = mid
    print('파묻힌 점 채움', filled, '/', int((~ok).sum()))
    return light


def room():
    groups = {}
    for o in [o for o in sc.objects if o.type == 'MESH']:
        o.data = o.data.copy()
        groups.setdefault(group_of(o.name), []).append(o)
    made = {k: join(v, k) for k, v in groups.items()}
    size = 2048

    # 한 장에 담을 펼친 면. 벽과 커튼을 같이 펼친 뒤 다시 나눈다.
    both = [made['Lit_Map'], made['Full_Map']]
    bpy.ops.object.select_all(action='DESELECT')
    for o in both:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='Light')
        o.select_set(True)
    bpy.context.view_layer.objects.active = both[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0, area_weight=.3)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=.0016, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')

    # 해가 바로 닿는 빛은 앱이 실시간으로 그린다. 여기서는 나머지 빛과 해의 반사광만 담는다.
    atlas = np.zeros((size, size, 3), np.float32)
    o = made['Lit_Map']
    for sun, others, passes in ((False, True, {'DIRECT', 'INDIRECT'}), (True, False, {'INDIRECT'})):
        im = blank('t', size, size)
        aim(o, im)
        lights(sun, others)
        bake('DIFFUSE', passes, 900)
        atlas += read(im)
    lights(True, True)
    im = blank('t', size, size)
    o = made['Full_Map']
    aim(o, im)
    bake('COMBINED', {'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'}, 900)
    cloth = read(im)
    atlas = np.where(atlas.sum(-1, keepdims=True) > 0, atlas, cloth)
    atlas = blur_once(blur_once(atlas))
    print('빛 범위', np.percentile(atlas[atlas > 0], [1, 50, 95, 99.9]).round(3))
    save('light', encode(atlas), 88)

    for name in ('Lit_Vertex', 'Full_Vertex', 'Full_Hanging'):
        o = made[name]
        me = o.data
        while me.color_attributes:
            me.color_attributes.remove(me.color_attributes[0])
        total = np.zeros((len(me.vertices), 4), np.float32)
        plan = [('COMBINED', True, True, {'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'})]
        if name == 'Lit_Vertex':
            # 금속은 확산광이 없어 검게 구워진다. 둘레 빛의 양만 알면 되므로 잠시 금속을 끈다.
            b = next(n for n in bpy.data.materials['Atelier_Brass'].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            b.inputs['Metallic'].default_value = 0
            plan = [('DIFFUSE', False, True, {'DIRECT', 'INDIRECT'}), ('DIFFUSE', True, False, {'INDIRECT'})]
        at = me.color_attributes.new('Light', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = at
        for kind, sun, others, passes in plan:
            aim(o)
            lights(sun, others)
            bake(kind, passes, 700, target='VERTEX_COLORS')
            at = me.color_attributes['Light']
            a = np.empty(len(me.vertices) * 4, np.float32)
            at.data.foreach_get('color', a)
            total += a.reshape(-1, 4)
        lights(True, True)
        if name == 'Lit_Vertex':
            total[:, :3] = fill_buried(me, total[:, :3])
        total[:, :3] = encode(total[:, :3])
        total[:, 3] = 1
        at.data.foreach_set('color', total.ravel())
        print(name, '점', len(me.vertices), '면', len(me.polygons), '빛', np.percentile(total[:, :3], [1, 50, 99]).round(3))
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])

    grain(made['Lit_Map'].data)
    # 앱은 재질의 이름과 기본 색만 쓴다.
    for m in {s.material for o in made.values() for s in o.material_slots}:
        t = m.node_tree
        mean = COLORS[m.name]
        t.nodes.clear()
        b, out = t.nodes.new('ShaderNodeBsdfPrincipled'), t.nodes.new('ShaderNodeOutputMaterial')
        t.links.new(b.outputs[0], out.inputs[0])
        b.inputs['Base Color'].default_value = (*mean, 1)
    bpy.ops.object.select_all(action='DESELECT')
    for o in made.values():
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(HERE / 'room.glb'), export_format='GLB', use_selection=True, export_apply=False,
                              export_animations=False, export_normals=True, export_texcoords=True, export_yup=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    print('저장 room', (HERE / 'room.glb').stat().st_size)


COLORS = {}
for m in bpy.data.materials:
    if not m.node_tree:
        continue
    r = next((n for n in m.node_tree.nodes if n.type == 'VALTORGB'), None)
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if r:
        e = r.color_ramp.elements
        COLORS[m.name] = [(e[0].color[i] + e[-1].color[i]) / 2 for i in range(3)]
    elif b:
        COLORS[m.name] = list(b.inputs['Base Color'].default_value)[:3]


# --- 반복 질감 ----------------------------------------------------------
def wrap(a, px, py):
    """넓게 뽑은 그림의 끝을 반대쪽과 겹쳐 이음매를 없앤다."""
    h, w = a.shape[0] - py, a.shape[1] - px
    t = np.linspace(0, 1, px)[None, :, None]
    a = np.concatenate([a[:, w:] * (1 - t) + a[:, :px] * t, a[:, px:w]], 1)
    t = np.linspace(0, 1, py)[:, None, None]
    return np.concatenate([a[h:] * (1 - t) + a[:py] * t, a[py:h]], 0)


def tiles():
    # 색은 평균이 회색인 곱셈값으로 뽑는다. 앱이 재질마다 기본 색을 곱한다.
    for name, source, wide, high, w, h in (('wood', 'Oak', 2., .8, 2048, 1024), ('linen', 'LinenApricot', .1392, .1392, 512, 512),
                                           ('plaster', 'Plaster', 1.4, 1.4, 512, 512)):
        m = bpy.data.materials['Atelier_' + source]
        mean = np.array(COLORS[m.name])
        for e in next(n for n in m.node_tree.nodes if n.type == 'VALTORGB').color_ramp.elements:
            e.color = (*(np.array(e.color[:3]) / mean * .5), 1)
        px, py = w // 8, h // 8
        W, H = wide * (1 + 1 / 8), high * (1 + 1 / 8)
        me = bpy.data.meshes.new(name)
        me.from_pydata([(3, -9, 0), (3 + W, -9, 0), (3 + W, -9 + H, 0), (3, -9 + H, 0)], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new()
        for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[i].uv = c
        me.materials.append(m)
        o = bpy.data.objects.new(name, me)
        sc.collection.objects.link(o)
        im = blank(name + 'c', w + px, h + py)
        aim(o, im)
        bake('DIFFUSE', {'COLOR'}, 24)
        a = wrap(read(im), px, py)
        a *= .5 / a.mean((0, 1))
        save(name, to_srgb(a), 82)
        im = blank(name + 'n', w + px, h + py)
        aim(o, im)
        bake('NORMAL', set(), 24)
        a = wrap(read(im), px, py) * 2 - 1
        a /= np.linalg.norm(a, axis=-1, keepdims=True)
        print(name, '기울기', np.abs(a[..., :2]).mean().round(4))
        save(name + '_n', a * .5 + .5, 82)
        bpy.data.objects.remove(o, do_unlink=True)


# --- 풍경과 반사 환경 -----------------------------------------------------
def view():
    import landscape
    landscape.build()
    rooms = [o for o in sc.objects if o.type == 'MESH' and not o.name.startswith('Out_')]
    cam = sc.camera
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0
    sc.render.resolution_percentage = 100

    # 반사: 방석 위에서 본 방 전체. 가운데가 +x이면 three.js의 배치와 맞는다.
    cam.data.type = 'PANO'
    cam.data.panorama_type = 'EQUIRECTANGULAR'
    cam.location = (.05, -.3, .32)
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    cam.data.dof.use_dof = False
    sc.render.resolution_x, sc.render.resolution_y = 256, 128
    sc.render.image_settings.file_format = 'HDR'
    sc.render.filepath = str(HERE / 'env.hdr')
    sc.cycles.samples = 512
    bpy.ops.render.render(write_still=True)

    # 창밖: 첫 화면 위치에서 넓게. 수치는 study.ts의 VIEW와 같아야 한다.
    for o in rooms:
        o.hide_render = True
    az, el, wide, high = math.radians(-16), math.radians(-6), math.radians(76), math.radians(62)
    cam.data.type = 'PERSP'
    cam.location = (-.0826, -1.453, .828)
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.sensor_width = 36
    cam.data.angle = wide
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 1.46
    cam.data.dof.aperture_fstop = cam.data.lens / 13.1  # 목표 그림과 같은 흐림
    w = 2048
    sc.render.resolution_x, sc.render.resolution_y = w, round(w * math.tan(high / 2) / math.tan(wide / 2))
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.quality = 84
    sc.render.filepath = str(HERE / 'view.webp')
    sc.cycles.samples = 200
    bpy.ops.render.render(write_still=True)
    print('저장 view', (HERE / 'view.webp').stat().st_size, 'env', (HERE / 'env.hdr').stat().st_size)


for j, f in (('room', room), ('tiles', tiles), ('view', view)):
    if j in jobs:
        f()
