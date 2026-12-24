// Finds the six hidden characters in a Santa Search screenshot, from pixels alone.
// All it knows is the six icons the game shows the player, and how big each character is drawn.
//
// Every spot in the picture is scored for every character and pose. A template pixel that matches is worth
// log(chance for the character / chance by luck on THIS map), so a rare colour counts for a lot and a common one for little.
// Characters are partly hidden, so a mismatch only costs a little; faces count extra, since hiders peek out and impostors get faces wrong.
//
// Speed: colours become bits once per picture. Spots are then ruled out whole blocks at a time, by asking what the best
// possible score inside a block could be. That skips nearly all the work and can never drop the best spot.
const HEIGHT={santa:74.2,penguin:38.5,'gingerbread-man':62.9,reindeer:77.5,pegman:51.7,'mrs-claus':66.7}; // px on a 1600-wide map
const OPT={seen:.65,cap:9,tol:30,points:260,head:4,trust:1,blob:.7,headPart:.42,poses:[0],poseCost:12,keep:6,apart:14,floor:.3,block:3,tie:.9};
const NAMES=Object.keys(HEIGHT);

// icons: {name:{w,h,ch:4,data}}. Returns the flat-coloured pixels of an icon, drawn at height h, turned and maybe mirrored.
function pose(icon,h,deg,flip){
  const {w,h:ih,data}=icon,k=ih/h,W=w/k,r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r),R=Math.ceil(Math.hypot(W,h)/2),out=[];
  for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++){
    let first=-1,ok=true;
    for(let j=-2;ok&&j<=2;j++)for(let i=-2;i<=2;i++){ // the whole pixel must be one solid colour, or it blurs on screen
      const px=x+i*.27,py=y+j*.27,u=(px*c+py*s)*(flip?-1:1),v=-px*s+py*c,X=Math.floor((u+W/2)*k),Y=Math.floor((v+h/2)*k);
      if(X<0||Y<0||X>=w||Y>=ih){ok=false;break;}
      const q=(Y*w+X)*4;if(data[q+3]<255){ok=false;break;}
      if(first<0)first=q;else if(Math.abs(data[q]-data[first])+Math.abs(data[q+1]-data[first+1])+Math.abs(data[q+2]-data[first+2])>14){ok=false;break;}}
    if(ok)out.push({x,y,v:(-x*s+y*c)/h+.5,c:[data[first],data[first+1],data[first+2]]});}
  return out;}

function widen(bits,W,H,levels){const out=[bits];
  for(let k=0;k<levels;k++){const a=out[k],b=new Int32Array(a.length),g=1<<k;for(let i=0,e=a.length-g*W-g;i<e;i++)b[i]=a[i]|a[i+g]|a[i+g*W]|a[i+g*W+g];out.push(b);}
  return out;}

class Finder{
  // scale: drawn size relative to a 1600-wide map (screen scale times map scale)
  constructor(icons,scale,opt={}){
    this.o={...OPT,...opt};this.scale=scale;this.colours=[];this.sets=[];
    for(const n of NAMES)for(const deg of this.o.poses)for(const flip of [false,true]){
      const all=pose(icons[n],HEIGHT[n]*scale,deg,flip),by=new Map();
      for(const p of all){p.k=this.colour(p.c);if(!by.has(p.k))by.set(p.k,[]);by.get(p.k).push(p);}
      // an equal share of points for each colour, spread evenly over its area
      const pts=[];let left=this.o.points,n2=by.size;
      for(const g of [...by.values()].sort((a,b)=>a.length-b.length)){const take=Math.min(g.length,Math.ceil(left/n2--));left-=take;for(let i=0;i<take;i++)pts.push(g[Math.floor((i+.5)*g.length/take)]);}
      this.sets.push({n,deg,flip,pts});}}
  colour(c){let i=this.colours.findIndex(d=>Math.abs(c[0]-d[0])+Math.abs(c[1]-d[1])+Math.abs(c[2]-d[2])<16);if(i<0){i=this.colours.length;this.colours.push(c);}return i;}

  // img: {w,h,ch,data}. Returns {name:[{x,y,score,part}, ...best first]}, in picture pixels.
  find(img,names=NAMES,deep={}){
    const {w,h}=img,o={...this.o,...deep},pad=Math.ceil(50*this.scale)+(1<<o.block),W=w+2*pad,H=h+2*pad;
    const bits=widen(this.paint(img,W,H,pad),W,H,o.block),best={};
    for(const n of names)best[n]=this.scan(this.sets.filter(s=>s.n===n).map(s=>this.weigh(s,W)),bits,W,H,pad,o);
    return names===NAMES?settle(best,o.apart*this.scale):best;}
  // The spots to click, best first, one list per character. twins: spots already known to hold a look-alike that never counts,
  // as {name:[[x,y,how well it matched],..]}; if one suddenly matches better, the real one is standing there. The lists are worked out as they are read, so the slow searches only run if the quick guesses fail.
  plan(img,twins={}){const o=this.o,near=o.apart*this.scale,best=this.find(img),out={},close=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<near;
    for(const n of NAMES){const self=this,known=c=>(twins[n]||[]).some(t=>close({x:t[0],y:t[1]},c)&&c.part<t[2]+.05),list=best[n].filter(c=>!known(c));
      out[n]={*[Symbol.iterator](){const tried=[],fresh=c=>!tried.some(t=>close(t,c))&&tried.push(c);let tint;
        // two equally good guesses usually means neither is right and the real one is behind glass
        if(list.length>1&&list[1].part>o.tie*list[0].part||!list.length){tint=self.tinted(img,n);for(const c of tint)if(c.score>.85&&fresh(c))yield c;}
        for(const c of list)if(fresh(c))yield c;
        for(const c of tint||self.tinted(img,n))if(fresh(c))yield c;
        for(const c of self.find(img,[n],{keep:60,floor:0})[n])if(fresh(c))yield c;}};} // a known look-alike comes back here, last of all
    return out;}
  paint({w,h,ch,data},W,H,pad){ // one bit per known colour
    const C=this.colours,tol=this.o.tol,cache=new Int32Array(1<<24).fill(-1),bits=new Int32Array(W*H),n=new Float64Array(C.length);
    for(let y=0,q=0;y<h;y++)for(let x=0,i=(y+pad)*W+pad;x<w;x++,i++,q+=ch){const r=data[q],g=data[q+1],b=data[q+2],key=r<<16|g<<8|b;let m=cache[key];
      if(m<0){m=0;for(let k=0;k<C.length;k++){const c=C[k];if(Math.abs(r-c[0])+Math.abs(g-c[1])+Math.abs(b-c[2])<tol)m|=1<<k;}cache[key]=m;}
      bits[i]=m;for(;m;m&=m-1)n[31-Math.clz32(m&-m)]++;}
    this.luck=Array.from(n,v=>Math.min(.9,(v+30)/(w*h)));return bits;}
  weigh(s,W){const o=this.o,group=p=>p.k*2+(p.v<o.headPart?1:0),size={};for(const p of s.pts)size[group(p)]=(size[group(p)]||0)+1;
    const P=s.pts.map(p=>{const q=this.luck[p.k],head=p.v<o.headPart,f=(head?o.head:1)*Math.pow(size[group(p)],-o.blob);
      return {head,d:p.y*W+p.x,bit:1<<p.k,a:f*Math.min(o.cap,Math.max(0,Math.log(o.seen/q))),b:f*Math.log((1-o.seen)/(1-q)),q};});
    // ask the question most likely to rule a spot out first
    P.sort((x,y)=>(y.a-y.b)*(1-y.q)-(x.a-x.b)*(1-x.q));const n=P.length;
    const t={s,n,d:new Int32Array(n),bit:new Int32Array(n),drop:new Float64Array(n),face:0,body:0,cost:s.deg?o.poseCost:0,trust:o.trust};
    // start from a perfect score and only ever subtract: the running value is always the most this spot could still reach
    P.forEach((p,i)=>{t.d[i]=p.d;t.bit[i]=p.bit;t.drop[i]=(p.head?1:-1)*(p.a-p.b);if(p.head)t.face+=p.a;else t.body+=p.a;});t.full=t.face+Math.min(t.body,t.face*t.trust)-t.cost;return t;}
  // Best first, block by block. wide[k][i] says which colours occur anywhere in the 2^k square starting at i, so scoring a
  // template against it gives the most any spot in that square could score. Squares that cannot win are never opened.
  scan(T,wide,W,H,pad,o){const near=(o.apart*this.scale)**2,list=[],K=wide.length-1;let bar=0;
    const add=(score,i,t)=>{const x=i%W-pad,y=(i/W|0)-pad;
      for(let k=0;k<list.length;k++){const l=list[k];if((l.x-x)**2+(l.y-y)**2<near){if(score<=l.score)return;list.splice(k--,1);}}
      list.push({x,y,score,part:score/t.full,deg:t.s.deg,flip:t.s.flip});list.sort((a,b)=>b.score-a.score);if(list.length>o.keep)list.length=o.keep;
      bar=Math.max(bar,list[0].score*o.floor,list.length===o.keep?list[o.keep-1].score:0);};
    const most=(t,b,i)=>{const {n,d,bit,drop,trust}=t;let face=t.face,body=t.body,s=t.full;
      for(let j=0;j<n;j++)if(!(b[i+d[j]]&bit[j])){const v=drop[j];if(v>0)face-=v;else body+=v;s=face+(body<face*trust?body:face*trust)-t.cost;if(s<=bar)return -1;}return s;};
    const open=(t,i,k)=>{if(k<0){return;}const b=wide[k],g=1<<k,kids=[];
      for(const q of [i,i+g,i+g*W,i+g*W+g]){const s=most(t,b,q);if(s>bar)kids.push([s,q]);}
      if(k===0){for(const [s,q] of kids)if(s>bar)add(s,q,t);return;}
      if(kids.length>1)kids.sort((x,y)=>y[0]-x[0]);for(const [s,q] of kids)if(s>bar)open(t,q,k-1);};
    const g=1<<K,todo=[];
    for(const t of T)for(let y=pad;y<H-pad;y+=g)for(let x=pad;x<W-pad;x+=g){const s=most(t,wide[K],y*W+x);if(s>0)todo.push({s,i:y*W+x,t});}
    todo.sort((a,b)=>b.s-a.s);
    for(const {s,i,t} of todo){if(s<=bar)break;open(t,i,K-1);}
    return list;}
  // Last resort, for characters behind glass or in shade: there every colour is mixed with one tint, so compare the pattern
  // of light and dark instead. For each spot, fit  seen = gain x icon + tint  and rank by how much of the pattern that explains.
  tinted(img,name,keep=4){const {w,h,ch,data}=img,near=(this.o.apart*this.scale)**2,list=[];let bar=0;
    for(const s of this.sets.filter(s=>s.n===name)){const step=Math.max(1,Math.floor(s.pts.length/60)),P=s.pts.filter((_,i)=>i%step===0),n=P.length;
      const X=new Float64Array(n*3),D=new Int32Array(n);const m=[0,0,0];
      P.forEach((p,i)=>{D[i]=(p.y*w+p.x)*ch;const c=this.colours[p.k];for(let k=0;k<3;k++){X[i*3+k]=c[k];m[k]+=c[k]/n;}});
      let xx=0;for(let i=0;i<n*3;i++){X[i]-=m[i%3];xx+=X[i]*X[i];}
      const x0=-Math.min(...P.map(p=>p.x)),x1=w-Math.max(...P.map(p=>p.x)),y0=-Math.min(...P.map(p=>p.y)),y1=h-Math.max(...P.map(p=>p.y));
      const fitAt=(x,y)=>{if(x<x0||y<y0||x>=x1||y>=y1)return 0;const b=(y*w+x)*ch;let xy=0,yy=0,r=0,g=0,l=0;
        for(let i=0,j=0;i<n;i++,j+=3){const q=b+D[i],R=data[q],G=data[q+1],B=data[q+2];xy+=X[j]*R+X[j+1]*G+X[j+2]*B;yy+=R*R+G*G+B*B;r+=R;g+=G;l+=B;}
        if(xy<=0)return 0;yy-=(r*r+g*g+l*l)/n;const gain=xy/xx;return gain<.3||gain>1.1?0:xy*xy/(xx*yy+1);};
      const add=(x,y,fit)=>{for(let k=0;k<list.length;k++){const l=list[k];if((l.x-x)**2+(l.y-y)**2<near){if(fit<=l.score)return;list.splice(k--,1);}}
        list.push({x,y,score:fit,fitAt,tinted:true});list.sort((a,b)=>b.score-a.score);if(list.length>9)list.length=9;if(list.length===9)bar=list[8].score;};
      for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const f=fitAt(x,y);if(f>bar)add(x,y,f);}}
    for(const c of list){const {x,y,fitAt}=c;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const f=fitAt(x+i,y+j);if(f>c.score){c.score=f;c.x=x+i;c.y=y+j;}}delete c.fitAt;}
    return list.sort((a,b)=>b.score-a.score).slice(0,keep);}
}
// No two characters stand on the same spot: the one that matches it more completely keeps it.
function settle(best,near){const all=[];for(const n of NAMES)for(const c of best[n])all.push({n,c});
  for(const {n,c} of all)if(all.some(o=>o.n!==n&&o.c===best[o.n][0]&&o.c.part>c.part&&Math.hypot(o.c.x-c.x,o.c.y-c.y)<near))c.taken=true;
  for(const n of NAMES)best[n].sort((a,b)=>(a.taken?1:0)-(b.taken?1:0)||b.score-a.score);
  return best;}

module.exports={Finder,NAMES,OPT};
