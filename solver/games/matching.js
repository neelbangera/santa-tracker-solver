// Perfect play for the Matching memory game: the fewest turns possible on average, worked out exactly.
//
// The game does not deal cards evenly. Most levels use one of a few fixed layouts, and its "random" shuffle is lopsided because it
// sorts with a coin flip. So: list every way the doors could pair up with its true chance, then solve the whole game backwards.
const source=require('./source');
const model=()=>{const c=source('matching',['level_model']);return new c.LevelModel({});};

// Array.sort((a,b)=>Math.random()-0.5) on n<=32 items in V8: find the opening run, then insert each later card by coin-flip binary
// search. Follows every path at once. Cards start as pairs side by side; only who ends up beside whom matters, not which picture.
function coinSort(n){
  let dist=new Map(),add=(m,k,p)=>m.set(k,(m.get(k)||0)+p); // an order is a string of card numbers, renamed by first appearance below
  const name=a=>{ // finished pairs only need to share a label; the half pair keeps '#'
    const count={},id={};let k=0;for(const v of a)count[v]=(count[v]||0)+1;return a.map(v=>count[v]===1?'#':id[v]||(id[v]=String.fromCharCode(97+k++))).join('');};
  const card=i=>i>>1;
  // opening run: order(a[1],a[0]) < 0 means descending, and it goes on while the coin keeps agreeing; a descending run is reversed
  const runs=[];
  for(const down of [true,false]){let p=.5;for(let len=2;len<=n;len++){const stop=len===n?1:.5;runs.push({len,down,p:p*stop});p*=.5;}}
  const at=Array.from({length:n+1},()=>new Map());
  for(const {len,down,p} of runs){const a=Array.from({length:len},(_,i)=>card(i));if(down)a.reverse();add(at[len],name(a),p);}
  const spot=[];for(let m=1;m<n;m++){const s=spot[m]=new Float64Array(m+1);const go=(l,r,p)=>{if(l>=r){s[l]+=p;return;}const mid=l+((r-l)>>1);go(l,mid,p/2);go(mid+1,r,p/2);};go(0,m,1);}
  for(let m=2;m<n;m++){const second=m%2===1; // even cards open a new pair, odd ones finish it
    for(const [k,p] of at[m]){const a=[...k];for(let i=0;i<=m;i++){const q=p*spot[m][i];if(!q)continue;const b=a.slice();
      if(second){const h=b.indexOf('#');b[h]='~';b.splice(i,0,'~');}else b.splice(i,0,'#');add(at[m+1],name(b),q);}}}
  return at[n];}

const partners=key=>{const p=[],open={};key.forEach((c,i)=>{if(c in open){p[i]=open[c];p[open[c]]=i;}else open[c]=i;});return p;};
// Every possible pairing for a level (0-9), with its chance. Doors are numbered by position in the level's own list.
const sorted={};
function layouts(m,level,last=null){ // last: the pattern names the previous level could have used, with their chances
  const doors=m.DOORS_LEVEL_MAP[level],n=doors.length,names=m.PATTERNS_LEVEL_MAP[level],out=new Map();
  const put=(p,w,name)=>{const k=p.join();const o=out.get(k)||{p,w:0,from:{}};o.w+=w;o.from[name]=(o.from[name]||0)+w;out.set(k,o);};
  for(const [prev,pw] of Object.entries(last||{none:1})){const can=names.filter(x=>x==='random'||x!==prev);
    for(const name of can){const w=pw/can.length;
      // doors are filled by pop(), from the far end
      if(name!=='random'){const cards=Array.from({length:n},(_,i)=>i>>1);put(partners(m.patternShuffle_(cards,name,level).reverse()),w,name);continue;}
      if(!sorted[n])sorted[n]=[...coinSort(n)].map(([k,q])=>[partners([...k].reverse()),q]);
      for(const [p,q] of sorted[n])put(p,w*q,name);}}
  return {n,doors,all:[...out.values()]};}

// The solver. A situation is, for each door: unseen, seen alone, or matched with door j. Four bits a door.
// chance(s) is how likely the layouts that fit s are; turns(s) is the average number of turns still needed under perfect play.
const UNSEEN=15;
class Player{
  constructor({n,all}){this.n=n;this.pow=Array.from({length:n},(_,i)=>16**i);
    this.start=this.pow.reduce((a,p)=>a+UNSEEN*p,0);
    // a flat hash table instead of Maps. Each entry sits together: [situation, chance, turns, best door]
    const most=Math.min(all.length*4**(n/2),n>10?2.4e6:1.5e5);this.size=1<<Math.ceil(Math.log2(most*1.2+64));this.T=new Float64Array(this.size*4).fill(-1);this.count=0;
    const P=this.pow;this.lazy=all.length>100;
    if(this.lazy){for(const l of all){let k=0;l.p.forEach((q,i)=>k+=q*P[i]);this.T[this.slot(k)+1]=l.w;}return;}
    // A few fixed layouts: list exactly the situations they allow, with each pair unseen, half seen (two ways) or taken.
    for(const l of all){const pairs=[];l.p.forEach((q,i)=>{if(i<q)pairs.push([15*P[i]+15*P[q],i*P[i]+15*P[q],15*P[i]+q*P[q],q*P[i]+i*P[q]]);});
      const w=l.w,go=(k,s)=>{if(k===pairs.length){this.T[this.slot(s)+1]+=w;return;}const o=pairs[k++];go(k,s+o[0]);go(k,s+o[1]);go(k,s+o[2]);go(k,s+o[3]);};go(0,0);}}
  // With thousands of layouts, work out a situation's chance only if perfect play ever needs it: the next door is either new or
  // twin to one already seen. Returns its place in the table, or -1 if it cannot happen.
  where(s){let i=this.find(s);if(i>=0)return this.T[i+1]>0?i:-1;if(!this.lazy)return -1;
    const {un,alone}=this.split(s);let w=0;
    if(alone.length<=un.length&&un.length){const u=un[0],P=this.pow,base=s-UNSEEN*P[u];
      if(alone.length<un.length){const t=this.where(base+u*P[u]);if(t>=0)w=this.T[t+1];}
      for(const k of alone){const t=this.where(base+k*P[u]+(u-k)*P[k]);if(t>=0)w+=this.T[t+1];}}
    i=this.slot(s);this.T[i+1]=w;return w>0?i:-1;}
  find(s){const m=this.size-1,T=this.T;let i=Math.imul(s%4294967296|0,0x9E3779B1)^Math.imul(s/4294967296|0,0x85EBCA6B);i=Math.imul(i^i>>>15,0x2C1B3C6D);i=(i^i>>>13)&m;
    for(;;){const k=T[i*4];if(k===s)return i*4;if(k<0)return ~(i*4);i=i+1&m;}}
  slot(s){let i=this.find(s);if(i<0){i=~i;this.T[i]=s;this.T[i+1]=0;if(++this.count>this.size*.95)throw new Error('table full');}return i;}
  door(s,i){return Math.floor(s/this.pow[i])%16;}
  see(s,i){return s+(i-UNSEEN)*this.pow[i];}            // seen alone is written as its own number
  match(s,i,j){return s+(j-this.door(s,i))*this.pow[i]+(i-this.door(s,j))*this.pow[j];}
  split(s,skip=-1){const un=[],alone=[],n=this.n,lo=s%16777216|0,hi=s/16777216|0;
    for(let i=0;i<n;i++){const d=i<6?lo>>4*i&15:hi>>4*(i-6)&15;if(d===UNSEEN)un.push(i);else if(d===i&&i!==skip)alone.push(i);}return {un,alone};}
  // One turn: open an unseen door. If its twin is known, take it. Otherwise open a second unseen door and hope.
  // Going first with a known door, or second with a useless one, only gives away information, so neither is considered.
  //
  // Every tally starts from its floor, the turns needed if luck were perfect from here on, and only rises as real numbers
  // come in. So a door can be dropped the moment it falls behind the best one, often after a single look.
  turns(s){return this.at(this.where(s));}
  at(i){const {T,pow}=this;if(T[i+2]>=0)return T[i+2];
    const s=T[i],{un,alone}=this.split(s),all=T[i+1];if(!un.length)return T[i+2]=0;
    const r=(un.length+alone.length)/2;let top=Infinity,pick=-1;
    for(const a of un){let v=r;const base=s-UNSEEN*pow[a];
      for(const k of alone){const t=this.where(base+k*pow[a]+(a-k)*pow[k]);if(t>=0){v+=T[t+1]/all*(1+this.at(t)-r);if(v>=top)break;}}
      if(v>=top)continue;const sa=base+a*pow[a],t=this.where(sa);if(t>=0){const p=T[t+1]/all;v+=p*(this.second(sa,a,un,alone,T[t+1],r+(top-v)/p).v-r);}
      if(v<top-1e-12){top=v;pick=a;}}
    T[i+3]=pick;return T[i+2]=top;}
  second(s,a,un,alone,all,limit=Infinity){const {T,pow}=this,r=(un.length+alone.length)/2;let top=limit,pick=-1;
    for(const b of un){if(b===a)continue;const base=s-UNSEEN*pow[b],hit=this.where(base+a*pow[b]+(b-a)*pow[a]),p=hit>=0?T[hit+1]/all:0;
      let v=1+r-p;if(v>=top)continue;if(p)v+=p*(this.at(hit)-(r-1));
      for(const k of alone){if(v>=top)break;const t=this.where(base+k*pow[b]+(b-k)*pow[k]);if(t>=0)v+=T[t+1]/all*(1+this.at(t)-r);} // its twin is known now, but that takes another turn
      if(v>=top)continue;const no=this.where(base+b*pow[b]);if(no>=0)v+=T[no+1]/all*(this.at(no)-r);if(v<top-1e-12){top=v;pick=b;}}
    return {v:top,b:pick};}
  first(s){const i=this.where(s);if(this.at(i)===0)return -1;return this.T[i+3];}
  next(s,a){const {un,alone}=this.split(s,a);return this.second(s,a,un,alone,this.T[this.where(s)+1]).b;}
  // Plays a level. Each yield names a door to open and expects its picture back, so the real game can take its time.
  *moves(){let s=this.start,turns=0;const seen={};const take=(i,j)=>{s=this.match(s,i,j);};
    while(true){const a=this.first(s);if(a<0)return {turns,layout:s};
      turns++;const x=yield a;if(x in seen){const j=seen[x];yield j;take(a,j);continue;}
      seen[x]=a;s=this.see(s,a);const b=this.next(s,a),y=yield b;
      if(y===x){take(a,b);continue;}
      if(y in seen){const j=seen[y];turns++;yield b;yield j;take(b,j);continue;}
      seen[y]=b;s=this.see(s,b);}}
  play(look){const g=this.moves();let r=g.next();while(!r.done)r=g.next(look(r.value));return r.value;}
}
// Which pattern a finished level must have been: the next level never repeats it.
function lastPattern(set,layout){const p=Array.from({length:set.n},(_,i)=>Math.floor(layout/16**i)%16).join(),l=set.all.find(l=>l.p.join()===p),o={};for(const k in l.from)o[k]=l.from[k]/l.w;return o;}
module.exports={model,layouts,Player,coinSort,lastPattern};

if(require.main===module){const m=model();let total=0;
  for(let L=0;L<10;L++){const t=performance.now(),set=layouts(m,L),p=new Player(set),v=p.turns(p.start);total+=v;
    console.log(`level ${L+1}: ${set.n} doors, ${set.all.length} layouts, ${v.toFixed(3)} turns on average (perfect luck: ${set.n/2})   ${(performance.now()-t).toFixed(0)}ms, ${p.count} situations`);}
  console.log('sum',total.toFixed(2));}
