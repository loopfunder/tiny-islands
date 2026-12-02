import { buildFinishedIsland, coastalMaterial } from './finished-island.js';
import { cornerRadius, edgeSegments, fitToSize, footprint, insetTriangle, roundBox } from './shapes.js';
import * as THREE from 'three';
import { finishIsland, isSaltwind } from './saltwind.js';
import { shoreWalk } from './walk.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { dock, SIDE_VECTOR } from './geometry.js';

const grass = [0x73986b, 0x83a977, 0x6c947e, 0x95a882];
const slopes = [0x557865, 0x5c8163, 0x4a746d, 0x668269];
const sea = 0x254e54;

function terrainColors(island, h) {
  const n = (Number(island.id.slice(1)) - 1) % grass.length;
  if (h === 1) return [0xd2b687, 0xae9470];
  if (h === 2) return [0xb9b980, 0x907d60];
  return [grass[n], slopes[n]];
}

function extent(islands) {
  if (!islands.length) return { x: 0, z: 0, width: 56, depth: 56 };
  const xs = islands.map(i => i.center.x);
  const zs = islands.map(i => i.center.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: maxX-minX+44, depth: maxZ-minZ+44 };
}

function makePrism(w, h, d) {
  const x = w/2, y = h/2, z = d/2;
  const a = [-x,-y,z], b = [x,-y,z], c = [0,y,z];
  const l = [-x,-y,-z], m = [x,-y,-z], n = [0,y,-z];
  const triangles = [[a,b,c],[m,l,n],[l,m,b],[l,b,a],[b,m,n],[b,n,c],[l,a,c],[l,c,n]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(2), 3));
  geometry.computeVertexNormals();
  return geometry;
}

// A box of the exact given size with eased edges. Land keeps a square foot at
// the waterline so the shore meets the sea cleanly.
function roundedBox(size, kind, grounded) {
  const seg = kind === 'land' ? 4 : 3, n = edgeSegments(seg);
  const made = new THREE.BoxGeometry(...size, n, n, n);
  const position = made.attributes.position, normal = made.attributes.normal;
  roundBox(position.array, normal.array, size, cornerRadius(size, kind), seg);
  if (grounded) {
    // Square the foot: vertices in the lower rounded band return to the grid.
    const bottom = -size[1]/2, band = cornerRadius(size, kind);
    const source = new THREE.BoxGeometry(...size, n, n, n).attributes.position.array;
    for (let i = 0; i < position.count; i++) {
      const y = source[i*3+1];
      if (y <= bottom + band + 1e-6) {
        position.array[i*3+1] = Math.max(y, bottom);
        const nx = normal.array[i*3], nz = normal.array[i*3+2], len = Math.hypot(nx, nz);
        normal.array[i*3+1] = len ? 0 : -1;
        if (len) { normal.array[i*3] = nx/len; normal.array[i*3+2] = nz/len; }
      }
    }
  }
  return made;
}

// Same base, apex and depth as makePrism, with a small bevel on every edge.
function bevelledPrism(w, h, d) {
  const { points, bevel } = insetTriangle(w, h, Math.min(.14, Math.min(w, h, d)*.1));
  const depth = Math.max(.01, d - 2*bevel);
  const made = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))),
    { depth, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel, bevelSegments:2, curveSegments:1 });
  fitToSize(made.attributes.position.array, [w, h, d]);
  made.computeVertexNormals();
  return made;
}

// Soft rectangular occlusion pad: dark in the middle, fading out past the edge.
function occlusionTexture() {
  const size = 64, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = Math.abs((x + .5)/size*2 - 1), v = Math.abs((y + .5)/size*2 - 1);
    const outside = Math.hypot(Math.max(u - .42, 0), Math.max(v - .42, 0)) / .58;
    const a = Math.max(0, 1 - outside);
    image.data[(y*size + x)*4 + 3] = Math.round(255 * a*a*(3 - 2*a));
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Chart water: slow depth variation, a soft shelf around each island and broad light on the swell.
function chartWater(islands) {
  const centers = Array.from({length:33}, () => new THREE.Vector2(1e5, 1e5));
  islands.slice(0, 33).forEach((island, i) => centers[i].set(island.center.x, island.center.z));
  return new THREE.ShaderMaterial({
    uniforms: { centers:{value:centers}, deep:{value:new THREE.Color(0x1b4046)}, open:{value:new THREE.Color(sea)},
      shelf:{value:new THREE.Color(0x2f6463)}, glint:{value:new THREE.Color(0x6f9e98)} },
    vertexShader: 'varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `varying vec2 p;uniform vec2 centers[33];uniform vec3 deep,open,shelf,glint;
      float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){
        float near=0.;
        for(int i=0;i<33;i++)near=max(near,1.-smoothstep(10.,21.,distance(p,centers[i])));
        float swell=.6*n(p*.045)+.4*n(p*.17+3.);
        vec3 c=mix(deep,open,.6+.4*swell);
        c=mix(c,shelf,near*near*.85);
        float g=smoothstep(.62,.9,n(p*vec2(.07,.16)+swell*1.5));
        c=mix(c,glint,g*.07*(1.-near*.6));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

function focusSize(island, overview) {
  return island ? { x:island.center.x, z:island.center.z, width:45, depth:45, span:45 } : overview;
}

function installPicker(canvas, picked) {
  let down;
  canvas.addEventListener('pointerdown', event => {
    down = event.button === 0 && event.isPrimary
      ? {id:event.pointerId, x:event.clientX, y:event.clientY} : null;
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointerup', event => {
    const start = down;
    down = null;
    if (start?.id !== event.pointerId || Math.hypot(start.x-event.clientX, start.y-event.clientY) > 4) return;
    const rect = canvas.getBoundingClientRect();
    const id = picked(event.clientX-rect.left, event.clientY-rect.top);
    if (id) location.hash = id;
  });
}

export function map3D(canvas, stage, islands, routes) {
  const settings = { antialias: true, alpha: false };
  const context = canvas.getContext('webgl2', settings);
  if (!context) throw new Error('WebGL 2 is unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...settings });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  // The chart is static between visits, so its shadows are drawn once and redrawn only when art arrives.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let shadowsStale = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sea);
  const sky = new THREE.HemisphereLight(0xfff9df, 0x46706f, 1.75);
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffecc8, 2.6);
  scene.add(sun, sun.target);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1400);
  const controls = new OrbitControls(camera, canvas);
  // OrbitControls sets touch-action to none. Keep single-finger vertical
  // page scrolling available across the phone-sized canvas.
  canvas.style.touchAction = 'pan-y';
  controls.enableDamping = false;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI * .46;
  controls.minZoom = .6;
  controls.maxZoom = 4;
  controls.zoomSpeed = .68;
  controls.enablePan = true;

  const overview = extent(islands);
  {
    const reach = Math.hypot(overview.width, overview.depth)/2 + 12;
    const toSun = new THREE.Vector3(-40, 65, -26).normalize();
    sun.target.position.set(overview.x, 0, overview.z);
    sun.position.copy(toSun.multiplyScalar(reach + 60)).add(sun.target.position);
    sun.castShadow = true;
    const map = innerWidth < 700 ? 1024 : 2048;
    sun.shadow.mapSize.set(map, map);
    Object.assign(sun.shadow.camera, {left:-reach, right:reach, top:reach, bottom:-reach, near:1, far:2*reach + 120});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.radius = 3; sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
  }
  let frame = overview;
  const walk = shoreWalk(canvas,scene,renderer,controls);
  let disposed = false;
  const draw = () => {
    if (disposed || walk.active) return;
    if (shadowsStale) { renderer.shadowMap.needsUpdate = true; shadowsStale = false; }
    renderer.render(scene, camera);
  };
  const artArrived = () => { shadowsStale = true; draw(); };
  const geometries = new Map();
  const materials = new Map();
  const markers = [];
  const activeLine = new THREE.MeshBasicMaterial({color:0x9ce5cf});
  const pending = new THREE.MeshBasicMaterial({color:0x629b96});
  const paintedBorders = new THREE.LineBasicMaterial({color:0x588788, transparent:true, opacity:.4});
  const hitTargets = [];
  const circle = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI/2);
  const ring = new THREE.RingGeometry(.97, 1, 80).rotateX(-Math.PI/2);
  const surround = new THREE.MeshBasicMaterial({ color:0x96c2ad, transparent:true, opacity:.35, depthWrite:false });
  const highlight = new THREE.MeshBasicMaterial({ color:0xe6bf85, transparent:true, opacity:.85, depthWrite:false });

  function flatCircle(x, y, z, radius, material, geometry = circle) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x,y,z);
    mesh.scale.set(radius,1,radius);
    scene.add(mesh);
    return mesh;
  }

  // Colour comes straight from the piece; the finish adds grain and a roughness suited to the shape.
  function material(color, emissive, kind = 'wall') {
    const key = `${color}:${emissive ?? ''}:${kind}`;
    if (!materials.has(key)) materials.set(key, emissive
      ? new THREE.MeshStandardMaterial({ color, roughness:.45, emissive, emissiveIntensity:.9 })
      : coastalMaterial({ color, roughness: kind === 'land' ? .96 : kind === 'roof' ? .7 : .84 }, kind === 'land'));
    return materials.get(key);
  }

  function geometry(shape, size, kind, grounded) {
    const key = `${shape}:${size.join(',')}:${kind}:${grounded ? 1 : 0}`;
    if (!geometries.has(key)) {
      let made;
      if (shape === 'box') made = roundedBox(size, kind, grounded);
      if (shape === 'prism') made = bevelledPrism(...size);
      if (shape === 'cylinder') made = new THREE.CylinderGeometry(...size, 32);
      if (shape === 'cone') made = new THREE.ConeGeometry(...size, 32);
      if (shape === 'sphere') made = new THREE.SphereGeometry(size[0], 24, 16);
      geometries.set(key, made);
    }
    return geometries.get(key);
  }

  function addShape(group, part, surface, kind = 'part', grounded = false) {
    const { shape, size, position:[x,y,z], rotation_y:angle = 0 } = part;
    const h = shape === 'sphere' ? 2*size[0] : shape === 'cylinder' ? size[2] : size[1];
    const mesh = new THREE.Mesh(geometry(shape,size,kind,grounded),surface);
    mesh.position.set(x,y+h/2,z);
    mesh.rotation.y = angle * Math.PI / 180;
    // Glowing beacons are light sources: they never throw a shadow.
    mesh.castShadow = !(!Array.isArray(surface) && surface.emissive?.getHex() > 0);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const pads = [];
  const groundAt = (island, x, z) => island.land.reduce((top, {position:[u,v], size:[w,h,d]}) =>
    Math.abs(x-u) <= w/2 && Math.abs(z-v) <= d/2 ? Math.max(top, h) : top, 0);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1800,1800), chartWater(islands));
  floor.rotation.x = -Math.PI/2;
  floor.position.set(overview.x,-.12,overview.z);
  scene.add(floor);
  const grid = new THREE.GridHelper(650,65,0x41676a,0x355d61);
  grid.position.set(overview.x,-.08,overview.z);
  scene.add(grid);

  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = textureCanvas.height = 64;
  const glow = textureCanvas.getContext('2d');
  const gradient = glow.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'rgba(255,243,203,0.9)');
  gradient.addColorStop(.2,'rgba(255,189,101,0.55)');
  gradient.addColorStop(.54,'rgba(255,167,84,0.16)');
  gradient.addColorStop(1,'rgba(255,159,80,0)');
  glow.fillStyle = gradient;
  glow.fillRect(0,0,64,64);
  const halo = new THREE.SpriteMaterial({ map:new THREE.CanvasTexture(textureCanvas), depthWrite:false, transparent:true });

  for (const island of islands) {
    const {x,z} = island.center;
    const group = new THREE.Group();
    group.position.set(x,0,z);
    group.userData.id = island.id;
    scene.add(group);
    markers.push({id:island.id, mesh:flatCircle(x,.035,z,21,surround,ring)});
    for (const {size,position:[u,v]} of island.land) {
      const [top,side] = terrainColors(island,size[1]);
      const m = material(side,undefined,'land');
      const cube = addShape(group,{shape:'box',size,position:[u,0,v]},[m,m,material(top,undefined,'land'),m,m,m],'land',true);
      hitTargets.push(cube);
    }
    for (const part of island.primitives) {
      const [px,py,pz] = part.position;
      const grounded = !part.emissive && Math.abs(groundAt(island,px,pz) - py) < .05;
      const kind = part.shape === 'prism' || part.shape === 'cone' ? 'roof' : 'wall';
      hitTargets.push(addShape(group,part,material(part.color,part.emissive,kind),'part',grounded));
      if (grounded && !island.art && !isSaltwind(island)) {
        const [w,d] = footprint(part);
        pads.push({x:x+px, y:py, z:z+pz, w:w+2.2, d:d+2.2, angle:(part.rotation_y ?? 0)*Math.PI/180});
      }
    }

    const deck = dock(island.dock);
    hitTargets.push(addShape(group,{shape:'box',...deck},material(0xac805a),'part',true));
    const [dx,dz] = SIDE_VECTOR[island.dock];
    for (const axial of [11,14,15.5]) {
      for (const lateral of [-1.5,1.5]) {
        addShape(group,{shape:'box',size:[.5,1,.5],position:[dx*axial+dz*lateral,0,dz*axial+dx*lateral]},material(0x6f5545),'part',true);
      }
    }
    const boards = [];
    for (let axial = 10.5; axial < 16; axial += .5) {
      boards.push(dx*axial-dz*1.92,2.01,dz*axial-dx*1.92,dx*axial+dz*1.92,2.01,dz*axial+dx*1.92);
    }
    const deckLines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(boards,3)),
      new THREE.LineBasicMaterial({color:0x806449, opacity:.7, transparent:true}));
    group.add(deckLines);

    const [bx,by,bz] = island.beacon.position;
    const sprite = new THREE.Sprite(halo);
    sprite.position.set(bx,by+1,bz);
    sprite.scale.set(7.2,7.2,1);
    group.add(sprite);
    if(island.art)buildFinishedIsland(group,island,makePrism);
    else if(isSaltwind(island))finishIsland(group,artArrived,canvas);
  }

  // One instanced batch of contact shadows under every grounded part.
  if (pads.length) {
    const padMaterial = new THREE.MeshBasicMaterial({ color:0x0d1d17, map:occlusionTexture(), transparent:true, opacity:.5,
      depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2 });
    const padMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2), padMaterial, pads.length);
    const place = new THREE.Object3D();
    pads.forEach(({x,y,z,w,d,angle},i) => {
      place.position.set(x,y+.02,z); place.rotation.set(0,angle,0); place.scale.set(w,1,d); place.updateMatrix();
      padMesh.setMatrixAt(i,place.matrix);
    });
    padMesh.renderOrder = 1;
    scene.add(padMesh);
  }

  for (const route of routes) {
    const [x,,z] = route.from;
    const [u,,v] = route.to;
    const dx = u-x, dz = v-z;
    const distance = Math.hypot(dx,dz);
    const segments = [];
    for (let step = 0; step <= distance; step += 1.35) {
      const t = step/distance;
      flatCircle(x+dx*t, .19, z+dz*t, route.connected ? .21 : .14, route.connected ? activeLine : pending);
      if (route.connected) {
        const offsetX = dz/distance * .65, offsetZ = -dx/distance * .65;
        const next = Math.min(1,(step+.7)/distance);
        for (const sign of [-1,1]) segments.push(x+dx*t+sign*offsetX,.09,z+dz*t+sign*offsetZ,x+dx*next+sign*offsetX,.09,z+dz*next+sign*offsetZ);
      }
    }
    if (segments.length) {
      scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(segments,3)), paintedBorders));
      for (const [a,b] of [[x,z],[u,v]]) flatCircle(a,.09,b,1.25,activeLine,ring);
    }
  }

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    const aspect = w/h;
    const horizontal = frame.width * .884 + frame.depth * .468;
    const vertical = (frame.width * .468 + frame.depth * .884) * .5 + 9;
    const half = frame === overview ? .52 * Math.max(horizontal/aspect, vertical) : frame.span / (2 * Math.min(1,aspect));
    camera.left = -half*aspect;
    camera.right = half*aspect;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    draw();
  }

  function focus(island) {
    frame = focusSize(island,overview);
    const y = island ? Math.max(4,island.height*.38) : 2.2;
    camera.position.set(frame.x+90,y+110,frame.z+170);
    controls.target.set(frame.x,y,frame.z);
    camera.zoom = 1;
    for (const marker of markers) marker.mesh.material = marker.id === island?.id ? highlight : surround;
    controls.update();
    resize();
  }

  function rotate(direction) {
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0,1,0),direction*Math.PI/9);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }

  function zoom(direction) {
    camera.zoom = THREE.MathUtils.clamp(camera.zoom*1.25**direction,controls.minZoom,controls.maxZoom);
    camera.updateProjectionMatrix();
    draw();
  }

  focus();
  controls.addEventListener('change', draw);
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  const ray = new THREE.Raycaster();
  installPicker(canvas, (x,z) => {
    if (walk.active) return null;
    ray.setFromCamera(new THREE.Vector2(x/canvas.clientWidth*2-1,1-z/canvas.clientHeight*2),camera);
    return ray.intersectObjects(hitTargets)[0]?.object.parent?.userData.id;
  });
  return { focus, rotate, zoom, walk, dispose() {
    disposed = true;
    walk.stop(); observer.disconnect(); controls.dispose();
    const resources = new Set();
    scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      for (const material of [].concat(object.material ?? [])) {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
    for (const resource of resources) resource.dispose();
    renderer.dispose(); renderer.forceContextLoss();
  } };
}

export function map2D(canvas, stage, islands, routes) {
  const ctx = canvas.getContext('2d');
  const overview = extent(islands);
  let view = overview;
  let selected;
  let zoom = 1;
  let angle = 0;
  let scale = 1;

  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!ctx || !w || !h) return;
    const pixelRatio = Math.min(devicePixelRatio,2);
    canvas.width = Math.floor(w*pixelRatio);
    canvas.height = Math.floor(h*pixelRatio);
    ctx.scale(pixelRatio,pixelRatio);
    ctx.fillStyle = '#254e54';
    ctx.fillRect(0,0,w,h);
    ctx.translate(w/2,h/2);
    const horizontal = Math.abs(Math.cos(angle))*view.width + Math.abs(Math.sin(angle))*view.depth;
    const vertical = Math.abs(Math.sin(angle))*view.width + Math.abs(Math.cos(angle))*view.depth;
    scale = zoom * (view === overview ? .96 * Math.min(w/horizontal,h/vertical) : Math.min(w,h)/view.span);
    ctx.scale(scale,scale);
    ctx.rotate(angle);
    ctx.translate(-view.x,-view.z);
    for (const route of routes) {
      ctx.beginPath();
      ctx.setLineDash([.9,.55]);
      ctx.strokeStyle = route.connected ? '#a7e1ce' : '#669a95';
      ctx.lineWidth = .25;
      ctx.moveTo(route.from[0],route.from[2]);
      ctx.lineTo(route.to[0],route.to[2]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const island of islands) {
      const {x,z} = island.center;
      ctx.beginPath();
      ctx.arc(x,z,19,0,Math.PI*2);
      ctx.fillStyle = '#275252';
      ctx.fill();
      ctx.lineWidth = .28;
      ctx.strokeStyle = selected === island.id ? '#efc486' : '#609181';
      ctx.stroke();
      for (const {size:[w,h,d],position:[u,v]} of island.land) {
        ctx.fillStyle = `#${terrainColors(island,h)[0].toString(16)}`;
        ctx.fillRect(x+u-w/2,z+v-d/2,w,d);
      }
      const {size:[w,,d],position:[u,,v]} = dock(island.dock);
      ctx.fillStyle = '#b78a60';
      ctx.fillRect(x+u-w/2,z+v-d/2,w,d);
      const [bx,,bz] = island.beacon.position;
      ctx.beginPath();
      ctx.arc(x+bx,z+bz,1.4,0,Math.PI*2);
      ctx.fillStyle = '#ffca83';
      ctx.fill();
    }
  }
  installPicker(canvas, (x,z) => {
    const u = (x-stage.clientWidth/2)/scale;
    const v = (z-stage.clientHeight/2)/scale;
    const px = u*Math.cos(angle)+v*Math.sin(angle)+view.x;
    const pz = v*Math.cos(angle)-u*Math.sin(angle)+view.z;
    return islands.find(i => Math.hypot(i.center.x-px,i.center.z-pz) < 19)?.id;
  });
  const observer = new ResizeObserver(draw);
  observer.observe(stage);
  return {
    dispose() { observer.disconnect(); },
    focus(island) { view = focusSize(island,overview); selected = island?.id; zoom = 1; angle = 0; draw(); },
    rotate(direction) { angle += direction*Math.PI/9; draw(); },
    zoom(direction) { zoom = Math.max(.6,Math.min(4,zoom*1.25**direction)); draw(); },
  };
}
