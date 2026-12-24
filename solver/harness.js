// Runs the unmodified Present Bounce source (levels, bodies, Box2D) headlessly.
const fs=require('fs'),path=require('path'),vm=require('vm');
const JS=path.join(__dirname,'../game/static/scenes/presentbounce/js');
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);}
const files={},prov={};
for(const f of walk(JS)){ if(!f.endsWith('.js')||/\/(deps|all)\.js$/.test(f))continue;
  const src=fs.readFileSync(f,'utf8');
  const p=[...src.matchAll(/^goog\.provide\(['"](.+?)['"]\)/gm)].map(m=>m[1]);
  const r=[...src.matchAll(/^goog\.require\(['"](.+?)['"]\)/gm)].map(m=>m[1]);
  files[f]={src,r}; p.forEach(x=>prov[x]=f);}
const chain=new Proxy(function(){}, {get:(t,k)=>k===Symbol.toPrimitive?()=>'' : k==='0'?{getTotalLength:()=>813,style:{}}:chain, apply:()=>chain});
const el=()=>({style:{},className:'',innerHTML:''});
const ctx={console,Math,Date,Number,setTimeout:()=>0,clearTimeout(){},requestAnimationFrame:()=>0,cancelAnimationFrame(){},gtag(){},
  $:()=>chain,document:{createElement:el},location:{search:''},santaApp:{fire(){}}};
ctx.window=ctx; vm.createContext(ctx);
ctx.goog={provide(n){let o=ctx;for(const k of n.split('.'))o=o[k]||(o[k]={});},require(){}, inherits(c,p){Object.setPrototypeOf(c.prototype,p.prototype);c.prototype.constructor=c;c.superClass_=p.prototype;},isDef:x=>x!==undefined,DEBUG:false,
 base(){throw new Error('goog.base');}};
const done=new Set(),missing=new Set();
function load(ns){const f=prov[ns]; if(!f){missing.add(ns);return;} if(done.has(f))return; done.add(f); files[f].r.forEach(load); let src=files[f].src;
  // The shipped game can loop forever here (queue.size is undefined). Same physics, but throw instead of freezing.
  if(f.endsWith('b2World.js')){const k="var toi2 = this._SolveTOI2(step);";if(!src.includes(k))throw 'patch';src=src.replace(k,"if(++__n>200)throw new Error('HANG');"+k).replace(/while \(true\) \{\s*if\(\+\+__n/,m=>'var __n=0;'+m);}
  vm.runInContext(src,ctx,{filename:f});}
ctx.goog.array={remove(a,x){const i=a.indexOf(x);if(i>=0)a.splice(i,1);return i>=0;}};
ctx.goog.structs={Queue:class{constructor(){this.q=[];}enqueue(x){this.q.push(x);}dequeue(){return this.q.shift();}isEmpty(){return !this.q.length;}clear(){this.q=[];}getCount(){return this.q.length;}}};
ctx.goog.abstractMethod=()=>{throw new Error('abstract');};
['Box2D.Consts','app.world.Level'].forEach(load); load('app.config.Levels');
ctx.app.InputEvent={START:'s',MOVE:'m',END:'e'};ctx.app.shared={utils:{animWithClass(){}}};
// TRACKER-NOOP: allocation statistics and DOM drawing only, no physics effect
for(const k of ['trackCreate','trackGet','trackFree'])ctx.UsageTracker.prototype[k]=function(){};
// skip Box2D's object recycling: identical paths, about twice as fast
{const V=ctx.Box2D.Common.Math.b2Vec2,T=ctx.UsageTracker.dummyTracker;ctx.UsageTracker.get=()=>T;V.Get=(x,y)=>new V(x,y);V.Free=()=>{};}
const {app,b2}=ctx; app.world.LevelObject.prototype.draw=function(){};
const W=1600,H=900;
const view={sceneOffset:{left:0,top:0},viewportWidth:W,viewportHeight:H,width:W,height:H,scale:1};
class Sim{
  constructor(n){this.n=n;this.reset();} // n = 1..10
  reset(){const n=this.n; this.won=false; const d={reset(){},add(){},updateDrawersVisibility(){}};
    const game={level:n-1,getViewport:()=>view,paused:false};
    this.data=app.config.Levels[n-1];
    this.level=new app.world.Level(game,chain,this.data,()=>{this.won=true;},{off(){}},{countdown:1},d);
  }
  // o: {t:'belt'|'spring',x,y,a(deg),dir} ; returns false if the game would refuse the drop
  place(o){
    const T=o.t==='belt'?app.Constants.USER_OBJECT_TYPE_BELT:app.Constants.USER_OBJECT_TYPE_SPRING;
    const cfg=o.t==='belt'?{material:app.config.Materials.conveyorBelt,style:app.config.Styles.conveyorBelt}:{material:app.config.Materials.spring,style:app.config.Styles.spring};
    let err; this.level.onUserObjectDropped_(cfg,T,{x:o.x,y:o.y},e=>err=e);
    if(err)return false;
    const u=this.level.userObjects_.at(-1);u.o=o;
    if(o.t==='belt'&&o.dir===-1)u.onTapEnd();
    if(o.a){u.body_.SetPositionAndAngle(u.body_.GetPosition(),o.a*Math.PI/180);if(this.overlaps(u,o))return false;}
    return true;
  }
  // exact shape overlap for rotated blocks (the game itself collides them physically while rotating)
  overlaps(u,o){
    const all=[...this.level.levelObjects_,...this.level.userObjects_].filter(x=>x!==u);
    for(const b of all)for(const p of outline(b.body_))if(dist(o,p[0],p[1])<0)return true;
    const me=outline(u.body_);
    for(const v of this.level.userObjects_)if(v!==u&&v.o)for(const p of me)if(dist(v.o,p[0],p[1])<0)return true;
    return false;}
  clear(){for(const o of this.level.userObjects_)o.destroy(); this.level.userObjects_.length=0;}
  drop(maxFrames=900,trace){
    const L=this.level; this.won=false;
    const tgt=L.target_; tgt.registerForCollisions(tgt.onCollision_);
    L.dropBall(); let still=0,min=1e9; const touched=new Set();
    for(let f=1;f<=maxFrames;f++){
      try{L.onFrame(1/60);}catch(e){if(e.message!=='HANG')throw e;this.reset();return {win:false,f,end:'HANG'};}
      if(!L.ball_)return {win:this.won,f,end:'out'};
      const p=L.ball_.position(); if(trace)trace.push([+p.x.toFixed(1),+p.y.toFixed(1),+L.ball_.body_.GetAngle().toFixed(3)]);
      if(this.won){L.destroyBall();return {win:true,f};}
      if(!L.ball_.body_.IsAwake()){L.destroyBall();return {win:false,f,end:'sleep',p};}
      if(f%60===0){if(this._l&&f>60&&Math.hypot(p.x-this._l.x,p.y-this._l.y)<0.3){L.destroyBall();return {win:false,f,end:'stuck',p};}this._l=p;}
      if(p.y>1000||p.x<-900||p.x>2500){L.destroyBall();return {win:false,f,end:'out',p};}
    }
    L.destroyBall(); return {win:false,f:maxFrames,end:'timeout'};
  }
}
function outline(body){if(body._ol&&body._olA===body.GetAngle())return body._ol;const out=[];let n=body.GetFixtureList().GetFirstNode();
 while(n){const s=n.fixture.GetShape();const w=v=>{const p=body.GetWorldPoint(v);return[p.x*30,p.y*30];};
  if(s.GetVertices||s.m_vertices){const vs=(s.m_vertices||s.GetVertices()).map(w);const c=vs.length;for(let i=0;i<(c===2?1:c);i++){const a=vs[i],b=vs[(i+1)%c],m=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/4));for(let k=0;k<=m;k++)out.push([a[0]+(b[0]-a[0])*k/m,a[1]+(b[1]-a[1])*k/m]);}}
  else{const c=s.m_p,r=s.m_radius;for(let k=0;k<48;k++)out.push(w(new b2.Vec2(c.x+r*Math.cos(k*Math.PI/24),c.y+r*Math.sin(k*Math.PI/24))));}
  n=n.GetNextNode();}
 body._ol=out;body._olA=body.GetAngle();return out;}
// Fresh-world evaluation of a full placement list.
function run(n,blocks,trace,frames=1500){const s=new Sim(n);for(const o of blocks)if(!s.place(o))return {win:false,end:'INVALID',o};return s.drop(frames,trace);}
// fraction of wins when every block is independently jittered by up to +-r px (and +-ar deg if rotated)
function robust(n,blocks,r=2,trials=60,ar=1){let w=0;const s=new Sim(n);let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647*2-1;};
 for(let i=0;i<trials;i++){const j=blocks.map(o=>({...o,x:o.x+rnd()*r,y:o.y+rnd()*r,a:o.a?o.a+rnd()*ar:0}));if(j.every(o=>s.place(o))&&s.drop(1500).win)w++;s.clear();}return w/trials;}
// distance from point to a placed block's surface (px)
function dist(o,px,py){const a=-(o.a||0)*Math.PI/180,dx=px-o.x,dy=py-o.y;const x=Math.abs(dx*Math.cos(a)-dy*Math.sin(a)),y=dx*Math.sin(a)+dy*Math.cos(a);
 return o.t==='belt'?Math.hypot(Math.max(0,x-155),y)-35:Math.hypot(Math.max(0,x-37.5),Math.max(0,Math.abs(y)-41));}
// dense polyline of the ball centre
function dense(tr){const out=[];for(let i=0;i<tr.length;i++){if(i){const[a,b]=tr[i-1],[c,d]=tr[i];const m=Math.ceil(Math.hypot(c-a,d-b)/12);for(let k=1;k<m;k++)out.push([a+(c-a)*k/m,b+(d-b)*k/m]);}
 const l=out.at(-1);if(!l||Math.hypot(l[0]-tr[i][0],l[1]-tr[i][1])>4)out.push(tr[i]);}return out;}
function touches(o,path){for(const p of path)if(dist(o,p[0],p[1])<42)return true;return false;}
module.exports={run,robust,outline,dist,dense,touches,Sim,app,b2,missing,ctx};
