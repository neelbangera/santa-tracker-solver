// The same physics as harness.js, written flat for exactly this game: one moving present, everything else fixed.
// It repeats Box2D's arithmetic in Box2D's order, quirks included, so every position matches the game bit for bit.
// tools/check.js compares the two. Shapes and materials are read out of the game's own objects, never typed in here.
//
//   const w=new Fast(level); if(w.load(blocks)) while(w.step()){ w.x, w.y, w.angle, w.won, w.awake, w.hits }
const {Sim,outline,app}=require('./harness');
const DT=1/60,INV_DT=1/DT,SCALE=30,GRAVITY=150,SLOP=.005,EXT=.1,MAXV=2*INV_DT,MAXR=.5*Math.PI;
const SLEEP_W=2/180*Math.PI,SLEEP_V=.01*.01,CIRCLES=1,FACE_A=2,FACE_B=4,BELT=1,GOAL=2;

// ---- shapes read from the real game ----
const num=x=>+x;
function readShape(f){
  const s=f.GetShape(),poly=!!s.m_vertexCount,vs=poly?s.m_vertices.slice(0,s.m_vertexCount):[s.m_p],ns=poly?s.m_normals.slice(0,s.m_vertexCount):[];
  return {poly,n:vs.length,r:num(s.m_radius),vx:Float64Array.from(vs,v=>v.x),vy:Float64Array.from(vs,v=>v.y),nx:Float64Array.from(ns,v=>v.x),ny:Float64Array.from(ns,v=>v.y),
    cx:poly?num(s.m_centroid.x):0,cy:poly?num(s.m_centroid.y):0,friction:num(f.GetFriction()),restitution:num(f.GetRestitution())};}
const fixtures=b=>{const out=[];for(let n=b.GetFixtureList().GetFirstNode();n;n=n.GetNextNode())out.push(n.fixture);return out;};
const byCreation=(a,b)=>a.ID.slice(7)-b.ID.slice(7);

class Body{ // a fixed object. Box2D nudges even these by a rounding step when it advances time, so they carry a sweep too
  constructor(index){this.index=index;this.hx=0.5;this.hy=0.5;this.ha=0.5;this.cx=0.5;this.cy=0.5;this.c0x=0.5;this.c0y=0.5;this.a=0.5;this.a0=0.5;this.t0=0.5;this.cos=0.5;this.sin=0.5;this.hcos=0.5;this.hsin=0.5;this.vx=0.5;this.fx=[];}
  home(x,y,a){this.hx=x;this.hy=y;this.turn(a);}
  turn(a){this.ha=a;this.hcos=Math.cos(a);this.hsin=Math.sin(a);}
  reset(){this.cx=this.c0x=this.hx;this.cy=this.c0y=this.hy;this.a=this.a0=this.ha;this.t0=0;this.cos=this.hcos;this.sin=this.hsin;}
  sweepTo(t){if(this.t0<t&&1-this.t0>Number.MIN_VALUE){const k=(t-this.t0)/(1-this.t0);
    this.c0x=(1-k)*this.c0x+k*this.cx;this.c0y=(1-k)*this.c0y+k*this.cy;this.a0=(1-k)*this.a0+k*this.a;this.t0=t;}}
  advance(t){this.sweepTo(t);this.cx=this.c0x;this.cy=this.c0y;if(this.a!==this.a0){this.a=this.a0;this.cos=Math.cos(this.a);this.sin=Math.sin(this.a);}}
}
class Fixture{
  constructor(body,s,flag,ball){this.body=body;this.s=s;this.flag=flag;this.con=null;this.leaf=-1;
    this.lx=0.5;this.ly=0.5;this.ux=0.5;this.uy=0.5; // tight box
    this.wx=new Float64Array(s.n);this.wy=new Float64Array(s.n);this.wnx=new Float64Array(s.n);this.wny=new Float64Array(s.n);
    this.friction=Math.sqrt(s.friction*ball.friction);this.restitution=s.restitution>ball.restitution?s.restitution:ball.restitution;}
  settle(){ // world-space copies for the box and the quick rejection tests
    const {s,body:b}=this,c=b.hcos,n=b.hsin;let lx=Infinity,ly=Infinity,ux=-Infinity,uy=-Infinity;
    for(let i=0;i<s.n;i++){const x=b.hx+(c*s.vx[i]-n*s.vy[i]),y=b.hy+(n*s.vx[i]+c*s.vy[i]);this.wx[i]=x;this.wy[i]=y;
      if(x<lx)lx=x;if(x>ux)ux=x;if(y<ly)ly=y;if(y>uy)uy=y;
      if(s.poly){this.wnx[i]=c*s.nx[i]-n*s.ny[i];this.wny[i]=n*s.nx[i]+c*s.ny[i];}}
    this.lx=lx-s.r;this.ly=ly-s.r;this.ux=ux+s.r;this.uy=uy+s.r;}
}

// ---- Box2D's box tree. Its shape decides the order contacts are made in, so it is copied exactly ----
class Tree{
  constructor(cap){this.root=-1;this.n=0;this.par=new Int32Array(cap);this.c1=new Int32Array(cap).fill(-1);this.c2=new Int32Array(cap).fill(-1);this.box=new Float64Array(cap*4);this.fx=new Array(cap).fill(null);}
  copy(t){this.root=t.root;this.n=t.n;this.par.set(t.par);this.c1.set(t.c1);this.c2.set(t.c2);this.box.set(t.box);for(let i=0;i<t.n;i++)this.fx[i]=t.fx[i];}
  node(){const i=this.n++;this.c1[i]=this.c2[i]=this.par[i]=-1;this.fx[i]=null;return i;}
  add(f){const i=this.node();this.fx[i]=f;f.leaf=i;this.fatten(i,f);this.insert(i);}
  fatten(i,f){const b=this.box,k=i*4;b[k]=f.lx-EXT;b[k+1]=f.ly-EXT;b[k+2]=f.ux+EXT;b[k+3]=f.uy+EXT;}
  contains(i,lx,ly,ux,uy){const b=this.box,k=i*4;return b[k]<=lx&&b[k+1]<=ly&&ux<=b[k+2]&&uy<=b[k+3];}
  join(o,i,j){const b=this.box;o*=4;i*=4;j*=4;b[o]=Math.min(b[i],b[j]);b[o+1]=Math.min(b[i+1],b[j+1]);b[o+2]=Math.max(b[i+2],b[j+2]);b[o+3]=Math.max(b[i+3],b[j+3]);}
  move(f){if(this.contains(f.leaf,f.lx,f.ly,f.ux,f.uy))return;this.remove(f.leaf);this.fatten(f.leaf,f);this.insert(f.leaf);}
  insert(leaf){const {par,c1,c2,box}=this;if(this.root<0){this.root=leaf;par[leaf]=-1;return;}
    const l=leaf*4,x=(box[l]+box[l+2])/2,y=(box[l+1]+box[l+3])/2;
    let s=this.root;while(c1[s]>=0){const a=c1[s]*4,b=c2[s]*4;
      const p=Math.abs((box[a]+box[a+2])/2-x)+Math.abs((box[a+1]+box[a+3])/2-y),q=Math.abs((box[b]+box[b+2])/2-x)+Math.abs((box[b+1]+box[b+3])/2-y);s=p<q?c1[s]:c2[s];}
    let p=par[s],m=this.node();par[m]=p;this.join(m,leaf,s);
    if(p>=0){if(c1[p]===s)c1[p]=m;else c2[p]=m;}else this.root=m;
    c1[m]=s;c2[m]=leaf;par[s]=m;par[leaf]=m;
    while(p>=0){const k=m*4;if(this.contains(p,box[k],box[k+1],box[k+2],box[k+3]))break;this.join(p,c1[p],c2[p]);m=p;p=par[p];}}
  remove(leaf){const {par,c1,c2}=this;if(leaf===this.root){this.root=-1;return;}
    const m=par[leaf],p=par[m],s=c1[m]===leaf?c2[m]:c1[m];
    if(p>=0){if(c1[p]===m)c1[p]=s;else c2[p]=s;par[s]=p;this.join(p,c1[p],c2[p]);}else{this.root=s;par[s]=-1;}}
}
const STACK=new Int32Array(1024);

// ---- contacts ----
class Point{constructor(){this.lx=0.5;this.ly=0.5;this.ni=0.5;this.ti=0.5;this.key=0;}}
class Manifold{constructor(){this.n=0;this.type=0;this.nx=0.5;this.ny=0.5;this.px=0.5;this.py=0.5;this.p0=new Point();this.p1=new Point();}}
class SolvePoint{constructor(){this.rx=0.5;this.ry=0.5;this.ni=0.5;this.ti=0.5;this.nm=0.5;this.tm=0.5;this.em=0.5;this.bias=0.5;}}
class Contact{constructor(){this.f=null;this.touching=false;this.toi=-1.5;this.m=new Manifold();this.old=new Manifold();
  this.ballB=false;this.n=0;this.nx=0.5;this.ny=0.5;this.s0=new SolvePoint();this.s1=new SolvePoint();this.k11=0.5;this.k12=0.5;this.k22=0.5;this.i11=0.5;this.i12=0.5;this.i22=0.5;}}

// ---- polygon against polygon (levels 7-10 drop a square) ----
class Clip{constructor(){this.x=0.5;this.y=0.5;this.id={key:0};}set(o){this.x=o.x;this.y=o.y;this.id.key=o.id.key;}}
const INC=[new Clip(),new Clip()],CLIP1=[new Clip(),new Clip()],CLIP2=[new Clip(),new Clip()];
// "xf" is any object with px,py,cos,sin
class Pose{constructor(){this.px=0.5;this.py=0.5;this.cos=0.5;this.sin=0.5;}}
const XA=new Pose(),XB=new Pose();
function edgeSep(p,a,e,q,b){
  const nx=a.cos*p.nx[e]-a.sin*p.ny[e],ny=a.sin*p.nx[e]+a.cos*p.ny[e],lx=b.cos*nx+b.sin*ny,ly=-b.sin*nx+b.cos*ny;
  let k=0,min=Number.MAX_VALUE;for(let i=0;i<q.n;i++){const d=q.vx[i]*lx+q.vy[i]*ly;if(d<min){min=d;k=i;}}
  const x1=a.px+(a.cos*p.vx[e]-a.sin*p.vy[e]),y1=a.py+(a.sin*p.vx[e]+a.cos*p.vy[e]),x2=b.px+(b.cos*q.vx[k]-b.sin*q.vy[k]),y2=b.py+(b.sin*q.vx[k]+b.cos*q.vy[k]);
  return (x2-x1)*nx+(y2-y1)*ny;}
let bestEdge=0;
function maxSep(p,a,q,b){
  let dx=b.px+(b.cos*q.cx-b.sin*q.cy),dy=b.py+(b.sin*q.cx+b.cos*q.cy);dx-=a.px+(a.cos*p.cx-a.sin*p.cy);dy-=a.py+(a.sin*p.cx+a.cos*p.cy);
  const lx=dx*a.cos+dy*a.sin,ly=dx*-a.sin+dy*a.cos,n=p.n;let e=0,max=-Number.MAX_VALUE;
  for(let i=0;i<n;i++){const d=p.nx[i]*lx+p.ny[i]*ly;if(d>max){max=d;e=i;}}
  let s=edgeSep(p,a,e,q,b);const pe=e?e-1:n-1,ne=e+1<n?e+1:0,sp=edgeSep(p,a,pe,q,b),sn=edgeSep(p,a,ne,q,b);let best;
  if(sp>s&&sp>sn){bestEdge=pe;best=sp;for(;;){e=bestEdge?bestEdge-1:n-1;s=edgeSep(p,a,e,q,b);if(s>best){bestEdge=e;best=s;}else break;}}
  else if(sn>s){bestEdge=ne;best=sn;for(;;){e=bestEdge+1<n?bestEdge+1:0;s=edgeSep(p,a,e,q,b);if(s>best){bestEdge=e;best=s;}else break;}}
  else{bestEdge=e;best=s;}
  return best;}
function clip(out,inp,nx,ny,off){let n=0;const a=inp[0],b=inp[1],d0=nx*a.x+ny*a.y-off,d1=nx*b.x+ny*b.y-off;
  if(d0<=0)out[n++].set(a);if(d1<=0)out[n++].set(b);
  if(d0*d1<0){const t=d0/(d0-d1),o=out[n];o.x=a.x+t*(b.x-a.x);o.y=a.y+t*(b.y-a.y);o.id=d0>0?a.id:b.id;n++;} // Box2D shares the id object here; so must we
  return n;}
function collidePolygons(m,A,xa,B,xb){
  m.n=0;const R=A.r+B.r,sa=maxSep(A,xa,B,xb),ea=bestEdge;if(sa>R)return;const sb=maxSep(B,xb,A,xa),eb=bestEdge;if(sb>R)return;
  let p=A,q=B,a=xa,b=xb,e=ea,flip=0;m.type=FACE_A;
  if(sb>.98*sa+.001){p=B;q=A;a=xb;b=xa;e=eb;m.type=FACE_B;flip=1;}
  const nx=a.cos*p.nx[e]-a.sin*p.ny[e],ny=a.sin*p.nx[e]+a.cos*p.ny[e],lx=b.cos*nx+b.sin*ny,ly=-b.sin*nx+b.cos*ny;
  let i1=0,min=Number.MAX_VALUE;for(let i=0;i<q.n;i++){const d=lx*q.nx[i]+ly*q.ny[i];if(d<min){min=d;i1=i;}}
  const i2=i1+1<q.n?i1+1:0,I0=INC[0],I1=INC[1];
  I0.x=b.px+(b.cos*q.vx[i1]-b.sin*q.vy[i1]);I0.y=b.py+(b.sin*q.vx[i1]+b.cos*q.vy[i1]);I0.id.key=(I0.id.key&0xff000000)|e|i1<<8;
  I1.x=b.px+(b.cos*q.vx[i2]-b.sin*q.vy[i2]);I1.y=b.py+(b.sin*q.vx[i2]+b.cos*q.vy[i2]);I1.id.key=(I1.id.key&0xff000000)|e|i2<<8|1<<16;
  const e2=e+1<p.n?e+1:0,v1x=p.vx[e],v1y=p.vy[e],v2x=p.vx[e2],v2y=p.vy[e2];
  let tx=v2x-v1x,ty=v2y-v1y;const len=Math.sqrt(tx*tx+ty*ty);if(len>=Number.MIN_VALUE){const k=1/len;tx*=k;ty*=k;}
  const wx=a.cos*tx-a.sin*ty,wy=a.sin*tx+a.cos*ty,fx=wy,fy=-wx;
  const x1=a.px+(a.cos*v1x-a.sin*v1y),y1=a.py+(a.sin*v1x+a.cos*v1y),x2=a.px+(a.cos*v2x-a.sin*v2y),y2=a.py+(a.sin*v2x+a.cos*v2y);
  if(clip(CLIP1,INC,-wx,-wy,-wx*x1-wy*y1+R)<2)return;
  if(clip(CLIP2,CLIP1,wx,wy,wx*x2+wy*y2+R)<2)return;
  m.nx=ty;m.ny=-tx;m.px=.5*(v1x+v2x);m.py=.5*(v1y+v2y);
  const front=fx*x1+fy*y1;let n=0;
  for(let i=0;i<2;i++){const c=CLIP2[i];if(fx*c.x+fy*c.y-front<=R){const dx=c.x-b.px,dy=c.y-b.py,o=n?m.p1:m.p0;
    o.lx=dx*b.cos+dy*b.sin;o.ly=dx*-b.sin+dy*b.cos;o.key=(c.id.key&0x00ffffff)|flip<<24;n++;}}
  m.n=n;}

// ---- time of impact: only runs when the quick test cannot rule a hit out ----
class Sweep{constructor(){this.s=null;this.lcx=0.5;this.lcy=0.5;this.c0x=0.5;this.c0y=0.5;this.cx=0.5;this.cy=0.5;this.a0=0.5;this.a=0.5;}
  pose(p,k){const an=(1-k)*this.a0+k*this.a,c=Math.cos(an),s=Math.sin(an);p.cos=c;p.sin=s;
    p.px=(1-k)*this.c0x+k*this.cx-(c*this.lcx-s*this.lcy);p.py=(1-k)*this.c0y+k*this.cy-(s*this.lcx+c*this.lcy);}}
const SA=new Sweep(),SB=new Sweep();
class SV{constructor(){this.ax=0.5;this.ay=0.5;this.bx=0.5;this.by=0.5;this.x=0.5;this.y=0.5;this.k=0.5;this.ia=0;this.ib=0;}
  set(o){this.ax=o.ax;this.ay=o.ay;this.bx=o.bx;this.by=o.by;this.x=o.x;this.y=o.y;this.k=o.k;this.ia=o.ia;this.ib=o.ib;}
  at(A,B,ia,ib){this.ia=ia;this.ib=ib;const ux=A.vx[ia],uy=A.vy[ia],vx=B.vx[ib],vy=B.vy[ib];
    this.ax=XA.cos*ux-XA.sin*uy+XA.px;this.ay=XA.sin*ux+XA.cos*uy+XA.py;this.bx=XB.cos*vx-XB.sin*vy+XB.px;this.by=XB.sin*vx+XB.cos*vy+XB.py;this.x=this.bx-this.ax;this.y=this.by-this.ay;}}
const V1=new SV(),V2=new SV(),V3=new SV(),VS=[V1,V2,V3],CA=[0,0,0],CB=[0,0,0],KA=[0,0,0],KB=[0,0,0];let cacheN=0,cacheMetric=0;
function support(s,x,y){let b=0,best=s.vx[0]*x+s.vy[0]*y;for(let i=1;i<s.n;i++){const v=s.vx[i]*x+s.vy[i]*y;if(v>best){b=i;best=v;}}return b;}
function metric(n){if(n===1)return 0;if(n===2){const x=V1.x-V2.x,y=V1.y-V2.y;return Math.sqrt(x*x+y*y);}return (V2.x-V1.x)*(V3.y-V1.y)-(V2.y-V1.y)*(V3.x-V1.x);}
function solve2(){const ex=V2.x-V1.x,ey=V2.y-V1.y,d2=-(V1.x*ex+V1.y*ey);if(d2<=0){V1.k=1;return 1;}
  const d1=V2.x*ex+V2.y*ey;if(d1<=0){V2.k=1;V1.set(V2);return 1;}const i=1/(d1+d2);V1.k=d1*i;V2.k=d2*i;return 2;}
function solve3(){const ax=V1.x,ay=V1.y,bx=V2.x,by=V2.y,cx=V3.x,cy=V3.y;
  const e12x=bx-ax,e12y=by-ay,d12_1=bx*e12x+by*e12y,d12_2=-(ax*e12x+ay*e12y),e13x=cx-ax,e13y=cy-ay,d13_1=cx*e13x+cy*e13y,d13_2=-(ax*e13x+ay*e13y);
  const n=e12x*e13y-e12y*e13x,e23x=cx-bx,e23y=cy-by,d23_1=cx*e23x+cy*e23y,d23_2=-(bx*e23x+by*e23y);
  const t1=n*(bx*cy-by*cx),t2=n*(cx*ay-cy*ax),t3=n*(ax*by-ay*bx);
  if(d12_2<=0&&d13_2<=0){V1.k=1;return 1;}
  if(d12_1>0&&d12_2>0&&t3<=0){const i=1/(d12_1+d12_2);V1.k=d12_1*i;V2.k=d12_2*i;return 2;}
  if(d13_1>0&&d13_2>0&&t2<=0){const i=1/(d13_1+d13_2);V1.k=d13_1*i;V3.k=d13_2*i;V2.set(V3);return 2;}
  if(d12_1<=0&&d23_2<=0){V2.k=1;V1.set(V2);return 1;}
  if(d13_1<=0&&d23_1<=0){V3.k=1;V1.set(V3);return 1;}
  if(d23_1>0&&d23_2>0&&t1<=0){const i=1/(d23_1+d23_2);V2.k=d23_1*i;V3.k=d23_2*i;V1.set(V3);return 2;}
  const i=1/(t1+t2+t3);V1.k=t1*i;V2.k=t2*i;V3.k=t3*i;return 3;}
function distance(A,B){
  let n=cacheN;for(let i=0;i<n;i++){VS[i].at(A,B,CA[i],CB[i]);VS[i].k=0;}
  if(n>1){const m=metric(n);if(m<.5*cacheMetric||2*cacheMetric<m||m<Number.MIN_VALUE)n=0;}
  if(n===0){V1.at(A,B,0,0);n=1;}
  for(let it=0;it<20;){
    const kn=n;for(let i=0;i<n;i++){KA[i]=VS[i].ia;KB[i]=VS[i].ib;}
    if(n===2)n=solve2();else if(n===3)n=solve3();
    if(n===3)break;
    let dx,dy;if(n===1){dx=-V1.x;dy=-V1.y;}else{const ex=V2.x-V1.x,ey=V2.y-V1.y;if(ex*-V1.y-ey*-V1.x>0){dx=-ey;dy=ex;}else{dx=ey;dy=-ex;}}
    const ia=support(A,-dx*XA.cos+-dy*XA.sin,-dx*-XA.sin+-dy*XA.cos),ib=support(B,dx*XB.cos+dy*XB.sin,dx*-XB.sin+dy*XB.cos);
    VS[n].at(A,B,ia,ib);it++;
    let dup=false;for(let i=0;i<kn;i++)if(ia===KA[i]&&ib===KB[i]){dup=true;break;}
    if(dup)break;n++;}
  let x,y;if(n===1){x=V1.ax-V1.bx;y=V1.ay-V1.by;}
  else if(n===2){x=V1.k*V1.ax+V2.k*V2.ax-(V1.k*V1.bx+V2.k*V2.bx);y=V1.k*V1.ay+V2.k*V2.ay-(V1.k*V1.by+V2.k*V2.by);}else x=y=0;
  cacheMetric=metric(n);cacheN=n;for(let i=0;i<n;i++){CA[i]=VS[i].ia;CB[i]=VS[i].ib;}
  return Math.sqrt(x*x+y*y);}
const SEP={type:0,x:0.5,y:0.5,px:0.5,py:0.5};
function sepInit(A,B){
  if(cacheN===1){SEP.type=0;const i=CA[0],j=CB[0];
    let x=XB.px+(XB.cos*B.vx[j]-XB.sin*B.vy[j])-(XA.px+(XA.cos*A.vx[i]-XA.sin*A.vy[i])),y=XB.py+(XB.sin*B.vx[j]+XB.cos*B.vy[j])-(XA.py+(XA.sin*A.vx[i]+XA.cos*A.vy[i]));
    const l=Math.sqrt(x*x+y*y);if(l>=Number.MIN_VALUE){const k=1/l;x*=k;y*=k;}SEP.x=x;SEP.y=y;return;}
  // face on one shape, corner on the other
  const onA=CB[0]===CB[1],F=onA?A:B,G=onA?B:A,xf=onA?XA:XB,xg=onA?XB:XA,i=onA?CA[0]:CB[0],j=onA?CA[1]:CB[1],k=onA?CB[0]:CA[0];
  SEP.type=onA?1:2;SEP.px=.5*(F.vx[i]+F.vx[j]);SEP.py=.5*(F.vy[i]+F.vy[j]);
  let x=F.vy[j]-F.vy[i],y=-(F.vx[j]-F.vx[i]);const l=Math.sqrt(x*x+y*y);if(l>=Number.MIN_VALUE){const m=1/l;x*=m;y*=m;}
  const nx=xf.cos*x-xf.sin*y,ny=xf.sin*x+xf.cos*y;
  const s=(xg.px+(xg.cos*G.vx[k]-xg.sin*G.vy[k])-(xf.px+(xf.cos*SEP.px-xf.sin*SEP.py)))*nx+(xg.py+(xg.sin*G.vx[k]+xg.cos*G.vy[k])-(xf.py+(xf.sin*SEP.px+xf.cos*SEP.py)))*ny;
  if(s<0){x=-x;y=-y;}SEP.x=x;SEP.y=y;}
function sepAt(A,B){
  if(SEP.type===0){const x=SEP.x,y=SEP.y,i=support(A,x*XA.cos+y*XA.sin,x*-XA.sin+y*XA.cos),j=support(B,-x*XB.cos+-y*XB.sin,-x*-XB.sin+-y*XB.cos);
    return (XB.cos*B.vx[j]-XB.sin*B.vy[j]+XB.px-(XA.cos*A.vx[i]-XA.sin*A.vy[i]+XA.px))*x+(XB.sin*B.vx[j]+XB.cos*B.vy[j]+XB.py-(XA.sin*A.vx[i]+XA.cos*A.vy[i]+XA.py))*y;}
  const onA=SEP.type===1,G=onA?B:A,xf=onA?XA:XB,xg=onA?XB:XA,nx=xf.cos*SEP.x-xf.sin*SEP.y,ny=xf.sin*SEP.x+xf.cos*SEP.y,k=support(G,-nx*xg.cos+-ny*xg.sin,-nx*-xg.sin+-ny*xg.cos);
  return (xg.cos*G.vx[k]-xg.sin*G.vy[k]+xg.px-(xf.cos*SEP.px-xf.sin*SEP.py+xf.px))*nx+(xg.sin*G.vx[k]+xg.cos*G.vy[k]+xg.py-(xf.sin*SEP.px+xf.cos*SEP.py+xf.py))*ny;}
function timeOfImpact(){
  const A=SA.s,B=SB.s,R=A.r+B.r;let alpha=0,target=0;cacheN=0;
  for(let it=0;;){
    SA.pose(XA,alpha);SB.pose(XB,alpha);
    if(distance(A,B)<=0)return 1;
    sepInit(A,B);const sep=sepAt(A,B);if(sep<=0)return 1;
    if(it===0)target=sep>R?Math.max(R-SLOP,.75*R):Math.max(sep-SLOP,.02*R);
    if(sep-target<.5*SLOP)return it===0?1:alpha;
    let na=alpha,x1=alpha,x2=1,f1=sep;SA.pose(XA,1);SB.pose(XB,1);let f2=sepAt(A,B);if(f2>=target)return 1;
    for(let r=0;r<50;r++){const x=r&1?x1+(target-f1)*(x2-x1)/(f2-f1):.5*(x1+x2);SA.pose(XA,x);SB.pose(XB,x);const f=sepAt(A,B);
      if(Math.abs(f-target)<.025*SLOP){na=x;break;}if(f>target){x1=x;f1=f;}else{x2=x;f2=f;}}
    if(na<alpha)return alpha;
    alpha=na;if(++it===1000)return alpha;}}

// ---- the blocks a player can place ----
const beltHit=(o,ca,sa,px,py)=>{const dx=px-o.x,dy=py-o.y;if(dx>191||dx<-191||dy>191||dy<-191)return false;
  const y=dx*sa+dy*ca;if(y>36||y<-36)return false;const x=Math.abs(dx*ca-dy*sa);return Math.hypot(Math.max(0,x-155),y)-35<0;};
const CIRC=Array.from({length:48},(_,k)=>[Math.cos(k*Math.PI/24),Math.sin(k*Math.PI/24)]);
class Slot{constructor(kind,shapes,ball){this.body=new Body(0);this.fx=shapes.made.map(s=>new Fixture(this.body,s,kind==='belt'&&s===shapes.made[0]?BELT:0,ball));this.list=shapes.order.map(i=>this.fx[i]);this.o=null;}
  // any outline point of this block inside belt v? (same sampling as harness outline)
  pokes(v,ca,sa){for(const f of this.fx){const s=f.s;
    if(s.poly){for(let i=0;i<s.n;i++){const j=i+1<s.n?i+1:0,ax=f.wx[i]*30,ay=f.wy[i]*30,bx=f.wx[j]*30,by=f.wy[j]*30,m=Math.max(1,Math.ceil(Math.hypot(ax-bx,ay-by)/4));
      for(let k=0;k<=m;k++)if(beltHit(v,ca,sa,ax+(bx-ax)*k/m,ay+(by-ay)*k/m))return true;}}
    else{const b=this.body,c=b.hcos,n=b.hsin;for(const [u,w] of CIRC){const x=s.vx[0]+s.r*u,y=s.vy[0]+s.r*w;if(beltHit(v,ca,sa,(b.hx+(c*x-n*y))*30,(b.hy+(n*x+c*y))*30))return true;}}}
    return false;}
}

function level(n){ // everything about a level that stays put between shots. Each Fast owns its copy: shapes hold live contact state
  const s=new Sim(n),L=s.level;
  const statics=L.levelObjects_.map(o=>o.body_),outlines=[];for(const b of statics)for(const p of outline(b))outlines.push(p[0],p[1]);
  const goal=L.target_.collisionFixture;
  const shapes=t=>{const cfg=t==='belt'?['ConveyorBelt','conveyorBelt']:['Spring','spring'];
    const u=new app.world[cfg[0]](L,L.world_,{material:app.config.Materials[cfg[1]],style:app.config.Styles[cfg[1]],mouseX:800,mouseY:450}),list=fixtures(u.body_),made=[...list].sort(byCreation);
    const r={made:made.map(readShape),order:list.map(f=>made.indexOf(f))};u.destroy();return r;};
  const belt=shapes('belt'),spring=shapes('spring');
  L.dropBall();const b=L.ball_.body_,bf=fixtures(b);if(bf.length!==1||b.m_linearDamping||b.m_angularDamping)throw new Error('fast.js: unexpected present');
  const ball=readShape(bf[0]);
  const def={ball,isBall:L.ball_ instanceof app.world.PresentBall,m:num(b.m_mass),im:num(b.m_invMass),iI:num(b.m_invI),lcx:num(b.m_sweep.localCenter.x),lcy:num(b.m_sweep.localCenter.y),
    x:num(b.m_xf.position.x),y:num(b.m_xf.position.y),cx:num(b.m_sweep.c.x),cy:num(b.m_sweep.c.y),belt,spring,outlines:Float64Array.from(outlines),bodies:[],tree:new Tree(1024)};
  const all=[];statics.forEach((sb,i)=>{const nb=new Body(i);nb.home(num(sb.m_xf.position.x),num(sb.m_xf.position.y),num(sb.m_sweep.a));nb.vx=num(sb.m_linearVelocity.x);
    for(const f of fixtures(sb)){const nf=new Fixture(nb,readShape(f),f===goal?GOAL:0,ball);nf.settle();all.push([f,nf]);}def.bodies.push(nb);});
  all.sort((a,b)=>byCreation(a[0],b[0]));for(const [,nf] of all)def.tree.add(nf);
  L.destroyBall();return def;}

class Fast{
  constructor(n){const d=this.d=level(n);this.tree=new Tree(1024);this.belts=[];this.springs=[];this.used=[];this.live=[];this.nLive=0;this.touch=[];this.pool=[];this.levelN=d.bodies.length;
    this.hits=new Int32Array(4096);this.nHits=0;
    this.x=0.5;this.y=0.5;this.px=0.5;this.py=0.5;this.cx=0.5;this.cy=0.5;this.c0x=0.5;this.c0y=0.5;this.angle=0.5;this.a0=0.5;this.t0=0.5;this.cos=0.5;this.sin=0.5;this.vx=0.5;this.vy=0.5;this.w=0.5;
    this.sleep=0.5;this.ratio=0.5;this.prevW=0.5;this.lx=0.5;this.ly=0.5;this.ux=0.5;this.uy=0.5;this.fx0=0.5;this.fy0=0.5;this.fx1=0.5;this.fy1=0.5;this.won=false;this.awake=true;this.fresh=true;
    const b=d.ball;this.round=!b.poly;let r=0;for(let i=0;i<b.n;i++)r=Math.max(r,Math.hypot(b.vx[i]-d.lcx,b.vy[i]-d.lcy));this.far=r;this.ca=0.5;this.sa=0.5;this.slack=0.5;this.reach=r+b.r+.01;}

  // Places the blocks and readies a drop. False if the game would refuse one of them.
  load(blocks){
    for(let i=0;i<this.nLive;i++){this.live[i].f.con=null;this.pool.push(this.live[i]);}this.nLive=0;this.touch.length=0;
    const {d,tree}=this;tree.copy(d.tree);let nb=0,ns=0;this.used.length=0;
    for(const o of blocks){const isBelt=o.t==='belt',own=isBelt?this.belts:this.springs,k=isBelt?nb++:ns++;
      const s=own[k]||(own[k]=new Slot(isBelt?'belt':'spring',isBelt?d.belt:d.spring,d.ball));if(!this.place(s,o,isBelt))return false;s.body.index=this.levelN+this.used.length;this.used.push(s);}
    for(const b of d.bodies)b.reset();for(const s of this.used)s.body.reset();
    this.px=d.x;this.py=d.y;this.cx=this.c0x=d.cx;this.cy=this.c0y=d.cy;this.x=d.x*SCALE;this.y=d.y*SCALE;this.angle=this.a0=0;this.t0=0;this.cos=1;this.sin=0;this.vx=this.vy=this.w=0;
    this.sleep=0;this.ratio=0;this.prevW=0;this.nHits=0;this.won=false;this.awake=true;this.fresh=true;
    this.box(d.x,d.y,1,0,d.x,d.y,1,0);this.fx0=this.lx-EXT;this.fy0=this.ly-EXT;this.fx1=this.ux+EXT;this.fy1=this.uy+EXT;
    return true;}
  place(s,o,isBelt){
    const b=s.body,tree=this.tree;b.home(o.x/SCALE,o.y/SCALE,0);b.vx=isBelt?(o.dir===-1?-6:6):0;s.o=o;
    let lx=Infinity,ly=Infinity,ux=-Infinity,uy=-Infinity;for(const f of s.fx){f.settle();if(f.lx<lx)lx=f.lx;if(f.ly<ly)ly=f.ly;if(f.ux>ux)ux=f.ux;if(f.uy>uy)uy=f.uy;}
    if(this.anyIn(lx,ly,ux,uy))return false;
    for(const f of s.fx)tree.add(f);
    if(o.a){b.turn(o.a*Math.PI/180);for(const f of s.list){f.settle();tree.move(f);}
      if(isBelt){const a=-o.a*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),p=this.d.outlines;
        for(let i=0;i<p.length;i+=2)if(beltHit(o,ca,sa,p[i],p[i+1]))return false;
        for(const u of this.used)if(Math.abs(u.o.x-o.x)<400&&Math.abs(u.o.y-o.y)<400&&u.pokes(o,ca,sa))return false;}
      for(const u of this.used)if(u.o.t==='belt'&&Math.abs(u.o.x-o.x)<400&&Math.abs(u.o.y-o.y)<400){const a=-(u.o.a||0)*Math.PI/180;if(s.pokes(u.o,Math.cos(a),Math.sin(a)))return false;}}
    return true;}
  anyIn(lx,ly,ux,uy){const {c1,c2,box,root}=this.tree;let n=0;if(root>=0)STACK[n++]=root;
    while(n){const i=STACK[--n],k=i*4;if(lx-box[k+2]>0||ly-box[k+3]>0||box[k]-ux>0||box[k+1]-uy>0)continue;if(c1[i]<0)return true;STACK[n++]=c1[i];STACK[n++]=c2[i];}
    return false;}

  box(x0,y0,c0,s0,x1,y1,c1,s1){const b=this.d.ball,r=b.r;
    if(this.round){this.lx=Math.min(x0-r,x1-r);this.ly=Math.min(y0-r,y1-r);this.ux=Math.max(x0+r,x1+r);this.uy=Math.max(y0+r,y1+r);return;}
    let lx=Infinity,ly=Infinity,ux=-Infinity,uy=-Infinity;
    for(let i=0;i<b.n;i++){const vx=b.vx[i],vy=b.vy[i],ax=x0+(c0*vx-s0*vy),ay=y0+(s0*vx+c0*vy),bx=x1+(c1*vx-s1*vy),by=y1+(s1*vx+c1*vy);
      if(ax<lx)lx=ax;if(bx<lx)lx=bx;if(ax>ux)ux=ax;if(bx>ux)ux=bx;if(ay<ly)ly=ay;if(by<ly)ly=by;if(ay>uy)uy=ay;if(by>uy)uy=by;}
    this.lx=lx-r;this.ly=ly-r;this.ux=ux+r;this.uy=uy+r;}
  pose(){ // a round present looks the same at every angle, so skip its sin and cos
    if(this.round){this.px=this.cx;this.py=this.cy;return;}
    const c=Math.cos(this.angle),s=Math.sin(this.angle),d=this.d;this.cos=c;this.sin=s;this.px=this.cx-(c*d.lcx-s*d.lcy);this.py=this.cy-(s*d.lcx+c*d.lcy);}
  sweepTo(t){if(this.t0<t&&1-this.t0>Number.MIN_VALUE){const k=(t-this.t0)/(1-this.t0);
    this.c0x=(1-k)*this.c0x+k*this.cx;this.c0y=(1-k)*this.c0y+k*this.cy;this.a0=(1-k)*this.a0+k*this.angle;this.t0=t;}}

  findContacts(){const {c1,c2,box,fx,root}=this.tree,lx=this.fx0,ly=this.fy0,ux=this.fx1,uy=this.fy1;let n=0;STACK[n++]=root;
    while(n){const i=STACK[--n],k=i*4;if(lx-box[k+2]>0||ly-box[k+3]>0||box[k]-ux>0||box[k+1]-uy>0)continue;
      if(c1[i]>=0){STACK[n++]=c1[i];STACK[n++]=c2[i];continue;}
      const f=fx[i];if(f.con)continue;const c=this.pool.pop()||new Contact();c.f=f;f.con=c;c.touching=false;c.m.n=c.old.n=0;c.ballB=this.round&&f.s.poly;this.live[this.nLive++]=c;}}

  update(c){ // refresh one contact; report it if it just began
    const m=c.old;c.old=c.m;c.m=m;const f=c.f,was=c.touching;m.n=0;
    if(!(f.lx-this.ux>0||f.ly-this.uy>0||this.lx-f.ux>0||this.ly-f.uy>0)){
      if(this.round){if(f.s.poly)this.circleOnPoly(m,f);else this.circles(m,f);}
      else{XA.px=this.px;XA.py=this.py;XA.cos=this.cos;XA.sin=this.sin;const b=f.body;XB.px=b.cx;XB.py=b.cy;XB.cos=b.cos;XB.sin=b.sin;
        if(f.s.poly)collidePolygons(m,this.d.ball,XA,f.s,XB);else this.polyOnCircle(m,f);}
      const o=c.old;if(m.n){this.carry(m.p0,o);if(m.n>1)this.carry(m.p1,o);}}
    const now=c.touching=m.n>0;
    if(now!==was){if(now){this.touch.push(c);this.begin(f);}else this.touch.splice(this.touch.indexOf(c),1);}}
  carry(p,o){p.ni=0;p.ti=0;if(o.n&&o.p0.key===p.key){p.ni=o.p0.ni;p.ti=o.p0.ti;}else if(o.n>1&&o.p1.key===p.key){p.ni=o.p1.ni;p.ti=o.p1.ti;}}
  begin(f){if(this.nHits<4096)this.hits[this.nHits++]=f.body.index;
    if(f.flag===GOAL)this.won=true;
    else if(f.flag===BELT&&this.d.isBall){if(!this.prevW){this.prevW=this.w;return;} // the game's own spin fix for round presents on belts
      if(Math.round(this.prevW*10)/10==Math.round(this.w*10)/10)this.w=0;this.prevW=this.w;}}
  circles(m,f){const b=f.body,s=f.s,x=b.cx+(b.cos*s.vx[0]-b.sin*s.vy[0]),y=b.cy+(b.sin*s.vx[0]+b.cos*s.vy[0]),dx=x-this.px,dy=y-this.py,r=this.d.ball.r+s.r;
    if(dx*dx+dy*dy>r*r)return;m.type=CIRCLES;m.px=0;m.py=0;m.nx=m.ny=0;m.n=1;m.p0.lx=s.vx[0];m.p0.ly=s.vy[0];m.p0.key=0;}
  circleOnPoly(m,f){const b=f.body,x=this.px-b.cx,y=this.py-b.cy;this.facePoint(m,f.s,this.d.ball.r,x*b.cos+y*b.sin,x*-b.sin+y*b.cos,0,0);}
  polyOnCircle(m,f){const b=f.body,s=f.s,x=b.cx+(b.cos*s.vx[0]-b.sin*s.vy[0])-this.px,y=b.cy+(b.sin*s.vx[0]+b.cos*s.vy[0])-this.py;
    this.facePoint(m,this.d.ball,s.r,x*this.cos+y*this.sin,x*-this.sin+y*this.cos,s.vx[0],s.vy[0]);}
  facePoint(m,p,cr,x,y,lx,ly){const r=p.r+cr,n=p.n,vx=p.vx,vy=p.vy;let k=0,sep=-Number.MAX_VALUE;
    for(let i=0;i<n;i++){const s=p.nx[i]*(x-vx[i])+p.ny[i]*(y-vy[i]);if(s>r)return;if(s>sep){sep=s;k=i;}}
    const j=k+1<n?k+1:0,ax=vx[k],ay=vy[k],bx=vx[j],by=vy[j];let nx=p.nx[k],ny=p.ny[k],px,py;
    if(sep<Number.MIN_VALUE){px=.5*(ax+bx);py=.5*(ay+by);}
    else{
      if((x-ax)*(bx-ax)+(y-ay)*(by-ay)<=0){nx=x-ax;ny=y-ay;if(nx*nx+ny*ny>r*r)return;px=ax;py=ay;}
      else if((x-bx)*(ax-bx)+(y-by)*(ay-by)<=0){nx=x-bx;ny=y-by;if(nx*nx+ny*ny>r*r)return;px=bx;py=by;}
      else{px=.5*(ax+bx);py=.5*(ay+by);if((x-px)*nx+(y-py)*ny>r)return;}
      const l=Math.sqrt(nx*nx+ny*ny);if(l>=Number.MIN_VALUE){const q=1/l;nx*=q;ny*=q;}}
    m.n=1;m.type=FACE_A;m.nx=nx;m.ny=ny;m.px=px;m.py=py;m.p0.lx=lx;m.p0.ly=ly;m.p0.key=0;}

  // ---- contact solver. sg is +1 when the present is Box2D's body B, -1 when it is body A ----
  prepare(c){
    const m=c.m,f=c.f,b=f.body,d=this.d,ballB=c.ballB,rb=d.ball.r,rs=f.s.r,px=this.px,py=this.py,co=this.cos,si=this.sin;let nx,ny,x0,y0,x1=0,y1=0;
    if(m.type===CIRCLES){const bx=b.cx+b.cos*m.p0.lx-b.sin*m.p0.ly,by=b.cy+b.sin*m.p0.lx+b.cos*m.p0.ly,dx=bx-px,dy=by-py,q=dx*dx+dy*dy;
      if(q>0){const l=Math.sqrt(q);nx=dx/l;ny=dy/l;}else{nx=1;ny=0;}
      x0=.5*(px+rb*nx+(bx-rs*nx));y0=.5*(py+rb*ny+(by-rs*ny));}
    else{ // the reference face belongs to A or B; the points to the other one
      const faceBall=(m.type===FACE_A)!==ballB,ra=faceBall?rb:rs,ro=faceBall?rs:rb;
      const fc=faceBall?co:b.cos,fs=faceBall?si:b.sin,fx=faceBall?px:b.cx,fy=faceBall?py:b.cy,oc=faceBall?b.cos:co,os=faceBall?b.sin:si,ox=faceBall?b.cx:px,oy=faceBall?b.cy:py;
      nx=fc*m.nx-fs*m.ny;ny=fs*m.nx+fc*m.ny;const qx=fx+fc*m.px-fs*m.py,qy=fy+fs*m.px+fc*m.py;
      let x=ox+oc*m.p0.lx-os*m.p0.ly,y=oy+os*m.p0.lx+oc*m.p0.ly,k=.5*(ra-(x-qx)*nx-(y-qy)*ny-ro);x0=x+k*nx;y0=y+k*ny;
      if(m.n>1){x=ox+oc*m.p1.lx-os*m.p1.ly;y=oy+os*m.p1.lx+oc*m.p1.ly;k=.5*(ra-(x-qx)*nx-(y-qy)*ny-ro);x1=x+k*nx;y1=y+k*ny;}
      if(m.type===FACE_B){nx=-nx;ny=-ny;}}
    c.nx=nx;c.ny=ny;c.n=m.n;this.preparePoint(c,c.s0,m.p0,x0,y0);
    if(m.n>1){this.preparePoint(c,c.s1,m.p1,x1,y1);const r1=c.s0.rx*ny-c.s0.ry*nx,r2=c.s1.rx*ny-c.s1.ry*nx,im=d.im,iI=d.iI;
      const k11=im+iI*r1*r1,k22=im+iI*r2*r2,k12=im+iI*r1*r2;
      if(k11*k11<100*(k11*k22-k12*k12)){c.k11=k11;c.k12=k12;c.k22=k22;let det=k11*k22-k12*k12;if(det!==0)det=1/det;c.i11=det*k22;c.i12=-det*k12;c.i22=det*k11;}else c.n=1;}}
  preparePoint(c,s,p,x,y){const d=this.d,nx=c.nx,ny=c.ny,rx=x-this.cx,ry=y-this.cy;s.rx=rx;s.ry=ry;s.ni=p.ni;s.ti=p.ti;
    let rn=rx*ny-ry*nx;rn*=rn;s.nm=1/(d.im+d.iI*rn);s.em=1/(d.m*d.im+d.m*d.iI*rn);let rt=rx*-nx-ry*ny;rt*=rt;s.tm=1/(d.im+d.iI*rt);
    let tx,ty;if(c.ballB){tx=this.vx-this.w*ry-c.f.body.vx;ty=this.vy+this.w*rx;}else{tx=c.f.body.vx-this.vx+this.w*ry;ty=-this.vy-this.w*rx;}
    const v=nx*tx+ny*ty;s.bias=v<-1?-c.f.restitution*v:0;}
  warm(c,s){const {im,iI}=this.d,sg=c.ballB?1:-1;s.ni*=this.ratio;s.ti*=this.ratio;const x=s.ni*c.nx+s.ti*c.ny,y=s.ni*c.ny+s.ti*-c.nx;
    this.w+=sg*(iI*(s.rx*y-s.ry*x));this.vx+=sg*(im*x);this.vy+=sg*(im*y);}
  solveVelocity(c){
    const {im,iI}=this.d,B=c.ballB,sg=B?1:-1,sv=c.f.body.vx,nx=c.nx,ny=c.ny,fr=c.f.friction,a=c.s0;let vx=this.vx,vy=this.vy,w=this.w;
    for(let i=0;i<c.n;i++){const s=i?c.s1:a;let dx,dy;if(B){dx=vx-w*s.ry-sv;dy=vy+w*s.rx;}else{dx=sv-vx+w*s.ry;dy=-vy-w*s.rx;}
      const max=fr*s.ni,t=s.ti-s.tm*(dx*ny+dy*-nx),ti=t<-max?-max:t>max?max:t,l=ti-s.ti,x=l*ny,y=l*-nx;
      vx+=sg*(im*x);vy+=sg*(im*y);w+=sg*(iI*(s.rx*y-s.ry*x));s.ti=ti;}
    if(c.n===1){let dx,dy;if(B){dx=vx-w*a.ry-sv;dy=vy+w*a.rx;}else{dx=sv-vx+w*a.ry;dy=-vy-w*a.rx;}
      let ni=a.ni-a.nm*(dx*nx+dy*ny-a.bias);ni=ni>0?ni:0;const l=ni-a.ni,x=l*nx,y=l*ny;vx+=sg*(im*x);vy+=sg*(im*y);w+=sg*(iI*(a.rx*y-a.ry*x));a.ni=ni;}
    else{const b=c.s1,ax=a.ni,ay=b.ni;let dx,dy,ex,ey;
      if(B){dx=vx-w*a.ry-sv;dy=vy+w*a.rx;ex=vx-w*b.ry-sv;ey=vy+w*b.rx;}else{dx=sv-vx+w*a.ry;dy=-vy-w*a.rx;ex=sv-vx+w*b.ry;ey=-vy-w*b.rx;}
      let bx=dx*nx+dy*ny-a.bias,by=ex*nx+ey*ny-b.bias;bx-=c.k11*ax+c.k12*ay;by-=c.k12*ax+c.k22*ay;
      let x=-(c.i11*bx+c.i12*by),y=0,ok=false;
      if(x>=0){y=-(c.i12*bx+c.i22*by);ok=y>=0;}
      if(!ok){x=-a.nm*bx;y=0;ok=x>=0&&c.k12*x+by>=0;}
      if(!ok){x=0;y=-b.nm*by;ok=y>=0&&c.k12*y+bx>=0;}
      if(!ok){x=y=0;ok=bx>=0&&by>=0;}
      if(ok){const p=x-ax,q=y-ay,px=p*nx,py=p*ny,qx=q*nx,qy=q*ny;vx+=sg*(im*(px+qx));vy+=sg*(im*(py+qy));w+=sg*(iI*(a.rx*py-a.ry*px+b.rx*qy-b.ry*qx));a.ni=x;b.ni=y;}}
    this.vx=vx;this.vy=vy;this.w=w;}
  solvePosition(c,min){
    const m=c.m,b=c.f.body,d=this.d,R=d.ball.r+c.f.s.r,sg=c.ballB?1:-1,px=this.px,py=this.py,co=this.cos,si=this.sin;let nx,ny,x0,y0,s0,x1=0,y1=0,s1=0;
    if(m.type===CIRCLES){const bx=b.cx+(b.cos*m.p0.lx-b.sin*m.p0.ly),by=b.cy+(b.sin*m.p0.lx+b.cos*m.p0.ly),dx=bx-px,dy=by-py,q=dx*dx+dy*dy;
      if(q>0){const l=Math.sqrt(q);nx=dx/l;ny=dy/l;}else{nx=1;ny=0;}x0=.5*(px+bx);y0=.5*(py+by);s0=dx*nx+dy*ny-R;}
    else{const faceBall=(m.type===FACE_A)!==c.ballB,fc=faceBall?co:b.cos,fs=faceBall?si:b.sin,fx=faceBall?px:b.cx,fy=faceBall?py:b.cy,oc=faceBall?b.cos:co,os=faceBall?b.sin:si,ox=faceBall?b.cx:px,oy=faceBall?b.cy:py;
      nx=fc*m.nx-fs*m.ny;ny=fs*m.nx+fc*m.ny;const qx=fx+(fc*m.px-fs*m.py),qy=fy+(fs*m.px+fc*m.py);
      x0=ox+(oc*m.p0.lx-os*m.p0.ly);y0=oy+(os*m.p0.lx+oc*m.p0.ly);s0=(x0-qx)*nx+(y0-qy)*ny-R;
      if(c.n>1){x1=ox+(oc*m.p1.lx-os*m.p1.ly);y1=oy+(os*m.p1.lx+oc*m.p1.ly);s1=(x1-qx)*nx+(y1-qy)*ny-R;}
      if(m.type===FACE_B){nx=-nx;ny=-ny;}}
    for(let i=0;i<c.n;i++){const s=i?s1:s0;min=min<s?min:s;const e=.2*(s+SLOP);if(e>=0)continue; // no overlap, nothing to push
      const rx=(i?x1:x0)-this.cx,ry=(i?y1:y0)-this.cy,p=-(i?c.s1:c.s0).em*(e<-.2?-.2:e),x=p*nx,y=p*ny;
      this.cx+=sg*(d.m*d.im*x);this.cy+=sg*(d.m*d.im*y);this.angle+=sg*(d.m*d.iI*(rx*y-ry*x));this.pose();}
    return min;}

  // One 60th of a second. False if the real game would freeze here.
  step(){
    const d=this.d,torque=(this.px-this.cx)*GRAVITY;if(!this.awake){this.awake=true;this.sleep=0;}
    if(this.fresh){this.findContacts();this.fresh=false;}
    // refresh contacts, dropping those whose boxes have parted
    {const live=this.live,box=this.tree.box;let n=0;for(let i=0;i<this.nLive;i++){const c=live[i],k=c.f.leaf*4;
      if(this.fx0-box[k+2]>0||this.fy0-box[k+3]>0||box[k]-this.fx1>0||box[k+1]-this.fy1>0){if(c.touching)this.touch.splice(this.touch.indexOf(c),1);c.f.con=null;this.pool.push(c);continue;}
      live[n++]=c;this.update(c);}
     this.nLive=n;}
    // move
    const touch=this.touch,nt=touch.length;
    this.vy+=DT*(d.im*GRAVITY);this.w+=DT*d.iI*torque;
    if(nt){for(let i=0;i<nt;i++)this.prepare(touch[i]);
      for(let i=0;i<nt;i++){const c=touch[i];this.warm(c,c.s0);if(c.n>1)this.warm(c,c.s1);}
      for(let k=0;k<8;k++)for(let i=0;i<nt;i++)this.solveVelocity(touch[i]);
      for(let i=0;i<nt;i++){const c=touch[i],m=c.m;m.p0.ni=c.s0.ni;m.p0.ti=c.s0.ti;if(c.n>1){m.p1.ni=c.s1.ni;m.p1.ti=c.s1.ti;}}}
    const tx=DT*this.vx,ty=DT*this.vy;if(tx*tx+ty*ty>4){const k=1/Math.sqrt(this.vx*this.vx+this.vy*this.vy);this.vx=this.vx*k*MAXV;this.vy=this.vy*k*MAXV;}
    const turn=DT*this.w;if(turn*turn>MAXR*MAXR)this.w=(this.w<0?-MAXR:MAXR)*INV_DT;
    this.c0x=this.cx;this.c0y=this.cy;this.a0=this.angle;const cos0=this.cos,sin0=this.sin,x0=this.px,y0=this.py;
    this.cx+=DT*this.vx;this.cy+=DT*this.vy;this.angle+=DT*this.w;this.pose();
    if(nt)for(let k=0;k<8;k++){let min=0;for(let i=0;i<nt;i++)min=this.solvePosition(touch[i],min);if(min>-1.5*SLOP)break;}
    this.ratio=INV_DT*DT;
    if(Math.abs(this.w)>SLEEP_W||this.vx*this.vx+this.vy*this.vy>SLEEP_V)this.sleep=0;
    else if((this.sleep+=DT)>=.5){this.awake=false;this.vx=this.vy=this.w=0;this.x=this.px*SCALE;this.y=this.py*SCALE;return true;}
    // new boxes, new neighbours
    this.box(x0,y0,cos0,sin0,this.px,this.py,this.cos,this.sin);
    if(!(this.fx0<=this.lx&&this.fy0<=this.ly&&this.ux<=this.fx1&&this.uy<=this.fy1)){const ex=EXT+2*Math.abs(this.px-x0),ey=EXT+2*Math.abs(this.py-y0);
      this.fx0=this.lx-ex;this.fy0=this.ly-ey;this.fx1=this.ux+ex;this.fy1=this.uy+ey;this.findContacts();}
    this.ca=cos0;this.sa=sin0;this.slack=.5*this.far*Math.abs(this.angle-this.a0);
    const ok=this.nLive===0||this.impacts();this.x=this.px*SCALE;this.y=this.py*SCALE;return ok;}

  // Stop at the first thing hit within the step, so nothing is tunnelled through.
  impacts(){
    const live=this.live,n=this.nLive;let clear=true;
    for(let i=0;i<n;i++){const c=live[i];if(c.touching||this.misses(c.f))c.toi=1;else{c.toi=-1;clear=false;}}
    if(clear)return true;
    this.t0=0;for(let i=0;i<n;i++)live[i].f.body.t0=0;
    for(let g=1;;g++){if(g>200)return false;
      let first=null,min=1;
      for(let i=0;i<n;i++){const c=live[i];let t=c.toi;
        if(t<0){if(c.touching)t=1;else{const b=c.f.body;let t0=this.t0;if(t0<b.t0){t0=b.t0;this.sweepTo(t0);}else if(b.t0<t0)b.sweepTo(t0);
          t=this.misses(c.f)?1:this.impact(c);if(t>0&&t<1)t=(1-t)*t0+t;}c.toi=t;}
        if(Number.MIN_VALUE<t&&t<min){first=c;min=t;}}
      if(!first)return true;
      first.f.body.advance(min);this.sweepTo(min);this.cx=this.c0x;this.cy=this.c0y;this.angle=this.a0;this.pose();this.ca=this.cos;this.sa=this.sin;this.slack=0;
      this.update(first);first.toi=-1;}}
  impact(c){const d=this.d,b=c.f.body,me=c.ballB?SB:SA,it=c.ballB?SA:SB;
    me.s=d.ball;me.lcx=d.lcx;me.lcy=d.lcy;me.c0x=this.c0x;me.c0y=this.c0y;me.cx=this.cx;me.cy=this.cy;me.a0=this.a0;me.a=this.angle;
    it.s=c.f.s;it.lcx=0;it.lcy=0;it.c0x=b.c0x;it.c0y=b.c0y;it.cx=b.cx;it.cy=b.cy;it.a0=b.a0;it.a=b.a;return timeOfImpact();}
  // Certain not to reach this shape during the step: its whole path stays outside one face (or the box).
  misses(f){const R=this.reach+f.s.r,x0=this.c0x,y0=this.c0y,x1=this.cx,y1=this.cy,r=this.reach;
    if((x0<x1?x0:x1)-r>f.ux||(x0>x1?x0:x1)+r<f.lx||(y0<y1?y0:y1)-r>f.uy||(y0>y1?y0:y1)+r<f.ly)return true;
    const {wx,wy,wnx,wny}=f;if(!f.s.poly)return false;
    for(let i=0;i<f.s.n;i++){const a=wnx[i],b=wny[i],k=a*wx[i]+b*wy[i];const d0=a*x0+b*y0-k,d1=a*x1+b*y1-k;if(d0>R&&d1>R)return true;
      // a square reaches less far than its corners unless it turns one towards the face
      if(!this.round&&d0>0&&d1>0){if(Math.min(d0,d1)-Math.max(this.toward(-a,-b,this.ca,this.sa),this.toward(-a,-b,this.cos,this.sin))-this.slack>R-this.far)return true;}}
    return false;}
  toward(x,y,c,s){const b=this.d.ball,lx=x*c+y*s,ly=-x*s+y*c;let m=-Infinity;for(let i=0;i<b.n;i++){const v=(b.vx[i]-this.d.lcx)*lx+(b.vy[i]-this.d.lcy)*ly;if(v>m)m=v;}return m;}
  // 'b0','b1'.. for placed blocks, 'c0','c1'.. for candy canes, undefined for the dropper and the bag
  name(i){return i>=this.levelN?'b'+(i-this.levelN):i>1?'c'+(i-2):undefined;}
}
module.exports={Fast};
