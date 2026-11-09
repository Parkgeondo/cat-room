"""
Tripo 주황 고양이 GLB → 리깅하기 좋은 메시 (blender/tabby_clean.blend).

실행 (Blender 를 열지 않고):
  blender -b --factory-startup --python tools/blender_prep_tabby.py -- <원본.glb> <저장할.blend> [사각면 수]

원본 상태 (Downloads\\orange tabby cat 3d model.glb, 11/09 판):
  - 뼈대 없음, 삼각형 9,221개, 색 텍스처 4K 1장, 크기 1m (실제 고양이의 약 1.75배), −Y 정면 · Z 위
  - UV 경계마다 꼭짓점이 갈라져 있음 (9,962 → 합치면 4,867)
  - 몸통은 닫힌 한 덩어리(5,860 삼각형)지만 삼각형 크기가 들쭉날쭉. 그 밖에 조각 44개: 눈알 반구 2, 수염·눈썹 수염,
    입속 이빨·혀 — 이것들이 몸통에 붙어 있지 않아 자동 가중치(열 확산)가 엉뚱한 뼈를 고른다

하는 일:
  1) 실제 크기(코끝~꼬리뿌리 46cm)로 K 배, 같은 자리 꼭짓점 합치기, 덩어리 나누기
  2) 몸통 → QuadriFlow 로 고른 사각면 재구성 (관절이 고르게 접히도록), 원래 표면에 다시 붙이기
  3) 조각은 그대로 두고 이름표: 눈알 L/R, 수염(머리), 윗니(머리), 아랫니·혀(턱)
  4) 새 UV(몸통+조각 한 장) → 원본 텍스처를 2K 로 구워 옮김
  5) 결과: CAT_Body(몸통, 가중치 전), CAT_Parts(조각, 꼭짓점 그룹 'part_*' 에 붙을 뼈 이름) — blender_fit_tabby.py 가 이어 받음
"""
import bpy
import bmesh
import sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

K = 0.57          # 원본 1m → 실제 크기. 코끝(y −0.497) ~ 꼬리뿌리(y 약 0.31) 0.81 m → 46 cm
TEX = 2048
QUADS = 6500      # 몸통 사각면 (삼각형 약 1.3만). 5200 이면 얇은 귀 끝이 뜯긴다


def log(*a):
    print('[prep]', *a, flush=True)


def deselect_all():
    for o in bpy.context.selected_objects:
        o.select_set(False)


def activate(o):
    deselect_all()
    bpy.context.view_layer.objects.active = o
    o.select_set(True)


def bbox(o):
    ws = [o.matrix_world @ v.co for v in o.data.vertices]
    mn = Vector([min(w[i] for w in ws) for i in range(3)])
    mx = Vector([max(w[i] for w in ws) for i in range(3)])
    return mn, mx


def nearest_bake(img, dst, src, src_img, margin=8):
    """dst 의 UV 텍셀마다 3D 점 → src 표면의 가장 가까운 점 → 그 점의 src UV → src_img 색(쌍선형).
    빈 텍셀은 몸통 섬 둘레로 margin 만큼 번진다 (이미 칠해진 조각 텍셀은 건드리지 않음)."""
    W = img.size[0]
    sw, sh = src_img.size
    sp = np.empty(sw * sh * 4, np.float32)
    src_img.pixels.foreach_get(sp)
    sp = sp.reshape(sh, sw, 4)
    out = np.empty(W * W * 4, np.float32)
    img.pixels.foreach_get(out)
    out = out.reshape(W, W, 4)

    sme = src.data
    sme.calc_loop_triangles()
    s_uv = sme.uv_layers.active.data
    s_tris = list(sme.loop_triangles)
    s_co = [v.co.copy() for v in sme.vertices]
    tree = BVHTree.FromPolygons(s_co, [t.vertices[:] for t in s_tris])
    s_tri_uv = np.array([[s_uv[l].uv[:] for l in t.loops] for t in s_tris])
    s_tri_co = np.array([[s_co[i][:] for i in t.vertices] for t in s_tris])

    # 1) 몸통 텍셀 → 3D 점
    dme = dst.data
    dme.calc_loop_triangles()
    d_uv = dme.uv_layers.active.data
    owner = -np.ones((W, W), np.int64)
    overlap = [0]
    pts = []
    pix = []
    for t in dme.loop_triangles:
        uv = np.array([d_uv[l].uv[:] for l in t.loops]) * W - 0.5
        co = np.array([dme.vertices[i].co[:] for i in t.vertices])
        x0, y0 = np.floor(uv.min(0)).astype(int)
        x1, y1 = np.ceil(uv.max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W - 1), min(y1, W - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        P = np.stack([xs.ravel(), ys.ravel()], 1).astype(np.float64)
        a, b, c = uv
        m = np.array([[b[0] - a[0], c[0] - a[0]], [b[1] - a[1], c[1] - a[1]]])
        if abs(np.linalg.det(m)) < 1e-12:
            continue
        vw = np.linalg.solve(m, (P - a).T).T
        u = 1 - vw[:, 0] - vw[:, 1]
        ok = (u >= -0.02) & (vw[:, 0] >= -0.02) & (vw[:, 1] >= -0.02)
        Pi = P[ok].astype(int)
        free = owner[Pi[:, 1], Pi[:, 0]] < 0
        inner = np.minimum(np.minimum(u[ok], vw[ok][:, 0]), vw[ok][:, 1]) > 0.1
        overlap[0] += int((~free & inner).sum())  # UV 가 겹친 텍셀 (0 이어야 함)
        Pi = Pi[free]
        if len(Pi) == 0:
            continue
        owner[Pi[:, 1], Pi[:, 0]] = 1
        lam = np.stack([u[ok][free], vw[ok][free][:, 0], vw[ok][free][:, 1]], 1)
        pts.append(lam @ co)
        pix.append(Pi)
    pts = np.concatenate(pts)
    pix = np.concatenate(pix)

    # 2) 가장 가까운 원본 점 (여기만 파이썬 반복)
    near = np.empty_like(pts)
    face = np.empty(len(pts), np.int64)
    for i, p in enumerate(pts):
        loc, _n, fi, _d = tree.find_nearest(Vector(p))
        near[i] = loc
        face[i] = fi

    # 3) 원본 삼각형 안의 무게중심 좌표 → 원본 UV → 색
    A, B, C = s_tri_co[face, 0], s_tri_co[face, 1], s_tri_co[face, 2]
    v0, v1, v2 = B - A, C - A, near - A
    d00 = (v0 * v0).sum(1); d01 = (v0 * v1).sum(1); d11 = (v1 * v1).sum(1)
    d20 = (v2 * v0).sum(1); d21 = (v2 * v1).sum(1)
    den = d00 * d11 - d01 * d01
    den[np.abs(den) < 1e-20] = 1e-20
    bv = (d11 * d20 - d01 * d21) / den
    bw = (d00 * d21 - d01 * d20) / den
    bu = 1 - bv - bw
    suv = bu[:, None] * s_tri_uv[face, 0] + bv[:, None] * s_tri_uv[face, 1] + bw[:, None] * s_tri_uv[face, 2]
    sx = (suv[:, 0] % 1.0) * sw - 0.5
    sy = (suv[:, 1] % 1.0) * sh - 0.5
    ix = np.floor(sx).astype(int); iy = np.floor(sy).astype(int)
    fx = (sx - ix)[:, None]; fy = (sy - iy)[:, None]
    ix0, iy0, ix1, iy1 = ix % sw, iy % sh, (ix + 1) % sw, (iy + 1) % sh
    col = (sp[iy0, ix0] * (1 - fx) * (1 - fy) + sp[iy0, ix1] * fx * (1 - fy) +
           sp[iy1, ix0] * (1 - fx) * fy + sp[iy1, ix1] * fx * fy)
    out[pix[:, 1], pix[:, 0]] = col

    # 4) 섬 가장자리 번짐
    mask = owner >= 0
    taken = mask | (out[..., :3].sum(-1) > 0)  # 조각 텍셀(광선 굽기)은 이미 칠해짐
    for _ in range(margin):
        acc = np.zeros_like(out)
        cnt = np.zeros((W, W), np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            f = np.roll(np.roll(mask, dy, 0), dx, 1)
            acc += np.roll(np.roll(out, dy, 0), dx, 1) * f[..., None]
            cnt += f
        grow = (~taken) & (cnt > 0)
        out[grow] = acc[grow] / cnt[grow][:, None]
        mask |= grow
        taken |= grow
    out[..., 3] = 1.0
    img.pixels.foreach_set(out.ravel())
    img.update()
    return len(pts), overlap[0]


def main(src, out_blend, quads):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    assert len(meshes) == 1, meshes
    src_obj = meshes[0]
    src_mat = src_obj.data.materials[0]
    # 부모(빈 RootNode) 떼고 변환 적용 + K 배
    mw = src_obj.matrix_world.copy()
    src_obj.parent = None
    src_obj.matrix_world = mw
    activate(src_obj)
    src_obj.scale = src_obj.scale * K
    src_obj.location = src_obj.location * K
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY':
            bpy.data.objects.remove(o, do_unlink=True)

    # 1) 합치기 + 덩어리 나누기
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-4 * K)
    bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    pieces = sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: len(o.data.vertices), reverse=True)
    body_src = pieces[0]
    body_src.name = 'SRC_Body'
    parts = pieces[1:]
    mn, mx = bbox(body_src)
    log('body', len(body_src.data.vertices), 'verts, size', tuple(round(x, 3) for x in (mx - mn)), 'parts', len(parts))

    # 3) 조각 이름표
    eyes = sorted(parts, key=lambda o: -sum(p.area for p in o.data.polygons))
    eyes = [o for o in eyes[:4] if bbox(o)[0].z > 0.31][:2]  # 눈알 반구: 가장 큰 조각 중 머리 높이
    tongue = max(parts, key=lambda o: (bbox(o)[1].y - bbox(o)[0].y) if o not in eyes and (bbox(o)[1].x - bbox(o)[0].x) < 0.03 else 0)
    labels = {}
    for o in parts:
        a, b = bbox(o)
        c = (a + b) / 2
        d = b - a
        if o in eyes:
            labels[o] = 'eye_L' if c.x > sum((bbox(e)[0].x + bbox(e)[1].x) / 2 for e in eyes) / 2 else 'eye_R'
        elif o is tongue:
            labels[o] = 'jaw'
        elif max(d) > 0.012:
            labels[o] = 'head'  # 1.2cm 넘게 긴 것 = 수염 (이빨은 0.5cm 안팎)
        else:
            labels[o] = 'head' if c.z > 0.524 * K else 'jaw'  # 이빨: 입선 위 = 윗니
    for o, bone in labels.items():
        vg = o.vertex_groups.new(name='part_' + bone)
        vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    log('parts:', {b: sum(1 for v in labels.values() if v == b) for b in set(labels.values())})
    deselect_all()
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    parts_obj = bpy.context.view_layer.objects.active
    parts_obj.name = 'CAT_Parts'
    parts_src = parts_obj.copy()
    parts_src.data = parts_obj.data.copy()
    parts_src.name = 'SRC_Parts'
    bpy.context.scene.collection.objects.link(parts_src)

    # 2) 몸통 사각면 재구성
    body = body_src.copy()
    body.data = body_src.data.copy()
    body.name = 'CAT_Body'
    bpy.context.scene.collection.objects.link(body)
    activate(body)
    r = bpy.ops.object.quadriflow_remesh(target_faces=quads, use_mesh_symmetry=False, use_preserve_sharp=False,
                                         use_preserve_boundary=False, smooth_normals=False, seed=7, mode='FACES')
    log('quadriflow', r, len(body.data.polygons), 'faces')
    # 원래 표면에 다시 붙이기 (귀 끝·발가락 같은 가는 곳이 무뎌지지 않게)
    sw = body.modifiers.new('sw', 'SHRINKWRAP')
    sw.target = body_src
    sw.wrap_method = 'PROJECT'
    sw.use_negative_direction = True
    sw.use_positive_direction = True
    sw.project_limit = 0.01
    bpy.ops.object.modifier_apply(modifier='sw')
    for p in body.data.polygons:
        p.use_smooth = True
    body.data.materials.clear()
    parts_obj.data.materials.clear()

    # 4) 새 UV + 굽기
    img = bpy.data.images.new('tabby_basecolor', TEX, TEX, alpha=False)
    mat = bpy.data.materials.new('CAT_Fur')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.85
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.nodes.active = tex
    for o in (body, parts_obj):
        o.data.materials.append(mat)
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='UVMap')
    deselect_all()
    body.select_set(True)
    parts_obj.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=0.6, island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.003, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 1
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.use_pass_direct = False
    bk.use_pass_indirect = False
    bk.use_pass_color = True
    bk.margin = 8
    bk.use_cage = False
    # 조각(눈·수염·이빨)은 원본과 모양이 같아 광선 굽기로 충분하다
    deselect_all()
    parts_src.select_set(True)
    parts_obj.select_set(True)
    bpy.context.view_layer.objects.active = parts_obj
    bk.cage_extrusion = 0.0005
    bk.max_ray_distance = 0.002
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True, margin=8)
    # 몸통은 '가장 가까운 원본 표면점'으로 옮긴다. 광선 굽기는 꼬리가 뒷다리에 2mm 안으로 붙은 곳에서
    # 광선이 다리 속에서 출발해 다리 색을 집어 왔다
    src_img = next(n.image for n in src_mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)
    log('nearest bake (texels, overlapping texels)', nearest_bake(img, body, body_src, src_img))
    img.filepath_raw = out_blend.rsplit('.', 1)[0] + '_basecolor.png'
    img.file_format = 'PNG'
    img.save()
    img.pack()

    # 원본은 지운다
    for o in (body_src, parts_src):
        bpy.data.objects.remove(o, do_unlink=True)
    src_mat.user_clear()
    tris = sum(len(p.vertices) - 2 for o in (body, parts_obj) for p in o.data.polygons)
    log('done: body', len(body.data.vertices), 'verts', len(body.data.polygons), 'faces; parts', len(parts_obj.data.vertices),
        'verts; total tris', tris)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]
    main(argv[0], argv[1], int(argv[2]) if len(argv) > 2 else QUADS)
