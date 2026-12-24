// npm run use -- <fling|trick|speed> <level>   Loads a search result into the game.
const fs=require('fs'),path=require('path');
const [kind,L]=process.argv.slice(2),set=kind==='speed'?'speed':'trick';
const r=JSON.parse(fs.readFileSync(path.join(__dirname,`../results/${kind}_${L}.json`)));
const file=path.join(__dirname,'../overlay/solutions.json'),all=JSON.parse(fs.readFileSync(file));
const level=all.find(l=>l.level===+L);
level[set]=r.blocks.map(({t,x,y,a,dir})=>({t,x,y,...(a?{a}:{}),...(dir?{dir}:{})}));
if(set==='trick')level.trickHits=r.hits;
fs.writeFileSync(file,JSON.stringify(all,null,1));
console.log(`level ${L}: ${set} updated from ${kind}_${L}.json`);
