// Loads a game's own level files, so no level is ever copied by hand. Every page API they touch is an inert stand-in.
const fs=require('fs'),path=require('path'),vm=require('vm');
const SCENES=path.join(__dirname,'../../game/static/scenes');
module.exports=(game,files,globals={})=>{
  if(!fs.existsSync(`${SCENES}/${game}`))throw new Error(`${game} is missing from game/. Run ./setup.sh`);
  const c={console,Math,window:{},...globals},root={};vm.createContext(c);
  c.goog={provide(n){let o=c;for(const k of n.split('.'))o=o[k]||(o[k]={});},require(){},inherits(a,b){Object.setPrototypeOf(a.prototype,b.prototype);a.prototype.constructor=a;}};
  c._msg=s=>s[0];
  for(const f of files)vm.runInContext(fs.readFileSync(`${SCENES}/${game}/js/${f}.js`,'utf8'),c,{filename:f});
  c.run=s=>vm.runInContext(s,c);return c;};
