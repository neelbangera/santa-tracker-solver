// npm run games -- <santasearch|codelab|codeboogie|matching|penguindash> [options]
// Solves a Santa Tracker game and plays the answer in the real thing, in a hidden browser.
const open=require('./page'),fs=require('fs'),path=require('path');const G='../solver/games/';
const RESULTS=path.join(__dirname,'../results'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const save=(n,o)=>fs.writeFileSync(`${RESULTS}/${n}.json`,JSON.stringify(o)),load=(n,d)=>{try{return JSON.parse(fs.readFileSync(`${RESULTS}/${n}.json`));}catch(e){return d;}};

// after a win the site covers the game with its own screen; press its "play again" button, as a player would
const again=async pg=>{const b=pg.locator('santa-overlay #playagainButton');await b.waitFor({state:'visible',timeout:20000});await sleep(900);await b.click();await b.waitFor({state:'hidden',timeout:20000});await sleep(600);};

// Code Lab and Code Boogie share one block editor. The program is laid out as its starting blocks; the game itself runs and judges it.
const xml=p=>p.reduceRight((next,s)=>{const f=(n,v)=>`<field name="${n}">${v}</field>`;
  const [type,inner]=s.do==='repeat'?['controls_repeat',f('TIMES',s.times)+`<statement name="DO">${xml(s.body)}</statement>`]:s.do==='move'?['maze_move'+s.dir[0].toUpperCase()+s.dir.slice(1),'']:
    s.over?['controls_jump',f('LENGTH',s.over)+f('DIRECTION',s.dir)]:s.piece?[s.piece,'']:['dance_'+s.do,''];
  return `<block type="${type}">${inner}${next?`<next>${next}</next>`:''}</block>`;},'');
async function blocks(name,levels){
  const P=require(G+'programs'),{pg,fr,close}=await open(name);let all=true;
  try{
    if(name==='codeboogie'){await fr.waitForSelector('#mode-teacher',{state:'visible',timeout:60000});await sleep(1500);await fr.click('#mode-teacher');}
    for(const l of levels){
      await fr.waitForFunction(n=>window.game.levelNumber===n&&!document.querySelector('.result.is-visible'),l.level-1,{timeout:60000});await sleep(1000);
      const program=l.pieces?Array.from({length:l.pieces},(_,i)=>({piece:`puzzle_${l.level-1}${'ABCDEF'[i]}`})):l.program;
      await fr.evaluate(x=>{const b=window.game.blockly;b.currentLevel.startBlocks=`<xml>${x}</xml>`;b.loadBlocks_();},xml(program));await sleep(500);
      if(!l.pieces){if(name==='codeboogie')await fr.waitForFunction(()=>!window.game.isPlaying&&!window.game.scene.blockRunner_.isRunning,null,{timeout:60000});await fr.click('.scene__play');}
      const res=await fr.waitForFunction(()=>{const r=document.querySelector('.result.is-visible');return r&&{ok:r.classList.contains('result--success'),say:r.querySelector('.result__details').textContent.trim()};},null,{timeout:120000}).then(h=>h.jsonValue());
      // the game only stays silent when the program is right and no longer than Google's own best
      const ok=res.ok&&!res.say;all=all&&ok;console.log(`level ${l.level}: ${ok?'perfect':res.ok?'solved':'FAILED'}${res.say?` ("${res.say}")`:''}   ${l.pieces?`jigsaw of ${l.pieces}`:`${l.size} blocks: ${P.show(l.program)}`}`);
      if(!res.ok)return false;
      await sleep(400);await fr.click('.result.is-visible .result__button--continue');}
  }finally{await close();}
  return all;}

// Penguin Dash, driven one frame at a time by the page itself: the game's own code runs every frame, only the clock is ours.
const driver=async fr=>{await fr.waitForFunction(()=>window.game.game&&window.game.game.state.getCurrentState()?.penguin&&window.game.game.state.current==='Game',null,{timeout:120000});await sleep(1000);
  await fr.evaluate(M=>{const g=window.game.game,st=g.state.getCurrentState(),up=window.game.levelUp;g.raf.stop();g.lockRender=true;
    let t=Math.floor(g.time.now),off=0;const real=Date.now();Date.now=()=>real+off;
    const tick=window.__tick=()=>{off+=17;t+=17;g.update(t);};
    let up1=null;up.show=(l,cb)=>{up1=cb;};window.game.gameover=()=>{};g.paused=false;
    window.__next=lv=>{for(const l of st.levels)for(const k in l)l[k].group.visible=false;st.level=lv;st.dead=false;st.onPath=true;st.restartLevel_();g.paused=false;
      const e=st.penguin.elem;g.stage.updateTransform();e.body.reset(e.x,e.y);}; // or its box starts where the last level ended
    window.__key=k=>{const m=M[k],K=st.keys;K.left.isDown=m[0]<0;K.right.isDown=m[0]>0;K.up.isDown=m[1]<0;K.down.isDown=m[1]>0;};
    // the level exactly as it stands now: ground, walls, and where every floe is in its swing
    // (a flipped sprite has a negative size, but its box does not move)
    window.__level=()=>{const L=st.levels[st.level-1],p=st.penguin.elem,r=k=>L[k].group.children.map(e=>[e.x-e.anchor.x*Math.abs(e.width)+e.scale.x*e.body.offset.x,e.y-e.anchor.y*Math.abs(e.height)+e.scale.y*e.body.offset.y,e.body.width,e.body.height]);
      const movers=g.tweens.getAll().filter(t=>L.moving.group.children.includes(t.target)).map(t=>{const d=t.timeline[0],a=Object.keys(d.vStartCache)[0];return {x:t.target.x,y:t.target.y,w:215,h:215,axis:a,from:d.vStartCache[a],to:d.vEndCache[a],duration:d.duration,dt:d.dt,back:d.inReverse,now:t.target[a],ms:17};});
      return {snow:r('snow'),ice:r('ice'),obstacle:r('obstacle'),finish:r('finish'),movers,start:[p.x,p.y],off:[p.body.offset.x-p.anchor.x*p.width,p.body.offset.y-p.anchor.y*p.height],iceFlag:st.onFastIce};};
    let over=false;const end=st.gameover_.bind(st);st.gameover_=()=>{over=true;if(window.__end)end();};
    window.__run=keys=>{const lv=st.level,path=[];over=false;for(const k of keys){window.__key(k);tick();const p=st.penguin.elem;path.push([p.x,p.y,p.body.velocity.x,p.body.velocity.y]);if(over||st.level!==lv)return {done:true,frames:path.length,path};if(st.dead)break;}return {done:false,frames:path.length,path};};
  },require(G+'penguindash').MOVES);};
// The same run at normal speed, drawing as it goes, so it can be filmed with its sound
const live=(fr,keys)=>fr.evaluate(async keys=>{const g=window.game.game,path=[],t0=performance.now();let r={done:false};
  for(let i=0;i<keys.length&&!r.done;){await new Promise(requestAnimationFrame);const due=Math.min(keys.length,i+12,Math.floor((performance.now()-t0)/17)+1);if(due<=i)continue;
    // only the last step of each screen refresh needs drawing
    if(due-i>1){g.lockRender=true;r=window.__run(keys.slice(i,due-1));path.push(...r.path);i=due-1;if(r.done)break;}
    g.lockRender=false;r=window.__run(keys.slice(i,due));path.push(...r.path);i=due;}
  window.santaApp.fire('sound-trigger','pnd_slide_stop');return {done:r.done,frames:path.length,path};},keys);
// The fastest route for a level. Levels without floes are always the same, so those are only worked out once.
const route=async(fr,lv)=>{const D=require(G+'penguindash'),store=load('penguindash',{});await fr.evaluate(lv=>window.__next(lv),lv);const T=new D.Track(await fr.evaluate(()=>window.__level()));
  const old=!T.movers.length&&store[lv];if(old&&T.run(old).done)return {T,keys:old,ms:0,cached:true};
  const t0=performance.now(),k=D.solve(T);if(!k)throw new Error(`no route found for level ${lv}`);const keys=[...D.polish(T,k,100000)];
  if(!T.movers.length){store[lv]=keys;save('penguindash',store);}return {T,keys,ms:performance.now()-t0};};
const drift=(T,keys,path)=>{const sim=[];T.run(keys,sim);let w=0;for(let i=0;i<Math.min(sim.length,path.length)-1;i++)for(let j=0;j<4;j++)w=Math.max(w,Math.abs(sim[i][j]-path[i][j]));return w;};

const play={
  // options: maps (comma separated), rounds
  async santasearch(maps='museum,secretlab,mountains,beach',rounds=1){
    const png=require(G+'png'),{Finder,NAMES}=require(G+'santasearch'),SIZE={beach:.8};
    const {pg,fr,close,browser}=await open('santasearch');let all=true;
    try{
      // the only reference: the six icons from the game's own drawer
      const icons={},ip=await browser.newPage();for(const n of NAMES){const svg=fs.readFileSync(`${__dirname}/../game/static/scenes/santasearch/img/${n}.svg`).toString('base64');
        await ip.setContent(`<style>body{margin:0}img{display:block}</style><img height=600 src="data:image/svg+xml;base64,${svg}">`);await ip.waitForFunction(()=>document.images[0].complete);icons[n]=png(await ip.locator('img').screenshot({omitBackground:true}));}await ip.close();
      const twins=load('santasearch_twins',{}),finders={};let won=false;
      await fr.waitForSelector('.choose-map.is-visible',{timeout:60000});await sleep(2500);
      // the game centres the map behind its character drawer; make the window that much taller so no edge is cut off
      const drawer=await fr.evaluate(()=>document.querySelector('.drawer').getBoundingClientRect().height);await pg.setViewportSize({width:1600,height:900+Math.ceil(drawer)});await sleep(800);
      for(let round=1;round<=rounds;round++)for(const map of maps.split(',')){
        await fr.evaluate(()=>{document.querySelectorAll('[data-gui-off]').forEach(e=>{e.style.visibility='';});document.querySelectorAll('.solver-ring').forEach(e=>e.remove());});
        if(won){await again(pg);won=false;}else await fr.evaluate(()=>{if(!document.querySelector('.choose-map.is-visible'))window.game.restart();});
        await fr.waitForSelector('.choose-map.is-visible');await sleep(600);
        await fr.evaluate(m=>document.querySelector(`[data-map=${m}]`).click(),map);
        await fr.waitForFunction(m=>window.game.map.mapName===m&&!document.querySelector('.choose-map.is-visible')&&document.querySelector('.map__character'),map,{timeout:60000});await sleep(1500);
        // look at the whole map, with the drawer out of the way
        const box=await fr.evaluate(()=>{const d=document.querySelector('.drawer');d.dataset.guiOff=1;d.style.visibility='hidden';d.querySelectorAll('*').forEach(e=>{e.dataset.guiOff=1;e.style.visibility='hidden';});const r=document.querySelector('.map').getBoundingClientRect();return [r.x,r.y,r.width,r.height];});
        const at=await (await fr.frameElement()).boundingBox(),raw=await pg.screenshot(),shot=png(raw);
        const k=box[2]/1600,scale=k*(SIZE[map]||1),f=finders[scale]||(finders[scale]=new Finder(icons,scale)),ox=at.x+box[0],oy=at.y+box[1];
        const known={};for(const n in twins[map]||{})known[n]=twins[map][n].map(([x,y,p])=>[x*k+ox,y*k+oy,p]);
        const t0=performance.now(),todo=f.plan(shot,known),ms=performance.now()-t0;
        const got=n=>fr.evaluate(n=>document.querySelector(`.drawer__item--${n}`).classList.contains('drawer__item--found'),n);
        const line=[];let missed=0;
        // the screenshot is taken, so the drawer can come back; in recordings each find also gets a ring
        // (the game takes a found character off the map, so the ring keeps its picture from the screenshot)
        if(process.env.VIDEO)await fr.evaluate(u=>{window.__seen=u;},`data:image/png;base64,${raw.toString('base64')}`);
        await fr.evaluate(()=>document.querySelectorAll('[data-gui-off]').forEach(e=>{e.style.visibility='';}));
        const ring=c=>fr.evaluate(([x,y])=>{const d=document.body.appendChild(document.createElement('div'));d.className='solver-ring';d.style.cssText=`position:fixed;background:url(${window.__seen}) ${42-x}px ${42-y}px no-repeat;left:${x-48}px;top:${y-48}px;width:84px;height:84px;border:6px solid #fff;border-radius:50%;box-shadow:0 0 0 5px #e5252a,inset 0 0 0 5px #e5252a;z-index:9999;pointer-events:none`;},[c.x-at.x,c.y-at.y]);
        for(const n of NAMES){let clicks=0,ok=await got(n);const tried=[];if(!ok)for(const c of todo[n]){clicks++;tried.push(c);await pg.mouse.click(c.x,c.y);await sleep(process.env.VIDEO?700:60);ok=await got(n);
            if(ok){if(process.env.VIDEO){await ring(c);await sleep(500);}break;}if(c.part>.2&&clicks===1)c.twin=true;}
          if(ok)for(const c of tried)if(c.twin){((twins[map]=twins[map]||{})[n]=twins[map][n]||[]).push([Math.round((c.x-ox)/k),Math.round((c.y-oy)/k),+c.part.toFixed(2)]);save('santasearch_twins',twins);}
          if(!ok){missed++;all=false;if(process.env.WHY)console.log(n,await fr.evaluate(n=>{const c=window.game.map.characters[n],r=c.layerElem[0].getBoundingClientRect();return `${c.layerElem[0].id} at ${[r.x,r.y,r.width,r.height].map(Math.round)}`;},n),'tried',JSON.stringify(tried.map(c=>[c.x,c.y,+(c.part||c.score).toFixed(2)])));}line.push(`${n} ${ok?clicks===1?'✓':`✓ (${clicks} clicks)`:'✗'}`);}
        won=!missed;console.log(`${map}: ${6-missed}/6 found, looked for ${ms.toFixed(0)}ms   ${line.join('  ')}`);
        if(process.env.KEEP)fs.writeFileSync(`${process.env.KEEP}_${map}${round}.png`,raw);if(process.env.SHOT)fs.writeFileSync(`${process.env.SHOT}_${map}${round}.png`,await pg.screenshot());}
    }finally{await close();}
    return all;},
  async codelab(){const P=require(G+'programs');return blocks('codelab',P.codelabLevels().map(l=>l.puzzle?{level:l.level,pieces:l.puzzle}:{level:l.level,ideal:l.ideal,...P.solveMaze(l)}));},
  async codeboogie(){const P=require(G+'programs');return blocks('codeboogie',P.boogieLevels().map(l=>({level:l.level,ideal:l.ideal,...P.solveDance(l)})));},

  // options: games to play
  async matching(games=1){
    const M=require(G+'matching'),m=M.model(),known={},plan=(L,last)=>known[L+JSON.stringify(last)]||=(()=>{const set=M.layouts(m,L,last),p=new M.Player(set);return {set,p,mean:p.turns(p.start)};})();
    // the clock is running in there, so work out the big levels before sitting down
    const t0=performance.now();for(let L=0;L<10;L++)plan(L,null);console.log(`thought about it for ${((performance.now()-t0)/1000).toFixed(1)}s`);
    const {pg,fr,close}=await open('matching');let all=true;
    try{
      await fr.waitForFunction(()=>window.game.isPlaying&&window.game.doors.length,null,{timeout:60000});await sleep(1500);
      for(let g=1;g<=games;g++){let last=null,sum=0;const line=[];
        for(let L=0;L<10;L++){
          await fr.waitForFunction(L=>window.game.levelModel.get()===L+1&&window.game.numberOfCompletedDoors===0&&window.game.doors.length===window.game.levelModel.getNumberOfDoors()&&!window.game.doors.some(d=>d.isOpened||d.isCompleted)&&!window.game.levelUp.bgElem.hasClass('is-visible'),L,{timeout:15000});
          const {set,p,mean}=plan(L,last);
          // open a door with a real click, then look at the picture behind it; a closed door is never peeked at
          const look=async i=>{const d=set.doors[i];await fr.waitForFunction(d=>!document.querySelectorAll('.door')[d].classList.contains('door--open')&&window.game.numberOfOpenedDoors<2,d,{timeout:5000});
            await fr.locator(`.door-target[data-target="${d}"]`).click(); // waits until the door can really take a click
            return fr.waitForFunction(d=>{const e=document.querySelectorAll('.door')[d];return e.classList.contains('door--open')&&e.querySelector('.card').className.match(/card--figure-\d+/)[0];},d,{timeout:5000}).then(h=>h.jsonValue());};
          const it=p.moves();let r=it.next();while(!r.done)r=it.next(await look(r.value));
          sum+=r.value.turns;line.push(`${r.value.turns} (${mean.toFixed(1)})`);last=M.lastPattern(set,r.value.layout);}
        const end=await fr.evaluate(()=>({score:window.game.scoreboard.score,over:!window.game.isPlaying,left:Math.floor(window.game.scoreboard.countdown)}));all=all&&end.over;
        console.log(`game ${g}: ${end.over?'all 10 levels cleared':'NOT finished'} in ${sum} turns, ${end.score} points, ${end.left}s left   turns (expected): ${line.join(' ')}`);
        if(g<games)await again(pg);}
    }finally{await close();}
    return all;},

  // options: first level, last level
  async penguindash(from=1,to=10){
    const film=!!process.env.VIDEO,{fr,close,clip}=await open('penguindash',{size:film?{width:1280,height:800}:{width:640,height:400}});let all=true,sum=0;
    try{await driver(fr);
      for(let lv=+from;lv<=+to;lv++){await clip?.pause();const {T,keys,ms,cached}=await route(fr,lv);await clip?.resume();
        const r=film?await live(fr,[...keys]):await fr.evaluate(keys=>window.__run(keys),[...keys]);const ok=r.done&&r.frames>=keys.length-3;all=all&&ok;sum+=r.frames;
        console.log(`level ${lv}: ${ok?'finished':'FAILED'} in ${(r.frames*.017).toFixed(2)}s (${r.frames} frames, planned ${keys.length})   ${cached?'route from last time':`planned in ${(ms/1000).toFixed(1)}s`}, ${T.movers.length} floes, worst drift from plan ${drift(T,keys,r.path)}`);}
      console.log(`total ${(sum*.017).toFixed(1)}s`);
    }finally{await close();}
    return all;},
};
module.exports={play,xml,driver,route,again,open,sleep,save,load};
if(require.main===module){const [name,...a]=process.argv.slice(2);
  if(!play[name]){console.error(`Pick one: ${Object.keys(play).join(', ')}`);process.exit(1);}
  play[name](...a).then(ok=>process.exit(ok?0:1),e=>{console.error(e.message);process.exit(1);});}
