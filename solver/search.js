// npm run search -- <trick|speed> <level> <seconds> [seed]   One process, one level, hard time limit.
// Simulated annealing over block layouts, scored by running the game's own physics.
const {app}=require('./harness'),{Fast}=require('./fast');const fs=require('fs');
const [,,kind,Ls,secs,seedArg]=process.argv,L=+Ls;
const KNOWN=JSON.parse(fs.readFileSync(__dirname+'/../game/static/scenes/presentbounce/solutions.json')).find(s=>s.level===L);
let seed=(+seedArg||1)*7919+L*104729;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const gauss=()=>Math.sqrt(-2*Math.log(rnd()||1e-9))*Math.cos(6.283185*rnd());
const world=new Fast(L),d=app.config.Levels[L-1],STOCK={spring:d.springs.length,belt:d.conveyorBelts.length};
const TX=d.target.relX*1600,TY=d.target.relY*900-60,path=new Float64Array(2400);

// r.path is x0,y0,x1,y1.. and r.n the number of points
function play(blocks,max=1200){
  const w=world;if(!w.load(blocks))return null;
  const seq=[],lastAt={};let near=Infinity,off=0,climb=0,slow=0,end='time',lx=0,ly=0,sx=NaN,sy=NaN,n=0,h=0,f=1;
  for(;f<=max;f++){
    if(!w.step())return null;
    for(;h<w.nHits;h++){const k=w.name(w.hits[h]);if(!k)continue;if(seq.at(-1)!==k||f-(lastAt[k]||-99)>=12)seq.push(k);lastAt[k]=f;}
    const x=w.x,y=w.y,dx=x-TX,dy=y-TY,q=dx*dx+dy*dy;path[n++]=x;path[n++]=y;if(q<near)near=q;
    if(x<0||x>1600||y<-40)off++;if(f>1){if(y<ly)climb+=ly-y;if((x-lx)*(x-lx)+(y-ly)*(y-ly)<12.25)slow++;}
    if(w.won){end='win';break;}
    if(y>1000||x<-250||x>1850){end='out';break;}
    if(!w.awake){end='sleep';break;}
    if(f%60===0){if((x-sx)*(x-sx)+(y-sy)*(y-sy)<.09){end='stuck';break;}sx=x;sy=y;}
    lx=x;ly=y;}
  return {win:end==='win',end,f,seq,path:path.slice(0,n),n:n/2,near:Math.sqrt(near),off,climb,slow};}

const W=[1,.6,.35,.2,.1];
function trick(r,n){const c={};let v=0;for(const s of r.seq){c[s]=(c[s]||0)+1;v+=W[c[s]-1]||0;}
  const used=Object.keys(c).filter(k=>k[0]==='b').length,canes=Object.keys(c).length-used;
  v+=1.5*used+canes-(n-used)*1.5+Math.min(6,r.climb/900*1.5)-r.off/40-r.slow/45;
  return r.win?10+v:.4*v-Math.min(r.near,1200)/150;}
const speed=r=>r.win?1000-r.f:-r.near/10;
const value=(r,n)=>!r?-1e9:kind==='trick'?trick(r,n):speed(r);
const T0=kind==='trick'?1.6:25,T1=kind==='trick'?.08:.7;

const at=(r,i)=>[r.path[2*i],r.path[2*i+1]];
function random(t,p){const sp=t==='spring';return {t,x:p[0]+gauss()*(sp?25:110),y:p[1]+(sp?55:60)+gauss()*25,a:rnd()<.25?0:gauss()*(sp?28:16),...(sp?{}:{dir:rnd()<.5?1:-1})};}
function mutate(bl,r){const b=bl.map(o=>({...o}));const left=t=>STOCK[t]-b.filter(o=>o.t===t).length;const types=['spring','belt'].filter(t=>left(t)>0);
  const k=rnd();
  if(!b.length||(k<.17&&types.length)){if(!types.length)return b;const t=types[rnd()*types.length|0];b.push(random(t,r&&r.n?at(r,Math.floor(r.n*Math.pow(rnd(),.7))):[800,300]));}
  else if(k<.23&&b.length>1)b.splice(rnd()*b.length|0,1);
  else if(k<.28&&r){const i=rnd()*b.length|0;b[i]=random(b[i].t,at(r,rnd()*r.n|0));}
  else{const o=b[rnd()*b.length|0],z=Math.pow(10,-2.5*rnd());if(rnd()<.65){o.x+=gauss()*60*z;o.y+=gauss()*60*z;}if(rnd()<.55)o.a=(o.a||0)+gauss()*25*z;if(o.t==='belt'&&rnd()<.06)o.dir*=-1;}
  for(const o of b){o.x=+Math.min(1560,Math.max(40,o.x)).toFixed(2);o.y=+Math.min(840,Math.max(60,o.y)).toFixed(2);o.a=+(o.a||0).toFixed(2);if(Math.abs(o.a)>80)o.a=0;}
  return b;}
// Same win and same hits when everything shifts by a hair, so tiny float differences in a browser cannot break it.
function stable(bl,r){for(let i=0;i<10;i++){const q=play(bl.map(o=>({...o,x:o.x+gauss()*.003,y:o.y+gauss()*.003,a:o.a?o.a+gauss()*.003:0})));if(!q||!q.win||q.seq.join()!==r.seq.join()||Math.abs(q.f-r.f)>6)return false;}return true;}

const file=`${__dirname}/../results/${kind}_${L}.json`;let best=null;try{best=JSON.parse(fs.readFileSync(file));}catch(e){}
const start=Date.now(),lim=secs*1000;let sims=0,wins=0,runs=0;const el=()=>Date.now()-start;
const RUN=Math.max(20000,lim/6);
while(el()<lim){runs++;const t0=el();
  let cur=(runs===2&&best)?best.blocks:runs%2?(KNOWN.easy&&runs%4===3?KNOWN.easy:KNOWN.min):[];cur=cur.map(o=>({a:0,...o}));
  let r=play(cur),v=value(r,cur.length);sims++;
  while(el()<lim){const q=(el()-t0)/RUN;if(q>=1)break;const T=T0*Math.pow(T1/T0,q);
    const nb=mutate(cur,r),nr=play(nb);sims++;if(!nr)continue;const nv=value(nr,nb.length);if(nr.win)wins++;
    if(nr.win&&(!best||nv>best.v+1e-6)&&!(kind==='trick'&&new Set(nr.seq.filter(s=>s[0]==='b')).size<nb.length)&&stable(nb,nr)){
      best={level:L,v:nv,f:nr.f,hits:nr.seq.length,seq:nr.seq,off:nr.off,blocks:nb};fs.writeFileSync(file,JSON.stringify(best));}
    if(nv>=v||rnd()<Math.exp((nv-v)/T)){cur=nb;r=nr;v=nv;}}}
console.log(`${kind} L${L} ${Math.round(el()/1000)}s sims=${sims} (${(el()/sims).toFixed(2)}ms) wins=${wins} runs=${runs} best=`,best&&JSON.stringify({v:+best.v.toFixed(1),f:best.f,hits:best.hits,seq:best.seq.join(' '),n:best.blocks.length,off:best.off}));
