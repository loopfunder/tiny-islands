"""Render a postcard from the same editable Saltwind set used by the real-time viewer."""
import bpy, math, os
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parents[2];scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=True
def view(o,pt):o.rotation_euler=(Vector(pt)-o.location).to_track_quat('-Z','Y').to_euler()
def area(name,p,pt,w,c,size):
    d=bpy.data.lights.new(name,'AREA');d.energy=w;d.shape='DISK';d.size=size;d.color=c;o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=p;view(o,pt)
d=bpy.data.lights.new('Sun after the squall','SUN');d.energy=3.2;d.angle=.10;d.color=(1,.805,.575)
sun=bpy.data.objects.new(d.name,d);scene.collection.objects.link(sun);sun.location=(-24,-31,25);view(sun,(0,0,0))
world=bpy.data.worlds.new('Atlantic sky');scene.world=world;world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.53,.72,.89,1);world.node_tree.nodes['Background'].inputs[1].default_value=.65
area('Sea bounce',(2,-18,9),(0,0,3),620,(.75,.91,1),12)
bpy.ops.mesh.primitive_plane_add(size=2600,location=(0,0,.18));water=bpy.context.object;water.name='Tide / postcard surface'
m=bpy.data.materials.new('Tidal water');m.use_nodes=True;water.data.materials.append(m)
nodes=m.node_tree.nodes;links=m.node_tree.links;shader=nodes['Principled BSDF'];shader.inputs['Base Color'].default_value=(.024,.167,.176,1);shader.inputs['Roughness'].default_value=.25;shader.inputs['IOR'].default_value=1.333;shader.inputs['Metallic'].default_value=.18
tex=nodes.new('ShaderNodeTexCoord');mp=nodes.new('ShaderNodeVectorMath');mp.operation='MULTIPLY';mp.inputs[1].default_value=(.58,2,.45);links.new(tex.outputs['Object'],mp.inputs[0]);n=nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=2.45;n.inputs['Detail'].default_value=3.3;links.new(mp.outputs[0],n.inputs['Vector'])
bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.22;bump.inputs['Distance'].default_value=.105;links.new(n.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],shader.inputs['Normal'])
# Shallows and broken lines of surf follow the same four tidal shelves as the walk.
def calc(op,a,b=0):
    v=nodes.new('ShaderNodeMath');v.operation=op
    for i,t in enumerate([a,b]):
        if isinstance(t,(float,int)):v.inputs[i].default_value=t
        else:links.new(t,v.inputs[i])
    return v.outputs[0]
xy=nodes.new('ShaderNodeSeparateXYZ');links.new(tex.outputs['Object'],xy.inputs[0]);X,Y=xy.outputs['X'],xy.outputs['Y']
nearest=1000
for bx,bz,w,dep in [(0,7,6,6),(1,0,10,8),(-2,-6,16,4),(-8,0,4,8)]:
    xx=calc('MAXIMUM',0,calc('SUBTRACT',calc('ABSOLUTE',calc('SUBTRACT',X,bx)),w/2))
    yy=calc('MAXIMUM',0,calc('SUBTRACT',calc('ABSOLUTE',calc('ADD',Y,bz)),dep/2))
    nearest=calc('MINIMUM',nearest,calc('SQRT',calc('ADD',calc('MULTIPLY',xx,xx),calc('MULTIPLY',yy,yy))))
ramp=nodes.new('ShaderNodeValToRGB');r=ramp.color_ramp;r.elements[0].color=(.078,.29,.24,1);r.elements[1].color=(.018,.13,.16,1)
links.new(calc('MULTIPLY',nearest,.17),ramp.inputs[0])
wave=calc('ADD',nearest,calc('MULTIPLY',calc('SUBTRACT',n.outputs['Fac'],.52),.94))
line=calc('MAXIMUM',0,calc('SUBTRACT',1,calc('MULTIPLY',calc('ABSOLUTE',calc('SUBTRACT',wave,1.37)),6.5)))
foam=nodes.new('ShaderNodeMixRGB');links.new(calc('MULTIPLY',line,.78),foam.inputs[0]);links.new(ramp.outputs[0],foam.inputs[1]);foam.inputs[2].default_value=(.53,.68,.56,1);links.new(foam.outputs[0],shader.inputs['Base Color'])
c=bpy.data.cameras.new('Harbour approach');c.lens=41;o=bpy.data.objects.new(c.name,c);scene.collection.objects.link(o);o.location=(15,-37.5,15.8);view(o,(-.65,-3.45,2.60));scene.camera=o
scene.render.resolution_x=1440;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=93;scene.render.filepath=str(root/'src/art/saltwind-harbour.jpg')
bpy.ops.render.render(write_still=True)
