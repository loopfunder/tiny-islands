import * as THREE from 'three';
import { SIDE_VECTOR } from './geometry.js';
import { walkHeight } from './walk-ground.js';

export function shoreWalk(canvas, scene, renderer, controls) {
  const camera = new THREE.PerspectiveCamera(63,1,.05,360);
  camera.rotation.order='YXZ';
  const held = new Set();
  const keys = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  let island, session, frame, stamp, yaw, pitch, drag;
  const sky = new THREE.Color(0xc2dfdc);
  const haze = new THREE.FogExp2(0xc2dfdc,.009);
  const originalSky=scene.background, originalFog=scene.fog;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1250,1250), new THREE.ShaderMaterial({
    uniforms:{time:{value:0}}, vertexShader:`
      varying vec3 world; void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`varying vec3 world;uniform float time;
      void main(){
        vec2 p=world.xz;float dist=distance(cameraPosition.xz,p);
        float wave=sin(p.y*3.+sin(p.x*.67+time*.4)*.9+time*.7)+sin(p.y*1.7+p.x*.65-time*.55);
        float ripple=smoothstep(1.62,1.94,wave)*(1.-smoothstep(12.,65.,dist));
        vec3 water=mix(vec3(.067,.28,.29),vec3(.22,.48,.45),ripple*.76);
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
    camera.aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);camera.updateProjectionMatrix();
    sea.material.uniforms.time.value=now*.001;
    renderer.render(scene,camera);frame=requestAnimationFrame(draw);
  }
  function stop(){
    if(!island)return;
    session.abort();cancelAnimationFrame(frame);held.clear();drag=null;island=null;
    sea.visible=false;scene.background=originalSky;scene.fog=originalFog;controls.enabled=true;canvas.style.touchAction='pan-y';
  }
  function start(next){
    stop();island=next;controls.enabled=false;canvas.style.touchAction='none';
    scene.background=sky;scene.fog=haze;sea.visible=true;sea.position.x=island.center.x;sea.position.z=island.center.z;
    const [dx,dz]=SIDE_VECTOR[island.dock];
    camera.position.set(island.center.x+dx*15,3.65,island.center.z+dz*15);
    const [bx,by,bz]=island.beacon.position;
    const facing=new THREE.Vector3(bx-15*dx, by+.6-camera.position.y, bz-15*dz).normalize();
    yaw=Math.atan2(-facing.x,-facing.z);pitch=Math.max(-.15,Math.min(.32,Math.asin(facing.y)));
    session=new AbortController();const on=(obj,type,fn)=>obj.addEventListener(type,fn,{signal:session.signal});
    on(window,'keydown',e=>{if(keys.includes(e.code)&&!e.metaKey&&!e.ctrlKey){e.preventDefault();held.add(e.code);}});
    on(window,'keydown',e=>{
      if(e.key!=='Tab')return;
      const buttons=[...document.querySelectorAll('#shore-controls button')];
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
