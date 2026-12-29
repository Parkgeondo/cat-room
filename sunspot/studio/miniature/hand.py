# 호두를 쓰다듬는 손을 만들어 hand.bin으로 저장한다. 앱에서는 테두리 선만 그리므로 색과 손톱, 소매는 없다.
# blender -b --factory-startup -P hand.py
# 오른손, 손바닥이 아래(-z), 손가락이 앞(+y), 엄지가 -x 쪽이다. 단위는 m.
import struct
from pathlib import Path
import bpy
import numpy as np
import openvdb

HERE = Path(__file__).resolve().parent
VOXEL = .0026
PLUMP = 1.14  # 단순한 그림처럼 보이게 손가락을 조금 통통하게 한다


def unit(v):
    return v / np.linalg.norm(v)


def rot(axis, a):
    x, y, z = unit(np.asarray(axis, float))
    c, s = np.cos(a), np.sin(a)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k


# 손가락: 첫마디 자리, 벌어진 각, 마디 길이, 마디 굵기, 편하게 굽은 각, 더 굽힌 각
FINGERS = {
    'index': ([-.0275, .087, .001], 5, [.040, .025, .020], [.0098, .0088, .0080, .0070], [12, 17, 10], [20, 24, 14]),
    'middle': ([-.0075, .092, .003], 1, [.044, .028, .021], [.0100, .0090, .0082, .0071], [10, 17, 10], [21, 25, 14]),
    'ring': ([.0125, .088, .001], -4, [.041, .026, .020], [.0096, .0086, .0078, .0068], [12, 19, 11], [22, 26, 14]),
    'pinky': ([.0305, .079, -.004], -11, [.032, .020, .018], [.0083, .0074, .0067, .0059], [15, 20, 12], [24, 27, 14]),
}
THUMB = ([-.020, .022, -.010], [[-.0265, .032, -.006], [-.0145, .030, -.003], [-.0065, .025, -.002]], [.0150, .0118, .0104, .0082])


def chain(name, more=0):
    at, splay, lens, r, rest, extra = FINGERS[name]
    a = np.radians(splay)
    way, side = np.array([-np.sin(a), np.cos(a), 0]), np.array([np.cos(a), np.sin(a), 0])
    pts, m, frames = [np.array(at)], np.eye(3), []
    for l, f, e in zip(lens, rest, extra):
        m = rot(side, -np.radians(f + e * more)) @ m
        frames.append(m)
        pts.append(pts[-1] + m @ way * l)
    return pts, [x * PLUMP for x in r], frames


def thumb():
    pts = [np.array(THUMB[0])]
    for s in THUMB[1]:
        pts.append(pts[-1] + np.array(s))
    return pts, [x * PLUMP for x in THUMB[2]]


def cone(p, a, b, ra, rb, flat=1.):
    """굵기가 변하는 둥근 막대. flat 이 1보다 크면 위아래로 납작하다"""
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    d = p - (a + t[..., None] * ab)
    d = d * np.array([1, 1, flat])
    return np.linalg.norm(d, axis=-1) - (ra + (rb - ra) * t)


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def limb(p, pts, r, k=.004):
    d = None
    for i in range(len(pts) - 1):
        c = cone(p, pts[i], pts[i + 1], r[i], r[i + 1])
        d = c if d is None else smin(d, c, k)
    return d


def hand(p):
    A = np.array
    palm = None
    for name, w in zip(FINGERS, [-.011, -.004, .005, .013]):
        c = cone(p, A([w, .004, .001]), A(FINGERS[name][0]), .0145, .0118)
        palm = c if palm is None else smin(palm, c, .012)
    # 엄지두덩과 새끼두덩, 손바닥 살
    palm = smin(palm, cone(p, A([-.016, .024, -.011]), A([-.030, .056, -.010]), .0150, .0105), .012)
    palm = smin(palm, cone(p, A([.018, .020, -.009]), A([.025, .058, -.008]), .0125, .0100), .012)
    palm = smin(palm, cone(p, A([.0, -.150, .000]), A([.0, .008, .000]), .0230, .0195, 1.16), .014)
    d = palm
    for name in FINGERS:
        pts, r, _ = chain(name)
        d = np.minimum(d, smin(palm, limb(p, pts, r), .009))
    pts, r = thumb()
    return np.minimum(d, smin(palm, limb(p, pts, r), .013))


def mesh_of(f, lo, hi, tris):
    lo, hi = np.array(lo), np.array(hi)
    n = np.ceil((hi - lo) / VOXEL).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * VOXEL for i in range(3)]
    g = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    grid = openvdb.FloatGrid(1.)
    grid.copyFromArray(np.clip(f(g), -3 * VOXEL, 3 * VOXEL).astype(np.float32))
    v, q = grid.convertToQuads(isovalue=0)[:2]
    v = lo + v.astype(float) * VOXEL
    q = q.astype(int)
    me = bpy.data.meshes.new('m')
    me.from_pydata(v.tolist(), [], q.tolist())
    o = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('t', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=m.name)
    count = len(o.data.polygons)
    if count > tris:
        m = o.modifiers.new('d', 'DECIMATE')
        m.ratio = tris / count
        bpy.ops.object.modifier_apply(modifier=m.name)
    me = o.data
    v = np.array([x.co for x in me.vertices])
    t = np.array([x.vertices for x in me.polygons])
    e = 2e-4

    def grad(p):
        return np.stack([(f(p + e * a) - f(p - e * a)) / (2 * e) for a in np.eye(3)], -1)
    for _ in range(4):  # 실제 표면에 붙인다
        gr = grad(v)
        v = v - f(v)[:, None] * gr / np.maximum((gr * gr).sum(-1, keepdims=True), .2)
    n = grad(v)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    # 면의 앞뒤를 표면이 보는 쪽에 맞춘다
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    back = (np.cross(b - a, c - a) * n[t].mean(1)).sum(1).sum() < 0
    if back:
        t = t[:, ::-1]
    bpy.data.objects.remove(o)
    return v, n, t


step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
v, n, t = mesh_of(hand, [-.085, -.180, -.078], [.062, .200, .034], 5200)
limbs = {name: chain(name)[:2] for name in FINGERS}
limbs['thumb'] = thumb()

# 더 굽힌 모양: 손가락마다 가장 가까운 마디를 따라 돌린다
bent = v.copy()
far = np.stack([limb(v, *limbs[name]) for name in limbs], 1)
near = far.argmin(1)
for i, name in enumerate(FINGERS):
    p0, r, f0 = chain(name)
    p1, _, f1 = chain(name, 1)
    way = unit(p0[1] - p0[0])
    own = np.where(near == i)[0]
    q = v[own]
    out = q.copy()
    for j in range(3):
        moved = (q - p0[j]) @ (f1[j] @ f0[j].T).T + p1[j]
        axis = unit(p0[j + 1] - p0[j])
        k = step((q - p0[j]) @ axis, -.010, .010)[:, None]
        out = out * (1 - k) + moved * k
    bent[own] = out
# 손가락 사이의 살은 이웃을 따라 부드럽게 움직인다
e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
move = bent - v
base = 1 - step(v[:, 1], .098, .118)
for _ in range(14):
    acc, num = np.zeros_like(move), np.zeros(len(v))
    np.add.at(acc, e[:, 0], move[e[:, 1]]); np.add.at(acc, e[:, 1], move[e[:, 0]])
    np.add.at(num, e[:, 0], 1); np.add.at(num, e[:, 1], 1)
    move = move + (acc / num[:, None] - move) * (base * .6)[:, None]

# 숫자를 줄여 담는다: 자리와 굽힘은 1/100000 m, 방향은 1/127
with open(HERE / 'hand.bin', 'wb') as f:
    f.write(struct.pack('<II', len(v), len(t) * 3))
    f.write(np.round(v * 1e5).astype('<i2').tobytes())
    f.write(np.round(move * 1e5).astype('<i2').tobytes())
    f.write(t.astype('<u2').tobytes())
    f.write(np.round(n * 127).astype('i1').tobytes())
print('저장', len(v), '점', len(t), '면', (HERE / 'hand.bin').stat().st_size, '바이트')
