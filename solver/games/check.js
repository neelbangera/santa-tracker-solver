// Second opinion on programs.js, sharing none of its search: write out every program by brute force and see how short a winner can be.
const {codelabLevels,solveMaze,boogieLevels,solveDance,DIRS,unroll,count}=require('./programs');
let bad=0;const say=(ok,s)=>{if(!ok)bad++;console.log((ok?'ok   ':'WRONG ')+s);};
// walk the elf one move at a time
function walks(l,p){let [x,y]=l.start;for(const s of unroll(p)){const [dx,dy]=DIRS[s.dir],n=s.do==='jump'?s.over+1:1;x+=dx*n;y+=dy*n;if(!l.free(x,y))return 0;if(x===l.present.x&&y===l.present.y)return 1;}return 0;}
for(const l of codelabLevels()){if(l.puzzle)continue;const r=solveMaze(l),used=JSON.stringify(r.program);
  say(walks(l,r.program)&&count(r.program)===r.size&&r.size===l.ideal,`Code Lab ${l.level}: ${r.size} blocks reach the present`);
  // depth first over all programs with fewer blocks, as nested lists; a program is dropped only once the elf has already crashed
  const cap=s=>s[0].toUpperCase()+s.slice(1),atoms=[];for(const d in DIRS){if(l.tools.includes('maze_move'+cap(d)))atoms.push({do:'move',dir:d});if(l.tools.includes('controls_jump'))for(let k=1;k<=3;k++)atoms.push({do:'jump',over:k,dir:d});}
  const loops=l.tools.includes('controls_repeat'),memo=[[[]]];let tried=0,found=null;
  const kind=s=>s.do==='move'?'maze_move'+cap(s.dir):s.do==='jump'?'controls_jump':'controls_repeat',kinds=p=>p.flatMap(s=>[kind(s),...(s.body?kinds(s.body):[])]);
  const all=n=>memo[n]||=(()=>{const out=[];for(let k=1;k<=n;k++){const first=k===1?atoms:loops?all(k-1).flatMap(b=>[2,3,4,5,6].map(t=>({do:'repeat',times:t,body:b}))):[];for(const f of first)for(const rest of all(n-k))out.push([f,...rest]);}return out;})();
  const test=p=>{tried++;if(walks(l,p)){const k=kinds(p);if(l.required.every(q=>k.includes(q)))found=p;}};
  // whole lists up to 5 blocks; beyond that, first block + rest without storing
  const each=(n,head)=>{if(!n){test(head);return;}for(let k=1;k<=n&&!found;k++){const first=k===1?atoms:loops?all(k-1).flatMap(b=>[2,3,4,5,6].map(t=>({do:'repeat',times:t,body:b}))):[];for(const f of first){const h=[...head,f];let [x,y]=l.start,dead=false;for(const s of unroll(h)){const [dx,dy]=DIRS[s.dir],m=s.do==='jump'?s.over+1:1;x+=dx*m;y+=dy*m;if(!l.free(x,y)){dead=true;break;}if(x===l.present.x&&y===l.present.y)break;}if(!dead)each(n-k,h);if(found)return;}}};
  for(let n=1;n<r.size&&!found;n++)each(n,[]);
  say(!found,`Code Lab ${l.level}: none of ${tried} shorter programs wins`);}
for(const l of boogieLevels()){const r=solveDance(l),want=l.steps.join();
  say(unroll(r.program).map(s=>s.do).join()===want&&count(r.program)===r.size&&r.size===l.ideal,`Code Boogie ${l.level}: ${r.size} blocks dance the ${l.steps.length} steps`);
  // grow every phrase of the dance that some program of n blocks can produce
  const part=new Set();for(let i=0;i<l.steps.length;i++)for(let j=i+1;j<=l.steps.length;j++)part.add(l.steps.slice(i,j).join());
  const by=[null,new Set(l.steps)],have=new Set(l.steps);for(let n=2;n<r.size;n++){const s=new Set(),add=p=>{if(part.has(p)&&!have.has(p)){have.add(p);s.add(p);}};
    for(let k=1;k<n;k++)for(const a of by[k])for(const b of by[n-k])add(a+','+b);if(l.tools.includes('controls_repeat'))for(const a of by[n-1])for(let t=2;t<=6;t++)add(Array(t).fill(a).join());by.push(s);}
  say(!have.has(want),`Code Boogie ${l.level}: no shorter program exists`);}
console.log(bad?`${bad} problems`:'all good');process.exit(bad?1:0);
