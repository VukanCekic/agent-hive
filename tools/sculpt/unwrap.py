# Unwraps raw models with Blender: blender -b --factory-startup -P unwrap.py -- <folder> <name>:<texels> ...
import bpy, sys, numpy as np, time
a = sys.argv[sys.argv.index('--') + 1:]; d = a[0]
for spec in a[1:]:
    name, n = spec.split(':'); t = time.time(); pos = np.fromfile(f'{d}/{name}.pos', np.float32).reshape(-1, 3); tri = np.fromfile(f'{d}/{name}.tri', np.uint32).reshape(-1, 3)
    me = bpy.data.meshes.new(name); me.from_pydata(pos.tolist(), [], tri.tolist()); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.22, margin_method='FRACTION', island_margin=2.5 / int(n), area_weight=.6, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    assert len(me.polygons) == len(tri), (len(me.polygons), len(tri)); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); assert (vi == tri.reshape(-1)).all()
    uv.tofile(f'{d}/{name}.uv'); q = uv.reshape(-1, 3, 2); e1 = q[:, 1] - q[:, 0]; e2 = q[:, 2] - q[:, 0]; print('UNWRAP', name, len(tri), 'tris, used', round(float(np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2), 3), round(time.time() - t, 1), 's', flush=True); bpy.data.objects.remove(ob)
