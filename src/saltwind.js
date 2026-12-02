import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Signed-off art belongs to the accepted layout. A replacement plot keeps its own geometry.
export function isSaltwind(i){
  if(i?.id!=='i004'||i.dock!=='south')return false;
  const layout=JSON.stringify([i.land.map(p=>[p.position,p.size]),i.primitives.map(p=>[p.shape,p.position,p.size,p.color,p.emissive??null])]);
  let hash=2166136261;
  for(let n=0;n<layout.length;n++)hash=Math.imul(hash^layout.charCodeAt(n),16777619);
  return (hash>>>0)===1153806627;
}
// Anchor the finish to model-space coordinates so grain and salt marks stay put as the visitor walks.
function surfaceFinish(m){
  const name=m.name;
  const wood=['plank','wood','post','grain','hull','putty','cream','white','blue','sagewood','trim'];
  const rock=['wet','rocksun','basalt','shale','slate','gray','lichen','soil'];
  const ground=['grass','turf','sand','moss','path','sandlight'];
  let recipe;
  if(wood.includes(name))recipe=`float g=swfb(vec3(p.x*.95,p.y*11.,p.z*13.));float line=smoothstep(.48,.64,g);float wash=swfb(p*1.5);
        diffuseColor.rgb*=.78+.29*line+.15*wash;diffuseColor.rgb+=vec3(.035,.027,.017)*smoothstep(.54,.70,wash);`;
  else if(rock.includes(name))recipe=`float speck=swfb(p*12.);float layer=swfb(vec3(p.x*1.6,p.y*5.5,p.z*1.5));float moss=smoothstep(.56,.72,swfb(p*3.));
        diffuseColor.rgb*=.65+.52*layer+.21*speck;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.24,.14),moss*.40);`;
  else if(ground.includes(name))recipe=`float patches=swfb(p*.9);float grit=swfb(p*18.);diffuseColor.rgb*=.65+.52*patches+.21*grit;`;
  else if(['tile','rose','rust','darktile'].includes(name))recipe=`float mottled=swfb(p*6.1);diffuseColor.rgb*=.75+.40*mottled;diffuseColor.rgb+=vec3(.026,.015,.008)*smoothstep(.53,.67,mottled);`;
  else if(name==='glass')recipe=`float top=clamp((p.y-2.5)*1.1,0.,1.);diffuseColor.rgb=mix(vec3(.048,.079,.082),vec3(.34,.48,.48),top*.75+.13*sin(p.x*9.+p.z*8.));`;
  else return;
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 swp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n swp=position;');
    shader.fragmentShader=`varying vec3 swp;
     float swh(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
     float swn(vec3 p){vec3 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);return mix(mix(mix(swh(a),swh(a+vec3(1,0,0)),b.x),mix(swh(a+vec3(0,1,0)),swh(a+vec3(1,1,0)),b.x),b.y),mix(mix(swh(a+vec3(0,0,1)),swh(a+vec3(1,0,1)),b.x),mix(swh(a+vec3(0,1,1)),swh(a+1.),b.x),b.y),b.z);}
     float swfb(vec3 p){return .58*swn(p)+.29*swn(p*2.02)+.13*swn(p*4.11);}
    `+shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{vec3 p=swp;'+recipe+'}');
  };
  m.customProgramCacheKey=()=>recipe;
}
export function finishIsland(group,draw,canvas){
  const original=group.children.slice();
  new GLTFLoader().load(new URL('./art/saltwind.glb',import.meta.url).href,gltf=>{
    for(const obj of original)obj.visible=false;
    gltf.scene.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=true;o.receiveShadow=true;
      // Shore plates, shingle courses and grass blades are single-sided sheets.
      o.material.side=T.DoubleSide;surfaceFinish(o.material);
    });
    group.add(gltf.scene);canvas.dataset.saltwindArt='ready';draw();
  },undefined,()=>{canvas.dataset.saltwindArt='fallback';});
}
const noise=`
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n2(vec2 p){vec2 v=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(v),hash(v+vec2(1.,0.)),f.x),mix(hash(v+vec2(0.,1.)),hash(v+vec2(1.)),f.x),f.y);}
  float fb(vec2 p){return .57*n2(p)+.27*n2(p*2.04+7.)+.12*n2(p*4.1-3.)+.04*n2(p*8.2);}
`;
export function harborWeather(scene,renderer){
  const sky=new T.Mesh(new T.SphereGeometry(218,36,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{time:{value:0}},
    vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 d;uniform float time;${noise}
    void main(){vec3 v=normalize(d);float y=max(0.,v.y);
      vec3 c=mix(vec3(.89,.77,.60),vec3(.20,.46,.62),smoothstep(-.035,.64,y));
      vec2 p=v.xz/(y+.14)*1.15+vec2(time*.002,0.);float a=fb(p*1.38+4.);
      float cloud=smoothstep(.49,.65,a)*smoothstep(.008,.16,y);
      c=mix(c,mix(vec3(.63,.64,.61),vec3(1.,.91,.75),smoothstep(.46,.74,a)),cloud*.91);
      float az=atan(v.x,v.z);float ridge=.007+.015*sin(az*8.)+.006*sin(az*24.)+.012*n2(vec2(az*30.,.2))+.006*n2(vec2(az*65.,1.));
      c=mix(vec3(.45,.57,.58),c,smoothstep(ridge-.002,ridge+.002,v.y));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  }));sky.renderOrder=-5;sky.visible=false;scene.add(sky);
  const light=new T.DirectionalLight(0xffdfae,2.55);
  light.shadow.mapSize.set(2048,2048);Object.assign(light.shadow.camera,{left:-23,right:23,top:23,bottom:-23,near:1,far:95});light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias=.027;light.shadow.bias=-.00018;light.castShadow=true;light.visible=false;
  scene.add(light,light.target);let prior=[];
  // A tern flock moves across open water beyond the keeper's roof.
  const flock=new T.Group(),wingMat=new T.MeshBasicMaterial({color:0x596765,side:T.DoubleSide});
  for(let j=0;j<6;j++){
    const bird=new T.Group();
    for(const s of [-1,1]){
      const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute([0,0,0,s*.34,.10,-.05,s*.59,.02,.13,s*.34,.10,-.05,0,0,0,s*.19,.015,.13],3));
      const wing=new T.Mesh(geom,wingMat);bird.add(wing);
    }
    flock.add(bird);
  }
  flock.visible=false;scene.add(flock);let active=false,start=0,chartShadows=null;
  return {
    enter(i){
      // Every island gets the harbour sky, sun and shadows; only signed-off art adds the guided stops.
      active=true;chartShadows=renderer.shadowMap.enabled;start=performance.now();sky.visible=light.visible=flock.visible=true;
      sky.position.set(i.center.x,0,i.center.z);
      light.position.set(i.center.x-17,25,i.center.z+18);light.target.position.set(i.center.x,1,i.center.z);
      flock.position.set(i.center.x,0,i.center.z);
      prior=scene.children.filter(o=>o.isLight&&o!==light).map(o=>[o,o.intensity,o.castShadow]);
      // The chart's own sun dims to a fill on shore and stops casting, so only one shadow map is sampled.
      for(const [o] of prior){o.intensity=o.isHemisphereLight?1.55:.20;o.castShadow=false;}
      renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
    },
    tick(now){
      if(!active)return;
      if(!light.shadow.map)renderer.shadowMap.needsUpdate=true;
      if(!light.userData.ready && document.querySelector('#world').dataset.saltwindArt==='ready'){renderer.shadowMap.needsUpdate=true;light.userData.ready=true;}
      const t=(now-start)*.001;sky.material.uniforms.time.value=t;
      flock.children.forEach((b,j)=>{const a=t*.075+j*.16;b.position.set(12*Math.sin(a)-12+j*1.4,8.6+1.2*Math.sin(a*2+j),-19-6*Math.cos(a)-j*.6);b.rotation.y=1.3-a;b.children.forEach((w,k)=>w.rotation.z=(k?1:-1)*(.12+.31*Math.sin(t*2.2+j)));});
    },
    leave(){if(!active)return;active=false;light.userData.ready=false;sky.visible=light.visible=flock.visible=false;renderer.shadowMap.enabled=Boolean(chartShadows);renderer.shadowMap.needsUpdate=true;for(const [o,v,cast] of prior){o.intensity=v;o.castShadow=cast;}prior=[];}
  };
}
