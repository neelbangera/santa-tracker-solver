// Opens one Santa Tracker game headless, with its game object reachable as window.game. Used by tools/games.js.
const {chromium}=require('playwright'),{spawn,spawnSync}=require('child_process'),fs=require('fs');const server=require('./server');
const FFMPEG=()=>process.env.FFMPEG||require('ffmpeg-static');
// The games play through Web Audio. Whatever any of them sends to the speakers is also recorded, with the time it started.
function tap(){const connect=AudioNode.prototype.connect;window.__audio=[];
  AudioNode.prototype.connect=function(to,...rest){const c=this.context;if(to===c.destination&&c instanceof AudioContext){
      if(!c.__tap){const out=c.__tap=c.createMediaStreamDestination(),rec=new MediaRecorder(out.stream,{audioBitsPerSecond:160000}),a={rec,parts:[]};
        rec.ondataavailable=e=>a.parts.push(e.data);rec.onstart=()=>{a.start=(performance.timeOrigin+performance.now())/1000;};rec.start();window.__audio.push(a);}
      connect.call(this,c.__tap);}
    return connect.call(this,to,...rest);};}
const tracks=async pg=>(await Promise.all(pg.frames().map(f=>f.evaluate(()=>Promise.all((window.__audio||[]).map(a=>new Promise(done=>{
  a.rec.onstop=()=>{const r=new FileReader();r.onload=()=>done({start:a.start,data:r.result.split(',')[1]});r.readAsDataURL(new Blob(a.parts));};a.rec.stop();})))).catch(()=>[])))).flat();
// lay the recorded sound under the finished video, lined up by the clock
function addSound(file,sound,from,skipped){if(!sound.length)return console.log('no sound was played, so the clip is silent');
  const files=sound.map((t,i)=>{const f=`${file}.${i}.webm`;fs.writeFileSync(f,Buffer.from(t.data,'base64'));return f;});
  const chain=sound.map((t,i)=>{const d=t.start-from;return `[${i+1}:a]${d<0?`atrim=start=${-d},asetpts=PTS-STARTPTS`:`adelay=${Math.round(d*1000)}:all=1`}[a${i}]`;});
  const mix=`${chain.join(';')};${sound.map((_,i)=>`[a${i}]`).join('')}amix=inputs=${sound.length}:normalize=0,apad[a]`,tmp=`${file}.mix.mp4`;
  const r=spawnSync(FFMPEG(),['-y','-loglevel','error','-i',file,...files.flatMap(f=>['-i',f]),'-filter_complex',mix,'-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',tmp],{stdio:'inherit'});
  const secs=f=>{const m=spawnSync(FFMPEG(),['-i',f,'-map','0:a?','-map','0:v?','-c','copy','-f','null','-'],{encoding:'utf8'}).stderr.match(/time=(\d+):(\d+):([\d.]+)(?![\s\S]*time=)/);return m?+m[1]*3600+ +m[2]*60+ +m[3]:0;};
  if(process.env.WHY)console.log(`picture ${secs(file).toFixed(1)}s, sound recorded ${files.map(f=>secs(f).toFixed(1)).join(' + ')}s starting ${sound.map(t=>(t.start-from).toFixed(1)).join(', ')}s in, recording lasted ${(Date.now()/1000-from-skipped).toFixed(1)}s without the pauses`);
  files.forEach(f=>fs.unlinkSync(f));if(r.status)throw new Error('could not add the sound');fs.renameSync(tmp,file);}
// VIDEO=clip.mp4 records what the page shows. add(jpeg, seconds) appends a picture held for that long.
function film(file){const FPS=30,ff=spawn('nice',['-n','10',FFMPEG(),'-y','-loglevel','error','-f','image2pipe','-framerate',`${FPS}`,'-c:v','mjpeg','-i','-','-vf','scale=1280:-2','-c:v','libx264','-threads','2','-preset','medium','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',file],{stdio:['pipe','inherit','inherit']});
  let owed=0;return {async add(jpg,secs){owed+=secs*FPS;while(owed>=.5){owed--;if(!ff.stdin.write(jpg))await new Promise(r=>ff.stdin.once('drain',r));}},end:()=>new Promise(r=>{ff.on('close',r);ff.stdin.end();})};}
module.exports=async(name,{size={width:1600,height:900}}={})=>{
  const stop=await server(),b=await chromium.launch({channel:'chromium',args:['--autoplay-policy=no-user-gesture-required','--use-angle=metal','--enable-gpu']}),pg=await b.newPage({viewport:size});
  if(process.env.VIDEO)await pg.addInitScript(tap);
  let clip,last,from,latest,pausedAt=0,skipped=0,line=Promise.resolve();
  // a picture is held until the next one comes; the clock leaves out the paused stretches
  const clock=t=>t-skipped,show=(jpg,t)=>{const was=last;last={jpg,t};if(was)line=line.then(()=>clip.add(was.jpg,Math.max(0,t-was.t)));};
  const recorders=how=>Promise.all(pg.frames().map(f=>f.evaluate(how=>(window.__audio||[]).forEach(a=>a.rec[how]()),how).catch(()=>{})));const close=async()=>{if(clip){await pg.waitForTimeout(1500).catch(()=>{});await recorders('pause');if(last)show(last.jpg,clock(Date.now()/1000));last=null;await line;const sound=await tracks(pg);await clip.end();addSound(process.env.VIDEO,sound,from,skipped);}await b.close();stop();};
  const roll=async()=>{if(!process.env.VIDEO)return null;clip=film(process.env.VIDEO);const cdp=await pg.context().newCDPSession(pg);    cdp.on('Page.screencastFrame',f=>{cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{});latest=Buffer.from(f.data,'base64');
      if(pausedAt)return;from??=f.metadata.timestamp;show(latest,clock(f.metadata.timestamp));});
    // leave a stretch out of the recording, picture and sound alike
    clip.pause=async()=>{pausedAt=Date.now()/1000;await recorders('pause');};
    clip.resume=async()=>{await recorders('resume');const now=Date.now()/1000;skipped+=now-pausedAt;pausedAt=0;if(latest)show(latest,clock(now));};
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:90});return clip;};
  try{
    // the page keeps its game private; this makes it reachable without touching any file
    await pg.route(u=>u.pathname.endsWith(`/scenes/${name}/index.html`),async rt=>{const res=await rt.fetch({timeout:120000});
      await rt.fulfill({response:res,body:(await res.text()).replace(/(const|let|var) game = new Game\(/,'$1 game = window.game = new Game(')});});
    await pg.goto(`http://localhost:8100/${name}.html`,{timeout:120000});
    let fr;for(let i=0;i<1200;i++){fr=pg.frames().find(f=>f.url().includes(`scenes/${name}`));if(fr&&await fr.evaluate(()=>!!window.game).catch(()=>0)){
      // the site around a game can tell it to pause at any moment, which would swallow our clicks and keys
      await fr.evaluate(()=>{if(window.game.pause)window.game.pause=()=>{};});return {pg,fr,close,browser:b,clip:await roll()};}await pg.waitForTimeout(200);}
    throw new Error(`${name} did not start`);
  }catch(e){await close();throw e;}};
