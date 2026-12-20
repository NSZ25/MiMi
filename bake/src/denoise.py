# 블렌더 합성기의 OIDN 노이즈 제거로 라이트맵을 깨끗하게 (블렌더에 들어 있는 공식 기능)
# 실행: python denoise.py <작업 폴더> 이름...
import bpy, sys, os
import numpy as np
WORK = sys.argv[1]; names = sys.argv[2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.use_denoising = False; sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'Standard'
tree = bpy.data.node_groups.new('dn', 'CompositorNodeTree')
sc.compositing_node_group = tree
for name in names:
    tree.nodes.clear()
    img = bpy.data.images.load(os.path.join(WORK, f'lm_{name}.exr'))
    w, h = img.size
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    n_img = tree.nodes.new('CompositorNodeImage'); n_img.image = img
    dn = tree.nodes.new('CompositorNodeDenoise')
    try: dn.inputs['HDR'].default_value = True
    except Exception as e: print('hdr', e)
    for key in ('Prefilter', 'Quality'):
        pass
    out = tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    tree.links.new(n_img.outputs['Image'], dn.inputs['Image'])
    tree.links.new(dn.outputs['Image'], out.inputs[0])
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    sc.render.filepath = os.path.join(WORK, f'lm_{name}_dn.exr')
    bpy.ops.render.render(write_still=True)
    r = bpy.data.images.load(sc.render.filepath)
    a = np.array(r.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]
    np.save(os.path.join(WORK, f'lm_{name}_dn.npy'), a)
    print('denoised', name, a.mean())
