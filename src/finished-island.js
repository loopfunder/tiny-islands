import * as T from 'three';
import { SIDE_VECTOR } from './geometry.js';
import { walkHeight } from './walk-ground.js';

const radians = T.MathUtils.degToRad;
// Material grain lives in island space so repeated models keep a consistent scale on foot.
export function coastalMaterial(options, ground=false) {
  const material = new T.MeshStandardMaterial(options);
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 coastPosition;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        coastPosition=(instanceMatrix*vec4(position,1.0)).xyz;
      #else
        coastPosition=position;
      #endif`);
    shader.fragmentShader = `varying vec3 coastPosition;
      float coastHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      float coastNoise(vec3 p){vec3 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(coastHash(c),coastHash(c+vec3(1,0,0)),f.x),mix(coastHash(c+vec3(0,1,0)),coastHash(c+vec3(1,1,0)),f.x),f.y),
                   mix(mix(coastHash(c+vec3(0,0,1)),coastHash(c+vec3(1,0,1)),f.x),mix(coastHash(c+vec3(0,1,1)),coastHash(c+1.),f.x),f.y),f.z);}
      ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float wash=coastNoise(coastPosition*1.65);
        float grain=coastNoise(coastPosition*${ground?'vec3(11.,8.,11.)':'vec3(14.,21.,12.)'});
        diffuseColor.rgb*=${ground?'.67+.43*wash+.21*grain':'.83+.20*wash+.13*grain'};`);
  };
  material.customProgramCacheKey=()=>ground?'coastal-ground':'coastal-prop';
  return material;
}
const plain = coastalMaterial({roughness:.86});
const luminous = new T.MeshBasicMaterial();
const unit = new Map();
function geometry(shape, makePrism) {
  if (!unit.has(shape)) {
    const factories = {
      box: () => new T.BoxGeometry(),
      prism: () => makePrism(1,1,1),
      cylinder: () => new T.CylinderGeometry(.5,.5,1,24),
      cone: () => new T.ConeGeometry(.5,1,24),
      sphere: () => new T.SphereGeometry(.5,16,12),
      rock: () => new T.IcosahedronGeometry(.5,0),
      ring: () => new T.TorusGeometry(.405,.095,10,32).rotateX(Math.PI/2).scale(1,1/.19,1),
      pyramid: () => new T.ConeGeometry(Math.SQRT1_2,1,4).rotateY(Math.PI/4)
    };
    unit.set(shape,factories[shape]());
  }
  return unit.get(shape);
}

export function buildFinishedIsland(group, island, makePrism) {
  for (const child of group.children) child.visible=false;
  const batches=new Map(), local=new T.Object3D(), parent=new T.Object3D();
  function put(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0,glow=false,transform=null) {
    local.position.set(x,y,z);
    local.rotation.set(radians(rx),radians(ry),radians(rz));
    local.scale.set(w,h,d);
    local.updateMatrix();
    const matrix=local.matrix.clone();
    if(transform)matrix.premultiply(transform);
    const key=shape+(glow?'*':'');
    if(!batches.has(key))batches.set(key,{shape,glow,instances:[]});
    batches.get(key).instances.push({matrix,color:new T.Color(color)});
  }
  const {art}=island;
  let state=art.seed;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const pick=items=>items[Math.floor(random()*items.length)];
  const heightAt=(x,z)=>island.land.reduce((height,{position:[cx,cz],size:[w,h,d]})=>
    Math.abs(x-cx)<w/2 && Math.abs(z-cz)<d/2 ? Math.max(height,h):height,0);
  // Half-metre cells align with every integer-sized parcel, including odd sizes.
  const patches=[],faces=[],colors=[];
  function tri(a,b,c,color){
    faces.push(...a,...b,...c);
    const tone=new T.Color(color);
    for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
  }
  // Adjacent triangles share the same displaced grid vertices at each cliff stratum.
  function point(x,z,y,rough){
    const n=(a,b)=>Math.sin(x*12.23+z*43.17+y*7.27+art.seed*.1+a)*b;
    return [x+n(0,rough),y+n(1,rough*.28),z+n(4,rough)];
  }
  for(let ix=-32;ix<32;ix++)for(let iz=-32;iz<32;iz++){
    const x=ix/2,z=iz/2, h=heightAt(x+.25,z+.25);
    if(!h)continue;
    const top=pick(h===1?['#baac86','#baad88','#b8a985']:['#82905b','#85915e','#83905d','#889360']);
    const a=point(x,z,h,.045),b=point(x+.5,z,h,.045),c=point(x+.5,z+.5,h,.045),d=point(x,z+.5,h,.045);
    tri(a,c,b,top);tri(a,d,c,top);
    for(const [dx,dz,u,v] of [[0,-1,[x,z],[x+.5,z]],[1,0,[x+.5,z],[x+.5,z+.5]],[0,1,[x+.5,z+.5],[x,z+.5]],[-1,0,[x,z+.5],[x,z]]]){
      const low=heightAt(x+.25+dx*.5,z+.25+dz*.5);
      if(low>=h)continue;
      const levels=[h,h-.18,...Array.from({length:Math.floor((h-.23-low)/.52)},(_,i)=>h-.48-i*.52),low||-.15];
      for(let k=1;k<levels.length;k++){
        const upper=levels[k-1],lower=levels[k];
        const edge=(p,y)=>point(p[0],p[1],y,y===h?.045:.16);
        const p=edge(u,upper),q=edge(v,upper),r=edge(v,lower),s=edge(u,lower);
        const shade=pick(k===1?['#837151','#847653']:['#66665e','#777468','#686b62','#817c6c','#565e5b']);
        tri(p,q,r,shade);tri(p,r,s,shade);
      }
      if(!low&&random()<.49)put('rock',pick(['#4f5c58','#62706b','#777a69']),x+.25+dx*.38,.35+random()*.25,z+.25+dz*.38,.7+random(),.6+random(),.7+random(),14,random()*180,9);
    }
    if(h>=2&&random()<.13&&walkHeight(island,x+.25,z+.25)!==null)patches.push([x+.25,h,z+.25]);
  }
  const surface=new T.BufferGeometry();
  surface.setAttribute('position',new T.Float32BufferAttribute(faces,3));surface.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  surface.computeVertexNormals();
  const ground=new T.Mesh(surface,coastalMaterial({vertexColors:true,side:T.DoubleSide,roughness:1},true));
  group.add(ground);ground.receiveShadow=true;ground.castShadow=true;
  for(const [x,y,z] of patches)for(let j=0;j<3;j++)put('pyramid',pick(['#79824d','#a1a16b','#747d47']),x+random()*.13,y+.08,z+random()*.13,.035,.15+random()*.16,.045,random()*20,random()*180,random()*25-12);

  const [dx,dz]=SIDE_VECTOR[island.dock];
  const dockAt=(ax,lat)=>[dx*ax+dz*lat,dz*ax-dx*lat];
  for(let i=0;i<25;i++){
    const [x,z]=dockAt(10.12+i*.24,0);
    put('box',pick(['#84715d','#8d7861','#a18a70','#90795f']),x,1.92,z,dx?.228:3.94,.16,dx?3.94:.228);
    for(const lat of [-1.55,1.55]){
      const [px,pz]=dockAt(10.12+i*.24,lat);
      put('cylinder','#4b4c44',px,2.005,pz,.039,.018,.039);
    }
  }
  for(const lat of [-1.88,1.88]){
    for(const ax of [10.35,12.95,15.55]){
      const [x,z]=dockAt(ax,lat);
      put('cylinder','#685342',x,1.42,z,.19,2.85,.19);
      for(const y of [2.49,2.56,2.63])put('ring','#b19b73',x,y,z,.235,.045,.235);
    }
    for(let i=0;i<24;i++){
      const ax=10.35+i*5.2/24,m=ax+5.2/48;
      const y=a=>2.58-.26*Math.abs(Math.sin(Math.PI*(a-10.35)/2.6));
      const [x,z]=dockAt(m,lat),slope=Math.atan2(y(ax+5.2/24)-y(ax),5.2/24)*180/Math.PI;
      put('box','#9a8667',x,y(m),z,dx?.23:.035,.042,dx?.035:.23,dx?0:-dz*slope,0,dx*slope);
    }
  }
  const models=new Map();
  for(const piece of art.pieces){
    if(!models.has(piece[0]))models.set(piece[0],[]);
    models.get(piece[0]).push(piece);
  }
  for(const [name,x,y,z,yaw,percent] of art.placements){
    parent.position.set(x/100,y/100,z/100);parent.rotation.set(0,radians(yaw),0);parent.scale.setScalar(percent/100);parent.updateMatrix();
    for(const [,shape,color,px,py,pz,w,h,d,rx,ry,rz,finish] of models.get(name))
      put(shape,color,px/100,py/100,pz/100,w/100,h/100,d/100,rx,ry,rz,finish==='glow',parent.matrix);
  }
  for(const {instances,shape,glow} of batches.values()){
    const mesh=new T.InstancedMesh(geometry(shape,makePrism),glow?luminous:plain,instances.length);
    instances.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
    mesh.castShadow=!glow;mesh.receiveShadow=!glow;group.add(mesh);
  }
}
