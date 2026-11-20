"""NEW_Body 에 옛 몸의 가중치를 옮기고(좌우 대칭), 눈꺼풀·눈알·수염 가중치를 정한 뒤 리그에 붙여 CAT_Body 로 바꾼다."""
import bpy, bmesh, sys
from mathutils import kdtree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]


def log(*a):
    print('[D]', *a, flush=True)


rig = bpy.data.objects['RIG_Cat']
rig.data.pose_position = 'REST'
new = bpy.data.objects['NEW_Body']
src = bpy.data.objects['REF_Main']
old = bpy.data.objects['CAT_Body']
bpy.context.view_layer.update()
for vg in list(new.vertex_groups):
    new.vertex_groups.remove(vg)
for vg in src.vertex_groups:
    new.vertex_groups.new(name=vg.name)
for o in bpy.context.selected_objects:
    o.select_set(False)
new.select_set(True)
bpy.context.view_layer.objects.active = new
m = new.modifiers.new('dt', 'DATA_TRANSFER')
m.object = src
m.use_vert_data = True
m.data_types_verts = {'VGROUP_WEIGHTS'}
m.vert_mapping = 'POLYINTERP_NEAREST'
m.layers_vgroup_select_src = 'ALL'
m.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.modifier_apply(modifier='dt')
me = new.data
names = [g.name for g in new.vertex_groups]
weye = [d.value for d in me.attributes['w_eye'].data]
vpart = [d.value for d in me.attributes['vpart'].data]


def swap(n):
    if n.endswith('_L'):
        return n[:-2] + '_R'
    if n.endswith('_R'):
        return n[:-2] + '_L'
    if '_L_' in n:
        return n.replace('_L_', '_R_')
    if '_R_' in n:
        return n.replace('_R_', '_L_')
    return n


W = []
for v in me.vertices:
    w = {names[g.group]: g.weight for g in v.groups if g.weight > 1e-4}
    side = 'eye_L' if v.co.x > 0 else 'eye_R'
    w.pop('eye_L', None)
    w.pop('eye_R', None)
    if vpart[v.index] == 1:
        w = {side: 1.0}
    elif vpart[v.index] == 2:
        w = {'head': 1.0}
    else:
        s = sum(w.values()) or 1.0
        e = weye[v.index]
        w = {k: x / s * (1 - e) for k, x in w.items()}
        if e > 0:
            w[side] = e
    W.append(w)
# 좌우 대칭: −X 는 +X 의 거울 꼭짓점에서 (L/R 이름 바꿔), 가운데는 자기 거울과 평균
kd = kdtree.KDTree(len(me.vertices))
for v in me.vertices:
    kd.insert(v.co, v.index)
kd.balance()
miss = 0
for v in me.vertices:
    if v.co.x < -1e-6:
        co, j, d = kd.find((-v.co.x, v.co.y, v.co.z))
        if d > 1e-5:
            miss += 1
            continue
        W[v.index] = {swap(k): x for k, x in W[j].items()}
    elif abs(v.co.x) <= 1e-6:
        w = W[v.index]
        keys = set(w) | set(swap(k) for k in w)
        W[v.index] = {k: (w.get(k, 0) + w.get(swap(k), 0)) / 2 for k in keys}
log('mirror misses', miss)
for g in new.vertex_groups:
    g.remove(range(len(me.vertices)))
mx = 0
for i, w in enumerate(W):
    top = sorted(w.items(), key=lambda t: -t[1])[:4]
    s = sum(x for _, x in top)
    mx = max(mx, len(w))
    for k, x in top:
        if x / s > 1e-4:
            new.vertex_groups[k].add([i], x / s, 'REPLACE')
log('max influences before limit', mx, 'verts without weights', sum(1 for w in W if not w))
used = set(names[g.group] for v in me.vertices for g in v.groups)
log('unused groups', sorted(set(names) - used))
for a in ('w_eye', 'vpart', 'center'):
    if a in me.attributes:
        me.attributes.remove(me.attributes[a])
# 리그에 붙이기
new.parent = rig
am = new.modifiers.new('Armature', 'ARMATURE')
am.object = rig
oldmat = old.data.materials[0]
oldmat.name = 'CAT_Fur_old'
old.name = 'CAT_Body_old'
old.data.name = 'CAT_Body_old'
new.name = 'CAT_Body'
new.data.name = 'CAT_Body'
me.materials[0].name = 'CAT_Fur'
bpy.data.images['tabby_retopo_basecolor'].name = 'tabby_basecolor_retopo'
col = bpy.data.collections.new('OLD_모델')
bpy.context.scene.collection.children.link(col)
for c in list(old.users_collection):
    c.objects.unlink(old)
col.objects.link(old)
old.hide_render = True
old.hide_viewport = True
for n in ('REF_Old', 'REF_Main', 'REF_Sym'):
    o = bpy.data.objects.get(n)
    if o:
        bpy.data.objects.remove(o, do_unlink=True)
for c in list(new.users_collection):
    c.objects.unlink(new)
bpy.context.scene.collection.objects.link(new)
rig.data.pose_position = 'POSE'
me.calc_loop_triangles()
log('final verts', len(me.vertices), 'tris', len(me.loop_triangles))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
