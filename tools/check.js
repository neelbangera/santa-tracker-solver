// npm run check -- [layouts per level] [seed]   Plays random layouts in fast.js and in the game's own physics,
// and compares every position, angle, hit and win exactly.
const fs=require('fs'),path=require('path');const {Sim,app}=require('../solver/harness'),{Fast}=require('../solver/fast');
const N=+process.argv[2]||100;let seed=+process.argv[3]||42;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
let hits=[];const P=app.world.Level.prototype,orig=P.onBeginContact_;
P.onBeginContact_=function(c){hits.push(c.GetFixtureA().GetBody(),c.GetFixtureB().GetBody());return orig.call(this,c);};
const res=(k,L)=>{try{return JSON.parse(fs.readFileSync(path.join(__dirname,`../results/${k}_${L}.json`))).blocks;}catch(e){return null;}};
const count={played:0,refused:0,stricter:0,frames:0,wins:0,frozen:0,asleep:0};let slow=0n,fast=0n;const now=process.hrtime.bigint;
const stop=(why,L,bl)=>{console.log(`MISMATCH level ${L}: ${why}\n${JSON.stringify(bl)}`);process.exit(1);};
for(let L=1;L<=10;L++){const w=new Fast(L),bases=['trick','speed','fling'].map(k=>res(k,L)).filter(Boolean),d=app.config.Levels[L-1],stock=[...d.springs.map(()=>'spring'),...d.conveyorBelts.map(()=>'belt')];
  for(let i=0;i<N;i++){let bl;
    if(i%3===2||!bases.length)bl=stock.filter(()=>rnd()<.8).map(t=>({t,x:100+rnd()*1400,y:80+rnd()*740,a:rnd()<.25?0:(rnd()-.5)*120,dir:rnd()<.5?1:-1}));
    else{const z=[0,.01,3,30,120][rnd()*5|0];bl=bases[i%bases.length].map(o=>({...o,x:o.x+(rnd()-.5)*z,y:o.y+(rnd()-.5)*z,a:(o.a||0)+(rnd()-.5)*z/3}));}
    let t=now();const s=new Sim(L),ok=bl.every(o=>s.place(o));let fr=[];const lv=s.level,ids=new Map();
    if(ok){[...lv.levelObjects_,...lv.userObjects_].forEach((o,k)=>ids.set(o.body_,k));s.won=false;hits=[];lv.dropBall();
      for(let f=0;f<720;f++){try{lv.onFrame(1/60);}catch(e){if(e.message!=='HANG')throw e;fr.push(null);break;}
        if(!lv.ball_)break;const p=lv.ball_.position(),b=lv.ball_.body_;fr.push([p.x,p.y,b.GetAngle(),s.won,b.IsAwake()]);if(s.won||!b.IsAwake()||p.y>1000||p.x<-900||p.x>2500)break;}}
    slow+=now()-t;t=now();const got=[],ok2=w.load(bl);
    if(ok2)for(let f=0;f<720;f++){if(!w.step()){got.push(null);break;}got.push([w.x,w.y,w.angle,w.won,w.awake]);if(w.won||!w.awake||w.y>1000||w.x<-900||w.x>2500)break;}
    fast+=now()-t;
    // Whether two rotated blocks overlap is our own rule, not the game's. fast.js measures the round ends of a belt in full and
    // the harness only their centres, so fast.js may refuse a layout the harness lets through, never the other way round.
    if(ok&&!ok2){count.stricter++;continue;}if(!ok&&ok2)stop('the game refuses it, fast.js accepts it',L,bl);if(!ok){count.refused++;continue;}
    for(let f=0;f<Math.max(fr.length,got.length);f++){const a=fr[f],b=got[f];if(a===undefined||b===undefined||(a===null)!==(b===null)||a&&a.some((v,k)=>v!==b[k]))stop(`frame ${f+1}\n  game ${a}\n  fast ${b}`,L,bl);}
    const h=hits.map(b=>ids.get(b)).filter(k=>k!==undefined).join(),h2=[...w.hits.subarray(0,w.nHits)].join();if(fr.at(-1)&&h!==h2)stop(`hits ${h} / ${h2}`,L,bl);
    count.played++;count.frames+=fr.length;const e=fr.at(-1);if(!e)count.frozen++;else if(e[3])count.wins++;else if(!e[4])count.asleep++;}}
console.log('identical',JSON.stringify(count),`\ngame ${(Number(slow)/1e6/N/10).toFixed(2)}ms per layout, fast ${(Number(fast)/1e6/N/10).toFixed(3)}ms, ${(Number(slow)/Number(fast)).toFixed(0)}x faster`);
