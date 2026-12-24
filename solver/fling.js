// npm run fling -- <level> [maxSeconds] [seed]  "Fling it far, still get it in": staged beam search.
// 1) aim a spring (or a belt, if the level has no springs) for the longest throw  2) add blocks only along the path the ball really takes.
const {app}=require('./harness'),{Fast}=require('./fast');const fs=require('fs');
const L=+process.argv[2],LIM=(+process.argv[3]||20)*1000,start=Date.now(),el=()=>Date.now()-start;
let seed=+process.argv[4]||12345;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};const R=(a,b)=>a+(b-a)*rnd();
const world=new Fast(L),d=app.config.Levels[L-1],TX=d.target.relX*1600,TY=d.target.relY*900-60,BX=d.ball.relX*1600,BY=d.ball.relY*900;
const STOCK={spring:d.springs.length,belt:d.conveyorBelts.length};
let sims=0;const path=new Float64Array(1440);
// every block must sit on the visible board, where a player could drop it
const onBoard=o=>o.x>=60&&o.x<=1540&&o.y>=60&&o.y<=840;
// r.path is x0,y0,x1,y1.. and r.n the number of points
function play(blocks){
  if(!blocks.every(onBoard))return null;
  const w=world;if(!w.load(blocks))return null;
  sims++;const seq=[];let near=Infinity,far=0,farAt=0,sx=NaN,sy=NaN,n=0,h=0,win=false,f=1;
  for(;f<=720;f++){
    if(!w.step())return null;
    for(;h<w.nHits;h++){const k=w.name(w.hits[h]);if(k&&seq.at(-1)!==k)seq.push(k);}
    const x=w.x,y=w.y,q=(x-TX)*(x-TX)+(y-TY)*(y-TY);path[n++]=x;path[n++]=y;if(q<near)near=q;
    // how far off course: sideways distance from the bag, plus height gained above the dropper (off screen barely counts extra)
    const off=Math.min(Math.abs(x-TX),1250)+.5*Math.min(250,Math.max(0,BY-y));if(off>far){far=off;farAt=f-1;}
    if(w.won){win=true;break;}
    if(y>1000||x<-250||x>1850||!w.awake)break;
    if(f%90===0){if((x-sx)*(x-sx)+(y-sy)*(y-sy)<4)break;sx=x;sy=y;}}
  return {win,path:path.slice(0,n),n:n/2,seq,near:win?0:Math.sqrt(near),far,farAt,f:win?f:n/2};}
const at=(r,i)=>[r.path[2*i],r.path[2*i+1]],points=r=>Array.from({length:r.n},(_,i)=>at(r,i));

const used=(r,bl)=>bl.every((_,i)=>r.seq.includes('b'+i));
const value=(r)=>(r.win?3000:-r.near*1.5)+r.far;
const block=(t,x,y)=>({t,x:+Math.min(1540,Math.max(60,x)).toFixed(2),y:+Math.min(840,Math.max(60,y)).toFixed(2),a:+(rnd()<.2?0:R(-1,1)*(t==='spring'?55:25)).toFixed(2),...(t==='belt'?{dir:rnd()<.5?1:-1}:{})});
// keep the best few, but not many copies of the same idea
function prune(list,n){const seen={},out=[];for(const c of list.sort((a,b)=>b.v-a.v)){const q=at(c.r,Math.min(c.r.n-1,c.r.farAt+25));
  const k=c.bl.map(o=>o.t[0]+Math.round(o.x/90)+'.'+Math.round(o.y/90)).join()+'|'+Math.round(q[0]/150)+'.'+Math.round(q[1]/150);
  if(!seen[k]){seen[k]=1;out.push(c);if(out.length===n)break;}}return out;}
let best=null;
const consider=(bl,r)=>{if(!r||!r.win||!used(r,bl))return;if(best&&r.far<=best.r.far+1)return;
  for(let i=0;i<8;i++){const q=play(bl.map(o=>({...o,x:o.x+R(-.003,.003),y:o.y+R(-.003,.003),a:o.a?o.a+R(-.003,.003):0})));if(!q||!q.win||q.seq.join()!==r.seq.join())return;}
  best={bl,r};console.log(`${(el()/1000).toFixed(0)}s win: ${Math.round(r.far)}px off course, ${bl.length} blocks, ${r.seq.length} hits, ${sims} sims`);};

// stage 1: the launch
const fall=points(play([])).filter(p=>p[1]>BY+90&&p[1]<820);
let beam=[];
for(let i=0;i<2500&&el()<LIM*.15;i++){const p=fall[rnd()*fall.length|0]||[BX,BY+250];const t=STOCK.spring?'spring':'belt',w=t==='spring'?45:130;const bl=[block(t,p[0]+R(-w,w),p[1]+R(20,70))];const r=play(bl);
  if(r&&used(r,bl)){beam.push({bl,r,v:r.far});consider(bl,r);if(beam.length>=400)beam=prune(beam,24);}}
beam=prune(beam,24);
console.log('best throw',Math.round(beam[0].r.far),'px off course');
// stages 2..4: catch it on the way and send it home
for(let depth=2;depth<=STOCK.spring+STOCK.belt&&el()<LIM;depth++){
  let next=[];const until=el()+(LIM*.85-el())/(STOCK.spring+STOCK.belt-depth+1);
  for(let i=0;el()<until;i++){const c=beam[i%beam.length];
    const types=['spring','belt'].filter(t=>c.bl.filter(o=>o.t===t).length<STOCK[t]);
    const t=types[rnd()*types.length|0],n=c.r.n,p=at(c.r,Math.min(n-1,Math.floor(R(Math.min(c.r.farAt,n*.3),n))));
    if(p[0]<0||p[0]>1600||p[1]<0||p[1]>880)continue;
    const bl=[...c.bl,block(t,p[0]+R(-1,1)*(t==='spring'?45:130),p[1]+R(15,95))];const r=play(bl);
    if(r&&used(r,bl)&&r.far>best?.r.far*.6|0){next.push({bl,r,v:value(r)});consider(bl,r);if(next.length>=400)next=prune(next,24);}}
  beam=prune([...next,...beam],24);console.log('depth',depth,'done,',sims,'sims');}
// some levels win too rarely to find from scratch: then start from the saved solutions and push those further off course
if(!best){const known=JSON.parse(fs.readFileSync(__dirname+'/../overlay/solutions.json')).find(s=>s.level===L);
  beam=['min','easy','trick','speed'].filter(k=>known[k]).map(k=>{const bl=known[k].map(o=>({a:0,...o})),r=play(bl);if(r)consider(bl,r);return {bl,r,v:r&&value(r)};}).filter(c=>c.r&&c.r.win);}
// polish: nudge the best ones
const pool=best?[{bl:best.bl,r:best.r,v:value(best.r)},...beam.slice(0,5)]:beam.slice(0,6);
for(let i=0;pool.length&&el()<LIM;i++){const c=pool[i%pool.length],z=Math.pow(10,-2*rnd()),k=rnd()*c.bl.length|0;
  const bl=c.bl.map((o,n)=>n!==k?o:{...o,x:+(o.x+R(-1,1)*60*z).toFixed(2),y:+(o.y+R(-1,1)*60*z).toFixed(2),a:+((o.a||0)+R(-1,1)*20*z).toFixed(2)});
  const r=play(bl);if(!r||!used(r,bl))continue;consider(bl,r);const v=value(r);if(v>c.v){c.bl=bl;c.r=r;c.v=v;}}
console.log(`total ${(el()/1000).toFixed(0)}s, ${sims} sims, ${(el()/sims).toFixed(2)}ms each`);
if(best){fs.writeFileSync(`${__dirname}/../results/fling_${L}.json`,JSON.stringify({blocks:best.bl,far:best.r.far,hits:best.r.seq.length,seq:best.r.seq,path:points(best.r).map(p=>p.map(Math.round))}));
  const xs=points(best.r).map(p=>p[0]),ys=points(best.r).map(p=>p[1]);console.log('best',JSON.stringify(best.bl),best.r.seq.join(' '),'x',Math.min(...xs)|0,Math.max(...xs)|0,'y',Math.min(...ys)|0,'bag',TX,'secs',(best.r.f/60).toFixed(1));}
else console.log('no win');
