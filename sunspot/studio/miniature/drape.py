# 해가 들지 않는 날의 커튼 빛을 구워 drape.webp 로 저장한다. 비 오는 낮과 밤에 light.webp 의 커튼 대신 쓴다.
# blender -b -P drape.py        (열려 있는 파일은 저장하지 않는다)
# 방의 원본(Study.blend)이 없어도 된다. room.glb 의 모양에 light.webp 로 구워 둔 벽과 책상의 빛을 그대로 빛나게 하고,
# 방의 빛과 하늘빛만 커튼에 굽는다. 세기는 원래 커튼에서 해가 닿지 않던 곳에 맞춘다.
import bpy, sys, time
import numpy as np
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
SIZE, RANGE = 1024, 4.
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=str(HERE / 'room.glb'))
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
try:
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'
    p.get_devices()
    for d in p.devices:
        d.use = d.type == 'OPTIX'
    sc.cycles.device = 'GPU'
except Exception as e:
    print('CPU로 계산', e)
meshes = [o for o in sc.objects if o.type == 'MESH']
kind = lambda o: next((k for k in ('Lit_Map', 'Full_Map') if o.name.startswith(k)), '')
cloth = next(o for o in meshes if kind(o) == 'Full_Map')
walls = [o for o in meshes if kind(o) == 'Lit_Map']
# 옮길 수 있는 물건의 그늘은 커튼에 굽지 않는다
for o in meshes:
    o.hide_render = not kind(o)
light = bpy.data.images.load(str(HERE / 'light.webp'))
light.colorspace_settings.name = 'Non-Color'


def base(m):
    return tuple(next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value[:3])


glow = []
for m in {s.material for o in walls for s in o.material_slots}:
    c, t = base(m), m.node_tree
    t.nodes.clear()
    N, K = t.nodes.new, t.links.new
    im, sq, mul, e, out = N('ShaderNodeTexImage'), N('ShaderNodeVectorMath'), N('ShaderNodeVectorMath'), N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial')
    im.image = light
    sq.operation = mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = [x * RANGE for x in c]
    K(im.outputs[0], sq.inputs[0]); K(im.outputs[0], sq.inputs[1]); K(sq.outputs[0], mul.inputs[0]); K(mul.outputs[0], e.inputs[0]); K(e.outputs[0], out.inputs[0])
    glow.append(e.inputs[1])

m = cloth.data.materials[0]
c, t = base(m), m.node_tree
t.nodes.clear()
b, tr, mix, out, to = [t.nodes.new('ShaderNode' + n) for n in ('BsdfPrincipled', 'BsdfTranslucent', 'MixShader', 'OutputMaterial', 'TexImage')]
b.inputs['Base Color'].default_value = (*c, 1)
b.inputs['Roughness'].default_value = .86
tr.inputs[0].default_value = (c[0], c[1] * .93, c[2] * .8, 1)  # design/miniature/look.py 의 LinenDrape 와 같다
mix.inputs[0].default_value = .42
t.links.new(b.outputs[0], mix.inputs[1]); t.links.new(tr.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], out.inputs[0])
t.nodes.active = to

w = bpy.data.worlds.new('Sky')
sc.world = w
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (.66, .74, .86, 1)
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy, sun.data.angle, sun.data.color = 10.5, .02, (1, .75, .45)
sun.rotation_euler = Vector((-1.1, .78, .915)).to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(sun)

bpy.ops.object.select_all(action='DESELECT')
cloth.select_set(True)
bpy.context.view_layer.objects.active = cloth


def shine(name, samples):
    """한 가지 빛만 켜고 굽는다."""
    for g in glow:
        g.default_value = float(name == 'room')
    bg.inputs[1].default_value = .42 * (name == 'sky')
    sun.hide_render = name != 'sun'
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    to.image = im
    sc.cycles.samples, s = samples, time.time()
    k = sc.render.bake
    k.use_selected_to_active = k.use_cage = False
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'}, use_clear=True, margin=4)
    a = np.empty(SIZE * SIZE * 4, np.float32)
    im.pixels.foreach_get(a)
    print('굽기', name, round(time.time() - s, 1), '초')
    return a.reshape(SIZE, SIZE, 4)[..., :3]


got = [shine(n, 2000) for n in ('room', 'sky', 'sun')]
a = np.empty(len(light.pixels), np.float32)
light.pixels.foreach_get(a)
k = light.size[0] // SIZE
full = (a.reshape(light.size[1], light.size[0], 4)[..., :3] ** 2 * RANGE).reshape(SIZE, k, SIZE, k, 3).mean((1, 3))
on = sum(got).sum(-1) > 1e-5
# 원래 커튼에서 해가 닿지 않던 곳이 지금 구운 것과 같아지게 하늘과 방의 빛 세기를 맞춘다. 음수는 쓰지 않는다
dark = on & (got[2].sum(-1) < .004) & (full.sum(-1) > .05)
# 벽에 구워 둔 빛에는 낮의 햇빛이 튄 주황색이 섞여 있다. 밝기만 남기고 색은 뺀다
got[0] = got[0] @ np.array([.3, .55, .15], np.float32)[:, None] * np.array([1., .93, .80], np.float32)
out = np.zeros_like(full)
for ch in range(3):
    A, y = np.stack([g[dark][:, ch] for g in got[:2]], 1), full[dark][:, ch]
    G, r, gain = A.T @ A, A.T @ y, np.ones(2)
    for _ in range(2000):
        for i in range(2):
            gain[i] = max(0, gain[i] + (r[i] - G[i] @ gain) / G[i, i])
    out[..., ch] = got[0][..., ch] * gain[0] + got[1][..., ch] * gain[1]
    print('색', ch, '세기', gain.round(3), '벗어난 정도', (np.abs(y - A @ gain).mean() / y.mean()).round(3))


def blur_once(a):
    w = (a.sum(-1, keepdims=True) > 0).astype(np.float32)
    s, n = np.zeros_like(a), np.zeros_like(w)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            g = (2 - abs(dx)) * (2 - abs(dy))
            s += np.roll(a * w, (dy, dx), (0, 1)) * g
            n += np.roll(w, (dy, dx), (0, 1)) * g
    return np.where(w > 0, s / np.maximum(n, 1e-6), 0)


out = blur_once(blur_once(out))
print('해 있을 때', np.percentile(full[on], [1, 50, 99]).round(3), '없을 때', np.percentile(out[on], [1, 50, 99]).round(3))
im = bpy.data.images.new('drape', SIZE, SIZE, alpha=False)
im.colorspace_settings.name = 'Non-Color'
px = np.ones((SIZE, SIZE, 4), np.float32)
px[..., :3] = np.sqrt(np.clip(out / RANGE, 0, 1))
im.pixels.foreach_set(px.ravel())
im.file_format = 'WEBP'
im.save(filepath=str(HERE / 'drape.webp'), quality=92)
print('저장 drape', (HERE / 'drape.webp').stat().st_size)
