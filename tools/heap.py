"""Lets the pieces of broken cabinets fall on a heap, lot after lot (Bullet, through Blender). Each piece is made of boxes. Called by heap.mjs: in.json -> out.json"""
import bpy, json, sys, math
from mathutils import Matrix, Euler, Vector, Quaternion
L = json.load(open(sys.argv[1])); K = 10  # everything ten times larger: the solver is made for pieces of a metre
Q = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
def block(w, h, d): m = bpy.data.meshes.new('block'); m.from_pydata([(x * w / 2 * K, y * h / 2 * K, z * d / 2 * K) for x, y, z in ((-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1), (-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1))], [], Q); m.update(); return m
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.gravity = (0, -9.81 * K, 0); s.render.fps = 60; bpy.ops.rigidbody.world_add(); w = s.rigidbody_world; w.substeps_per_frame = 20; w.solver_iterations = 60; w.point_cache.frame_end = 3000; s.frame_end = 3000
def body(o, kind, shape, mass=1):
    s.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.rigidbody.object_add(type=kind); o.select_set(False); b = o.rigid_body; b.collision_shape = shape; b.friction = .75; b.restitution = 0; b.use_margin = True; b.collision_margin = .004; b.linear_damping = .3; b.angular_damping = .5; b.mass = mass; return b
fm = bpy.data.meshes.new('floor'); fm.from_pydata([(x * K, y * K, z * K) for y in (-.5, .5) for x in (-6, 6) for z in (-6, 6)], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); fl = bpy.data.objects.new('floor', fm); fl.location.y = -.5 * K; body(fl, 'PASSIVE', 'BOX')
# pieces wait far away, asleep, until it is their turn: each is dropped once those before it have come to rest
P = []; f = 1; GAP = 80  # carried in from far above, then let down slowly: whatever comes in fast would knock the others about
for i, c in enumerate(L):
    H = [(h[0], Matrix.Translation(Vector(h[1]) * K) @ Euler(h[2] if len(h) > 2 and h[2] else (0, 0, 0), 'XYZ').to_matrix().to_4x4()) for h in c['hit']]; vol = [h[0] * h[1] * h[2] for h, _ in H]
    c0 = sum((M.translation * v for (_, M), v in zip(H, vol)), Vector()) / sum(vol); one = len(H) == 1; R = Euler(c['turn'], 'XYZ').to_matrix()  # its own middle: the solver turns it about that
    o = bpy.data.objects.new(f'p{i}', block(*H[0][0]) if one else block(.01, .01, .01)); o.matrix_world = Matrix.Translation(Vector(c['from']) * K + R @ c0) @ R.to_4x4(); b = body(o, 'ACTIVE', 'BOX' if one else 'COMPOUND', max(.5, sum(vol) * 650)); t = 60 + i * GAP
    if not one:
        for (h, M) in H: q = bpy.data.objects.new('part', block(*h)); q.parent = o; q.matrix_local = Matrix.Translation(-c0) @ M; body(q, 'ACTIVE', 'BOX')
    here = o.location.copy(); o.location = here + Vector((0, 300 + 60 * i, 0)); o.keyframe_insert('location', frame=1); o.keyframe_insert('location', frame=t - 1); o.location = here + Vector((0, 2.5 * K, 0)); o.keyframe_insert('location', frame=t); o.location = here; o.keyframe_insert('location', frame=t + 24); b.kinematic = True; b.keyframe_insert('kinematic', frame=1); b.keyframe_insert('kinematic', frame=t + 28); b.kinematic = False; b.keyframe_insert('kinematic', frame=t + 29)
    P.append((o, c0))
end = 70 + len(L) * GAP + 200
for f in range(1, end): s.frame_set(f)
dg = bpy.context.evaluated_depsgraph_get(); out = []
for o, c0 in P:
    M = o.evaluated_get(dg).matrix_world.copy(); R = M.to_quaternion(); p = (M @ (-c0)) / K; ok = -2.45 < p.x < -.75 and -1.9 < p.z < -.1 and p.y > -.3
    if not ok: print('gone', o.name, tuple(round(v, 2) for v in p), file=sys.stderr)
    out.append([round(p.x * 1000), round(p.y * 1000), round(p.z * 1000), *[round(x * 1000) for x in (R.x, R.y, R.z, R.w)]] if ok else [0, -9000, 0, 0, 0, 0, 1000])
json.dump(out, open(sys.argv[2], 'w'))
