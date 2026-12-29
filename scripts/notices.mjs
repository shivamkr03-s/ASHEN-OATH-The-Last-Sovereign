import fs from 'node:fs';
const notices=[fs.readFileSync('ASSET_LICENSE_MANIFEST.md','utf8')];
for(const lib of ['three','react','react-dom','lucide-react','meshoptimizer','@fontsource-variable/cinzel','@fontsource-variable/source-serif-4','@fontsource/jetbrains-mono']){
 const prefix='node_modules/'+lib+'/LICENSE';
 const file=fs.existsSync(prefix)?prefix:prefix+'.md';
 notices.push(lib+'\n'+fs.readFileSync(file,'utf8'));
}
fs.writeFileSync('public/assets/world/notices.txt',notices.join('\n\n').replace(/[ \t]+$/gm,''));
