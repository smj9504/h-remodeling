"""Lets broken pieces fall and come to rest (Bullet, through Blender). Called by settle.mjs: in.json -> out.json"""
import bpy, json, sys, math
from mathutils import Matrix, Quaternion, Vector
D = json.load(open(sys.argv[1])); K = 10  # everything ten times larger: the solver is made for pieces of a metre
def mesh(name, v): m = bpy.data.meshes.new(name); m.from_pydata([[x * K for x in p] for p in v], [], []); m.update(); return m
def start():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.gravity = (0, 0, 0); s.gravity = (0, -9.81 * K, 0); s.render.fps = 60; bpy.ops.rigidbody.world_add(); w = s.rigidbody_world; w.substeps_per_frame = 8; w.solver_iterations = 40; w.use_split_impulse = True; w.point_cache.frame_end = 3000; s.frame_end = 3000; return s
def body(sc, m, kind, shape, mat=None):
    o = bpy.data.objects.new(m.name, m); sc.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.rigidbody.object_add(type=kind); o.select_set(False); b = o.rigid_body; b.collision_shape = shape; b.friction = .85; b.restitution = 0; b.use_margin = True; b.collision_margin = .004; b.linear_damping = .12; b.angular_damping = .3
    if mat: o.matrix_world = mat
    return o
rest = []  # (centred hull, middle, matrix)
def hull(q):
    import bmesh
    b = bmesh.new(); sq = D['squeeze']
    for p in q['hull']: b.verts.new([x * K for x in p])
    big = max(v.co.length for v in b.verts); r = bmesh.ops.remove_doubles(b, verts=b.verts, dist=big * .14)  # sliver faces throw the solver off
    r = bmesh.ops.convex_hull(b, input=b.verts); bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS'); bmesh.ops.triangulate(b, faces=b.faces); vol = 0; c = Vector()
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    for f in b.faces: x, y, z = [v.co for v in f.verts]; w = x.dot(y.cross(z)) / 6; vol += w; c += (x + y + z) / 4 * w
    c = c / vol if abs(vol) > 1e-9 else c
    for v in b.verts: v.co = (v.co - c) * sq
    m = bpy.data.meshes.new('hull'); b.to_mesh(m); b.free(); return m, c, abs(vol)
for batch in D['batches']:
    sc = start(); [body(sc, mesh('still', q), 'PASSIVE', 'CONVEX_HULL') for q in D['still']]
    for q, c, M in rest:
        if M: m, _, _ = hull(q); body(sc, m, 'PASSIVE', 'CONVEX_HULL', M)
    objs = []
    for i, q in enumerate(batch):
        m, c, vol = hull(q); R = Quaternion((q['w'][3], q['w'][0], q['w'][1], q['w'][2]))
        o = body(sc, m, 'ACTIVE', 'CONVEX_HULL', Matrix.Translation((Vector(q['p']) + Vector((0, 2.3 * q['t'], 0))) * K + R @ c) @ R.to_matrix().to_4x4()); o.rigid_body.mass = max(.4, vol * 2.3)
        if D.get('calm'): o.rigid_body.linear_damping = o.rigid_body.angular_damping = .9999  # broken where it lay: it only sinks and leans
        else: o.rigid_body.linear_damping = .985; o.rigid_body.angular_damping = .3  # so none falls faster than 2.3 m/s: those that come later simply start higher up
        objs.append((q, c, o))
    end = int(max(q['t'] for q in batch) * 60) + 270
    for f in range(1, end): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    for q, c, o in objs:
        M = o.evaluated_get(dg).matrix_world.copy(); p = M.translation / K; k = D['keep']; ok = p.y > -.3 and p.y < 3 and (not k or k[0] < p.x < k[2] and k[1] < p.z < k[3]); rest.append((q, c, M if ok else None))
out = []
for q, c, M in rest:
    if not M: out.append([0, -9000, 0, 0, 0, 0, 1000]); continue
    R = M.to_quaternion(); p = (M @ (-c)) / K; out.append([round(p.x * 1000), round(p.y * 1000), round(p.z * 1000), *[round(x * 1000) for x in (R.x, R.y, R.z, R.w)]])
json.dump(out, open(sys.argv[2], 'w'))
