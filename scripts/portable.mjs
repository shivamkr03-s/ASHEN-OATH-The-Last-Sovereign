// Produce a self-contained edition. Only load the game assets used at runtime.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const output=path.resolve(process.argv[2]||'Ashen-Realm-V6.html');
const read=url=>fs.readFileSync('dist'+url);
const mime=url=>({'.mp3':'audio/mpeg','.webp':'image/webp','.woff2':'font/woff2','.hdr':'application/octet-stream'})[path.extname(url)]||'application/octet-stream';
const dataUrl=url=>'data:'+mime(url)+';base64,'+read(url).toString('base64');
let html=read('/index.html').toString().replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g,'');
const main=html.match(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/);
const sheet=html.match(/<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/);
assert.ok(main&&sheet);
const script=read(main[1]).toString().replace(/<\/script/gi,'<\\/script');
const css=read(sheet[1]).toString().replace(/url\((\/assets\/[^)]+)\)/g,(_,url)=>'url('+dataUrl(url)+')');
html=html.replace(main[0],'').replace(sheet[0],()=>'<style>'+css+'</style>').replace(/<link rel="preload"[^>]*>/g,'');
const standalone=[`<script>
globalThis.realmFiles=Object.create(null);
function saveAsset(path,source,type){
  const binary=atob(source),bytes=new Uint8Array(binary.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i);
  realmFiles[path]=URL.createObjectURL(new Blob([bytes],{type}));
}
`];
let count=0;
for(const name of fs.readdirSync('dist/assets',{recursive:true}).sort()){
  const url='/assets/'+name.replaceAll('\\','/');
  if(!/^\/assets\/(audio|world)\/.+\.(mp3|webp|hdr|bin|realm)$/.test(url)||url.endsWith('sovereign.webp'))continue;
  const bytes=read(url);
  const encoded=bytes.toString('base64');
  assert.ok(Buffer.from(encoded,'base64').equals(bytes));
  standalone.push('saveAsset('+JSON.stringify(url)+',"'+encoded+'","'+mime(url)+'");\n');
  count++;
}
assert.ok(fs.existsSync('dist/assets/world/citadel.realm'));
standalone.push('</script>\n<script type="module">'+script+'</script>\n');
const notices=read('/assets/world/notices.txt').toString().replaceAll('&','&amp;').replaceAll('<','&lt;');
html=html.replace('</body>',()=>'<pre hidden>'+notices+'</pre>'+standalone.join('')+'</body>');
assert.ok(!/\b(src|href)="\/assets\//.test(html));
fs.writeFileSync(output,html);
console.log('Embedded',count,'game assets. Portable bytes',fs.statSync(output).size);
