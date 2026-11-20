import bpy, bmesh, sys, statistics
from mathutils import Vector, kdtree
argv=sys.argv[sys.argv.index('--')+1:]
out=argv[0]; QUADS=int(argv[1]); SEED=int(argv[2])
def log(*a): print('[A]',*a,flush=True)
sc=bpy.context.scene
rig=bpy.data.objects['RIG_Cat']; rig.data.pose_position='REST'
if rig.animation_data: 
    pass
body=bpy.data.objects['CAT_Body']
log('body mw identity', body.matrix_world.is_identity, 'rig', rig.matrix_world.is_identity)
def act(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    o.hide_set(False); o.select_set(True); bpy.context.view_layer.objects.active=o
def dup(o,name):
    n=o.copy(); n.data=o.data.copy(); n.name=name; n.data.name=name
    sc.collection.objects.link(n)
    for m in list(n.modifiers): n.modifiers.remove(m)
    n.parent=None; n.matrix_world=o.matrix_world.copy()
    return n
ref=dup(body,'REF_Old')
# main island only
main=dup(body,'REF_Main')
bm=bmesh.new(); bm.from_mesh(main.data); bm.verts.ensure_lookup_table()
seen=set(); comps=[]
for v in bm.verts:
    if v.index in seen: continue
    st=[v]; c=[]
    while st:
        x=st.pop()
        if x.index in seen: continue
        seen.add(x.index); c.append(x); st.extend(e.other_vert(x) for e in x.link_edges)
    comps.append(c)
mainc=max(comps,key=len); keep=set(v.index for v in mainc)
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in keep],context='VERTS')
bm.to_mesh(main.data); bm.free()
# symmetric source: keep +X, mirror
symsrc=dup(main,'REF_Sym')
bm=bmesh.new(); bm.from_mesh(symsrc.data)
bmesh.ops.triangulate(bm,faces=bm.faces[:])
r=bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,0),plane_no=(1,0,0),clear_inner=True,clear_outer=False,dist=1e-6)
for v in bm.verts:
    if abs(v.co.x)<1e-5: v.co.x=0
bmesh.ops.delete(bm,geom=[e for e in bm.edges if not e.link_faces],context='EDGES')
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
bmesh.ops.dissolve_degenerate(bm,dist=1e-6,edges=bm.edges[:])
for e in bm.edges:
    if not e.is_manifold:
        for v in e.verts:
            if abs(v.co.x)<1e-3: v.co.x=0
bm.to_mesh(symsrc.data); bm.free()
m=symsrc.modifiers.new('mir','MIRROR'); m.use_axis=(True,False,False); m.use_clip=True; m.merge_threshold=1e-5
act(symsrc); bpy.ops.object.modifier_apply(modifier='mir')
bm=bmesh.new(); bm.from_mesh(symsrc.data)
bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=1e-5)
nm=[e for e in bm.edges if not e.is_manifold]
log('symsrc verts',len(bm.verts),'nonmanifold',len(nm),[tuple(round(c,4) for c in e.verts[0].co) for e in nm[:6]])
bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=4e-4)
bmesh.ops.dissolve_degenerate(bm,dist=1e-5,edges=bm.edges[:])
bmesh.ops.dissolve_verts(bm,verts=[v for v in bm.verts if len(v.link_edges)==2])
for v in bm.verts:
    if abs(v.co.x)<2e-4: v.co.x=0
log('short edges',sum(1 for e in bm.edges if e.calc_length()<1.5e-4),'nonman',sum(1 for e in bm.edges if not e.is_manifold))
bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
log('nonman verts',[tuple(round(c,4) for c in v.co) for v in bm.verts if not v.is_manifold][:8],'vol',bm.calc_volume(signed=True))
bm.to_mesh(symsrc.data)
bm.free()
new=dup(symsrc,'NEW_Body')
for vg in list(new.vertex_groups): new.vertex_groups.remove(vg)
act(new)
new.data.use_mirror_x=True
r=bpy.ops.object.quadriflow_remesh(target_faces=QUADS,use_mesh_symmetry=True,use_preserve_sharp=False,use_preserve_boundary=False,smooth_normals=False,mode='FACES',seed=SEED)
log('quadriflow',r,len(new.data.polygons),'faces',len(new.data.vertices),'verts')
bm=bmesh.new(); bm.from_mesh(new.data)
bv=set(v for e in bm.edges if e.is_boundary for v in e.verts)
log('boundary verts',len(bv),'max |x| mm',max(abs(v.co.x) for v in bv)*1000)
for v in bv: v.co.x=0
bmesh.ops.remove_doubles(bm,verts=list(bv),dist=2e-4)
bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
log('after weld boundary',sum(1 for e in bm.edges if e.is_boundary),'nonman',sum(1 for e in bm.edges if not e.is_manifold))
cl=bm.verts.layers.int.new('center')
for v in bm.verts: v[cl]=1 if v.co.x==0 else 0
bm.to_mesh(new.data); bm.free()
sw=new.modifiers.new('sw','SHRINKWRAP'); sw.target=symsrc; sw.wrap_method='NEAREST_SURFACEPOINT'
act(new); bpy.ops.object.modifier_apply(modifier='sw')
bm=bmesh.new(); bm.from_mesh(new.data)
cl=bm.verts.layers.int['center']
for v in bm.verts:
    if v[cl]: v.co.x=0
kd=kdtree.KDTree(len(bm.verts))
for i,v in enumerate(bm.verts): kd.insert(v.co,i)
kd.balance()
d=[kd.find((-v.co.x,v.co.y,v.co.z))[2] for v in bm.verts]
val={}
for v in bm.verts: val[len(v.link_edges)]=val.get(len(v.link_edges),0)+1
log('sym max mm',max(d)*1000,'center verts',sum(1 for v in bm.verts if v.co.x==0),'valence',val,'nonquad',sum(1 for f in bm.faces if len(f.verts)!=4),'nonman',sum(1 for e in bm.edges if not e.is_manifold))
bm.to_mesh(new.data); bm.free()
new.data.materials.clear()
bpy.ops.wm.save_as_mainfile(filepath=out)
