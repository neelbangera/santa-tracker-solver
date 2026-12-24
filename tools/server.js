// Starts the game server on :8100 unless one is already running. Returns a stop function.
const {spawn}=require('child_process'),path=require('path');
const URL='http://localhost:8100/presentbounce.html';
const up=()=>fetch(URL).then(r=>r.ok,()=>false);
module.exports=async()=>{
  if(await up())return ()=>{};
  const s=spawn('node',['serve.js','--port','8100','--cache'],{cwd:path.join(__dirname,'../game'),stdio:'ignore',env:{...process.env,NO_CLIPBOARD:'1'}});
  for(let i=0;i<120;i++){await new Promise(r=>setTimeout(r,500));if(await up())return ()=>s.kill();}
  s.kill();throw new Error('game server did not start');
};
