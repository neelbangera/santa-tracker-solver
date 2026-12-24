// node tools/spots.js [map]   Audits the Santa Search finder on every hiding spot there is: all 4 maps, all characters, all spots.
// Prints how often the first click is right, and how long the looking takes.
const {chromium}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path');
const png=require('../solver/games/png'),{Finder,NAMES,OPT}=require('../solver/games/santasearch');
const IMG=path.join(__dirname,'../game/static/scenes/santasearch/img'),DIR=path.join(os.tmpdir(),'santa-spots'),MAPS=['museum','secretlab','mountains','beach'];
const nth=(list,ok)=>{let i=0;for(const c of list){if(ok(c))return i;i++;}return -1;};
async function render(){fs.mkdirSync(DIR,{recursive:true});const b=await chromium.launch(),pg=await b.newPage({viewport:{width:1600,height:900}}),truth=[];
  for(const n of NAMES){await pg.setContent(`<style>body{margin:0}img{display:block}</style><img height=600 src="data:image/svg+xml;base64,${fs.readFileSync(`${IMG}/${n}.svg`).toString('base64')}">`);await pg.waitForFunction(()=>document.images[0].complete);await pg.locator('img').screenshot({path:`${DIR}/icon_${n}.png`,omitBackground:true});}
  for(const map of MAPS){await pg.setContent(`<style>body{margin:0}svg{display:block;width:1600px;height:900px}</style>${fs.readFileSync(`${IMG}/maps/${map}.svg`,'utf8').replace(/<\?xml.*?\?>/,'')}`);
    for(let v=1;v<=7;v++){const t=await pg.evaluate(([names,v])=>{const o={};for(const n of names){const id=n.replace('-','').toUpperCase();for(let i=1;i<=9;i++){const e=document.getElementById(`${id}-${i}`);if(e){e.style.display=i===v?'inline':'none';if(i===v){const r=e.getBoundingClientRect();o[n]=[r.x,r.y,r.width,r.height];}}}}return o;},[NAMES,v]);
      if(!Object.keys(t).length)continue;const f=`${map}${v}.png`;await pg.screenshot({path:`${DIR}/${f}`});truth.push({map,v,f,t});}}
  await b.close();fs.writeFileSync(`${DIR}/truth.json`,JSON.stringify(truth));}
(async()=>{if(!fs.existsSync(`${DIR}/truth.json`)||process.env.FRESH)await render();
  const truth=JSON.parse(fs.readFileSync(`${DIR}/truth.json`)),icons={},finders={};for(const n of NAMES)icons[n]=png(fs.readFileSync(`${DIR}/icon_${n}.png`));
  let twins={};try{twins=JSON.parse(fs.readFileSync(path.join(__dirname,'../results/santasearch_twins.json')));}catch(e){}
  let first=0,ever=0,clicks=0,all=0,slow=0;const times=[];
  for(const {map,v,f,t} of truth){if(process.argv[2]&&map!==process.argv[2])continue;const img=png(fs.readFileSync(`${DIR}/${f}`)),k=map==='beach'?.8:1,F=finders[k]||(finders[k]=new Finder(icons,k));
    const t0=performance.now(),plan=F.plan(img,twins[map]||{});let spent=performance.now()-t0;
    for(const n in t){all++;const [x,y,w,h]=t[n],t1=performance.now(),at=nth(plan[n],c=>c.x>=x&&c.x<=x+w&&c.y>=y&&c.y<=y+h);spent+=performance.now()-t1;if(at===0)first++;if(at>=0){ever++;clicks+=at+1;}
      if(at)console.log(`  ${map} spot ${v} ${n}: ${at<0?'never':`click ${at+1}`}`);}times.push(spent);}
  times.sort((a,b)=>a-b);console.log(`${first}/${all} on the first click, ${ever}/${all} found, ${(clicks/ever).toFixed(2)} clicks each. Looking: ${times[times.length>>1].toFixed(0)}ms typical, ${times.at(-1).toFixed(0)}ms worst`);
})().catch(e=>{console.error(e.message);process.exit(1);});
