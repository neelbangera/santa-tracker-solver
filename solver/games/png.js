// Minimal PNG reader (8-bit RGB/RGBA, no interlace): what Chrome's screenshots use.
const zlib=require('zlib');
module.exports=buf=>{let p=8,w,h,ch;const z=[];
  while(p<buf.length){const n=buf.readUInt32BE(p),t=buf.toString('latin1',p+4,p+8),d=buf.subarray(p+8,p+8+n);p+=12+n;
    if(t==='IHDR'){w=d.readUInt32BE(0);h=d.readUInt32BE(4);if(d[8]!==8||(d[9]!==2&&d[9]!==6)||d[12])throw new Error('unsupported PNG');ch=d[9]===6?4:3;}
    else if(t==='IDAT')z.push(d);else if(t==='IEND')break;}
  const raw=zlib.inflateSync(Buffer.concat(z)),s=w*ch,o=new Uint8Array(s*h);
  for(let y=0,i=0;y<h;y++){const f=raw[i++],q=y*s,u=q-s;
    for(let x=0;x<s;x++,i++){const a=x>=ch?o[q+x-ch]:0,b=y?o[u+x]:0;let v=raw[i];
      if(f===1)v+=a;else if(f===2)v+=b;else if(f===3)v+=(a+b)>>1;
      else if(f===4){const c=x>=ch&&y?o[u+x-ch]:0,e=a+b-c,pa=Math.abs(e-a),pb=Math.abs(e-b),pc=Math.abs(e-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
      o[q+x]=v;}}
  return {w,h,ch,data:o};};
