// Shortest possible block programs for Code Lab (walk the elf to the present) and Code Boogie (repeat the dance).
// Both answers are proven shortest, not just good: every smaller program is covered by the search.
const source=require('./source');
const DIRS={north:[0,-1],east:[1,0],south:[0,1],west:[-1,0]},cap=s=>s[0].toUpperCase()+s.slice(1);

function codelabLevels(){
  const c=source('codelab',['constants','map','level'],{Blockly:{}});
  c.app.blocks={blockXml:(t,a,f,k)=>`[${t}${f?JSON.stringify(f):''}${k||''}]`,miniBlockXml:t=>`<${t}>`};
  c.run(require('fs').readFileSync(__dirname+'/../../game/static/scenes/codelab/js/levels.js','utf8'));
  const map=new c.app.Map();
  return c.app.levels.map((l,i)=>l.type==='puzzle'?{level:i+1,puzzle:l.numPieces}:{level:i+1,ideal:l.idealBlockCount,start:[l.playerX,l.playerY],present:l.presents[0],many:l.presents.length,
    required:[...l.requiredBlocks],tools:[...l.toolbox.matchAll(/<(\w+)>/g)].map(m=>m[1]).filter(t=>t!=='xml'),y0:l.minY,
    free:(x,y)=>map.getTile(x,y)!=='T'&&!l.isOutsideBounds(x,y)});}

// A program is judged only by what it does: from every square, where does the elf end up (or does he win or crash)?
// Two programs that act the same and use the same kinds of block are interchangeable inside any bigger one, so only one is kept.
// That is what makes trying *every* program possible.
function solveMaze(l,needRequired=true,maxSize=12){
  const C=7,R=12,N=C*R,WIN=N,DEAD=N+1,cell=(x,y)=>(y-l.y0)*C+x,goal=cell(l.present.x,l.present.y),start=cell(...l.start);
  const req=needRequired?l.required:[],flag=t=>req.includes(t)?1<<req.indexOf(t):0,all=(1<<req.length)-1;
  const atoms=[];
  for(const [name,[dx,dy]] of Object.entries(DIRS)){const act=n=>{const f=new Uint8Array(N+2);f[WIN]=WIN;f[DEAD]=DEAD;for(let y=l.y0;y<l.y0+R;y++)for(let x=0;x<C;x++){const X=x+dx*n,Y=y+dy*n;f[cell(x,y)]=!l.free(X,Y)?DEAD:cell(X,Y)===goal?WIN:cell(X,Y);}return f;};
    if(l.tools.includes('maze_move'+cap(name)))atoms.push({f:act(1),use:flag('maze_move'+cap(name)),code:{do:'move',dir:name},steps:1});
    if(l.tools.includes('controls_jump'))for(let k=1;k<=3;k++)atoms.push({f:act(k+1),use:flag('controls_jump'),code:{do:'jump',over:k,dir:name},steps:1});}
  const loops=l.tools.includes('controls_repeat'),rep=flag('controls_repeat');
  const then=(a,b)=>{const f=new Uint8Array(N+2);for(let i=0;i<N+2;i++)f[i]=b[a[i]];return f;};
  const known=new Set(),bodies=[null],singles=[null]; // by size: distinct whole programs, and distinct single blocks (loops count with their contents)
  const key=(f,use)=>use+':'+Buffer.from(f).toString('latin1');
  // cheapest way to stand on a square (or have won) with these kinds of block used, using exactly n blocks from the start square
  const front=[new Map([[start+'.0',null]])];let checked=0;
  const list=c=>{const out=[];while(c){out.push(c.single.code);c=c.prev;}return out.reverse();};
  const code=p=>p.a?[...code(p.a),...code(p.b)]:[p.code];
  for(let n=1;n<=maxSize;n++){
    // single blocks of size n
    const S=[],seen=new Set(),addS=(f,use,c)=>{checked++;const k=key(f,use);if(!seen.has(k)){seen.add(k);S.push({f,use,code:c});}};
    if(n===1)atoms.forEach(a=>addS(a.f,a.use,a.code));
    else if(loops)for(const p of bodies[n-1]){let f=p.f;for(let t=2;t<=6;t++){f=then(f,p.f);addS(f,p.use|rep,{do:'repeat',times:t,body:p});}}
    singles.push(S);
    // walks from the start square
    const now=new Map();
    for(let k=1;k<=n;k++)for(const [q,prev] of front[n-k]){const [at,use]=q.split('.').map(Number);if(at>=N)continue;
      for(const s of singles[k]){const to=s.f[at];if(to===DEAD)continue;const u=use|s.use,id=to+'.'+u;if(!now.has(id))now.set(id,{single:s,prev});}}
    front.push(now);
    const won=now.get(WIN+'.'+all);
    if(won){const expand=c=>c.do==='repeat'?{do:'repeat',times:c.times,body:code(c.body).map(expand)}:c;return {size:n,program:list(won).map(expand),checked};}
    // whole programs of size n, for use inside loops
    if(loops&&n<maxSize){const P=[];const addP=(f,use,o)=>{checked++;const k=key(f,use);if(!known.has(k)){known.add(k);P.push({f,use,...o});}};
      for(const s of S)addP(s.f,s.use,{code:s.code});
      for(let k=1;k<n;k++)for(const a of bodies[k])for(const s of singles[n-k])addP(then(a.f,s.f),a.use|s.use,{a,b:s});
      bodies.push(P);}
  }
  return null;}

// ---- Code Boogie: the program must dance exactly these steps, so this is the shortest way to write a sequence with loops ----
function boogieLevels(){
  const c=source('codeboogie',['step','level','dance_level'],{app:{blocks:{blockXml:()=>'',miniBlockXml:t=>`<${t}>`}}});
  c.run('goog.provide("app.freestyleLevel");'+require('fs').readFileSync(__dirname+'/../../game/static/scenes/codeboogie/js/levels.js','utf8'));
  return c.app.Levels.getDanceClasses().map((l,i)=>({level:i+1,ideal:l.idealBlockCount,steps:[...l.steps],tools:[...l.toolbox.matchAll(/<(\w+)>/g)].map(m=>m[1])}));}
function solveDance({steps,tools}){const n=steps.length,loop=tools.includes('controls_repeat'),best=Array.from({length:n+1},()=>Array(n+1));
  // best[i][j]: fewest blocks for steps i..j. Either it splits in two, or it is one loop around a shorter piece.
  for(let len=1;len<=n;len++)for(let i=0,j=len;j<=n;i++,j++){let b=len===1?{size:1,program:[{do:steps[i]}]}:{size:Infinity};
    for(let k=i+1;k<j;k++){const s=best[i][k].size+best[k][j].size;if(s<b.size)b={size:s,i,k,j};}
    if(loop)for(let t=2;t<=6;t++)if(len%t===0){const p=len/t;let same=true;for(let q=i+p;same&&q<j;q++)same=steps[q]===steps[q-p];
      if(same&&best[i][i+p].size+1<b.size)b={size:best[i][i+p].size+1,times:t,i,p};}
    best[i][j]=b;}
  const build=b=>b.program||(b.times?[{do:'repeat',times:b.times,body:build(best[b.i][b.i+b.p])}]:[...build(best[b.i][b.k]),...build(best[b.k][b.j])]);
  return {size:best[0][n].size,program:build(best[0][n])};}

const show=p=>p.map(s=>s.do==='repeat'?`${s.times}x[ ${show(s.body)} ]`:s.do==='move'?s.dir:s.over?`jump ${s.over} ${s.dir}`:s.do).join(', ');
const count=p=>p.reduce((n,s)=>n+1+(s.body?count(s.body):0),0);
const unroll=p=>p.flatMap(s=>s.do==='repeat'?Array(s.times).fill(unroll(s.body)).flat():[s]);
module.exports={codelabLevels,solveMaze,boogieLevels,solveDance,show,count,unroll,DIRS};

if(require.main===module){
  console.log('Code Lab');
  for(const l of codelabLevels()){if(l.puzzle){console.log(`  ${l.level}: jigsaw, stack the ${l.puzzle} pieces A to ${'ABCDEF'[l.puzzle-1]}`);continue;}
    const t=performance.now(),r=solveMaze(l),ms=performance.now()-t;console.log(`  ${l.level}: ${r.size} blocks (Google's ideal: ${l.ideal})  ${show(r.program)}   ${ms.toFixed(0)}ms, ${r.checked} tried`);}
  console.log('Code Boogie');
  for(const l of boogieLevels()){const r=solveDance(l);console.log(`  ${l.level}: ${r.size} blocks (Google's ideal: ${l.ideal})  ${show(r.program)}`);}
}
