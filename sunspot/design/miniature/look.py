# 목표 그림(target.py)과 앱 자산(studio/miniature/bake.py)이 함께 쓰는 재질과 조명.
# Study.blend를 연 상태에서 import하면 바로 적용된다. 파일은 저장하지 않는다.
import bpy
from mathutils import Vector

sc = bpy.context.scene


def use_gpu():
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        p.compute_device_type = 'OPTIX'
        p.get_devices()
        for d in p.devices:
            d.use = d.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('CPU로 계산', e)
    sc.render.engine = 'CYCLES'


# --- 재질 -------------------------------------------------------------
class Mat:
    """이름으로 재질을 찾아 노드를 새로 짠다. 기본 색은 원본 값을 쓴다."""

    def __init__(self, name):
        self.m = bpy.data.materials['Atelier_' + name]
        t = self.t = self.m.node_tree
        old = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color']
        ramp = next((n for n in t.nodes if n.type == 'VALTORGB'), None)
        if old.is_linked and ramp:
            e = ramp.color_ramp.elements
            self.base = tuple((e[0].color[i] + e[-1].color[i]) / 2 for i in range(3))
        else:
            self.base = tuple(old.default_value[:3])
        t.nodes.clear()
        self.b = self.node('ShaderNodeBsdfPrincipled')
        self.o = self.node('ShaderNodeOutputMaterial')
        t.links.new(self.b.outputs[0], self.o.inputs[0])
        self.pos = self.node('ShaderNodeNewGeometry').outputs['Position']

    def node(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def set(self, **v):
        for k, x in v.items():
            self.b.inputs[k.replace('_', ' ')].default_value = x
        return self

    def math(self, op, a, b):
        n = self.node('ShaderNodeMath', operation=op)
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                self.t.links.new(x, n.inputs[i])
        return n.outputs[0]

    def scaled(self, s):
        n = self.node('ShaderNodeVectorMath', operation='MULTIPLY')
        self.t.links.new(self.pos, n.inputs[0])
        n.inputs[1].default_value = s
        return n.outputs[0]

    def noise(self, s, detail=3, rough=.55, warp=0):
        n = self.node('ShaderNodeTexNoise')
        self.t.links.new(self.scaled(s), n.inputs['Vector'])
        n.inputs['Scale'].default_value = 1
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = warp
        return n.outputs[0]

    def color(self, fac, lo, hi, a=.3, b=.7):
        """fac을 기본 색의 lo배에서 hi배 사이로 옮긴다. 배수는 RGB."""
        r = self.node('ShaderNodeValToRGB')
        e = r.color_ramp.elements
        e[0].position, e[1].position = a, b
        e[0].color = (*[min(1, c * k) for c, k in zip(self.base, lo)], 1)
        e[1].color = (*[min(1, c * k) for c, k in zip(self.base, hi)], 1)
        self.t.links.new(fac, r.inputs[0])
        self.t.links.new(r.outputs[0], self.b.inputs['Base Color'])
        return r.outputs[0]

    def bump(self, h, dist, strength=1):
        n = self.node('ShaderNodeBump')
        n.inputs['Distance'].default_value = dist
        n.inputs['Strength'].default_value = strength
        self.t.links.new(h, n.inputs['Height'])
        self.t.links.new(n.outputs[0], self.b.inputs['Normal'])

    def through(self, amount, tint):
        """얇은 천과 잎: 뒤에서 온 빛이 비친다."""
        tr = self.node('ShaderNodeBsdfTranslucent')
        tr.inputs[0].default_value = (*[min(1, c * k) for c, k in zip(self.base, tint)], 1)
        mix = self.node('ShaderNodeMixShader')
        mix.inputs[0].default_value = amount
        self.t.links.new(self.b.outputs[0], mix.inputs[1])
        self.t.links.new(tr.outputs[0], mix.inputs[2])
        self.t.links.new(mix.outputs[0], self.o.inputs[0])


def wood(name, dark, light, rough):
    m = Mat(name)
    fig = m.noise((1.1, 13, 13), 2, .45, .9)
    ring = m.math('ADD', m.math('MULTIPLY', m.math('SINE', m.math('MULTIPLY', fig, 62), 0), .5), .5)
    fine = m.noise((7, 330, 330), 3)
    h = m.math('ADD', m.math('MULTIPLY', ring, .3), m.math('MULTIPLY', fig, .3))
    h = m.math('ADD', h, m.math('MULTIPLY', fine, .4))
    m.color(h, dark, light, .3, .66)
    m.set(Roughness=rough, Coat_Weight=.18, Coat_Roughness=.32)
    m.bump(h, .0008)


for n in ('Oak', 'Oak2', 'Oak3'):
    wood(n, (.6, .5, .42), (1.2, 1.2, 1.18), .46)
wood('Walnut', (.6, .55, .5), (1.35, 1.3, 1.25), .42)
wood('Birch', (.86, .82, .78), (1.06, 1.07, 1.1), .5)


def cloth(name, pitch, depth, sheen, lo=(.8, .8, .8), hi=(1.16, 1.14, 1.12)):
    m = Mat(name)
    sep = m.node('ShaderNodeSeparateXYZ')
    m.t.links.new(m.scaled((6.28318 / pitch,) * 3), sep.inputs[0])
    wob = m.math('MULTIPLY', m.noise((90, 90, 90), 2), 3.2)
    up = m.math('SUBTRACT', sep.outputs[1], sep.outputs[2])
    u = m.math('SINE', m.math('ADD', sep.outputs[0], wob), 0)
    v = m.math('SINE', m.math('ADD', up, wob), 0)
    weave = m.math('ADD', m.math('MULTIPLY', m.math('MULTIPLY', u, v), .25), .5)
    slub = m.noise((26, 150, 26), 3)
    h = m.math('ADD', m.math('MULTIPLY', weave, .4), m.math('MULTIPLY', slub, .6))
    m.color(h, lo, hi, .28, .72)
    m.set(Roughness=.86, Sheen_Weight=sheen, Sheen_Roughness=.42)
    m.bump(h, depth)
    return m


cloth('LinenSage', .0058, .0015, .55, (.74, .78, .78), (1.32, 1.22, 1.2))
cloth('LinenApricot', .0058, .0015, .5)
cloth('LinenDrape', .0052, .0009, .3, (.88, .87, .84), (1, 1, 1)).through(.42, (1, .93, .8))

m = Mat('Plaster')
h = m.noise((7, 7, 9), 5, .6, .5)
m.color(h, (.9, .88, .86), (1.05, 1.05, 1.06))
m.set(Roughness=.9)
m.bump(m.math('ADD', h, m.math('MULTIPLY', m.noise((90, 90, 90), 3), .25)), .0032)


def glaze(name, rough, coat, speck):
    m = Mat(name)
    pool = m.noise((18, 18, 34), 3, .5, .6)
    m.color(pool, (.78, .9, .9), (1.3, 1.24, 1.18))
    m.set(Roughness=rough, Coat_Weight=coat, Coat_Roughness=.05, Subsurface_Weight=.08, Subsurface_Scale=.006)
    m.bump(m.noise((130, 130, 130), 2), speck)


glaze('Celadon', .24, 1, .0005)
glaze('Porcelain', .3, .8, .0003)
glaze('Enamel', .22, 1, .0002)

m = Mat('Brass')
m.color(m.noise((60, 60, 60), 3), (.82, .76, .7), (1.2, 1.2, 1.15))
m.set(Metallic=1, Roughness=.24)

m = Mat('Clay')
h = m.noise((70, 70, 70), 4)
m.color(h, (.82, .78, .74), (1.16, 1.2, 1.25))
m.set(Roughness=.72)
m.bump(h, .0009)

m = Mat('Coffee')
m.set(Base_Color=(*m.base, 1), Roughness=.06, Coat_Weight=.6)
m = Mat('Paper')
h = m.noise((40, 40, 300), 3)
m.color(h, (.9, .88, .85), (1, 1, 1))
m.set(Roughness=.88)

for n in ('Bay', 'Olive', 'Jade', 'Fern'):
    m = Mat(n)
    m.color(m.noise((16, 16, 16), 3), (.72, .78, .7), (1.45, 1.38, 1.2))
    m.set(Roughness=.42, Coat_Weight=.12)
    m.bump(m.noise((120, 120, 120), 2), .0004)
    m.through(.24, (2.6, 2.7, 1.1))
for n in ('Ivory', 'Pollen', 'Toast'):
    m = Mat(n)
    m.color(m.noise((60, 60, 60), 3), (.88, .84, .8), (1.04, 1.05, 1.05))
    m.set(Roughness=.68, Subsurface_Weight=.22, Subsurface_Scale=.006)

# 호두: 사진 질감의 대비를 줄이고 방의 따뜻한 색으로 맞춘다.
fur = bpy.data.materials['CAT_Fur'].node_tree
fb = next(n for n in fur.nodes if n.type == 'BSDF_PRINCIPLED')
tex = next(n for n in fur.nodes if n.type == 'TEX_IMAGE')
hsv = fur.nodes.new('ShaderNodeHueSaturation')
hsv.inputs['Saturation'].default_value = 1.22
hsv.inputs['Hue'].default_value = .492
hsv.inputs['Value'].default_value = 1.42
gam = fur.nodes.new('ShaderNodeGamma')
gam.inputs[1].default_value = .84
fur.links.new(tex.outputs[0], gam.inputs[0])
fur.links.new(gam.outputs[0], hsv.inputs['Color'])
fur.links.new(hsv.outputs[0], fb.inputs['Base Color'])
fb.inputs['Sheen Weight'].default_value = .5
fb.inputs['Subsurface Weight'].default_value = .12
fb.inputs['Subsurface Scale'].default_value = .008
nb = fur.nodes.new('ShaderNodeBump')
nb.inputs['Distance'].default_value = .0012
fur.links.new(tex.outputs[0], nb.inputs['Height'])
fur.links.new(nb.outputs[0], fb.inputs['Normal'])

# --- 빛 ---------------------------------------------------------------
L = bpy.data.objects
sun = L['Sun']
sun.rotation_euler = Vector((-1.1, .78, .915)).to_track_quat('Z', 'Y').to_euler()  # 앱과 같은 해 방향
sun.data.energy, sun.data.angle, sun.data.color = 10.5, .02, (1, .75, .45)
L['Day'].data.energy = 9
L['Softbox'].data.energy = 5.5
L['Warmth'].data.energy = 12
L['Reading'].data.energy = 3.6
bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (.66, .74, .86, 1)
bg.inputs[1].default_value = .42
