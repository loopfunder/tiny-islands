import {walkHeight} from './walk-ground.js';
import {SIDE_VECTOR} from './geometry.js';
const shapes=new Set(['box','prism','cylinder','cone','sphere','rock','ring','pyramid']);
const int=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const rows=(a,min,max)=>Array.isArray(a)&&int(a.length,min,max);
const model=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{0,31}$/.test(s);
const rad=n=>n*Math.PI/180;

// Geometry uses XYZ Euler angles as in Three.js, then a uniform placement scale and yaw.
function fits(piece,place,top){
  const [,x,y,z,yaw,percent]=place, scale=percent/100;
  const [,, ,px,py,pz,w,h,d,rx,ry,rz]=piece;
  const [a,b,c,e,f,g,q,r]=[Math.cos(rad(rx)),Math.sin(rad(rx)),Math.cos(rad(ry)),Math.sin(rad(ry)),Math.cos(rad(rz)),Math.sin(rad(rz)),Math.cos(rad(yaw)),Math.sin(rad(yaw))];
  for(const vx of [-w/2,w/2])for(const vy of [-h/2,h/2])for(const vz of [-d/2,d/2]){
    const u=f*vx-g*vy,v=g*vx+f*vy;
    const i=c*u+e*vz,k=-e*u+c*vz;
    const xx=px+i, yy=py+a*v-b*k, zz=pz+b*v+a*k;
    if(Math.abs(x+scale*(q*xx+r*zz))>1600.01 || Math.abs(z+scale*(-r*xx+q*zz))>1600.01 || y+scale*yy < -100.01 || y+scale*yy>100*top+.01)return false;
  }
  return true;
}
export function artError(island,top=32){
  const a=island.art;
  if(!a||typeof a!=='object'||Object.keys(a).sort().join(',')!=='pieces,placements,seed,version,views'||a.version!==1||!int(a.seed,1,999999))return 'art: expected version 1, seed, pieces, placements and views';
  if(!rows(a.pieces,1,300)||!rows(a.placements,1,220)||!rows(a.views,3,3))return 'art: expected 1–300 pieces, 1–220 placements and three views';
  const groups=new Map();
  for(const [i,p] of a.pieces.entries()){
    if(!rows(p,12,13)||!model(p[0])||!shapes.has(p[1])||typeof p[2]!=='string'||!/^#[a-f0-9]{6}$/i.test(p[2])||!p.slice(3,6).every(k=>int(k,-3200,3200))||!p.slice(6,9).every(k=>int(k,1,3200))||!p.slice(9,12).every(k=>int(k,-360,360))||(p.length===13&&p[12]!=='glow'))return 'art: invalid piece row '+(i+1);
    if(!groups.has(p[0]))groups.set(p[0],[]);groups.get(p[0]).push(p);
  }
  let count=0;const used=new Set();
  for(const [i,p] of a.placements.entries()){
    if(!rows(p,6,6)||!groups.has(p[0])||!p.slice(1,4).every(k=>int(k,-3200,3200))||!int(p[4],-360,360)||!int(p[5],1,400))return 'art: invalid placement '+(i+1);
    const pieces=groups.get(p[0]);count+=pieces.length;used.add(p[0]);
    if(count>3300)return 'art: exceeds 3300 expanded pieces';
    if(pieces.some(piece=>!fits(piece,p,top)))return 'art: placement '+(i+1)+' ('+p[0]+') extends beyond the tile or height envelope';
  }
  if(used.size!==groups.size)return 'art: each model needs a placement';
  const [dx,dz]=SIDE_VECTOR[island.dock],labels=new Set();
  for(const [i,v] of a.views.entries()){
    if(!rows(v,6,6)||typeof v[0]!=='string'||!/^[a-z0-9][a-z0-9 '-]{0,19}$/i.test(v[0])||labels.has(v[0])||!v.slice(1).every(k=>int(k,-3200,3200)))return 'art: invalid or repeated view at '+(i+1);
    labels.add(v[0]);
    if(walkHeight(island,v[1]/100,v[2]/100)===null)return 'art: view '+v[0]+' is outside walkable ground';
    if(!i && (v[1]*dx+v[2]*dz<1030 || Math.abs(v[1]*dz-v[2]*dx)>195))return 'art: first viewpoint must start on the dock';
  }
  return null;
}
