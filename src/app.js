{
const $=i=>document.getElementById(i), now=()=>Date.now();
const BROKERS=window.TEST_BROKERS||{A:'wss://broker.hivemq.com:8884/mqtt',B:'wss://broker.emqx.io:8084/mqtt'};
const AB='ABCDEFGHJKMNPQRSTUVWXYZ23456789', prepMs=rad=>window.TEST_PREP||(rad>=2000?300e3:rad>=800?180e3:60e3);
const rnd=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
const store={get(k){try{return JSON.parse(localStorage.getItem('tag.'+k))}catch{return null}},set(k,v){try{localStorage.setItem('tag.'+k,JSON.stringify(v))}catch{}}};
let me=store.get('pid'); if(!me){me=Array.from({length:8},()=>AB[rnd(31)]).join('');store.set('pid',me)}
let room=null,host=false,net=null,solo=false,S=fresh(),pos=null,watch=null,wake=null,sent=-1,ended=null,map=null,layers=null,ring=null,meMk=null,outAt=0,outSent=false,lastSend=0,wasVis=false,audio=null,lastNext=null,goal=null;
function fresh(){return{cfg:null,players:{},catches:{},locs:{},av:{}}}
const mmss=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return(s/60|0)+':'+String(s%60).padStart(2,'0')};
const dist=(a,b)=>{const r=Math.PI/180,x=(b.lng-a.lng)*r*Math.cos((a.lat+b.lat)/2*r),y=(b.lat-a.lat)*r;return Math.hypot(x,y)*6371e3};
const move=(p,ang,m)=>({lat:p.lat+Math.cos(ang)*m/111195,lng:p.lng+Math.sin(ang)*m/(111195*Math.cos(p.lat*Math.PI/180))});
const bearing=(a,b)=>Math.atan2((b.lng-a.lng)*Math.cos(a.lat*Math.PI/180),b.lat-a.lat);
let tt;function toast(m,ms=3500){$('toast').textContent=m;$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,ms)}
function ask(t){return new Promise(r=>{$('askt').textContent=t;const d=$('dAsk');d.returnValue='';d.showModal();d.onclose=()=>r(d.returnValue==='y')})}
function view(v){for(const e of document.querySelectorAll('.view'))e.classList.toggle('on',e.id===v)}
function beep(f=700,n=2){try{navigator.vibrate?.([200,100,200])}catch{}if(!audio)return;for(let i=0;i<n;i++){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.28;o.type='square';o.frequency.value=f;g.gain.setValueAtTime(.16,t);g.gain.exponentialRampToValueAtTime(.001,t+.22);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.24)}}
function unlock(){try{audio??=new(window.AudioContext||webkitAudioContext)();audio.resume()}catch{}}

/* ---------- 頭貼：縮成 128px 再傳，沒選就用名字第一個字 ---------- */
const AVOK=v=>typeof v==='string'&&v.length<4e4&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v)?v:'';
let myAv=AVOK(store.get('av'));
const avOf=id=>id===me?myAv:S.av[id]||'';
function face(id,name){const v=avOf(id);if(v){const i=new Image;i.className='av';i.alt='';i.src=v;return i}const d=document.createElement('i');d.className='av';d.textContent=[...name][0]||'?';d.setAttribute('aria-hidden','true');return d}
const pinImg={};function pinFace(id){const v=avOf(id);if(!v)return null;let i=pinImg[id];if(!i||i.src!==v){i=pinImg[id]=new Image;i.alt='';i.src=v}return i}
function sendAv(n){n.send('a',me,{img:myAv},true)}
function drawAv(){for(const b of document.querySelectorAll('.avrow')){b.querySelector('.avbox').replaceChildren(face(me,myName()));b.querySelector('.avpick').textContent=myAv?'換一張':'上傳頭貼';b.querySelector('.avno').hidden=!myAv}}
function setAv(v){myAv=v;store.set('av',v);drawAv();if(net&&!solo)sendAv(net);render()}
async function shrink(f){
  const u=URL.createObjectURL(f);try{const i=new Image;i.src=u;await i.decode();const w=i.naturalWidth,h=i.naturalHeight,m=Math.min(w,h),c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,128,128);x.imageSmoothingQuality='high';x.drawImage(i,(w-m)/2,(h-m)*.35,m,m,0,0,128,128);const v=AVOK(c.toDataURL('image/jpeg',.8));if(!v)throw 0;return v}finally{URL.revokeObjectURL(u)}
}
$('avfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{setAv(await shrink(f));toast('頭貼換好了')}catch{toast('這張圖讀不到，換一張照片或截圖試試')}};
for(const b of document.querySelectorAll('.avrow')){b.querySelector('.avpick').onclick=()=>$('avfile').click();b.querySelector('.avno').onclick=()=>{setAv('');toast('改成不用頭貼')}}

/* ---------- 加密連線：房間代碼就是鑰匙，中繼站只看得到亂碼 ---------- */
async function connect(code){
  const raw=new TextEncoder(),base=await crypto.subtle.importKey('raw',raw.encode(code),'PBKDF2',false,['deriveBits']);
  const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:raw.encode('campus-tag-v1'),iterations:150000},base,512));
  const key=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
  const root='ctag1/'+Array.from(bits.slice(32,48),b=>b.toString(16).padStart(2,'0')).join('');
  const seal=async(o,t)=>{const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:raw.encode(t)},key,raw.encode(JSON.stringify(o)))),u=new Uint8Array(12+c.length);u.set(iv);u.set(c,12);return u};
  const open=async(u,t)=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12),additionalData:raw.encode(t)},key,u.slice(12))));
  const Buf=x=>mqtt.Buffer?mqtt.Buffer.from(x):x, myT=root+'/p/'+me;
  const will=await seal({id:me,name:myName(),online:false},myT);
  const c=mqtt.connect(BROKERS[code[0]]||BROKERS.A,{protocolVersion:5,clientId:'ctag-'+me+'-'+rnd(1e9),clean:true,keepalive:25,reconnectPeriod:2000,connectTimeout:8000,will:{topic:myT,payload:Buf(will),qos:1,retain:true}});
  let chain=Promise.resolve();
  const n={send(kind,id,o,keep){const t=root+'/'+kind+'/'+id;chain=chain.then(async()=>c.publish(t,Buf(await seal(o,t)),{qos:1,retain:!!keep,properties:{messageExpiryInterval:keep?10800:60}})).catch(()=>{})},
    clear(kind,id){c.publish(root+'/'+kind+'/'+id,'',{qos:1,retain:true})},
    close(){chain.then(()=>c.end(false))}};
  c.on('connect',()=>{c.subscribe(root+'/#',{qos:1});n.send('p',me,{id:me,name:myName(),online:true},true);sendAv(n)});
  c.on('offline',()=>{if(net===n)toast('連線中斷，正在重連')});
  c.on('message',async(t,u)=>{if(!u.length||net!==n)return;try{const[,,kind,id]=t.split('/');recv(kind,id,await open(new Uint8Array(u),t))}catch{}});
  await new Promise((ok,no)=>{const x=setTimeout(()=>{c.end(true);no(Error('timeout'))},10000);c.once('connect',()=>{clearTimeout(x);ok()})});
  return n;
}
const loop={send(k,id,o){recv(k,id,o)},clear(){},close(){}};
const str=(v,n)=>String(v??'').slice(0,n);
function recv(kind,id,o){
  if(kind==='p'){ if(id===me&&!o.online&&!solo){net.send('p',me,{id:me,name:myName(),online:true},true);return}
    S.players[id]={id,name:str(o.name,10)||'無名',online:!!o.online,left:!!o.left}; if(o.left){delete S.players[id];delete S.av[id]} }
  else if(kind==='a'){ if(id===me)return; S.av[id]=AVOK(o.img); }
  else if(kind==='cfg'){ if(S.cfg&&o.round<S.cfg.round)return; const nw=!S.cfg||o.round!==S.cfg.round; S.cfg=o; if(nw){S.locs={};sent=-1;ended=null;outAt=0;outSent=false;lastSend=0;wasVis=false;for(const k in S.catches)if(S.catches[k].round!==o.round)delete S.catches[k]; if(o.phase==='play')begin(); else toLobby()} else if(o.phase==='play'&&o.ended)finish(); }
  else if(kind==='c'){ if(S.cfg&&o.round<S.cfg.round)return; if(S.catches[id]?.round===o.round)return; S.catches[id]=o; if(S.cfg?.phase==='play'&&o.round===S.cfg.round&&now()-o.at<15e3){ if(id===me){beep(220,4);toast(S.cfg.infect?'你被抓了，現在換你當鬼':'你被抓了，出局',6000)} else toast(nm(id)+' 被抓到了') } }
  else if(kind==='l'){ if(S.cfg&&o.round===S.cfg.round&&isFinite(o.lat)&&isFinite(o.lng)){S.locs[id]={lat:+o.lat,lng:+o.lng,at:+o.at,k:o.k,out:!!o.out}; drawPins()} }
  render();
}
const myName=()=>($('name').value.trim()||'玩家').slice(0,10);
const nm=id=>S.cfg?.roles?.[id]?.name||S.players[id]?.name||'玩家';
const C=id=>S.cfg&&S.catches[id]?.round===S.cfg.round?S.catches[id]:null;
const inGame=id=>!!S.cfg?.roles?.[id], born=id=>!!S.cfg?.roles?.[id]?.ghost, isGhost=id=>born(id)||!!(S.cfg?.infect&&C(id));
const runners=()=>Object.keys(S.cfg?.roles||{}).filter(i=>!born(i)), alive=()=>runners().filter(i=>!C(i));
const T0=()=>S.cfg.at+S.cfg.prep, TE=()=>T0()+S.cfg.dur;

/* ---------- 大廳 ---------- */
const fmt=c=>c.slice(0,5)+'-'+c.slice(5), link=()=>location.href.split('#')[0]+'#'+room;
const errMsg='連不上連線伺服器，檢查網路後再試一次';
async function enter(code,asHost){
  if(!$('name').value.trim()){$('name').focus();toast('先取一個暱稱');return}
  unlock();store.set('name',myName());solo=false;S=fresh();
  $('mk').disabled=$('jn').disabled=true;toast('連線中',12000);
  try{
    if(asHost){for(const b of Object.keys(BROKERS)){code=b+Array.from({length:9},()=>AB[rnd(31)]).join('');try{net=null;const n=await connect(code);net=n;break}catch{}} if(!net)throw 0}
    else net=await connect(code);
  }catch{net=null;toast(errMsg);return}finally{$('mk').disabled=$('jn').disabled=false}
  $('toast').hidden=true;room=code;host=asHost||(store.get('host')===code);if(host)store.set('host',code);
  history.replaceState(null,'','#'+code);
  recv('p',me,{name:myName(),online:true});net.send('p',me,{id:me,name:myName(),online:true},true);
  if(asHost)net.send('cfg','x',{round:now(),phase:'lobby'},true);
  gps();toLobby();
}
function toLobby(){view('lobby');const q=qrcode(0,'M');q.addData(link());q.make();$('qr').innerHTML=q.createSvgTag({scalable:true,margin:2});$('rc').textContent=fmt(room);$('opts').hidden=!host;$('waithost').hidden=host;render()}
function gotPos(p){pos={lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy,at:now()};$('gps').textContent='定位好了，誤差約 '+Math.round(pos.acc)+' 公尺';if(S.cfg?.phase==='play')drawMe()}
const fresh1=()=>{if(!solo&&watch!=null)navigator.geolocation.getCurrentPosition(gotPos,()=>{},{enableHighAccuracy:true,maximumAge:2000,timeout:10000})};
const UA=navigator.userAgent,IOS=/iPhone|iPad|iPod/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1),INAPP=/Line\/|FBAN|FBAV|Instagram/i.test(UA);
function gpsHelp(){
  if(INAPP)return '你是從 LINE 或 IG 裡面打開的，這種瀏覽器常常抓不到位置。按右上角「⋯」選「用瀏覽器開啟」，再加入一次。';
  if(IOS)return '網站允許了，但 iPhone 本身沒開給 Safari。到「設定」→「隱私權與安全性」→「定位服務」：最上面要打開，再往下點「Safari 網站」，選「使用 App 期間」，並打開「精確位置」。改好回來按下面的按鈕。';
  return '到瀏覽器網址列左邊的圖示 →「權限」→ 允許「位置」，手機的定位（GPS）也要打開。改好按下面的按鈕。';
}
async function diag(e){let st='不明';try{st=(await navigator.permissions.query({name:'geolocation'})).state}catch{}
  let m;if(INAPP)m=gpsHelp();else if(IOS&&st==='granted')m='網站這層已經允許了（你設定的沒錯），是 iPhone 系統那層擋住 Safari。到「設定」App 主畫面 →「隱私權與安全性」→「定位服務」→ 往下滑到 App 清單找「Safari 網站」→ 選「使用 App 期間」。';else m=gpsHelp();
  $('gps').textContent=m+'（診斷：錯誤 '+e.code+'，網站權限 '+st+(IOS?'，iPhone':'')+(INAPP?'，App 內瀏覽器':'')+'）'}
function gps(){
  if(watch!=null)return;if(!navigator.geolocation){$('gps').textContent='這支手機不支援定位';return}
  $('gps').textContent='正在抓你的位置，跳出詢問請按「允許」';$('regps').hidden=true;
  watch=navigator.geolocation.watchPosition(p=>{$('regps').hidden=true;gotPos(p)},
    e=>{if(e.code===1){navigator.geolocation.clearWatch(watch);watch=null;diag(e);$('regps').hidden=false}else if(!pos){$('gps').textContent='暫時抓不到位置，到室外或窗邊試試';$('regps').hidden=false}},{enableHighAccuracy:true,maximumAge:3000,timeout:20000});
}
$('regps').onclick=()=>{if(watch!=null){navigator.geolocation.clearWatch(watch);watch=null}$('gps').textContent='正在重新抓位置';navigator.geolocation.getCurrentPosition(gotPos,()=>{},{enableHighAccuracy:true,timeout:15000});gps()};
async function keepOn(){try{if(!wake||wake.released)wake=await navigator.wakeLock?.request('screen')}catch{}}
function radTip(){const v=+$('oRad').value,m=v>=2000?5:v>=800?3:1;$('radtip').textContent='以你現在站的地方為中心，往外 '+(v>=1000?v/1000+' 公里':v+' 公尺')+'。開始後有 '+m+' 分鐘可以躲。'+(v>=500?'這個範圍會有馬路，約好只能走路、遵守紅綠燈，不能騎車。':'')}
$('oRad').onchange=radTip;radTip();
$('start').onclick=()=>{
  const ids=Object.values(S.players).filter(p=>p.online).map(p=>p.id),g=+$('oGh').value;
  if(ids.length<2)return toast('至少要 2 個人才能開始');if(g>=ids.length)return toast('鬼太多了，至少留一個人逃');
  if(!pos||now()-pos.at>300e3){$('gps').scrollIntoView({block:'center'});return toast('房主要先抓到位置，看上面的說明');}
  for(let i=ids.length-1;i>0;i--){const j=rnd(i+1);[ids[i],ids[j]]=[ids[j],ids[i]]}
  const codes=new Set;while(codes.size<ids.length)codes.add(String(100+rnd(900)));const cs=[...codes],roles={};
  ids.forEach((id,i)=>roles[id]={name:S.players[id].name,ghost:i<g,code:cs[i]});
  net.send('cfg','x',{round:now(),phase:'play',at:now(),prep:prepMs(+$('oRad').value),dur:+$('oDur').value*6e4,int:window.TEST_INT||+$('oInt').value*6e4,show:window.TEST_SHOW||+$('oShow').value*1e3,infect:$('oInf').value==='1',rad:+$('oRad').value,c:{lat:pos.lat,lng:pos.lng},roles},true);
};
async function quit(){
  if(!solo&&net){const n=net;if(S.cfg?.phase==='play'&&!ended&&inGame(me)&&!born(me)&&!C(me))n.send('c',me,{round:S.cfg.round,at:now(),by:'',quit:true},true);n.send('a',me,{img:''},true);n.send('p',me,{id:me,left:true,online:false},true);n.close()}
  net=null;room=null;solo=false;S=fresh();ended=null;if(watch!=null){navigator.geolocation.clearWatch(watch);watch=null}pos=null;try{wake?.release()}catch{}
  history.replaceState(null,'',location.pathname+location.search);view('home');
}

/* ---------- 地圖 ---------- */
function begin(){
  view('game');keepOn();beep(500,3);goal=null;
  if(!map){map=L.map('map',{zoomControl:false}).setView([24,121],16);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);layers=L.layerGroup().addTo(map);map.on('click',e=>{if(solo&&!ended)goal={lat:e.latlng.lat,lng:e.latlng.lng}})}
  map.invalidateSize();layers.clearLayers();ring?.remove();meMk?.remove();meMk=null;
  ring=L.circle(S.cfg.c,{radius:S.cfg.rad,color:'#e5412d',weight:4,fillOpacity:.05,interactive:false}).addTo(map);map.fitBounds(ring.getBounds(),{animate:false});
  drawMe();tick();
}
const pin=(p,t,cls,id)=>{const d=document.createElement('div');d.className='pin '+cls;d.append(pinFace(id)||document.createElement('i'));const s=document.createElement('span');s.textContent=t;d.append(s);return L.marker(p,{icon:L.divIcon({html:d,className:'',iconSize:[0,0]}),interactive:false})};
function drawMe(){if(!map||!pos)return;if(meMk)meMk.setLatLng(pos);else meMk=pin(pos,'你','me',me).addTo(map)}
function canSee(){return inGame(me)?(isGhost(me)||!!C(me)):true}
function phase(t=now()){const c=S.cfg,show=c.show||30e3,per=c.int+show,el=t-T0(),k=el<0?-1:Math.floor(el/per);return{k,show,per,vis:k>=0&&el-k*per<show}}
function drawPins(){if(!map||!S.cfg?.roles)return;layers.clearLayers();if(!canSee())return;const f=phase(),t=now();for(const id of alive()){const l=S.locs[id];if(!l||id===me)continue;const out=l.out&&t-l.at<12e3;if(!out&&!(f.vis&&l.k===f.k))continue;const s=Math.round((t-l.at)/1000);pin(l,nm(id)+(out?' 出界':'')+(s<8?'':' '+s+' 秒前'),s>15?'old':'',id).addTo(layers)}}

/* ---------- 每秒更新 ---------- */
function sendLoc(k,out){if(now()-lastSend<2800)return;lastSend=now();net.send('l',me,{round:S.cfg.round,lat:pos.lat,lng:pos.lng,at:now(),k,out})}
function tick(){
  const c=S.cfg;if(c?.phase!=='play'||ended)return;
  const t=now(),prep=t<T0(),{k,show,per,vis}=phase(t),runner=inGame(me)&&!isGhost(me)&&!C(me);
  if(c.ended||t>=TE()||!alive().length)return finish();
  if(solo)soloTick(k,vis);
  if(S.cfg!==c||ended)return;
  if(k>sent){sent=k;if(vis){if(runner){fresh1();beep(900,3);toast('現身了，鬼現在看得到你')}else if(canSee()){beep(600,2);toast('大家現身了，快看地圖')}}}
  if(wasVis&&!vis&&!prep){if(runner){beep(450,1);toast('隱藏了，快換地方')}else if(canSee())toast('位置消失了，靠眼睛找')}
  wasVis=vis;
  if(vis&&runner&&pos&&!solo&&t-pos.at<300e3)sendLoc(k,outSent);
  let w='';
  if(runner&&pos&&!solo){const d=dist(pos,c.c)-c.rad;if(d>Math.max(5,Math.min(pos.acc,25))&&!prep){outAt||=t;const r=(window.TEST_GRACE||30e3)-(t-outAt);if(r<=0){if(!outSent){outSent=true;beep(300,3)}sendLoc(k,true)}w=outSent?'你在範圍外，鬼會一直看到你，快回來':'你跑出範圍了，'+Math.ceil(r/1000)+' 秒內回來，不然鬼會一直看到你'}else{outAt=0;outSent=false}}
  if(!pos&&!solo&&inGame(me))w='抓不到你的位置，請允許定位或到室外';
  $('warn').hidden=!w;$('warn').textContent=w;
  const g=isGhost(me);document.documentElement.style.setProperty('--role',g?'#e5412d':runner?'#0c8a7b':'#4a403b');
  $('role').textContent=(g?'你是鬼':runner?'你是逃跑的人':'觀戰中')+'，剩 '+alive().length+' 人';
  $('left').textContent=mmss(prep?T0()-t:TE()-t);
  const nx=T0()+(k+1)*per;$('nextl').textContent=prep?'鬼出發':vis?'現身中，還剩':'下次現身';$('next').textContent=prep?mmss(T0()-t):vis?mmss(Math.min(T0()+k*per+show,TE())-t):nx<TE()?mmss(nx-t):'最後衝刺';
  const miss=alive().filter(i=>i!==me&&S.locs[i]?.k!==k).length;
  $('tip').textContent=solo?(prep?'逃跑的人正在躲，先準備':'點地圖就會往那裡走，碰到人就算抓到'):g?(prep?'閉眼，讓大家先躲':vis&&miss&&t-(T0()+k*per)>8e3?miss+' 個人的手機沒回報位置':vis?'他們正在現身，看地圖追':'現在看不到位置，先碰到人再輸入號碼'):runner?(prep?'快躲，時間到會現身 '+show/1000+' 秒':vis?'鬼看得到你，快跑':'鬼看不到你，手機保持亮著'):'這局結束後就能一起玩';
  $('mycode').hidden=!runner;if(runner)$('mycode').querySelector('strong').textContent=c.roles[me].code;
  $('catch').hidden=!g||prep||solo;drawPins();
}
setInterval(tick,window.TEST_TICK||1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&room&&!solo&&watch==null&&!pos)gps();if(!document.hidden&&S.cfg?.phase==='play'&&!ended){keepOn();fresh1();tick()}});
function list(el,rows){el.replaceChildren(...rows.map(([a,b,id])=>{const l=document.createElement('li'),x=document.createElement('b'),y=document.createElement('span');x.textContent=a;y.textContent=b;l.append(face(id,a),x,y);return l}))}
function render(){
  const ps=Object.values(S.players).filter(p=>p.online);$('pc').textContent=ps.length+' 人在房間裡';list($('plist'),ps.map(p=>[p.name,p.id===me?'你':'',p.id]));
  if(S.cfg?.roles)list($('wlist'),Object.keys(S.cfg.roles).map(i=>[nm(i),born(i)?'鬼':C(i)?(C(i).quit?'離開了':'被抓'+(S.cfg.infect?'，變鬼':'')):solo||S.players[i]?.online?'逃跑中':'斷線',i]));
  if(S.cfg?.phase==='play'&&!ended)tick();
}
$('catch').onclick=()=>{$('num').value='';$('numerr').textContent='';$('dCatch').showModal();$('num').focus()};
$('numok').onclick=()=>{const v=$('num').value.trim(),id=Object.keys(S.cfg.roles).find(i=>S.cfg.roles[i].code===v);
  if(!id||born(id)){$('numerr').textContent='沒有這個號碼，再看一次對方的手機';return}if(C(id)){$('numerr').textContent=nm(id)+' 已經被抓過了';return}
  $('dCatch').close();tag(id,me)};
$('num').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('numok').click()}};
function tag(id,by){const o={round:S.cfg.round,at:now(),by};recv('c',id,o);net?.send('c',id,o,true)}
$('who').onclick=()=>{render();$('dWho').showModal()};
$('quit').onclick=async()=>{if(await ask(host&&!solo?'結束這一局？所有人都會停止':'確定要離開這一局？')){if(host&&!solo&&!ended)net.send('cfg','x',{...S.cfg,ended:now()},true);else quit()}};

/* ---------- 結算與分享圖 ---------- */
function finish(){
  if(ended)return;$('toast').hidden=true;const c=S.cfg,al=alive(),win=al.length>0,end=Math.min(c.ended||TE(),now());ended={t:end};
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  beep(win?880:260,4);const cc=C(me),mine=inGame(me)&&!born(me),time=Math.max(0,(cc?cc.at:end)-T0()),caught=runners().filter(i=>C(i)?.by===me).length;
  $('et').textContent=c.ended&&win?'這局結束':win?'逃跑的人贏了':'鬼贏了';$('es').textContent=win?al.length+' 個人撐到最後':'所有人都被抓到了';
  list($('rank'),runners().map(i=>[i,C(i)?C(i).at:Infinity]).sort((a,b)=>b[1]-a[1]).map(([i,a])=>[nm(i),a===Infinity?'沒被抓到':mmss(Math.max(0,a-T0())),i]));
  card(mine?(cc?['被抓了',`我撐了 ${mmss(time)}`,cc.by?`兇手：${nm(cc.by)}`:'自己退出的']:['活下來了',`躲了 ${mmss(time)} 沒被抓`,`${runners().length} 個人剩 ${al.length} 個`]):born(me)?[caught?`抓了 ${caught} 個`:'一個都沒抓到',caught?'這局的鬼是我':'下次換你當鬼',win?`還有 ${al.length} 個跑掉`:'全部抓光']:['鬼抓人','看了一場','下局換我'],!(mine&&!cc));
  $('again').hidden=!(host||solo);view('end');window.scrollTo(0,0);
}
function card([a,b,d],red){
  const x=$('card').getContext('2d'),F='"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';x.setTransform(1,0,0,1,0,0);x.fillStyle=red?'#1d1512':'#0c8a7b';x.fillRect(0,0,720,900);x.fillStyle=red?'#e5412d':'#ffd23f';x.beginPath();x.arc(360,330,270,0,7);x.fill();
  x.save();x.translate(360,345);x.scale(1.5,1.5);x.rotate(-.06);x.fillStyle='#fff8ee';x.beginPath();x.moveTo(-85,120);x.bezierCurveTo(-95,-30,-70,-130,0,-130);x.bezierCurveTo(70,-130,95,-30,85,120);x.quadraticCurveTo(64,96,43,120);x.quadraticCurveTo(21,144,0,120);x.quadraticCurveTo(-21,96,-43,120);x.quadraticCurveTo(-64,144,-85,120);x.fill();
  x.fillStyle='#1d1512';for(const s of[-28,28]){x.beginPath();x.ellipse(s,-50,11,17,0,0,7);x.fill()}x.fillStyle='#e5412d';x.beginPath();x.ellipse(0,0,24,red?30:10,0,0,7);x.fill();x.restore();
  x.textAlign='center';x.fillStyle='#fff8ee';x.font='900 104px '+F;x.fillText(a,360,690,670);x.font='700 46px '+F;x.fillText(b,360,760,670);x.font='400 36px '+F;x.fillText(d,360,812,670);x.globalAlpha=.75;x.font='700 28px '+F;x.fillText('校園鬼抓人',360,868);x.globalAlpha=1;
}
$('share').onclick=()=>$('card').toBlob(async b=>{const f=new File([b],'tag.png',{type:'image/png'});try{if(navigator.canShare?.({files:[f]}))return await navigator.share({files:[f]})}catch(e){if(e.name==='AbortError')return}const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='鬼抓人.png';a.click();toast('圖片已下載')});
$('again').onclick=()=>solo?startSolo():net.send('cfg','x',{round:now(),phase:'lobby'},true);
$('home2').onclick=quit;$('leave').onclick=async()=>{if(await ask('離開這個房間？'))quit()};

/* ---------- 單人試玩：5 個電腦玩家 ---------- */
let bots=[],lastS=0;
function startSolo(){
  unlock();solo=true;net=loop;host=false;S=fresh();const c={lat:24.1449,lng:120.7299};pos={...c,acc:5,at:now()};
  const names=['小綠','阿哲','胖虎哥','安安','班代'],roles={[me]:{name:myName(),ghost:true,code:'000'}};bots=names.map((n,i)=>{roles['b'+i]={name:n,ghost:false,code:String(101+i)};const p=move(c,i*1.26+Math.random(),60+Math.random()*80);return{id:'b'+i,p,to:p}});lastS=now();
  recv('cfg','x',{round:now(),phase:'play',at:now(),prep:window.TEST_PREP||5e3,dur:180e3,int:20e3,show:10e3,infect:false,rad:170,c,roles});
}
function soloTick(k,vis){
  const t=now(),dt=Math.min(3,(t-lastS)/1000);lastS=t;pos.at=t;if(k<0)return;
  if(goal){const d=dist(pos,goal),s=Math.min(d,7*dt);if(d<1)goal=null;else Object.assign(pos,move(pos,bearing(pos,goal),s))}drawMe();
  for(const b of bots){if(C(b.id))continue;if(dist(b.p,b.to)<3)b.to=move(S.cfg.c,Math.random()*6.28,Math.sqrt(Math.random())*S.cfg.rad*.92);b.p=move(b.p,bearing(b.p,b.to),Math.min(dist(b.p,b.to),1.8*dt));if(dist(b.p,pos)<14)tag(b.id,me);else if(vis)S.locs[b.id]={...b.p,at:t,k}}
}

/* ---------- 啟動 ---------- */
$('name').value=store.get('name')||'';drawAv();$('name').oninput=drawAv;
const clean=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
const h=clean(location.hash);if(h.length===10)$('joincode').value=fmt(h);
$('mk').onclick=()=>enter(null,true);
$('jn').onclick=()=>{const m=$('joincode').value,c=clean(m.includes('#')?m.split('#')[1]:m);c.length===10?enter(c,false):toast('房間代碼是 10 個字')};
$('solo').onclick=startSolo;
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(link());toast('已複製，貼到 LINE 群吧')}catch{toast(link(),9000)}};
if(h.length===10&&$('name').value&&store.get('last')===h)enter(h,false);
addEventListener('pagehide',()=>store.set('last',room));
window.__tag={get S(){return S},get pos(){return pos},get bots(){return bots},goto(p){goal=p}};
}
