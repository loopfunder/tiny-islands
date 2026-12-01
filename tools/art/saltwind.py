"""Finish Saltwind Cove from the accepted layout in islands/i004.json. Blender 5.x."""
import bpy, bmesh, math, random, json, os
from pathlib import Path
from collections import defaultdict
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
from math import sin,cos,pi
root=Path(__file__).resolve().parents[2];out=root/'src/art'
out.mkdir(exist_ok=True)
src=json.loads((root/'islands/i004.json').read_text())
rng=random.Random(41204);U=rng.uniform;TAU=2*pi
bpy.ops.wm.read_factory_settings(use_empty=True)
buckets=defaultdict(lambda:[[],[],[]]); materials={}; group="Shore"
palette={
'basalt':'394b57','slate':'5b6970','shale':'58616a','gray':'7b8381','lichen':'8d9274','rocksun':'998e78','wet':'374e54','sand':'c9b285','sandlight':'e1c79a','path':'af946a','grass':'8b9f65','moss':'698563','turf':'a0ac72','soil':'76684e','deepgreen':'355f54','sage':'7e9e75','blade':'b4b87b','straw':'d1bb86','cream':'e4cca5','white':'f2dfbd','putty':'d3b68b','blue':'668b89','sagewood':'779892','ink':'263b42','char':'404849','trim':'d6d0b3','rust':'98503e','tile':'ac5845','rose':'bb7258','darktile':'7c4036','wine':'784038','brass':'b7945b','bronze':'716348','amber':'ffb34d','lamp':'ffe6a8','wood':'977558','post':'78624c','grain':'665941','plank':'aa8966','hull':'506f78','waterline':'9daea0','glass':'456672','glasslight':'94afac','petal':'f6e5b4','gold':'dba644','kelp':'526e59','pine':'3e6256','tip':'68846a','foam':'bed6c7'}
def linear(v):
    v=int(v,16)/255;return ((v+.055)/1.055)**2.4 if v>.04045 else v/12.92
def mat(k):
    if k in materials:return materials[k]
    col=palette.get(k,k.strip('#'));rgb=tuple(linear(col[i:i+2]) for i in (0,2,4))
    m=bpy.data.materials.new(k);m.diffuse_color=(*rgb,1);m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*rgb,1);bs.inputs['Roughness'].default_value=.78
    if k in ('lamp','amber'):bs.inputs['Emission Color'].default_value=(*rgb,1);bs.inputs['Emission Strength'].default_value=2
    materials[k]=m;return m
def geom(v,f,m):
    V,F,M=buckets[group];n=len(V);V.extend((x,-z,y) for x,y,z in v);F.extend(tuple(n+i for i in face) for face in f);M.extend([m]*len(f) if isinstance(m,str) else m)
def block(x,y,z,w,h,d,m):
    pts=[(x+i*w/2,y+j*h/2,z+k*d/2) for j in (-1,1) for i,k in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    geom(pts,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],m)
def beam(a,b,r,m,n=8,r2=None):
    a,b=Vector(a),Vector(b);axis=(b-a).normalized()
    e=axis.cross(Vector((0,1,0)) if abs(axis.y)<.9 else Vector((1,0,0))).normalized();q=axis.cross(e)
    geom([tuple(c+(e*cos(i*TAU/n)+q*sin(i*TAU/n))*rad) for c,rad in [(a,r),(b,r if r2 is None else r2)] for i in range(n)], [tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],m)
def cyl(x,y,z,r0,r1,h,m,n=18):beam((x,y,z),(x,y+h,z),r0,m,n,r1)
def rope(a,b,sag,r,m):
    a,b=Vector(a),Vector(b);v=a
    for i in range(1,11):
        t=i/10;u=a.lerp(b,t);u.y-=sin(pi*t)*sag;beam(v,u,r,m,6);v=u
def ring(x,y,z,r,m,wire=.035,n=28):
    pts=[(x+r*cos(i*TAU/n),y,z+r*sin(i*TAU/n)) for i in range(n)]
    for a,b in zip(pts,pts[1:]+pts[:1]):beam(a,b,wire,m,5)
def stone(x,y,z,w,h,d,colors=None,n=8):
    colors=colors or ['slate','shale','gray','lichen']
    phase=U(0,1);rad=[U(.8,1.07) for _ in range(n)]
    v=[(x+cos(phase+i*TAU/n)*w*.5*rad[i]*rr,y+h*yy+U(-.028,.028)*h,z+sin(phase+i*TAU/n)*d*.5*rad[i]*rr) for rr,yy in [(.78,0),(1,.34),(.79,.79),(.43,1)] for i in range(n)]
    f=[];ms=[]
    for j in range(3):
        for i in range(n):
            k=j*n+i;l=j*n+(i+1)%n;f.extend([(k,l,l+n),(k,l+n,k+n)]);m=rng.choice(colors);ms.extend([m,m])
    f.extend([tuple(range(n)),tuple(range(3*n,4*n))]);ms.extend([colors[0],colors[-1]]);geom(v,f,ms)
# Trace the accepted terrain cells, then soften the coastline into layered bluffs.
cells={}
for land in src['land']:
    x,z=land['position'];w,h,d=land['size']
    for i in range(int(x-w/2),int(x+w/2)):
        for j in range(int(z-d/2),int(z+d/2)):cells[i,j]=h
def H(x,z):return cells.get((math.floor(x),math.floor(z)),0)
def contour(region):
    edges={}
    for x,z in region:
        for a,b in [((x,z),(x+1,z)),((x+1,z),(x+1,z+1)),((x+1,z+1),(x,z+1)),((x,z+1),(x,z))]:
            if (b,a) in edges:del edges[b,a]
            else:edges[a,b]=1
    links=dict(edges.keys());p=next(iter(links));points=[]
    while p in links:points.append(p);p=links.pop(p)
    return points
def surface(points,height,kind,upper=False):
    normals=[]
    for i,(x,z) in enumerate(points):
        prev=points[i-1];nxt=points[(i+1)%len(points)]
        outward=Vector((nxt[1]-prev[1],-(nxt[0]-prev[0]))).normalized()
        normals.append(outward)
    rings=[]
    for y,off in ([(1.84,.32),(2.46,.21),(2.91,.12),(3.025,.02)] if upper else [(-.28,1.22),(.30,1.17),(.76,.88),(1.31,.61),(1.72,.43),(1.93,.26),(2.03,.08)]):
        pts=[]
        for (x,z),n in zip(points,normals):
            dist=off+U(-.13,.13);pts.append((x+n.x*dist,y+U(-.065,.045),z+n.y*dist))
        rings.append(pts)
    n=len(points)
    for j,(a,b) in enumerate(zip(rings,rings[1:])):
        faces=[];ms=[]
        for i in range(n):
            k=(i+1)%n
            faces.extend([(i,k,n+k),(i,n+k,n+i)])
            row=(['slate','gray','rocksun'] if upper else [['wet','basalt'],['wet','shale'],['slate','gray','shale'],['rocksun','gray','lichen'],['soil','sand'],['moss','turf','grass']][j]);c=rng.choice(row);ms.extend([c,c])
        geom(a+b,faces,ms)
    top=rings[-1]
    # Match the perimeter to the flat gridded turf. Paint paths into this single surface.
    inner=[(x,height+.04,z) for x,z in points]
    for i in range(n):
        j=(i+1)%n;geom([top[i],top[j],inner[j],inner[i]],[(0,1,2,3)],kind)
    return normals
shore=contour(set(cells));norms=surface(shore,2,'grass')
upper=contour({p for p,y in cells.items() if y==3});surface(upper,3,'moss',True)
group='Tidal ledges and intertidal boulders'
for (x,z),n in zip(shore,norms):
    if abs(x)<2.7 and z>9:continue
    if rng.random()<.60:
        off=U(.45,1.65);stone(x+n.x*off,-.06,z+n.y*off,U(1,2.7),U(.45,1.30),U(.85,2.1))
    if rng.random()<.50:
        off=U(1.25,2.65);stone(x+n.x*off,-.12,z+n.y*off,U(.4,.98),U(.24,.58),U(.55,1.3),['wet','basalt','slate'])
# A winding sandy footway joins the actual dock, dwelling and west headland.
paths=[[(0,10),(0,7),(-.3,4),(-1.2,2),(-.4,.8),(1.4,1.6),(3,1.7)],[(-1.2,2),(-1.25,-1.6),(-2.7,-4.7),(-4.8,-5.6),(-7.2,-4.8),(-8,-3)]]
group='Shell-grit path'
def path_dist(x,z):
    p=Vector((x,z));dist=999
    for route in paths:
        for aa,bb in zip(route,route[1:]):
            a,b=Vector(aa),Vector(bb);d=b-a;t=max(0,min(1,(p-a).dot(d)/d.length_squared));dist=min(dist,(p-a-d*t).length)
    return dist
group='Turf and shell paths'
palette['meadow']='ffffff'
for (cx,cz),level in cells.items():
    for i in range(4):
        for j in range(4):
            x,z=cx+i*.25,cz+j*.25
            geom([(x,level+.04,z),(x+.25,level+.04,z),(x+.25,level+.04,z+.25),(x,level+.04,z+.25)],[(0,3,2,1)],'meadow')
for i in range(240):
    x,z=U(-9,5),U(-7,10);h=H(x,z)
    if h and path_dist(x,z)<.68:stone(x,h+.039,z,U(.045,.18),.024,U(.055,.16),['sandlight','path'],5)
# Shingles, clapboards and joinery follow the contributor's dimensions.
group='Keeper cottage / walls and carpentry'
cx,base,cz=src['primitives'][3]['position'];front=cz+2;back=cz-2
block(cx,base+1,cz,3,2,4,'putty')
for j in range(14):
    yy=base+.09+j*.143;c=rng.choice(['cream','cream','putty','white'])
    for x in (cx-1.5,cx+1.5):block(x,yy,cz,.066,.123,4.02,c)
    for z in (front,back):block(cx,yy,z,3.02,.122,.066,c)
for x in [cx-1.48,cx+1.48]:
    for z in [front,back]:block(x,3,z,.13,2.03,.16,'white')
block(cx,2.09,cz,3.15,.17,4.14,'slate')
# Gable panels with vertical cover strips.
for z in [front+.025,back-.025]:
    geom([(cx-1.50,4,z),(cx+1.50,4,z),(cx,5.73,z)],[(0,1,2)],'cream')
    for i in range(-7,8):
        x=i*.19;h=1.7*(1-abs(x)/1.5);block(cx+x,4+h/2,z+.025,.035,h,.05,'putty')
group='Keeper cottage / terracotta shingles'
for side in (-1,1):
    for row in range(11):
        u=row/11;v=(row+1.14)/11;y0=4+1.99*u;y1=4+1.99*v;x0=cx+side*2.01*(1-u);x1=cx+side*2.01*(1-v)
        for k in range(-1,15):
            z0=max(cz-2.51,cz-2.51+k*.38+(row%2)*.19);z1=min(cz+2.51,cz-2.51+(k+1)*.38+(row%2)*.19-.011)
            if z1-z0<.035:continue
            c=rng.choice(['tile','tile','rust','rose','tile']);vtx=[(x0,y0+.08,z0),(x0,y0+.08,z1),(x1,y1+.055,z1),(x1,y1+.055,z0),(x0,y0+.022,z0),(x0,y0+.022,z1)]
            geom(vtx,[(0,1,2,3),(0,4,5,1)], [c,'darktile'])
    for z in (cz-2.51,cz+2.51):beam((cx+side*2.04,4,z),(cx,6.05,z),.077,'white',4)
    block(cx+side*1.99,4,cz,.12,.14,5.02,'wine')
beam((cx,6.08,cz-2.55),(cx,6.08,cz+2.55),.10,'rust',10)
for yy in [5.4+i*.19 for i in range(6)]:block(cx+.61,yy,cz-1.24,.44,.17,.57,rng.choice(['rust','tile']))
block(cx+.61,6.47,cz-1.24,.57,.15,.69,'slate')
group='Keeper cottage / door and sash windows'
def win(x,y,z,w,h,side=False):
    def frame(a,b,dep,W,H,D,m):
        if side:block(x+dep,y+b,z+a,D,H,W,m)
        else:block(x+a,y+b,z+dep,W,H,D,m)
    frame(0,0,.063,w+.15,h+.16,.11,'white');frame(0,0,.13,w,h,.03,'glass')
    for j in (-1,1):
        frame(j*w/2,0,.156,.045,h,.055,'white');frame(0,j*h/2,.156,w,.04,.05,'white')
    frame(0,0,.167,.036,h,.044,'trim');frame(0,0,.168,w,.035,.044,'trim')
    frame(0,-h/2-.065,.15,w+.28,.09,.21,'blue')
win(cx-.82,3.12,front,.77,.92);win(cx,4.66,front,.45,.54)
for z in (cz-.96,cz+.85):win(cx+1.5,3.1,z,.76,.92,True)
block(cx+.58,2.91,front+.085,.82,1.70,.1,'ink')
for j in range(7):block(cx+.58+(j-3)*.106,2.91,front+.16,.097,1.57,.065,'blue' if j%3 else 'sagewood')
block(cx+.58,3.23,front+.208,.46,.37,.035,'glass')
for x in (-.24,0,.24):block(cx+.58+x,3.23,front+.233,.035,.4,.034,'white')
block(cx+.58,3.23,front+.235,.50,.031,.032,'white')
beam((cx+.84,2.82,front+.2),(cx+.84,2.82,front+.29),.045,'brass')
for j in range(2):block(cx+.58,2.11-j*.055,front+.29+j*.26,1.05,.12,.38,'gray')
block(cx-.82,2.55,front+.19,1.04,.20,.28,'blue')
for i in range(25):
    x=cx-.82+U(-.46,.46);z=front+U(.12,.29);h=U(.12,.27);beam((x,2.63,z),(x+.02,2.63+h,z),.015,'sage',4);stone(x,2.63+h,z,.071,.06,.074,['petal','gold'],5)
# Iron lamp on a curved arm beside the door.
beam((cx+1.25,3.57,front+.06),(cx+1.25,3.57,front+.38),.027,'char')
cyl(cx+1.25,3.30,front+.38,.088,.1,.18,'lamp',10);cyl(cx+1.25,3.48,front+.38,.17,.04,.10,'bronze',12)
group='Hourglass light / masonry and copper'
tx,ty,tz=src['primitives'][0]['position']
# Salt-stained stone drums taper to the waist of the submitted sea light.
for row in range(7):
    f=row/7;h=.286;rad=2-f
    cyl(tx,ty+row*h,tz,rad-.07,rad-h/2-.07,h+.002,'basalt',16)
    for k in range(16):
        a=(k+row*.5)*TAU/16;b=a+TAU/16-.012;r=rad+.015;s=r-h/2;yy=ty+row*h
        geom([(tx+r*cos(a),yy+.015,tz+r*sin(a)),(tx+r*cos(b),yy+.015,tz+r*sin(b)),(tx+s*cos(b),yy+h-.012,tz+s*sin(b)),(tx+s*cos(a),yy+h-.012,tz+s*sin(a))],[(0,1,2,3)],rng.choice(['shale','basalt','slate','basalt']))
cyl(tx,5,tz,1,2,2,'blue',32)
for j in range(20):
    a=j*TAU/20
    beam((tx+1.02*cos(a),5,tz+1.02*sin(a)),(tx+2.005*cos(a),7,tz+2.005*sin(a)),.030,'sagewood',5)
for yy,r in [(5.03,1.07),(5.19,1.15),(5.93,1.49),(6.81,1.92),(6.98,2.08)]:cyl(tx,yy,tz,r,r,.085,'bronze' if yy<5.2 else 'sagewood',32)
cyl(tx,7.025,tz,2.13,2.13,.13,'ink',40)
ring(tx,7.74,tz,1.98,'brass');ring(tx,7.44,tz,1.98,'ink',.022)
for j in range(24):
    a=j*TAU/24;x=tx+1.98*cos(a);z=tz+1.98*sin(a);beam((x,7.13,z),(x,7.75,z),.025,'char',6)
    if j%3==0:beam((tx+1.65*cos(a),6.53,tz+1.65*sin(a)),(x,7.05,z),.041,'bronze',6)
# Faceted Fresnel lens and its open metal cage. The flame centre is at 8 metres.
cyl(tx,7.16,tz,.73,.63,.30,'brass');cyl(tx,7.44,tz,.53,.58,.93,'lamp',32)
for i in range(10):
    r=.54+.12*sin(i*pi/10);cyl(tx,7.43+i*.099,tz,r+.035,r-.01,.071,'amber' if i%3==0 else 'lamp',32)
for j in range(8):
    a=j*TAU/8;x=tx+.88*cos(a);z=tz+.88*sin(a);beam((x,7.18,z),(x,8.60,z),.042,'bronze')
for yy in [7.24,8.49]:ring(tx,yy,tz,.91,'brass',.044,16)
cyl(tx,8.56,tz,1.1,.86,.14,'sagewood',16);cyl(tx,8.7,tz,.86,.15,.26,'blue',16);cyl(tx,8.94,tz,.10,.025,.06,'brass',12)
for j in range(10):
    y=3.18+j*.28
    beam((tx-.25,y,tz+2.03-(y-3)*.43),(tx+.25,y,tz+2.03-(y-3)*.43),.028,'brass',6)
for dx in (-.25,.25):beam((tx+dx,3.11,tz+2.02),(tx+dx,5.88,tz+.82),.032,'char')
# Accepted bench behind the cottage.
group='Weathered lookout bench'
for xx in (-4.55,-1.45):
    for zz in (-7.33,-6.67):block(xx,2.32,zz,.12,.64,.13,'post')
for j in range(4):block(-3,2.70,-7.42+j*.24,4,.11,.20,'plank')
for xx in (-4.62,-1.38):block(xx,2.84,-7.38,.11,.66,.13,'post')
block(-3,3,-7.40,4,.20,.11,'wood')
# Salt-weathered pier. Board ends, nail heads, tarred rope, ladder and coiled line.
group='South landing / plank deck and moorings'
for x in (-1.62,1.62):block(x,1.74,13,.20,.31,6.04,'post')
for i in range(23):
    z=10+(i+.5)*6/23;c=rng.choice(['plank','plank','wood','plank','putty'])
    block(U(-.02,.02),1.947,z,3.96+U(-.04,.04),.106,6/23-.015,c)
    for xx in (-1.66,1.66):cyl(xx,2.001,z,.019,.019,.006,'char',6)
    for j in range(2):
        x=U(-1.75,.6);zz=z+U(-.08,.08);beam((x,2.004,zz),(x+U(.19,1.15),2.004,zz+U(-.012,.012)),.005,'grain',3)
for side in (-1,1):
    for j,z in enumerate([10.28,12.98,15.68]):
        x=side*1.86;top=2.76+(j%2)*.12;cyl(x,-.15,z,.14,.125,top+.15,'post',10)
        cyl(x,top-.09,z,.136,.136,.052,'wood',10)
        if j<2:rope((x,top-.16,z),(x,2.66+(1-j)*.10,z+2.70),.34,.034,'straw')
        if j==2:
            for k in range(3):ring(x,2.43+k*.048,z,.143,'grain',.020,12)
for j in range(5):beam((-1.94,.38+j*.30,14.48),(-1.94,.38+j*.30,15.04),.037,'wood')
for z in (14.47,15.05):beam((-1.95,.26,z),(-1.95,2.15,z),.038,'bronze')
for k in range(5):ring(1.24,2.04+k*.006,12.2,.18+k*.041,'straw',.02,22)
# Clinker-built tender moored beside the dock.
group='Tideworn rowing tender'
ox,oz=3.04,13.6
stations=[(-1.7,.04,.76),(-1.40,.47,.67),(-.8,.66,.60),(0,.71,.59),(.78,.62,.62),(1.45,.45,.67),(1.55,.41,.68)]
for s in (-1,1):
    for (za,wa,ya),(zb,wb,yb) in zip(stations,stations[1:]):
        for j in range(5):
            t=j/5;u=(j+1)/5
            def pt(z,w,y,t):return (ox+s*w*(.25+.75*t**.65),.18+y*t,oz+z)
            geom([pt(za,wa,ya,t),pt(zb,wb,yb,t),pt(zb,wb,yb,u),pt(za,wa,ya,u)],[(0,1,2,3)],'cream' if j==4 else 'hull')
            if j==0:geom([(ox-wa*.25,.18,oz+za),(ox+wa*.25,.18,oz+za),(ox+wb*.25,.18,oz+zb),(ox-wb*.25,.18,oz+zb)],[(0,1,2,3)],'wood') if s==1 else None
        beam(pt(za,wa,ya,1),pt(zb,wb,yb,1),.044,'plank',6)
for i in range(5):
    block(ox-.25+i*.123,.40,oz,.11,.052,2.12,'plank')
for z in [-.75,.14,.91]:block(ox,.69,oz+z,1.11,.06,.24,'wood')
beam((ox-.35,.74,oz-1.1),(ox+.42,.76,oz+.98),.026,'post')
rope((ox,.87,oz-1.62),(1.86,2.51,10.28),.19,.019,'straw')
# Working harbour details at the foot of the house.
group='Creels, floats and rain barrel'
for x,z in [(4.92,.35),(5.1,-.45)]:
    for j in range(7):block(x-.31+j*.105,2.36,z,.052,.66,.79,'wood')
    for dy in (.13,.51):
        for dz in (-.39,.39):block(x,2+dy,z+dz,.75,.073,.055,'post')
    for j in range(7):block(x,2.71,z-.31+j*.10,.74,.05,.041,'plank')
cyl(1.26,2,.69,.28,.31,.70,'wood',14)
for yy in (2.11,2.56):ring(1.26,yy,.69,.315,'char',.024,14)
for i in range(3):
    x=1.17+i*.21;z=1.33+.14*i
    cyl(x,2.10,z,.07,.13,.11,'rust',10);cyl(x,2.21,z,.13,.105,.2,'white',10);cyl(x,2.41,z,.105,.025,.10,'rust',10)
# Tufts, sea thrift, yarrow and patches of bouldery heath. Keep the footway clear.
group='Coastal heath / sedges, thrift and yarrow'
for i in range(5500):
    x,z=U(-10,6),U(-8,10);h=H(x,z)
    if not h or path_dist(x,z)<.83 or (abs(x-3)<1.85 and abs(z+1)<2.40) or (x+8)**2+(z-1)**2<4.20:continue
    patch=sin(x*1.7+sin(z))*cos(z*1.52)+.4*sin(z*2+x*.7)
    if patch<.18 or rng.random()>.45:continue
    c=rng.choice(['sage','blade','grass','turf','straw']);height=U(.15,.41)
    for k in range(5):
        a=U(0,TAU);xx=x+.08*cos(a);zz=z+.08*sin(a);w=U(.019,.047)
        geom([(xx-w,h+.052,zz),(xx+w,h+.052,zz+.01),(xx+.10*cos(a)+.055,h+height*U(.75,1.18),zz+.09*sin(a))],[(0,1,2)],c)
    if rng.random()<.20:
        for k in range(2):
            xx=x+U(-.10,.10);zz=z+U(-.10,.10);high=U(.24,.46)
            beam((xx,h+.07,zz),(xx+.045,h+high,zz),.010,'deepgreen',4)
            stone(xx+.045,h+high-.018,zz,.092,.057,.082,[rng.choice(['petal','gold','rose'])],5)
# Three wind-shaped evergreens, visually secondary to the beacon.
group='Wind-pruned shore pines'
for px,pz,hh in [(4.9,-6,2.48),(-5.6,-6.4,2.34),(-.3,-7.1,1.51)]:
    ground=H(px,pz)
    if not ground:continue
    stem=Vector((px,ground,pz));top=Vector((px+.46,ground+hh*1.23,pz-.08));beam(stem,top,.12,'post',8,.021)
    for k in range(12):
        f=.27+k*.055;a=k*2.39+.6;start=stem.lerp(top,f)
        end=start+Vector((cos(a)*(.92-f*.55)+.18,.19+f*.21,sin(a)*(.84-f*.51)))
        mid=start.lerp(end,.57)+Vector((0,-.075,0));beam(start,mid,.047*(1-f*.55),'post',7,.031);beam(mid,end,.032,'post',6,.012)
        for j in range(4):
            cl=end+Vector((U(-.25,.25),U(-.085,.10),U(-.19,.19)))
            stone(cl.x,cl.y,cl.z,U(.54,.85),U(.19,.32),U(.43,.68),['pine','deepgreen','tip'],8)
# Painted louvered shutters, trim brackets and two lantern-house sash lights.
group='Cottage details / painted shutters and bargeboards'
for sign in (-1,1):
    xx=cx-.82+sign*.58
    block(xx,3.13,front+.105,.25,1.04,.07,'deepgreen')
    for j in range(10):block(xx,2.72+j*.092,front+.151,.207,.055,.06,'blue' if j%3 else 'sagewood')
for side in (-1,1):
    for zz in [cz-1.95+j*.53 for j in range(8)]:
        beam((cx+side*1.52,3.74,zz),(cx+side*1.89,4.01,zz),.057,'post',4)
# A short fieldstone wall follows the western edge of the cottage garden.
group='Cottage garden / dry-stone wall'
for j in range(8):
    zz=-3.7+j*.48
    for k in range(2):
        stone(1.0+U(-.03,.03),2.02+k*.21,zz+.12*(k%2),.44-.04*k,.25,.56,['gray','rocksun','lichen'],7)
for xx,zz,h in [(1.1,-2.7,.43),(.87,-2.1,.37),(-4.1,-5.3,.48),(3.8,-4.9,.41),(2.2,-5.7,.54)]:
    for k in range(6):
        ax=xx+U(-.24,.24);az=zz+U(-.23,.23);g=H(ax,az)
        if g:stone(ax,g+.018,az,.48,h*U(.65,1),.53,['deepgreen','sage','pine'],7)
# Small blue-green fishing pennant marks the boat end of the working pier.
group='Pier / harbour pennant'
fx,fz=-1.84,10.34;beam((fx,2,fz),(fx,4.3,fz),.046,'post',9,.033)
geom([(fx,4.22,fz),(fx-.34,4.18,fz+.05),(fx-.34,3.76,fz+.05),(fx,3.73,fz),(fx-.93,4.05,fz-.13)],[(0,1,2,3),(1,4,2)],['rust','cream'])
# Bake all the authored detail to one editable mesh per subject.
for name,(v,f,colors) in buckets.items():
    me=bpy.data.meshes.new(name);me.from_pydata(v,[],f);unique=list(dict.fromkeys(colors));idx={k:i for i,k in enumerate(unique)}
    for k in unique:me.materials.append(mat(k))
    me.polygons.foreach_set('material_index',[idx[k] for k in colors]);me.update()
    bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(me);bm.free()
    if name=='Turf and shell paths':
        col=me.color_attributes.new(name='Coastal meadow',type='FLOAT_COLOR',domain='POINT')
        grass=Vector(tuple(linear('899762'[i:i+2]) for i in (0,2,4)));sandcolor=Vector(tuple(linear('c9ad83'[i:i+2]) for i in (0,2,4)))
        for v in me.vertices:
            x,z=v.co.x,-v.co.y
            boundary=path_dist(x,z)+.07*sin(x*3.5+z*2.7)+.06*cos(z*6-x)
            fade=max(0,min(1,(.97-boundary)/.33))
            variation=.96+.07*sin(x*1.3+z*.68)+.040*sin(x*3.2-z*2)
            rgb=grass.lerp(sandcolor,fade)*variation
            col.data[v.index].color=(*rgb,1)
        m=mat('meadow');node=m.node_tree.nodes.new('ShaderNodeVertexColor');node.layer_name=col.name
        m.node_tree.links.new(node.outputs['Color'],m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    ob=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(ob)
scene=bpy.context.scene
scene['Builder']='orchard-ironworker-75e0 / Tiny Islands PR 3';scene['Layout source']='https://github.com/loopfunder/tiny-islands/pull/3';scene['Art direction']='LoopFunder / Saltwind Cove';scene['units']='metres'
scene.unit_settings.system='METRIC'
# Keep the editable file grouped; export a single render batch per material for mobile.
blend=os.environ.get('SALTWIND_BLEND')
if blend:
    bpy.context.preferences.filepaths.save_version=0
    for scr in bpy.data.screens:
        for ar in scr.areas:
            if ar.type=='VIEW_3D':
                v=ar.spaces.active;v.region_3d.view_distance=34;v.region_3d.view_location=(-1,-1,3)
                v.region_3d.view_rotation=Vector((-20,30,-19)).to_track_quat('-Z','Y');v.shading.color_type='MATERIAL'
    bpy.ops.wm.save_as_mainfile(filepath=blend,compress=True)
bpy.ops.object.select_all(action='SELECT');bpy.context.view_layer.objects.active=list(scene.objects)[0];bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=str(out/'saltwind.glb'),export_format='GLB',use_selection=True,export_cameras=False,export_lights=False,export_texcoords=False)
