// node record.js <clip>...   Records the local game frame by frame (smooth even on a busy Mac).
// npm run record -- trickshot-level7 all-10-levels speedrun-all-10
const {chromium}=require('playwright');
const {spawn}=require('child_process');
const server=require('../tools/server');
const FFMPEG=process.env.FFMPEG||require('ffmpeg-static');
const CLIPS={
  'trickshot-level7':{level:7,set:'trick',wins:1},
  'all-10-levels':{level:1,set:'min',all:true,wins:10},
  'speedrun-all-10':{level:1,set:'speed',all:true,wins:10},
};
async function record(b,name){
  const c=CLIPS[name],pg=await b.newPage({viewport:{width:1600,height:900}});let wins=0;
  pg.on('console',m=>{if(/solutions: level .* WON/.test(m.text()))wins++;});
  await pg.clock.install();
  await pg.goto('http://localhost:8100/presentbounce.html',{timeout:90000});
  let fr;for(let i=0;i<600;i++){fr=pg.frames().find(f=>/scenes\/presentbounce/.test(f.url()));if(fr&&await fr.$('#solutions').catch(()=>0))break;await pg.waitForTimeout(250);}
  await pg.waitForTimeout(6000);                       // let the first level finish
  await pg.clock.pauseAt(await pg.evaluate(()=>Date.now())+15000);
  await pg.addStyleTag({content:'santa-chrome,santa-notice{visibility:hidden!important}'});
  await fr.addStyleTag({content:'#solutions{visibility:hidden!important}'});
  const cdp=await pg.context().newCDPSession(pg);
  await cdp.send('Animation.enable');await cdp.send('Animation.setPlaybackRate',{playbackRate:.25});
  const click=q=>fr.evaluate(q=>document.querySelector(q).click(),q);
  await click(`#solutions .levels button:nth-child(${c.level})`);
  await click(`#solutions [data-set=${c.set}]`);
  if(c.all)await click('#solutions [data-do=all]');
  wins=0;
  const ff=spawn('nice',['-n','10',FFMPEG,'-y','-loglevel','error','-f','image2pipe','-framerate','60','-i','-','-c:v','libx264','-preset','medium','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart',`${__dirname}/${name}.mp4`],{stdio:['pipe','inherit','inherit']});
  ff.on('exit',code=>{if(code){console.error('ffmpeg failed',code);process.exit(1);}});
  let frames=0,after=0,poster=false;
  while(frames<60*90&&after<110){
    // the game's present fade-in can fire after a fast win removed the present: harmless
    await pg.clock.runFor(16).catch(e=>{if(!/reading '\$el_'/.test(e.message))throw e;});
    const img=await pg.screenshot({type:'jpeg',quality:92});
    if(!ff.stdin.write(img))await new Promise(r=>ff.stdin.once('drain',r));
    frames++;
    if(wins>=c.wins){if(!poster){poster=true;require('fs').writeFileSync(`${__dirname}/${name}.jpg`,img);}after++;}
  }
  ff.stdin.end();await new Promise(r=>ff.on('close',r));await pg.close();
  console.log(name,wins>=c.wins?'OK':'INCOMPLETE',`wins=${wins}`,`${(frames/60).toFixed(1)}s`);
}
(async()=>{const stop=await server();const b=await chromium.launch();
  for(const n of process.argv.slice(2))await record(b,n);
  await b.close();stop();})().catch(e=>{console.error(e.message);process.exit(1)});
