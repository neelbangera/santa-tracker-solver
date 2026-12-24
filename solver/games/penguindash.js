// Fastest line through a Penguin Dash level, found on an exact copy of the game's movement rules.
//
// Rules that matter: arrow keys push 10 px/s per frame, snow keeps 98% of the speed, touching ice doubles the speed at once and
// then has no friction, and one frame with no ground under the 66px body is a fall. Moving ice carries the penguin along.
const W=4000,H=3000,SIZE=66,PATH=1,ICE=2,FINISH=4,WALL=8,F=1/60;
const MOVES=[[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];

// level: {snow,ice,obstacle,finish: [[x,y,w,h],..], movers:[{x,y,w,h,axis,from,to,duration,dt,back}], start:[x,y], off:[x,y]}
class Track{
  constructor(l){this.l=l;this.offX=l.off[0];this.offY=l.off[1];
    // what the penguin's body touches when its corner is at this pixel
    const m=this.map=new Uint8Array(W*H),put=(bit,[x,y,w,h])=>{for(let j=Math.max(0,Math.floor(y-SIZE));j<Math.min(H,y+h);j++){const a=Math.max(0,Math.floor(x-SIZE)),b=Math.min(W,Math.ceil(x+w));for(let i=j*W+a,e=j*W+b;i<e;i++)m[i]|=bit;}};
    l.snow.forEach(r=>put(PATH,r));l.ice.forEach(r=>put(PATH|ICE,r));l.obstacle.forEach(r=>put(WALL,r));l.finish.forEach(r=>put(FINISH,r));
    this.movers=l.movers.map(t=>({...t,pos:this.ride(t,1600)}));this.field();}
  // where a moving floe is on each frame: the game's own easing, 17 ms a frame
  ride(t,n){let {dt,back}=t;const out=new Float64Array(n);out[0]=t.now;
    for(let k=1;k<n;k++){dt=Math.min(dt+t.ms,t.duration);const p=dt/t.duration;let q=p*2;const e=q<1?.5*q*q*q:.5*((q-=2)*q*q+2),a=back?t.to:t.from,b=back?t.from:t.to;out[k]=a+(b-a)*e;if(p===1){back=!back;dt=0;}}
    return out;}
  // Distance to the finish along the ground, on a 10px grid (used only to rank ideas, never to judge a run)
  // floes: count the water a floe sweeps over as ground, or plan as if it were not there
  field(floes=true){const G=10,w=W/G,h=H/G,open=new Uint8Array(w*h),D=this.D=new Float32Array(w*h).fill(1e9);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=this.map[y*G*W+x*G];if((v&(PATH|FINISH))&&!(v&WALL))open[y*w+x]=1;}
    if(floes)for(const t of this.movers){const lo=Math.min(t.from,t.to),hi=Math.max(t.from,t.to),x0=(t.axis==='x'?lo:t.x)-SIZE,x1=(t.axis==='x'?hi:t.x)+t.w,y0=(t.axis==='y'?lo:t.y)-SIZE,y1=(t.axis==='y'?hi:t.y)+t.h;
      for(let y=Math.max(0,Math.ceil(y0/G));y<Math.min(h,y1/G);y++)for(let x=Math.max(0,Math.ceil(x0/G));x<Math.min(w,x1/G);x++)if(!(this.map[y*G*W+x*G]&WALL))open[y*w+x]=1;}
    const B=Array.from({length:1200},()=>[]);let last=0;const push=(i,d)=>{if(d<D[i]){D[i]=d;const b=d/G|0;while(B.length<=b)B.push([]);B[b].push(i);last=Math.max(last,b);}};
    for(let i=0;i<w*h;i++)if(open[i]&&this.map[(i/w|0)*G*W+(i%w)*G]&FINISH)push(i,0);
    for(let b=0;b<=last;b++)for(let k=0;k<B[b].length;k++){const i=B[b][k],d=D[i];if((d/G|0)!==b)continue;const x=i%w,y=i/w|0;
      for(let j=-1;j<=1;j++)for(let a=-1;a<=1;a++)if((a||j)&&x+a>=0&&x+a<w&&y+j>=0&&y+j<h&&open[i+a+j*w])push(i+a+j*w,d+(a&&j?14.142:G));}}
  far(x,y){const i=x/10|0,j=y/10|0;return i<0||j<0||i>=W/10||j>=H/10?1e9:this.D[j*(W/10)+i];}

  // s = [x, y, vx, vy, onIce, floe, floeX, floeY] with x,y the sprite position. One frame, exactly as the game does it.
  // Returns 0 to go on, 1 at the finish, -1 after a fall.
  step(s,k,ax,ay){
    let bx0=s[0]+this.offX,by0=s[1]+this.offY,bx=bx0+s[2]*F,by=by0+s[3]*F,vx=s[2],vy=s[3];
    if(bx<0){bx=0;vx*=-.3;}else if(bx+SIZE>W){bx=W-SIZE;vx*=-.3;}
    if(by<0){by=0;vy*=-.3;}else if(by+SIZE>H){by=H-SIZE;vy*=-.3;}
    let push=20;if(!s[4]){vx*=.98;vy*=.98;push=10;}
    vx+=ax*push;vy+=ay*push;let sx=s[0],sy=s[1];
    let v=this.map[(by|0)*W+(bx|0)];
    if(v&WALL){for(const r of this.l.obstacle){ // pushed out sideways or lengthways, with a small bounce
        if(bx+SIZE<=r[0]||by+SIZE<=r[1]||bx>=r[0]+r[2]||by>=r[1]+r[3])continue;
        const dy=by-by0,dx=bx-bx0;let o=dy>0?by+SIZE-r[1]:dy<0?by-r[1]-r[3]:0;if(Math.abs(o)>Math.abs(dy)+4)o=0;
        if(o){by-=o;vy=-vy*.3;}
        if(bx+SIZE<=r[0]||by+SIZE<=r[1]||bx>=r[0]+r[2]||by>=r[1]+r[3])continue;
        o=dx>0?bx+SIZE-r[0]:dx<0?bx-r[0]-r[2]:0;if(Math.abs(o)>Math.abs(dx)+4)o=0;
        if(o){bx-=o;vx=-vx*.3;}}
      v=this.map[(by|0)*W+(bx|0)];}
    if(v&FINISH)return 1;
    let ground=v&PATH,ice=0;
    if(v&ICE){ice=1;if(push===10){vx*=2;vy*=2;}}
    if(this.movers.length){let any=false;
      for(const t of this.movers){const p=t.pos[k],tx=t.axis==='x'?p:t.x,ty=t.axis==='y'?p:t.y;
        if(bx+SIZE<=tx||by+SIZE<=ty||bx>=tx+t.w||by>=ty+t.h)continue;
        ground=1;any=true;if(s[5]){sx+=tx-s[6];sy+=ty-s[7];}s[5]=1;s[6]=tx;s[7]=ty;}
      if(!any)s[5]=0;}
    s[0]=sx+(bx-bx0);s[1]=sy+(by-by0);s[2]=vx;s[3]=vy;s[4]=ice;
    return ground||k===0?0:-1;} // k===0: the first frame is always forgiven
  begin(){return [this.l.start[0],this.l.start[1],0,0,this.l.iceFlag?1:0,0,0,0];}
  run(keys,trace){const s=this.begin();for(let k=0;k<keys.length;k++){const m=MOVES[keys[k]],r=this.step(s,k,m[0],m[1]);if(trace)trace.push(s.slice());if(r)return {done:r===1,frames:k+1};}return {done:false,frames:keys.length};}
}

// Every idea advances one short key press at a time, all in step, so the first to touch the finish is the fastest found.
// Ideas that are nearly the same (place, speed, on ice) are merged, then the most promising in each area are kept.
function plan(track,{hold=4,width=3000,area=150,each=60,look=.3,cell=14,vcell=45,limit=1500}={}){
  let n=1,S=Float64Array.from(track.begin());const back=[];const s=new Array(8),cap=(width+400*each)*9;
  let N=new Float64Array(cap*8),rank=new Float64Array(cap),from=new Int32Array(cap),key=new Uint8Array(cap);
  const bits=18,tag=new Float64Array(1<<bits),slot=new Int32Array(1<<bits);
  for(let k=0;k<limit;k+=hold){let m=0;tag.fill(-1);let win=null;
    for(let i=0;i<n;i++)for(let a=0;a<9;a++){for(let j=0;j<8;j++)s[j]=S[i*8+j];const [ax,ay]=MOVES[a];let r=0,q=0;
      for(;q<hold&&!r;q++)r=track.step(s,k+q,ax,ay);
      if(r<0)continue;if(r===1){if(!win||q<win.q)win={q,i,a};continue;}if(win)continue;
      const x=s[0]+track.offX,y=s[1]+track.offY;const here=track.far(x,y);
      // look ahead along the current speed, but never through water or walls
      let g=here,t=look;for(;t>.05;t*=.6){const d=track.far(x+s[2]*t,y+s[3]*t);if(d<1e8){g=d+(look-t)*250;break;}}
      if(here>1e8)g+=here>1e8&&g>1e8?-9.9e8:200;
      const id=(((Math.floor(x/cell)*400+Math.floor(y/cell))*400+Math.floor(s[2]/vcell)+200)*400+Math.floor(s[3]/vcell)+200)*2+s[4];
      let h=Math.imul(id%4294967296|0,0x9E3779B1)^Math.imul(id/4294967296|0,0x85EBCA6B);h=(h^h>>>15)&((1<<bits)-1);while(tag[h]!==-1&&tag[h]!==id)h=h+1&((1<<bits)-1);
      let to;if(tag[h]===id){to=slot[h];if(rank[to]<=g)continue;}else{to=m++;tag[h]=id;slot[h]=to;}
      rank[to]=g;from[to]=i;key[to]=a;for(let j=0;j<8;j++)N[to*8+j]=s[j];}
    if(win){const out=[];let i=win.i;out.push(...Array(win.q).fill(win.a));for(let b=back.length-1;b>=0;b--){out.push(...Array(hold).fill(back[b].key[i]));i=back[b].from[i];}
      return out.reverse();}
    if(!m)return null;
    // Keep the best few in every area of the map, so a longer route is never dropped just for looking worse at first.
    const areas=new Map();for(let i=0;i<m;i++){const id=(N[i*8]/area|0)*1000+(N[i*8+1]/area|0);let l=areas.get(id);if(!l)areas.set(id,l=[]);l.push(i);}
    const up=(x,y)=>rank[x]-rank[y],take=new Set(Array.from({length:m},(_,i)=>i).sort(up).slice(0,width));
    for(const l of areas.values()){if(l.length>each){l.sort(up);l.length=each;}for(const i of l)take.add(i);}
    const keep=[...take];
    n=keep.length;S=new Float64Array(n*8);const f=new Int32Array(n),ks=new Uint8Array(n);
    for(let i=0;i<n;i++){const o=keep[i];for(let j=0;j<8;j++)S[i*8+j]=N[o*8+j];f[i]=from[o];ks[i]=key[o];}
    back.push({from:f,key:ks});}
  return null;}

// Try the shortcut over the floes and the way around them.
function solve(track,opt){let best=null,viaFloes=true;for(const floes of track.movers.length?[true,false]:[true]){track.field(floes);
    if(track.far(track.l.start[0]+track.offX,track.l.start[1]+track.offY)>1e8)continue;
    const k=plan(track,{...opt,limit:best?best.length:1500});if(k&&(!best||k.length<best.length)){best=k;viaFloes=floes;}}
  track.field(viaFloes);return best;}

// Then sharpen it: change a few frames at a time and keep any change that is further along one frame before the old finish.
function polish(track,keys,tries=60000,seed=7){const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
  let cur=Uint8Array.from(keys),score;const s=new Array(8),from=track.begin();
  // saved positions along the current line, so a late change does not replay the whole run
  let saves=[];const GAP=16,save=()=>{const t=from.slice();saves=[];for(let k=0;k<cur.length;k++){if(k%GAP===0)saves.push(t.slice());if(track.step(t,k,MOVES[cur[k]][0],MOVES[cur[k]][1]))break;}};
  const left=()=>{const x=s[0]+track.offX,y=s[1]+track.offY;const d=track.far(x+s[2]*F,y+s[3]*F);return d<1e8?d:track.far(x,y)+40;};
  // how good are these keys, starting at frame a: ends early (0 = finished) or how far is left at the last frame before the current finish
  const test=(k,a)=>{const g=Math.floor(a/GAP),q=saves[g];for(let j=0;j<8;j++)s[j]=q[j];for(let i=g*GAP;i<k.length-1;i++){const r=track.step(s,i,MOVES[k[i]][0],MOVES[k[i]][1]);if(r>0)return {done:i+1};if(r<0)return null;}return {left:left()};};
  save();score=test(cur,0).left??0;
  for(let n=0;n<tries;n++){const L=cur.length,a=rnd()*L|0,k=cur.slice(),z=1+(rnd()**2*24|0),w=rnd();
    if(w<.55)k.fill(rnd()*9|0,a,Math.min(L,a+z));
    else if(w<.75){k.copyWithin(a,a+1);}                                    // drop a frame, everything after comes sooner
    else if(w<.9){k.copyWithin(a+1,a,L-1);}                                 // hold a key one frame longer
    else {const b=rnd()*L|0,t=k[a];k[a]=k[b];k[b]=t;}
    const at=w<.9?a:0,r=test(k,at);if(!r)continue;
    if(r.done){cur=k.slice(0,r.done);save();const t=test(cur,0);score=t.left??0;}
    else if(r.left<=score){cur=k;score=r.left;save();}}
  // the last frame is only there to touch the finish: make sure the line really does
  for(let L=cur.length;L<=cur.length+3;L++){for(let m=0;m<9;m++){const k=[...cur,m,m,m].slice(0,L);k[cur.length-1]=m;const r=track.run(k);if(r.done)return k.slice(0,r.frames);}}
  return [...keys];}

module.exports={Track,plan,solve,polish,MOVES};
