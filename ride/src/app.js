{
const $=i=>document.getElementById(i),now=()=>Date.now();
const BROKERS=window.TEST_BROKERS||['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt'];
const DATA='https://raw.githubusercontent.com/beachdayme49/speedradar-data/main/v1/cameras.tsv.gz';
const AB='ABCDEFGHJKMNPQRSTUVWXYZ23456789',QUICK=['等我一下','我要加油','靠邊停'],COL=['#4cc9f0','#4ade80','#ff9f5a','#d9a7ff','#ff8fb8','#f4e04d'];
const rs=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>AB[x%31]).join('');
const store={get(k){try{return localStorage.getItem('ride.'+k)||''}catch{return''}},set(k,v){try{localStorage.setItem('ride.'+k,v)}catch{}}};
const me=rs(10);              // 每次開頁都換新身分，不留可追蹤的代號
let mode=null,net=null,room='',pos=null,watch=null,wake=null,mic=null,muted=false,audio=null,map,meMk,follow=true,peers={},timers=[],demoT=null,gpsAt=0;

/* ---------- 計算 ---------- */
const R=Math.PI/180;
const dist=(a,b)=>Math.hypot((b.lng-a.lng)*R*Math.cos((a.lat+b.lat)/2*R),(b.lat-a.lat)*R)*6371e3;
const brg=(a,b)=>(Math.atan2((b.lng-a.lng)*Math.cos(a.lat*R),b.lat-a.lat)/R+360)%360;
const adiff=(a,b)=>Math.abs((a-b+540)%360-180);
const DEG={北:0,東北:45,北東:45,東:90,東南:135,南東:135,南:180,西南:225,南西:225,西:270,西北:315,北西:315};
// 把「北往南」「往東」「南下」轉成車子行進的角度；雙向或看不懂就回傳 null（兩邊都提醒，寧可多報）
function dirDeg(s){
  if(!s||/雙|來回/.test(s))return null;
  let m=s.match(/([東西南北]+)[向往至到]([東西南北]+)/);
  if(m)return m[1] in DEG&&m[2] in DEG?(DEG[m[1]]+180)%360:null;
  m=s.match(/[往向]([東西南北]+)/)||s.match(/([東西南北]+)[向上下]/);
  return m&&m[1] in DEG?DEG[m[1]]:null;
}
const say_m=d=>d>=1000?(d/1000).toFixed(1)+' 公里':Math.round(d/10)*10+' 公尺';

/* ---------- 測速點：先用內建，再抓當天最新 ---------- */
let grid,cams;
const gk=(a,b)=>Math.floor(a*100)+','+Math.floor(b*100);
function setCams(rows){cams=rows.map((r,i)=>({i,lat:r[0],lng:r[1],lim:r[2],addr:r[3],deg:dirDeg(r[4]),t:r[5]}));grid=new Map;for(const c of cams){const k=gk(c.lat,c.lng);(grid.get(k)||grid.set(k,[]).get(k)).push(c)}passed.clear()}
const passed=new Map;setCams(CAMS_BUILTIN);
const kind=t=>t&8?'區間測速':t&16?'移動測速熱點':t&1?'測速照相':t&2?'闖紅燈照相':'科技執法';
$('datan').textContent=`測速與科技執法點：全台 ${cams.length} 個（內建版）`;
async function refresh(){
  try{const c=new AbortController;setTimeout(()=>c.abort(),15000);const r=await fetch(DATA,{signal:c.signal,cache:'no-cache'});if(!r.ok)return;
    const t=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
    const rows=t.split('\n').map(l=>l.split('\t')).filter(f=>f.length>=7&&+f[0]>21&&+f[0]<27&&+f[1]>118&&+f[1]<123).map(f=>[+f[0],+f[1],+f[2]||0,f[3].slice(0,120),f[4],+f[6]||0]);
    if(rows.length<2000)return;setCams(rows);drawCams();$('datan').textContent=`測速與科技執法點：全台 ${cams.length} 個（已更新）`}catch{}
}
if(!window.NO_REFRESH)refresh();
const nearby=(p,n=1)=>{const o=[];for(let a=-n;a<=n;a++)for(let b=-n;b<=n;b++)o.push(...(grid.get(gk(p.lat+a/100,p.lng+b/100))||[]));return o};
function ahead(p){
  if(p.hdg==null||p.kmh<8)return null;let best=null;
  for(const c of nearby(p)){
    const d=dist(p,c);if(d>800)continue;const a=adiff(brg(p,c),p.hdg);
    if(a>80||d*Math.sin(a*R)>30+d*.22)continue;               // 要在前方、而且差不多同一條路
    if(c.deg!=null&&adiff(c.deg,p.hdg)>65)continue;           // 拍對向的不報
    if(!best||d<best.d)best={c,d};
  }
  return best;
}
function checkCam(p){
  const h=ahead(p),far=p.kmh>70?600:350,on=h&&h.d<=far;
  const over=!!(on&&h.c.lim&&h.c.t&25&&p.kmh>h.c.lim);
  $('ban').hidden=!on;$('ban').classList.toggle('over',over);$('sp').classList.toggle('over',over);
  if(!on)return;
  const s=$('sign');
  $('camd').textContent=say_m(h.d);$('cama').textContent=kind(h.c.t)+'，'+h.c.addr;
  s.classList.toggle('t',!h.c.lim);s.textContent=h.c.lim||(h.c.t&2?'紅燈照相':'科技執法');
  const st=passed.get(h.c.i)||{n:0,at:0,ov:0};if(now()-st.at>240e3)st.n=0;
  const lim=h.c.lim?`，速限 ${h.c.lim}`:'';
  const mark=n=>{for(const c of nearby(p))if(dist(c,h.c)<70)passed.set(c.i,{...st,n,at:now()});passed.set(h.c.i,Object.assign(st,{n,at:now()}))};
  if(st.n<1){mark(1);beep(880,2);say(`前方 ${say_m(h.d)}，${kind(h.c.t)}${lim}`,true)}
  else if(over&&now()-st.ov>6000){st.ov=now();mark(Math.max(1,st.n));beep(1250,4);say(`超速了，速限 ${h.c.lim}`,true)}
}

/* ---------- 聲音 ---------- */
let voice=null;const pick=()=>{const v=window.speechSynthesis?.getVoices()||[];voice=v.find(x=>/zh[-_]TW/i.test(x.lang))||v.find(x=>/^zh/i.test(x.lang))||null};
pick();window.speechSynthesis?.addEventListener?.('voiceschanged',pick);
function say(t,urgent){(window.SAID??=[]).push(t);const s=window.speechSynthesis;if(!s)return;if(urgent)s.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='zh-TW';if(voice)u.voice=voice;u.rate=1.1;s.speak(u)}
function unlock(){try{audio??=new(window.AudioContext||webkitAudioContext)();audio.resume()}catch{}}
function beep(f,n){if(!audio)return;audio.resume?.();for(let i=0;i<n;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.2;o.type='square';o.frequency.value=f;g.gain.setValueAtTime(.2,t);g.gain.exponentialRampToValueAtTime(.001,t+.15);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.16)}}
let tt;function toast(m,ms=4000){$('toast').textContent=m;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,ms)}

/* ---------- 定位 ---------- */
function onFix(g){
  const c=g.coords,n={lat:c.latitude,lng:c.longitude,acc:c.accuracy,t:g.timestamp||now()};
  if(n.acc>150&&pos)return;
  let v=c.speed,h=c.heading;
  if(pos){const dt=(n.t-pos.t)/1000,d=dist(pos,n);if(dt<=0)return;if(v==null||v<0||isNaN(v))v=dt<10?(d<n.acc*.3?0:d/dt):0;if(h==null||h<0||isNaN(h))h=d>Math.max(6,n.acc*.4)?brg(pos,n):pos.hdg}
  n.kmh=Math.max(0,(v||0)*3.6);n.hdg=n.kmh<5&&pos?pos.hdg:(h==null||isNaN(h)?null:h);
  pos=n;gpsAt=now();drawMe();checkCam(n);checkGap();
}
function startGps(){stopGps();if(!navigator.geolocation){$('gps').textContent='不支援定位';return}
  watch=navigator.geolocation.watchPosition(onFix,e=>{$('gps').textContent=e.code===1?'定位被關閉':'收不到定位';if(e.code===1)toast('請到瀏覽器設定允許這個網站使用位置，再重新進來',8000)},{enableHighAccuracy:true,maximumAge:0,timeout:20000})}
function stopGps(){if(watch!=null)navigator.geolocation.clearWatch(watch);watch=null}
async function lock(){try{if(mode&&!document.hidden)wake=await navigator.wakeLock.request('screen')}catch{}}

/* ---------- 地圖：淺色街道圖，車頭朝上；晚上自動換深色 ---------- */
const DAY={bg:'#eef0f1',res:'#e9ecee',green:'#c3e6c5',wood:'#b2dcb8',water:'#9bd3ea',sch:'#e6ebf3',hosp:'#fbe3e3',bld:'#dfe3e7',bldl:'#cfd5da',minor:'#ffffff',minorC:'#d3d9df',major:'#ffffff',majorC:'#bcc6cf',trunk:'#fde08c',trunkC:'#e6b84a',mot:'#f9c25c',motC:'#d9952e',rail:'#b6bec6',txt:'#3b4650',halo:'#ffffff',road:'#4a5661',poi:'#5d6a76',wtxt:'#28718f'};
const NIGHT={bg:'#212932',res:'#242d36',green:'#23413a',wood:'#214039',water:'#12283a',sch:'#29343f',hosp:'#3a2f38',bld:'#2c3640',bldl:'#37424d',minor:'#53626f',minorC:'#1b2229',major:'#6b7c8b',majorC:'#1b2229',trunk:'#a88a45',trunkC:'#1b2229',mot:'#bd8f3f',motC:'#1b2229',rail:'#46525e',txt:'#e6ecf1',halo:'#1a2129',road:'#d5dde4',poi:'#a9b6c2',wtxt:'#7fb6d1'};
function tint(l,c){const i=l.id,o={},cas=/casing/.test(i)?'C':'';
  if(l.type==='background')o['background-color']=c.bg;
  else if(l.type==='fill'){o['fill-color']=/water/.test(i)?c.water:/wood/.test(i)?c.wood:/park|grass|pitch|track|cemetery/.test(i)?c.green:/school/.test(i)?c.sch:/hospital/.test(i)?c.hosp:i==='building'?c.bld:/residential/.test(i)?c.res:c.bg;if(i==='building')o['fill-outline-color']=c.bldl;if(i==='park')o['fill-outline-color']=c.green}
  else if(l.type==='line'){o['line-color']=/^waterway/.test(i)?c.water:/rail/.test(i)?c.rail:/boundary|aeroway/.test(i)?c.rail:/motorway/.test(i)?c['mot'+cas]:/trunk/.test(i)?c['trunk'+cas]:/secondary|_link/.test(i)?c['major'+cas]:c['minor'+cas]}
  else if(l.type==='symbol'&&l.paint?.['text-color']){o['text-color']=/water/.test(i)?c.wtxt:/^poi/.test(i)?c.poi:/highway/.test(i)?c.road:c.txt;o['text-halo-color']=c.halo}
  return o}
let night=false,nightPick=null,northUp=false,ready=false,camPop=null;
function setNight(v){night=v;document.documentElement.classList.toggle('night',v);document.querySelector('[name=theme-color]').content=v?'#20262d':'#ffffff';if(ready)for(const l of MAP_STYLE.layers)for(const[k,x]of Object.entries(tint(l,v?NIGHT:DAY)))map.setPaintProperty(l.id,k,x)}
function autoNight(){const h=new Date().getHours();setNight(nightPick??(h>=18||h<6))}
// 測速點直接畫成路上看得到的速限標誌
function signImg(c){const S=80,v=document.createElement('canvas');v.width=v.height=S;const x=v.getContext('2d');x.textAlign='center';x.textBaseline='middle';
  if(c.lim){x.beginPath();x.arc(40,40,37,0,7);x.fillStyle='#fff';x.fill();x.lineWidth=9;x.strokeStyle='#d9202b';x.beginPath();x.arc(40,40,32,0,7);x.stroke();x.fillStyle='#111';x.font=`900 ${c.lim>99?26:34}px -apple-system,Arial,sans-serif`;x.fillText(c.lim,40,42)}
  else{x.beginPath();x.arc(40,40,33,0,7);x.fillStyle='#2458a6';x.fill();x.lineWidth=6;x.strokeStyle='#fff';x.stroke();x.fillStyle='#fff';x.font='900 30px "PingFang TC","Noto Sans TC",sans-serif';x.fillText(c.t&2&&!(c.t&4)?'紅':'科',40,42)}
  return x.getImageData(0,0,S,S)}
const signId=c=>'s'+(c.lim||(c.t&2&&!(c.t&4)?'r':'t'));
const camJson=()=>({type:'FeatureCollection',features:cams.map(c=>({type:'Feature',properties:{s:signId(c),i:c.i},geometry:{type:'Point',coordinates:[c.lng,c.lat]}}))});
function drawCams(){if(!ready)return;for(const c of cams)if(!map.hasImage(signId(c)))map.addImage(signId(c),signImg(c),{pixelRatio:2});const s=map.getSource('cams');if(s)s.setData(camJson());else{map.addSource('cams',{type:'geojson',data:camJson()});map.addLayer({id:'cams',type:'symbol',source:'cams',minzoom:10.5,layout:{'icon-image':['get','s'],'icon-size':['interpolate',['linear'],['zoom'],11,.4,14,.7,17,1],'icon-allow-overlap':true}})}}
function initMap(){
  if(map){map.resize();return}
  const st=structuredClone(MAP_STYLE);for(const l of st.layers)Object.assign(l.paint??={},tint(l,night?NIGHT:DAY));
  if(window.TEST_TILES){st.sources.openmaptiles={type:'vector',tiles:[window.TEST_TILES],maxzoom:14};delete st.sprite;st.glyphs=location.origin+'/f/{fontstack}/{range}'}
  try{map=new maplibregl.Map({container:'map',style:st,center:[120.73,24.144],zoom:15,pitch:0,maxPitch:60,attributionControl:false,localIdeographFontFamily:'"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif'})}catch{map=null;$('nomap').hidden=false;return}
  const slow=setTimeout(()=>{$('nomap').hidden=false},9000);
  map.on('sourcedata',e=>{if(e.sourceId==='openmaptiles'&&e.tile){clearTimeout(slow);$('nomap').hidden=true}});
  map.on('style.load',()=>{ready=true;drawCams();setNight(night)});
  map.on('styleimagemissing',e=>{if(!map.hasImage(e.id))map.addImage(e.id,{width:1,height:1,data:new Uint8Array(4)})});
  map.on('error',e=>{(window.MERR??=[]).push(String(e.error?.message))});
  for(const ev of ['dragstart','zoomstart','rotatestart'])map.on(ev,e=>{if(e.originalEvent){follow=false;$('follow').hidden=false}});
  map.on('click','cams',e=>{const c=cams[e.features[0].properties.i];if(!c)return;camPop?.remove();camPop=new maplibregl.Popup({closeButton:false,offset:18}).setLngLat([c.lng,c.lat]).setText(kind(c.t)+(c.lim?'，速限 '+c.lim:'')+'，'+c.addr).addTo(map)});
}
function look(jump){if(!map||!follow||!pos)return;const H=map.getContainer().clientHeight,o={center:[pos.lng,pos.lat],bearing:northUp?0:pos.hdg??0,pitch:northUp?0:48,zoom:pos.kmh>70?15.4:16.6,padding:{top:northUp?0:H*.22,bottom:northUp?0:$('dash').offsetHeight*.5,left:0,right:0}};jump?map.jumpTo(o):map.easeTo({...o,duration:950,easing:t=>t})}
function drawMe(){
  $('spd').textContent=Math.round(pos.kmh);$('gps').textContent=pos.acc>40?'定位較不準':'定位正常';
  if(!map)return;const ll=[pos.lng,pos.lat],first=!meMk;
  if(first){const e=document.createElement('div');e.innerHTML='<svg viewBox="0 0 56 56" width="56" height="56"><circle cx="28" cy="28" r="25" fill="#1769e0" fill-opacity=".2"/><path d="M28 9 43 44 28 36 13 44Z" fill="#1769e0" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>';meMk=new maplibregl.Marker({element:e,rotationAlignment:'map',pitchAlignment:'map'}).setLngLat(ll).addTo(map)}
  meMk.setLngLat(ll).setRotation(pos.hdg||0);look(first);
}
function drawPeers(){
  const box=$('peers'),l=Object.values(peers);box.hidden=mode==='solo';
  if(!l.length){const d=document.createElement('p');d.className='note';d.textContent='還沒有人加入，按左上角把連結傳給朋友。';box.replaceChildren(d);return}
  box.replaceChildren(...l.map(p=>{
    const old=mode!=='demo'&&now()-p.at>20e3,e=document.createElement('div');e.className='p';e.style.setProperty('--c',p.col);
    const f=document.createElement('i');f.textContent=[...p.name][0]||'?';const b=document.createElement('b');b.textContent=p.name;const s=document.createElement('strong');s.textContent=p.pos&&pos?(dist(pos,p.pos)<30?'在旁邊':say_m(dist(pos,p.pos))):'等待位置';
    const v=document.createElement('span');v.textContent=' '+(old?'斷線中':p.voice==='on'?voiceText(p):p.voice==='bad'?'通話接不通，重試中':'接通中');
    const w=document.createElement('span');w.append(s,v);e.append(f,b,w);
    if(map&&p.pos){if(!p.mk){const i=document.createElement('div');i.className='mk';i.style.setProperty('--c',p.col);i.textContent=[...p.name][0]||'?';p.mk=new maplibregl.Marker({element:i}).setLngLat([p.pos.lng,p.pos.lat]).addTo(map)}
      p.mk.setLngLat([p.pos.lng,p.pos.lat]);p.mk.getElement().classList.toggle('old',old)}
    return e}));
}
const voiceText=p=>p.el?.paused?'點一下畫面開聲音':p.mute?'對方麥克風沒開':p.hear===false?'聽不到對方，重接中':(mic&&!muted&&p.hearsMe===false)?'對方聽不到你，重接中':'通話中';
function checkGap(){for(const p of Object.values(peers)){if(!p.pos||now()-p.at>20e3)continue;const d=dist(pos,p.pos);
  if(d>500&&!p.gap){if(++p.gapN>=3){p.gap=true;const b=pos.hdg==null?null:adiff(brg(pos,p.pos),pos.hdg);say(`${p.name}${b==null?'':b>90?'在你後面':'在你前面'}，距離 ${say_m(d)}`)}}
  else if(d<350){p.gap=false;p.gapN=0}else if(d<=500)p.gapN=0}}

/* ---------- 加密連線：代碼就是鑰匙，中繼站只看得到亂碼 ---------- */
async function connect(code){
  const te=new TextEncoder,base=await crypto.subtle.importKey('raw',te.encode(code),'PBKDF2',false,['deriveBits']);
  const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:te.encode('bingqi-v1'),iterations:150000},base,512));
  const key=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
  const root='bq1/'+Array.from(bits.slice(32,48),b=>b.toString(16).padStart(2,'0')).join('');
  const seal=async(o,t)=>{const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(t)},key,te.encode(JSON.stringify(o)))),u=new Uint8Array(12+c.length);u.set(iv);u.set(c,12);return u};
  const open=async(u,t)=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12),additionalData:te.encode(t)},key,u.slice(12))));
  const Buf=x=>mqtt.Buffer?mqtt.Buffer.from(x):x;
  const c=mqtt.connect(BROKERS[AB.indexOf(code[0])%BROKERS.length],{protocolVersion:window.TEST_BROKERS?4:5,clientId:'bq-'+me+rs(6),clean:true,keepalive:20,reconnectPeriod:2000,connectTimeout:8000,queueQoSZero:false});
  let chain=Promise.resolve();
  const n={send(k,id,o,qos=1){const t=root+'/'+k+'/'+id;if(!c.connected&&k==='l')return;chain=chain.then(async()=>{c.publish(t,Buf(await seal(o,t)),{qos,properties:{messageExpiryInterval:30}})}).catch(()=>{})},close(){chain.then(()=>c.end(false))}};
  c.on('connect',()=>{for(const k of ['l','q','x'])c.subscribe(root+'/'+k+'/+',{qos:1});c.subscribe(root+'/r/'+me,{qos:1});if(net===n)beat()});
  c.on('offline',()=>{if(net===n)toast('網路斷了，正在重連')});
  c.on('message',async(t,u)=>{if(net!==n||!u.length)return;try{const[,,k,id]=t.split('/');const o=await open(new Uint8Array(u),t);if(net===n)recv(k,id,o)}catch{}});
  await new Promise((ok,no)=>{const x=setTimeout(()=>{c.end(true);no(Error('timeout'))},12000);c.once('connect',()=>{clearTimeout(x);ok()})});
  return n;
}
function beat(){net?.send('l',me,{n:myName(),p:pos?[+pos.lat.toFixed(6),+pos.lng.toFixed(6)]:null,m:muted||!mic||!!track()?.muted,h:Object.fromEntries(Object.values(peers).filter(p=>p.voice==='on'&&p.hear!=null).map(p=>[p.id,p.hear]))},0)}
function peer(id,name){
  let p=peers[id];if(p||Object.keys(peers).length>=5)return p;
  p=peers[id]={id,name:String(name||'朋友').slice(0,10),col:COL[Object.keys(peers).length%6],at:now(),pos:null,voice:'try',tries:0,gapN:0};
  say(p.name+'加入了');beat();if(me<id)call(p);return p;
}
function recv(k,id,o){
  if(k==='r'){const p=peer(String(o.f),o.n);if(p)signal(p,o);return}
  if(id===me||!/^[A-Z0-9]{10}$/.test(id))return;
  if(k==='x'){drop(id,true);return}
  const p=peer(id,o.n);if(!p)return;const back=now()-p.at>20e3;p.at=now();
  if(k==='l'){if(Array.isArray(o.p)&&isFinite(o.p[0])&&isFinite(o.p[1]))p.pos={lat:+o.p[0],lng:+o.p[1]};p.mute=!!o.m;p.hearsMe=o.h?.[me];if(back&&p.voice!=='on'&&me<id){p.tries=0;call(p)}drawPeers()}
  else if(k==='q'&&QUICK[o.i]){beep(660,2);toast(p.name+'：'+QUICK[o.i],6000);say(p.name+'說，'+QUICK[o.i])}
}
function drop(id,bye){const p=peers[id];if(!p)return;clearTimeout(p.tm);p.pc?.close();if(p.el){p.el.pause();p.el.srcObject=null;p.el.used=false}p.mk?.remove();delete peers[id];if(bye)say(p.name+'離開了');drawPeers()}

/* ---------- 通話：手機對手機直接連 ---------- */
// iPhone 只准「按下按鈕當下」啟動的喇叭出聲，所以先開好 5 個備用，有人加入再接上他的聲音
const SILENT='data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==',pool=[];
function primeAudio(){while(pool.length<5){const e=document.createElement('audio');e.playsInline=true;e.setAttribute('playsinline','');document.body.append(e);pool.push(e)}for(const e of pool)if(!e.srcObject){e.src=SILENT;e.play().catch(()=>{})}}
function session(t){try{if(navigator.audioSession)navigator.audioSession.type=t}catch{}}
const playEl=p=>p.el?.play().catch(()=>toast('點一下畫面，才會播出對方的聲音'));
// 每 3 秒確認真的有收到對方的聲音，沒有就自動重接
async function checkVoice(){for(const p of Object.values(peers)){if(p.voice!=='on'||!p.pc?.getStats)continue;const pc=p.pc;let n=0;try{(await pc.getStats()).forEach(s=>{if(s.type==='inbound-rtp'&&(s.kind||s.mediaType)==='audio')n+=s.packetsReceived||0})}catch{continue}
  if(p.pc!==pc)continue;if(p.el?.paused)p.el.play().catch(()=>{});
  p.miss=n>(p.cnt||0)?0:(p.miss||0)+1;p.cnt=n;p.hear=p.miss<2&&!p.el?.paused;
  if(p.miss>=3&&!p.mute&&now()-p.at<20e3&&now()-(p.fixAt||0)>20e3){p.fixAt=now();p.miss=0;if(me<p.id)call(p);else net?.send('r',p.id,{f:me,n:myName(),t:'again'})}}
  const t=track();if(mode==='group'&&mic&&(!t||t.readyState==='ended'))getMic();drawMute()}
function mkpc(p){
  p.pc?.close();const pc=p.pc=new RTCPeerConnection({iceServers:window.TEST_BROKERS?[]:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]});p.voice='try';p.cnt=0;p.miss=0;p.hear=undefined;
  pc.ontrack=e=>{if(!p.el){primeAudio();p.el=pool.find(x=>!x.used)||pool[0];p.el.used=true;p.el.autoplay=true}p.el.removeAttribute('src');p.el.srcObject=new MediaStream([e.track]);playEl(p)};
  pc.onconnectionstatechange=()=>{if(p.pc!==pc)return;const s=pc.connectionState;if(s==='connected'){p.voice='on';p.tries=0;clearTimeout(p.tm);p.told=false}else if(s==='failed')retry(p);else if(s==='disconnected'){clearTimeout(p.tm);p.tm=setTimeout(()=>{if(p.pc===pc&&pc.connectionState!=='connected')retry(p)},6000)}drawPeers()};
  clearTimeout(p.tm);p.tm=setTimeout(()=>{if(p.pc===pc&&pc.connectionState!=='connected')retry(p)},18000);return pc;
}
function retry(p){
  if(!peers[p.id])return;p.tries++;
  if(p.tries>=3){p.voice='bad';if(!p.told){p.told=true;say(`和${p.name}的通話接不通，會繼續重試`)}}else p.voice='try';
  drawPeers();clearTimeout(p.tm);if(me<p.id)p.tm=setTimeout(()=>{if(peers[p.id]&&now()-p.at<20e3)call(p)},p.tries>=3?30000:1500);
}
const gathered=pc=>new Promise(r=>{if(pc.iceGatheringState==='complete')return r();const t=setTimeout(r,3000);pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);r()}})});
const track=()=>mic?.getAudioTracks()[0]||null;
async function call(p){try{const pc=mkpc(p);p.callId=rs(6);const id=p.callId,t=pc.addTransceiver('audio',{direction:'sendrecv'});await t.sender.replaceTrack(track());await pc.setLocalDescription(await pc.createOffer());await gathered(pc);if(p.pc===pc)net?.send('r',p.id,{f:me,n:myName(),c:id,s:pc.localDescription.sdp,t:'offer'})}catch{retry(p)}}
async function signal(p,o){try{p.at=now();
  if(o.t==='offer'){const pc=mkpc(p);await pc.setRemoteDescription({type:'offer',sdp:o.s});const t=pc.getTransceivers()[0];t.direction='sendrecv';await t.sender.replaceTrack(track());await pc.setLocalDescription(await pc.createAnswer());await gathered(pc);if(p.pc===pc)net?.send('r',p.id,{f:me,n:myName(),c:o.c,s:pc.localDescription.sdp,t:'answer'})}
  else if(o.t==='again'){if(me<p.id)call(p)}
  else if(o.t==='answer'&&o.c===p.callId&&p.pc?.signalingState==='have-local-offer')await p.pc.setRemoteDescription({type:'answer',sdp:o.s})}catch{}}
let micBusy=null;
function getMic(){return micBusy??=(async()=>{const old=mic;try{
    session('play-and-record');const m=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    if(!mode&&!busy){m.getTracks().forEach(t=>t.stop());return}
    old?.getTracks().forEach(t=>t.stop());mic=m;track().enabled=!muted;for(const e of ['mute','unmute','ended'])track().addEventListener(e,()=>{drawMute();beat()});
    for(const p of Object.values(peers)){for(const t of p.pc?.getTransceivers()||[])await t.sender.replaceTrack(track());p.el?.play().catch(()=>{})}beat();
  }catch{mic=null;toast('麥克風沒有開，對方聽不到你。請按「打開麥克風」並選允許；沒跳出詢問，就到 Safari 網址列的網站設定打開麥克風',10000)}finally{micBusy=null;drawMute()}})()}
function drawMute(){const b=$('mute');b.setAttribute('aria-pressed',String(muted||!mic));b.classList.toggle('main',!mic);b.textContent=!mic?'打開麥克風':muted?'已靜音':track()?.muted?'麥克風被占用':'麥克風開'}

/* ---------- 開始與結束 ---------- */
const myName=()=>$('name').value.trim().slice(0,10)||'騎士';
const view=v=>{for(const e of document.querySelectorAll('.view'))e.classList.toggle('on',e.id===v)};
const clean=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
function enter(m){mode=m;pos=null;follow=true;$('follow').hidden=true;view('ride');initMap();
  $('share').textContent=m==='group'?`邀請 ${room.slice(0,4)} ${room.slice(4)}`:m==='demo'?'模擬中':'自己騎';
  $('quick').hidden=m!=='group';$('mute').hidden=m!=='group';$('ctl').style.gridTemplateColumns=m==='group'?'1fr 1fr':'1fr';
  $('spd').textContent='0';$('ban').hidden=true;$('sp').className='';autoNight();$('gps').textContent='等待定位';
  drawMute();drawPeers();lock();
  timers=[setInterval(autoNight,60e3),setInterval(()=>{drawPeers();if(mode!=='demo'&&gpsAt&&now()-gpsAt>12e3){$('gps').textContent='定位中斷，暫不提醒';$('ban').hidden=true;$('sp').className=''}},1000)];
}
let busy=false;
async function group(code){
  if(!window.TEST_BROKERS&&location.protocol!=='https:'||!window.isSecureContext||!crypto.subtle){toast('這裡是檔案預覽，不能連線。請用正式網址打開再開車隊',8000);return}
  if(busy)return;busy=true;unlock();primeAudio();muted=false;const mp=getMic();store.set('name',$('name').value.trim());toast('連線中',12000);room=code;
  try{const n=await connect(code);await Promise.race([mp,new Promise(r=>setTimeout(r,25000))]);primeAudio();$('toast').hidden=true;net=n;enter('group');startGps();history.replaceState(null,'','#'+code);beat();timers.push(setInterval(beat,2000),setInterval(checkVoice,3000));say('準備好了')}
  catch{mic?.getTracks().forEach(t=>t.stop());mic=null;toast('連不上車隊，確認網路後再試一次；還是不行就重新開一個車隊',7000)}
  busy=false;
}
function stop(){net?.send('x',me,{});const n=net;net=null;session('auto');n?.close();stopGps();clearInterval(demoT);timers.forEach(clearInterval);mic?.getTracks().forEach(t=>t.stop());mic=null;for(const id in peers)drop(id);wake?.release?.().catch(()=>{});wake=null;mode=null;meMk?.remove();meMk=null;pos=null;gpsAt=0;window.speechSynthesis?.cancel();history.replaceState(null,'',location.pathname+location.search);view('home')}
$('create').onclick=()=>group(rs(8));
$('join').onclick=()=>{const c=clean($('code').value);if(c.length!==8||[...c].some(x=>!AB.includes(x))){toast('代碼是 8 個英文或數字，再確認一次');return}group(c)};
$('code').onkeydown=e=>{if(e.key==='Enter')$('join').click()};
$('solo').onclick=()=>{session('playback');unlock();say('開始偵測測速');enter('solo');startGps()};
// 模擬：沿台中建成路往南，經過真實測速點
const ROUTE=[[120.69437,24.14276],[120.6945,24.14251],[120.695,24.14189],[120.69544,24.14132],[120.69586,24.14082],[120.69644,24.14009],[120.69648,24.14001],[120.69654,24.13985],[120.69652,24.13716],[120.6965,24.13629],[120.69647,24.13604],[120.69642,24.13572],[120.6963,24.1354],[120.69611,24.13501],[120.69587,24.13465],[120.6956,24.13433],[120.69528,24.13403],[120.69499,24.1338],[120.6946,24.13357],[120.69377,24.1332],[120.69275,24.13278],[120.69024,24.13173],[120.68831,24.13091]].map(p=>({lng:p[0],lat:p[1]}));
function along(m){for(let i=1;i<ROUTE.length;i++){const a=ROUTE[i-1],b=ROUTE[i],d=dist(a,b);if(m<=d||i===ROUTE.length-1){const t=Math.max(0,Math.min(1,m/d));return{lat:a.lat+(b.lat-a.lat)*t,lng:a.lng+(b.lng-a.lng)*t,h:brg(a,b)}}m-=d}}
$('demo').onclick=()=>{
  unlock();passed.clear();say('模擬開始');enter('demo');let m=120,k=0;
  const p=peers.DEMO={id:'DEMO',name:'朋友',col:COL[0],at:now(),pos:null,voice:'on',gapN:0};
  const step=()=>{k++;const v=m<840?58:m<1000?46:55;m+=v/3.6;p.at=now();p.pos=along(Math.max(0,m-60-k*8));const q=along(m);onFix({timestamp:now(),coords:{latitude:q.lat,longitude:q.lng,accuracy:5,speed:v/3.6,heading:q.h}});drawPeers();if(m>1750){clearInterval(demoT);toast('模擬結束，按「結束」回首頁')}};
  step();demoT=setInterval(step,window.DEMO_MS||1000)};
$('share').onclick=async()=>{if(mode!=='group')return;const u=location.origin+location.pathname+'#'+room;try{if(navigator.share)await navigator.share({title:'並騎',text:`加入我的車隊，代碼 ${room}`,url:u});else{await navigator.clipboard.writeText(u);toast('連結複製好了，傳給朋友就能加入')}}catch(e){if(e.name!=='AbortError')toast('車隊代碼：'+room,10000)}};
$('follow').onclick=()=>{follow=true;$('follow').hidden=true;look()};
$('north').onclick=()=>{northUp=!northUp;follow=true;$('follow').hidden=true;look();toast(northUp?'北方朝上':'車頭朝上',1800)};
$('dn').onclick=()=>{nightPick=!night;autoNight()};
autoNight();
$('mute').onclick=()=>{if(!mic){getMic();return}muted=!muted;track().enabled=!muted;drawMute();beat()};
for(const b of document.querySelectorAll('[data-q]'))b.onclick=()=>{net?.send('q',me,{n:myName(),i:+b.dataset.q});toast('已告訴大家：'+QUICK[b.dataset.q])};
$('end').onclick=()=>{const d=$('dEnd');if(mode!=='group'){stop();return}d.returnValue='';d.showModal();d.onclose=()=>{if(d.returnValue==='y')stop()}};
document.addEventListener('visibilitychange',()=>{if(document.hidden||!mode)return;lock();if(mode!=='demo')startGps();audio?.resume?.();for(const p of Object.values(peers))p.el?.play().catch(()=>{});if(mode==='group'&&mic&&(track()?.muted||track()?.readyState==='ended'))setTimeout(()=>{if(track()?.muted||track()?.readyState==='ended')getMic()},1200)});
document.addEventListener('click',()=>{for(const p of Object.values(peers))if(p.el?.paused)p.el.play().catch(()=>{})});
addEventListener('pagehide',()=>net?.send('x',me,{}));
$('name').value=store.get('name');
const h=clean(location.hash);if(h.length===8){$('code').value=h;$('join').classList.add('main');$('join').style.width='auto';toast('填好名字，按「加入」就能進車隊',6000)}
if(window.TEST_BROKERS)window.T={map:()=>map,dirDeg,peers:()=>peers,ahead,setP:p=>onFix(p),cams:()=>cams};
}
