# 눈을 앱에서처럼 보이게 한다. 모델에 든 그림은 홍채의 결뿐이고 동공, 초록빛, 반짝임은 앱이 그린다 (src/cat/eyeMats.ts, hodu.ts 의 eyes).
# 여기 있는 것은 보기용이다. 앱에 넣을 때는 panel.py 의 export 가 원래 재질로 바꿔 내보낸다.
# make.py 가 부르고, 열려 있는 파일에 따로 돌려도 된다.
import bpy

NAME, OUT, LID = '앱의 눈', '앱처럼 보기', '눈 감기'
SHOW, EDGE = .215, .128
# 동공이 벌어진 정도. 앱에서 햇빛이 드는 낮에 가만히 있을 때와 비슷하다
PUPIL = .3


class Wire:
    """노드의 출구. 셈을 하면 노드가 이어진다"""

    def __init__(self, tree, socket):
        self.tree, self.socket = tree, socket

    def math(self, what, *others):
        node = self.tree.nodes.new('ShaderNodeMath')
        node.operation = what
        for end, value in zip(node.inputs, (self, *others)):
            link(self.tree, value, end)
        return Wire(self.tree, node.outputs[0])

    def __add__(self, o): return self.math('ADD', o)
    def __sub__(self, o): return self.math('SUBTRACT', o)
    def __mul__(self, o): return self.math('MULTIPLY', o)
    def __truediv__(self, o): return self.math('DIVIDE', o)
    def __pow__(self, o): return self.math('POWER', o)

    def step(self, a, b, to=(0, 1)):
        node = self.tree.nodes.new('ShaderNodeMapRange')
        node.interpolation_type = 'SMOOTHSTEP'
        for end, value in zip(node.inputs, (self, a, b, *to)):
            link(self.tree, value, end)
        return Wire(self.tree, node.outputs[0])


def link(tree, value, end):
    if isinstance(value, Wire):
        tree.links.new(value.socket, end)
    else:
        end.default_value = value


def vector(tree, what, a, b, out=0):
    node = tree.nodes.new('ShaderNodeVectorMath')
    node.operation = what
    link(tree, a, node.inputs[0])
    link(tree, b, node.inputs['Scale' if what == 'SCALE' else 1])
    return Wire(tree, node.outputs[out])


def split(tree, value):
    node = tree.nodes.new('ShaderNodeSeparateXYZ')
    link(tree, value, node.inputs[0])
    return [Wire(tree, o) for o in node.outputs]


def join(tree, *values):
    node = tree.nodes.new('ShaderNodeCombineXYZ')
    for end, value in zip(node.inputs, values):
        link(tree, value, end)
    return Wire(tree, node.outputs[0])


def far(x, y):
    return (x * x + y * y).math('SQRT')


def group(image, uv):
    old = bpy.data.node_groups.get(NAME)
    if old:
        bpy.data.node_groups.remove(old)
    t = bpy.data.node_groups.new(NAME, 'ShaderNodeTree')
    t.interface.new_socket('감은 정도', in_out='INPUT', socket_type='NodeSocketFloat')
    t.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')

    def node(kind, out=0, **set_):
        n = t.nodes.new(kind)
        for k, v in set_.items():
            setattr(n, k, v)
        return Wire(t, n.outputs[out])

    shut = node('NodeGroupInput')
    # 눈알은 눈꺼풀과 함께 눌리므로, 옮겨 간 자리에 원래 있던 그림을 보여 눈꺼풀이 덮는 것처럼 보이게 한다
    at = vector(t, 'ADD', node('ShaderNodeUVMap', uv_map=uv), vector(t, 'SCALE', node('ShaderNodeAttribute', 'Vector', attribute_name=LID), shut))
    u, v, _ = split(t, at)
    v = v * -1 + 1  # 앱의 그림은 위에서 아래로 센다
    middle = u.math('GREATER_THAN', .5) * .5 + .25
    side = u.math('GREATER_THAN', .5) * -.004 + .002
    # 비스듬히 보면 홍채가 각막 아래로 들어가 보인다
    geo = 'ShaderNodeNewGeometry'
    see, face = node(geo, 'Incoming'), node(geo, 'Normal')
    along = node('ShaderNodeTangent', direction_type='UV_MAP', uv_map=uv)
    up = vector(t, 'CROSS_PRODUCT', face, along)
    deep = vector(t, 'DOT_PRODUCT', see, face, 'Value').math('MAXIMUM', .25)
    x = u - middle - vector(t, 'DOT_PRODUCT', see, along, 'Value') / deep * .021
    y = v - .5 + vector(t, 'DOT_PRODUCT', see, up, 'Value') / deep * .021
    dx = x + side
    r = far(dx, y).math('MAXIMUM', 1e-5)
    cx, cy = dx / r, y / r
    w, h = .025 + .087 * PUPIL, .092 + .024 * PUPIL
    f = min(1, PUPIL / .85)
    edge = far(cx / w, cy / h).math('POWER', -1).math('MINIMUM', SHOW * .95)
    drawn = far(cx / .033, cy / .083).math('POWER', -1)
    part = ((r - edge) / (edge * -1 + SHOW)).math('MAXIMUM', 0).math('MINIMUM', 1)
    read = drawn + (drawn * -1 + EDGE) * part
    paint = t.nodes.new('ShaderNodeTexImage')
    paint.image = image
    paint.extension = 'EXTEND'
    link(t, join(t, middle + cx * read, (cy * read + .5) * -1 + 1, 0), paint.inputs[0])
    raw = Wire(t, paint.outputs[0])
    # 초록빛과 결, 가장자리의 어둠
    around = r / SHOW
    streak = (y.math('ARCTAN2', dx) * 71 + around * 9).math('SINE')
    light = vector(t, 'DOT_PRODUCT', raw, (.57, .32, .11), 'Value') * 1.94
    green = vector(t, 'SCALE', (.63, .80, .32), light)
    color = vector(t, 'ADD', vector(t, 'SCALE', raw, .36), vector(t, 'SCALE', green, .64))
    shade = (y.step(-.06, .12) * .32 + .72 + streak * .05) * around.step(.70, 1.05, (1, .55))
    pupil = (dx.math('ABSOLUTE') / w) ** (1 + f * f * (3 - 2 * f)) + (y.math('ABSOLUTE') / h) ** 2
    dark = shut.step(.6, .94, (1, 0))
    color = vector(t, 'SCALE', color, shade * pupil.step(.95, 1.05) * dark)
    gx, gy = u - middle, v - .5
    glint = (far(gx + .030, gy + .046).step(.013, .022, (1.2, 0)) + far(gx - .034, gy - .036).step(.005, .012, (.34, 0))) * dark
    b = t.nodes.new('ShaderNodeBsdfPrincipled')
    link(t, color, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .4
    b.inputs['Specular IOR Level'].default_value = .15
    b.inputs['Emission Color'].default_value = (1, 1, 1, 1)
    link(t, glint, b.inputs['Emission Strength'])
    end = t.nodes.new('NodeGroupOutput')
    t.links.new(b.outputs[0], end.inputs[0])
    return t


def put():
    cat = next(o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys and 'Blink' in o.data.shape_keys.key_blocks)
    mesh, keys = cat.data, cat.data.shape_keys
    slot = next(i for i, m in enumerate(mesh.materials) if m.name == 'CAT_Eye')
    tree, layer = mesh.materials[slot].node_tree, mesh.uv_layers[0]
    # 눈의 그림은 앞에서 비춘 것과 같아서, 눈을 감을 때 옮겨 가는 거리를 그대로 그림의 거리로 바꿀 수 있다
    points = {}
    for p in mesh.polygons:
        if p.material_index == slot:
            for i in p.loop_indices:
                points[mesh.loops[i].vertex_index] = layer.uv[i].vector.copy()
    base, lid = keys.key_blocks['Basis'].data, keys.key_blocks['Blink'].data
    if LID in mesh.attributes:
        mesh.attributes.remove(mesh.attributes[LID])
    moves = [0.0] * (len(mesh.vertices) * 3)
    for left in (True, False):
        ids = [i for i, c in points.items() if (c.x < .5) == left]
        for axis, c in ((0, 0), (2, 1)):
            a, b = [base[i].co[axis] for i in ids], [points[i][c] for i in ids]
            ma, mb = sum(a) / len(a), sum(b) / len(b)
            slope = sum((p - ma) * (q - mb) for p, q in zip(a, b)) / sum((p - ma) ** 2 for p in a)
            for i in ids:
                moves[i * 3 + c] = (lid[i].co[axis] - base[i].co[axis]) * slope
    mesh.attributes.new(LID, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', moves)

    for n in [n for n in tree.nodes if n.name.startswith(NAME) or n.name.startswith(OUT)]:
        tree.nodes.remove(n)
    image = next(n for n in tree.nodes if n.type == 'TEX_IMAGE').image
    eye = tree.nodes.new('ShaderNodeGroup')
    eye.name, eye.node_tree, eye.location = NAME, group(image, layer.name), (0, 400)
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    out.name = out.label = OUT
    out.location = (300, 400)
    tree.links.new(eye.outputs[0], out.inputs[0])
    drive = eye.inputs[0].driver_add('default_value').driver
    drive.type = 'AVERAGE'
    var = drive.variables.new()
    var.targets[0].id_type = 'KEY'
    var.targets[0].id = keys
    var.targets[0].data_path = 'key_blocks["Blink"].value'
    for n in tree.nodes:
        if n.type == 'OUTPUT_MATERIAL':
            n.is_active_output = n == out


if __name__ != 'eyes':
    put()
