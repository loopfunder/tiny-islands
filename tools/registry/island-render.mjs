// Offline miniature of the scenery visible from the ferry approach.
import { deflateSync, crc32 } from 'node:zlib';
import { dock, SIDE_VECTOR } from '../../src/geometry.js';

const WIDTH = 240;
const HEIGHT = 136;

function pngChunk(name, bytes) {
  const data = Buffer.concat([Buffer.from(name), bytes]);
  const n = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  n.writeUInt32BE(bytes.length);
  checksum.writeUInt32BE(crc32(data));
  return Buffer.concat([n, data, checksum]);
}

function png(pixels, width=WIDTH, height=HEIGHT) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const lines = Buffer.alloc(height * (width*4+1));
  for (let y=0; y<height; y++) pixels.copy(lines, y*(width*4+1)+1, y*width*4, (y+1)*width*4);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'), pngChunk('IHDR',header),
    pngChunk('IDAT',deflateSync(lines,{level:9})),pngChunk('IEND',Buffer.alloc(0))]).toString('base64');
}

function solidFaces({shape,size,position,rotation_y=0,color,emissive,wallColor=color}) {
  const [w,h,d] = size;
  const faces = [];
  const angle = rotation_y*Math.PI/180;
  function face(vertices, paint=color) {
    faces.push({paint,emissive, vertices:vertices.map(([x,y,z]) => [
      position[0]+Math.cos(angle)*x+Math.sin(angle)*z,
      position[1]+y, position[2]-Math.sin(angle)*x+Math.cos(angle)*z,
    ])});
  }
  if (shape === 'box' || shape === 'prism') {
    const corners = [[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,0,d/2],[-w/2,0,d/2]];
    if (shape === 'box') {
      const top = corners.map(([x,,z]) => [x,h,z]);
      face(top);
      for (let i=0;i<4;i++) {
        const j = (i+1)%4;
        face([corners[i],corners[j],top[j],top[i]],wallColor);
      }
    } else {
      const [a,b,c,e] = corners;
      const p=[0,h,-d/2], q=[0,h,d/2];
      face([a,b,p]); face([c,e,q]); face([a,p,q,e]); face([b,c,q,p]);
    }
  } else {
    const steps = 12;
    const ring = (r,y) => Array.from({length:steps},(_,i) =>
      [r*Math.cos(i*2*Math.PI/steps),y,r*Math.sin(i*2*Math.PI/steps)]);
    const rings = shape === 'sphere' ? Array.from({length:9},(_,i) =>
      ring(w*Math.sin(i*Math.PI/8),w*(1-Math.cos(i*Math.PI/8)))) :
      shape === 'cone' ? [ring(w,0),ring(0,h)] : [ring(h,0),ring(w,d)];
    for (let i=1;i<rings.length;i++) for(let j=0;j<steps;j++) {
      const k=(j+1)%steps;
      face([rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]]);
    }
    if (shape === 'cylinder') face(rings[1]);
  }
  return faces;
}

const cross = (a,b,p) => (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function triangle(a,b,c,color,depth,pixels) {
  const area=cross(a,b,c);
  if (Math.abs(area)<0.00001) return;
  const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));
  const x1=Math.min(WIDTH-1,Math.ceil(Math.max(a[0],b[0],c[0])));
  const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));
  const y1=Math.min(HEIGHT-1,Math.ceil(Math.max(a[1],b[1],c[1])));
  for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
    const p=[x+.5,y+.5], u=cross(b,c,p)/area, v=cross(c,a,p)/area, w=1-u-v;
    if (Math.min(u,v,w)<-1e-8) continue;
    const z=u*a[2]+v*b[2]+w*c[2], i=y*WIDTH+x;
    if (depth[i]>z+1e-8) continue;
    depth[i]=z;
    pixels.set(color,4*i);
  }
}

function paintFace(vertices,paint,glow,emissive) {
  const [a,b,c]=vertices;
  const u=b.map((n,k)=>n-a[k]), v=c.map((n,k)=>n-a[k]);
  const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const length=Math.hypot(...normal) || 1;
  const brightness=glow ? 1 : .65+.35*Math.abs((-normal[0]*.48+normal[1]*.85+normal[2]*.21)/length);
  const rgb=paint.match(/[a-f0-9]{2}/gi).map(n=>parseInt(n,16));
  // The primitive lamp has lit base paint plus tinted emission. Finished glow
  // is an unlit painted surface. Apply both before the study's chart palette.
  if (emissive) {
    const emission=emissive.match(/[a-f0-9]{2}/gi).map(n=>parseInt(n,16));
    for (let k=0;k<3;k++) rgb[k]=.45*rgb[k]+.55*emission[k]/brightness;
  }
  return [...rgb.map(n=>Math.round(n*brightness)),255];
}

// Small meshes use the same centred dimensions as the finished scene.
function artMesh(shape) {
  const sides = shape === 'pyramid' || shape === 'rock' ? 4 : 8;
  const rings = {
    cylinder: [[.5,-.5],[.5,.5]],
    cone: [[.5,-.5],[0,.5]],
    pyramid: [[.5,-.5],[0,.5]],
    rock: [[0,-.5],[.5,0],[0,.5]],
    sphere: [[0,-.5],[.35,-.35],[.5,0],[.35,.35],[0,.5]],
    ring: [[.31,0],[.405,-.5],[.5,0],[.405,.5],[.31,0]],
  };
  if (!rings[shape]) {
    return solidFaces({shape,size:[1,1,1],position:[0,-.5,0]}).map(face=>face.vertices);
  }
  const bands = rings[shape].map(([radius,y]) => Array.from({length:sides}, (_,i) => {
    const angle = 2*Math.PI*i/sides + (shape === 'pyramid' ? Math.PI/4 : 0);
    const r = shape === 'pyramid' ? radius*Math.SQRT2 : radius;
    return [r*Math.cos(angle),y,r*Math.sin(angle)];
  }));
  const faces = [];
  for (let k=1;k<bands.length;k++) for (let i=0;i<sides;i++) {
    const j=(i+1)%sides;
    faces.push([bands[k-1][i],bands[k-1][j],bands[k][j],bands[k][i]]);
  }
  if (shape === 'cylinder') faces.push(bands.at(-1));
  return faces;
}

const radians = angle => angle*Math.PI/180;

function finishedModels(art) {
  const models = new Map();
  const meshes = new Map();
  for (const [name,shape,paint,px,py,pz,w,h,d,rx,ry,rz,finish] of art.pieces) {
    if (!meshes.has(shape)) meshes.set(shape,artMesh(shape));
    if (!models.has(name)) models.set(name,[]);
    const [sx,sy,sz] = [rx,ry,rz].map(v=>Math.sin(radians(v)));
    const [cx,cy,cz] = [rx,ry,rz].map(v=>Math.cos(radians(v)));
    // XYZ Euler orientation acts on a point in Z, Y, X order.
    for (const face of meshes.get(shape)) {
      const vertices = face.map(([x,y,z]) => {
        const u=cz*w*x-sz*h*y, v=sz*w*x+cz*h*y;
        const a=cy*u+sy*d*z, b=cy*d*z-sy*u;
        return [px+a,py+cx*v-sx*b,pz+sx*v+cx*b];
      });
      models.get(name).push({vertices,paint,glow:finish==='glow'});
    }
  }
  return models;
}

function* finishedFaces(art) {
  const models = finishedModels(art);
  for (const [name,px,py,pz,yaw,percent] of art.placements) {
    const c=Math.cos(radians(yaw)), s=Math.sin(radians(yaw)), scale=percent/100;
    for (const {vertices,paint,glow} of models.get(name)) {
      yield {paint,glow,vertices:vertices.map(([x,y,z]) => [
        (px+scale*(c*x+s*z))/100,(py+scale*y)/100,(pz+scale*(c*z-s*x))/100,
      ])};
    }
  }
}

// Soft sprite on the ordinary beacon, tested against the same depth buffer
// as the faces. Authored glow uses only its unlit surface in the viewer.
function drawHalo([cx,cy,cz],radius,depth,pixels) {
  const tint=[255,202,128];
  for(let y=Math.max(0,Math.floor(cy-radius));y<Math.min(HEIGHT,cy+radius);y++){
    for(let x=Math.max(0,Math.floor(cx-radius));x<Math.min(WIDTH,cx+radius);x++){
      const i=y*WIDTH+x;
      if(depth[i]>cz)continue;
      const distance=Math.hypot(x+.5-cx,y+.5-cy)/radius;
      if(distance>=1)continue;
      const alpha=.65*(1-distance)**2;
      const old=pixels[4*i+3]/255;
      const combined=alpha+old*(1-alpha);
      for(let k=0;k<3;k++)pixels[4*i+k]=Math.round((tint[k]*alpha+pixels[4*i+k]*old*(1-alpha))/combined);
      pixels[4*i+3]=Math.round(255*combined);
    }
  }
}

export function renderIsland(island) {
  const palette=(Number(island.id.slice(1))-1)%4;
  const turf=['#73986b','#83a977','#6c947e','#95a882'][palette];
  const cliff=['#557865','#5c8163','#4a746d','#668269'][palette];
  const solids=island.land.map(({size,position:[x,z]})=>({
    size,position:[x,0,z],shape:'box',color:size[1]===2?'#b9b980':size[1]===1?'#d2b687':turf,
    wallColor:size[1]===2?'#907d60':size[1]===1?'#ae9470':cliff,
  }));
  solids.push({shape:'box',...dock(island.dock),color:'#ac805a'});
  if (!island.art) solids.push(...island.primitives);
  const [dx,dz]=SIDE_VECTOR[island.dock];
  for(const n of [11,15]) for(const t of [-1.4,1.4]) solids.push({shape:'box',color:'#71594d',
    size:[.55,1,.55],position:[dx*n+dz*t,0,dz*n+dx*t]});
  const faces=solids.flatMap(solidFaces);
  const cx=.8*dx-.6*dz, cz=.8*dz+.6*dx;
  function project([x,y,z]) {
    const near=cx*x+cz*z;
    return [cz*x-cx*z,.56*near-.829*y,.829*near+.56*y];
  }
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  function include(point) {
    const [x,y]=project(point);
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
  }
  for (const face of faces) face.vertices.forEach(include);
  if (island.art) {
    for (const face of finishedFaces(island.art)) face.vertices.forEach(include);
  }
  const scale=Math.min(6.4,(WIDTH-38)/(right-left),(HEIGHT-21)/(bottom-top));
  const pixels=Buffer.alloc(WIDTH*HEIGHT*4);
  const depth=new Float64Array(WIDTH*HEIGHT).fill(-Infinity);
  function screen(vertex) {
    const [x,y,z]=project(vertex);
    return [(x-(left+right)/2)*scale+WIDTH/2,(y-(top+bottom)/2)*scale+HEIGHT/2,z];
  }
  function draw({vertices,paint,glow,emissive}) {
    const color=paintFace(vertices,paint,glow,emissive);
    const ps=vertices.map(screen);
    for(let k=2;k<ps.length;k++) triangle(ps[0],ps[k-1],ps[k],color,depth,pixels);
  }
  faces.forEach(draw);
  if (island.art) for (const face of finishedFaces(island.art)) draw(face);
  if (!island.art) {
    const lamp=island.primitives.find(part=>part.emissive);
    if(lamp){
      const [x,y,z]=lamp.position;
      drawHalo(screen([x,y+lamp.size[0],z]),3.6*scale,depth,pixels);
    }
  }
  const bitmap=png(pixels);
  if (bitmap.length<18500) return bitmap;
  // A densely painted plate can exceed the SVG budget. Reduce only its raster.
  for (const step of [2,4]) {
    const w=WIDTH/step,h=HEIGHT/step,small=Buffer.alloc(w*h*4);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const start=4*(y*step*WIDTH+x*step);
      pixels.copy(small,4*(y*w+x),start,start+4);
    }
    const compact=png(small,w,h);
    if (compact.length<18500) return compact;
  }
  throw new Error('survey exceeds the raster budget');
}

