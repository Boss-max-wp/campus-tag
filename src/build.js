const fs=require('fs'),r=f=>fs.readFileSync(f,'utf8'),esc=s=>s.replace(/<\/script/gi,'<\\/script');
let css=r('node_modules/leaflet/dist/leaflet.css').replace(/url\(images\/[^)]*\)/g,'none');
const libs=['node_modules/leaflet/dist/leaflet.js','node_modules/mqtt/dist/mqtt.min.js','node_modules/qrcode-generator/dist/qrcode.js'].map(r).join('\n;\n').replace(/\/\/# sourceMappingURL.*/g,'');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',r('src/index.html').replace('/*LEAFLET_CSS*/',()=>css).replace('/*LIBS*/',()=>esc(libs)).replace('/*APP*/',()=>esc(r('src/app.js'))));
