// npm run verify -- [sets] [levels]   e.g. trick,speed 1,7   Plays shots in the real game and checks they win.
const {chromium}=require('playwright');const server=require('./server');
const sets=(process.argv[2]||'min,trick,speed').split(','),levels=(process.argv[3]||'1,2,3,4,5,6,7,8,9,10').split(',').map(Number);
(async()=>{const stop=await server(),b=await chromium.launch(),pg=await b.newPage({viewport:{width:1440,height:810}});let wins=0,bad=0;
  pg.on('console',m=>{if(/solutions: level .* WON/.test(m.text()))wins++;});
  await pg.goto('http://localhost:8100/presentbounce.html',{timeout:90000});
  let fr;for(let i=0;i<400;i++){fr=pg.frames().find(f=>/scenes\/presentbounce/.test(f.url()));if(fr&&await fr.$('#solutions').catch(()=>0))break;await pg.waitForTimeout(250);}
  await pg.waitForTimeout(6000);
  for(const s of sets)for(const n of levels){
    await fr.click(`#solutions .levels button:nth-child(${n})`);
    if(!await fr.isVisible(`[data-set=${s}]`))continue;
    wins=0;await fr.click(`[data-set=${s}]`);
    for(let t=0;t<40000&&!wins;t+=50)await pg.waitForTimeout(50);
    if(!wins)bad++;console.log(s,n,wins?'WIN':'FAIL');}
  await b.close();stop();console.log(bad?`${bad} failed`:'all won');process.exit(bad?1:0);
})().catch(e=>{console.error(e.message);process.exit(1)});
