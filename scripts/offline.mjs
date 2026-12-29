import fs from 'node:fs';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
const icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="#120f16"/><circle cx="256" cy="256" r="183" fill="#28151c" stroke="#dab47a" stroke-width="6"/><path d="M256 70L403 256 256 442 109 256Z" stroke="#af7f54" stroke-width="5" fill="#100f16"/><path fill="#ffda95" d="M256 74L278 272 345 256 351 278 271 293 265 356 282 381 256 410 230 381 247 356 241 293 161 278 167 256 234 272Z"/><path d="M256 74L256 284 234 272Z" fill="#bd7a44"/></svg>';
const icons=[];
for(const size of [192,512]){
 const src='icon-'+size+'.png';await sharp(Buffer.from(icon)).resize(size).png().toFile('dist/'+src);
 icons.push({src:'/'+src,sizes:size+'x'+size,type:'image/png',purpose:'any maskable'});
}
fs.writeFileSync('dist/manifest.webmanifest',JSON.stringify({name:'Soul Fight · Ashen Realm V6',short_name:'Soul Fight',start_url:'/',scope:'/',display:'standalone',orientation:'landscape',background_color:'#0d0d10',theme_color:'#0d0d10',icons}));
const files=['/','/manifest.webmanifest',...icons.map(i=>i.src),...fs.readdirSync('dist/assets',{recursive:true}).filter(n=>fs.statSync('dist/assets/'+n).isFile()).map(n=>'/assets/'+n.replaceAll('\\','/'))];
const tag=createHash('sha256').update(fs.readFileSync('dist/index.html')).digest('hex').slice(0,14);
fs.writeFileSync('dist/sw.js',`const id='ashen-v6-${tag}',files=${JSON.stringify(files)};
self.addEventListener('install',event=>event.waitUntil(caches.open(id).then(c=>c.addAll(files))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ashen-v6-')&&k!==id).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||!files.includes(url.pathname))return;
 const match=()=>caches.open(id).then(c=>c.match(url.pathname));
 if(url.pathname==='/')event.respondWith(fetch(event.request).catch(match));
 else event.respondWith(match().then(r=>r||fetch(event.request)));
});`);
console.log('Offline assets',files.length);

