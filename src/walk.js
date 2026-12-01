import * as THREE from 'three';
import { harborWeather, isSaltwind } from './saltwind.js';
import { SIDE_VECTOR } from './geometry.js';
import { walkHeight } from './walk-ground.js';

export function shoreWalk(canvas, scene, renderer, controls) {
  const camera = new THREE.PerspectiveCamera(63,1,.05,360);
  camera.rotation.order='YXZ';
  const held = new Set();
  const keys = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  let island, session, frame, stamp, yaw, pitch, drag;
  const weather=harborWeather(scene,renderer);
  const sky = new THREE.Color(0xc2dfdc);
  const haze = new THREE.FogExp2(0xc2dfdc,.009);
  const originalSky=scene.background, originalFog=scene.fog;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1250,1250), new THREE.ShaderMaterial({
    uniforms:{time:{value:0},origin:{value:new THREE.Vector2()},harbor:{value:0},shelves:{value:Array.from({length:32},()=>new THREE.Vector4())},shelfCount:{value:0}}, vertexShader:`
      varying vec3 world; void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`varying vec3 world;uniform float time;uniform vec2 origin;uniform float harbor;uniform vec4 shelves[32];uniform int shelfCount;
      float shore(vec2 p, vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
      void main(){
        vec2 p=world.xz;float dist=distance(cameraPosition.xz,p);
        float wave=sin(p.y*3.+sin(p.x*.67+time*.4)*.9+time*.7)+sin(p.y*1.7+p.x*.65-time*.55);
        float ripple=smoothstep(1.62,1.94,wave)*(1.-smoothstep(12.,65.,dist));
        vec3 water=mix(vec3(.067,.28,.29),vec3(.22,.48,.45),ripple*.76);
        if(harbor>.5){
          vec2 q=p-origin;
          float edge=1000.;for(int i=0;i<32;i++){if(i>=shelfCount)break;vec4 box=shelves[i];edge=min(edge,shore(q-box.xy,box.zw));}
          float bob=.12*sin(q.x*2.+time)+.08*sin(q.y*2.7-time*.8);
          float lace=1.-smoothstep(.035,.14,abs(edge-1.25+bob));
          lace+=.38*(1.-smoothstep(.035,.13,abs(edge-1.79+bob*1.8)))*(.6+.4*sin(q.x+q.y-time));
          water=mix(vec3(.025,.16,.19),vec3(.11,.39,.34),exp(-max(edge,0.)*.15)) + vec3(.17,.24,.21)*ripple;
          water=mix(water,vec3(.73,.84,.72),clamp(lace*.84,0.,1.));
        }
        gl_FragColor=vec4(mix(water,vec3(.54,.74,.72),1.-exp(-dist*.013)),1.);
        #include <colorspace_fragment>
      }`,
  }));
  sea.rotation.x=-Math.PI/2;sea.position.y=.22;sea.visible=false;scene.add(sea);
  function draw(now) {
    if(!island)return;
    const dt=Math.min(.065,(now-stamp)/1000);stamp=now;
    const forward=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'));
    const right=Number(held.has('KeyD'))-Number(held.has('KeyA'));
    yaw+=1.75*dt*(Number(held.has('ArrowLeft'))-Number(held.has('ArrowRight')));
    const speed=dt*3.7/Math.max(1,Math.hypot(forward,right));
    let x=camera.position.x-island.center.x, z=camera.position.z-island.center.z;
    const nx=x+(-Math.sin(yaw)*forward+Math.cos(yaw)*right)*speed;
    const nz=z+(-Math.cos(yaw)*forward-Math.sin(yaw)*right)*speed;
    if (walkHeight(island,nx,z)!==null) x=nx;
    if (walkHeight(island,x,nz)!==null) z=nz;
    const target=(walkHeight(island,x,z)??2)+1.65;
    camera.position.set(x+island.center.x,camera.position.y+(target-camera.position.y)*(1-Math.exp(-10*dt)),z+island.center.z);
    camera.rotation.set(pitch,yaw,0,'YXZ');
    const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    if(camera.aspect!==aspect){
      camera.aspect=aspect;
      camera.fov=THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(30))/aspect)),63,94);
      camera.updateProjectionMatrix();
    }
    sea.material.uniforms.time.value=now*.001;
    weather.tick(now);renderer.render(scene,camera);frame=requestAnimationFrame(draw);
  }
  function stop(){
    if(!island)return;
    session.abort();cancelAnimationFrame(frame);held.clear();drag=null;island=null;
    weather.leave();sea.visible=false;scene.background=originalSky;scene.fog=originalFog;controls.enabled=true;canvas.style.touchAction='pan-y';
  }
  function start(next){
    stop();island=next;controls.enabled=false;canvas.style.touchAction='none';
    const scenic=!!island.art||isSaltwind(island);
    sea.material.uniforms.harbor.value=scenic?1:0;
    sea.material.uniforms.shelfCount.value=island.land.length;
    island.land.forEach(({position:[x,z],size:[w,,d]},i)=>sea.material.uniforms.shelves.value[i].set(x,z,w/2,d/2));
    sea.material.uniforms.origin.value.set(island.center.x,island.center.z);
    weather.enter(island);scene.background=sky;scene.fog=haze;sea.visible=true;sea.position.x=island.center.x;sea.position.z=island.center.z;
    const [dx,dz]=SIDE_VECTOR[island.dock];
    camera.position.set(island.center.x+dx*15,3.65,island.center.z+dz*15);
    const [bx,by,bz]=island.beacon.position;
    const facing=new THREE.Vector3(bx-15*dx, by+.6-camera.position.y, bz-15*dz).normalize();
    yaw=Math.atan2(-facing.x,-facing.z);pitch=Math.max(-.15,Math.min(.32,Math.asin(facing.y)));
    const locations={
      landing:[0,15,-1.8,4.1,.1],
      cottage:[-.75,2.7,3.3,3.55,.85],
      headland:[-8,-3.3,-8,6.15,1],
    };
    const buttons=[...document.querySelectorAll('[data-stop]')];
    buttons.forEach((button,i)=>{
      const key=button.dataset.stop,view=island.art?.views[i];
      button.textContent=view?.[0]??(key[0].toUpperCase()+key.slice(1));
      if(view)locations[key]=view.slice(1).map(v=>v/100);
    });
    const source=document.querySelector('#shore-stops a');
    source.href=island.art?'./islands/'+island.id+'.json':'./src/art/saltwind.blend';
    source.textContent=island.art?'Island file ↓':'Blender ↓';
    canvas.dataset.finishedPlot=island.art?island.id:'';
    function moveTo(name){
      const [x,z,tx,ty,tz]=locations[name], h=walkHeight(island,x,z);
      if(h===null)return;
      camera.position.set(island.center.x+x,h+1.65,island.center.z+z);
      const v=new THREE.Vector3(tx-x,ty-camera.position.y,tz-z).normalize();
      yaw=Math.atan2(-v.x,-v.z);pitch=Math.asin(v.y);
    }
    document.querySelector('#shore-stops').hidden=!scenic;
    if(scenic)moveTo('landing');
    session=new AbortController();const on=(obj,type,fn)=>obj.addEventListener(type,fn,{signal:session.signal});
    if(scenic)for(const b of document.querySelectorAll('[data-stop]'))on(b,'click',()=>moveTo(b.dataset.stop));
    on(window,'keydown',e=>{if(keys.includes(e.code)&&!e.metaKey&&!e.ctrlKey){e.preventDefault();held.add(e.code);}});
    on(window,'keydown',e=>{
      if(e.key!=='Tab')return;
      const buttons=[...document.querySelectorAll('#shore-controls button,#shore-controls a')].filter(b=>b.getClientRects().length);
      if(e.shiftKey && document.activeElement===buttons[0]){e.preventDefault();buttons.at(-1).focus();}
      if(!e.shiftKey && document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0].focus();}
    });
    on(window,'keyup',e=>held.delete(e.code));on(window,'blur',()=>held.clear());
    on(canvas,'pointerdown',e=>{canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};});
    on(canvas,'pointermove',e=>{if(drag?.id!==e.pointerId)return;yaw-=(e.clientX-drag.x)*.0045;pitch=THREE.MathUtils.clamp(pitch-(e.clientY-drag.y)*.004,-1.2,1.2);drag.x=e.clientX;drag.y=e.clientY;});
    on(canvas,'lostpointercapture',()=>drag=null);
    for (const b of document.querySelectorAll('[data-walk-key]')) {
      on(b,'pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.add(b.dataset.walkKey);});
      on(b,'lostpointercapture',()=>held.delete(b.dataset.walkKey));
    }
    stamp=performance.now();frame=requestAnimationFrame(draw);
  }
  return {start,stop,get active(){return Boolean(island);}};
}
