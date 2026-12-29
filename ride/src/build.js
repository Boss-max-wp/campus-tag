const fs=require('fs'),r=f=>fs.readFileSync(f,'utf8'),esc=s=>s.replace(/<\/script/gi,'<\\/script');
const css=r('node_modules/maplibre-gl/dist/maplibre-gl.css');
const libs=['node_modules/maplibre-gl/dist/maplibre-gl.js','node_modules/mqtt/dist/mqtt.min.js'].map(r).join('\n;\n').replace(/\/\/# sourceMappingURL.*/g,'');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',r('src/index.html').replace('/*MAP_CSS*/',()=>css).replace('/*LIBS*/',()=>esc(libs)).replace('/*CAMS*/',()=>'const VOICE='+r('src/voice.json')+';const MAP_STYLE='+esc(r('src/style.json'))+';const CAMS_BUILTIN='+esc(r('src/cams.json'))).replace('/*APP*/',()=>esc(r('src/app.js'))));
