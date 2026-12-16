// @ts-nocheck
/* oxlint-disable */
/*
  The vault door test: a 3D steel door with a fingerprint reader in the
  handwheel's grip. Hold the reader, then crank the wheel one full turn without
  lifting; the bolts let go two at a time and the door swings open onto sample
  drawers. Nothing in it is real and nothing is saved.

  Ported as it was from the design demo (one plain script, kept in that form so
  the two stay easy to compare), so it opts out of type checking and lint. It
  touches nothing outside `root`, and everything it starts — the render loop,
  listeners on window and document, sound, vibration, the WebGL context — is
  stopped by the function mountVault returns.
*/
import * as THREE_NS from 'three'
import { VAULT_MARKUP } from './markup'

export function mountVault(root, opts) {
'use strict';
root.innerHTML = VAULT_MARKUP;
var disposed = false, cleanups = [];
function on(target, type, fn, o) { target.addEventListener(type, fn, o); cleanups.push(function () { target.removeEventListener(type, fn, o) }) }

var SPARE=document.createElement('div');
var $=function(id){return root.querySelector('#vlt-'+id)||SPARE};
var TAU=Math.PI*2, ZF=0.20, ZW=ZF+0.27, RIM=0.66;
var clamp=function(v,a,b){return v<a?a:v>b?b:v};
var smooth=function(x){x=clamp(x,0,1);return x*x*(3-2*x)};
var easeIO=function(x){x=clamp(x,0,1);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2};
var wrapPi=function(a){while(a>Math.PI)a-=TAU;while(a<-Math.PI)a+=TAU;return a};

/* ---------- sample data and the home list ---------- */
var ENTRIES=[['A-01','Northwind Bank','j.rivera@example.com','bad'],['A-02','Maplemail','jrivera.home@example.com','ok'],
 ['A-03','Streamly','j.rivera@example.com','amb'],['B-01','Campus Portal','jrivera24','ok'],
 ['B-02','Parcel Hub','j.rivera@example.com','amb'],['B-03','Trailhead Outfitters','jr_outdoors','ok']];
ENTRIES.forEach(function(e,i){var li=document.createElement('li');li.style.transitionDelay=(0.12+i*0.07)+'s';
 li.innerHTML='<span class="no">'+e[0]+'</span><div class="meta"><b>'+e[1]+'</b><span>'+e[2]+'</span></div><i class="led '+(e[3]==='bad'?'':e[3])+'"></i><button class="pull" aria-label="Open '+e[1]+'"></button>';
 $('drawers').appendChild(li)});

/* ---------- sound (starts only from a tap) and haptics ---------- */
var Snd=(function(){var ctx=null,master=null,nb=null,want=true;
 function unlock(){if(!want)return;try{if(!ctx){var AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;ctx=new AC();master=ctx.createGain();master.gain.value=.6;
   var c=ctx.createDynamicsCompressor();master.connect(c);c.connect(ctx.destination);nb=ctx.createBuffer(1,ctx.sampleRate*1.5|0,ctx.sampleRate);var d=nb.getChannelData(0);for(var i=0;i<d.length;i++)d[i]=Math.random()*2-1}
   if(ctx.state==='suspended')ctx.resume().catch(function(){})}catch(e){ctx=null}}
 function ok(){return want&&ctx&&ctx.state==='running'}
 function env(g,t,a,d,p){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(p,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d)}
 function tone(f0,f1,dur,p,type,dl){if(!ok())return;var t=ctx.currentTime+(dl||0),o=ctx.createOscillator(),g=ctx.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(1,f1),t+dur);env(g,t,.005,dur,p);o.connect(g);g.connect(master);o.start(t);o.stop(t+dur+.06)}
 function noise(dur,p,ft,f0,f1,q,dl){if(!ok())return;var t=ctx.currentTime+(dl||0),s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=nb;s.loop=true;f.type=ft;f.frequency.setValueAtTime(f0,t);if(f1)f.frequency.exponentialRampToValueAtTime(f1,t+dur);f.Q.value=q||1;env(g,t,.004,dur,p);s.connect(f);f.connect(g);g.connect(master);s.start(t,Math.random());s.stop(t+dur+.06)}
 var rg=null;
 function mkRumble(){if(rg)return;rg=ctx.createGain();rg.gain.value=0;rg.connect(master);var s=ctx.createBufferSource();s.buffer=nb;s.loop=true;
  var f1=ctx.createBiquadFilter();f1.type='lowpass';f1.frequency.value=150;f1.Q.value=.8;var f2=ctx.createBiquadFilter();f2.type='bandpass';f2.frequency.value=270;f2.Q.value=1.3;var g2=ctx.createGain();g2.gain.value=.4;
  s.connect(f1);f1.connect(rg);s.connect(f2);f2.connect(g2);g2.connect(rg);var o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=43;var f3=ctx.createBiquadFilter();f3.type='lowpass';f3.frequency.value=130;var g3=ctx.createGain();g3.gain.value=.5;o.connect(f3);f3.connect(g3);g3.connect(rg);s.start();o.start()}
 return{unlock:unlock,close:function(){try{if(ctx)ctx.close()}catch(e){}ctx=null},set:function(v){want=v;if(!v&&ctx)ctx.suspend().catch(function(){});},
  rumble:function(lv){if(!ok())return;try{mkRumble();rg.gain.setTargetAtTime(lv*1.15,ctx.currentTime,.07)}catch(e){}},
  tick:function(){noise(.018,.2,'bandpass',3100,0,2.2);tone(185,120,.03,.1,'triangle')},
  thunk:function(big){tone(big?68:96,big?27:46,big?.6:.3,big?.95:.62);noise(big?.28:.13,big?.5:.34,'lowpass',900,180,.7);tone(540,522,big?.55:.3,.05);tone(812,790,.26,.03)},
  clack:function(){tone(150,72,.12,.4);noise(.06,.28,'bandpass',1500,0,1.5)},
  scan:function(){tone(300,660,.85,.045)},
  yes:function(){tone(880,880,.09,.16);tone(1320,1320,.16,.16,'sine',.11)},
  no:function(){tone(210,140,.22,.16,'sawtooth')},
  hiss:function(){noise(.9,.22,'highpass',2400,6500,.5)},
  groan:function(d){tone(52,39,d,.3,'triangle');noise(d,.11,'bandpass',190,85,4);tone(104,78,d,.07,'sawtooth')}}})();
on(document,'click',function(){Snd.unlock()},true);
var Hap=opts.haptics;

/* ---------- state ---------- */
var S={phase:'boot',scan:0,turn:0,ang:0,strain:0,authed:false,pid:null,phi:0,lug:[0,0,0,0],lugIn:[false,false,false,false],
  openT:0,unlockT:0,shake:0,power:0,powerOn:false,sleepAt:0,spd:0,flashRed:0,simple:matchMedia('(prefers-reduced-motion: reduce)').matches,key:false,relock:0};
$('btnMotion').setAttribute('aria-pressed',S.simple?'true':'false');

function setPrompt(line,sub,cls){var l=$('pLine');l.textContent=line;l.className=cls||'';$('pSub').textContent=sub||''}
function setState(txt,ok){$('stateTxt').textContent=txt;$('stateLed').className='led'+(ok?' ok':'')}
function showBars(){var b=$('pBar').children;for(var i=0;i<4;i++)b[i].className=S.lugIn[i]?'on':''}

function noGL(){$('boot').classList.add('gone');$('hud').classList.remove('hide');$('prompt').classList.remove('hide');setPrompt('3D is unavailable','This needs 3D graphics, which this phone has turned off.','bad');$('btnPin').classList.add('hide')}

function start(){
var THREE=THREE_NS, cv=$('gl'), renderer;
try{renderer=new THREE.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'})}catch(e){return noGL()}
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
var scene=new THREE.Scene();scene.background=new THREE.Color(0x060705);scene.fog=new THREE.FogExp2(0x060705,.042);
var camera=new THREE.PerspectiveCamera(52,1,.1,60), baseD=5.6;

/* ---------- procedural textures ---------- */
function mk(w,h){var c=document.createElement('canvas');c.width=w;c.height=h;return c}
function h2(x,y,s){var h=(Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(s,1442695041))|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
function vn(x,y,s){var xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf),a=h2(xi,yi,s),b=h2(xi+1,yi,s),c=h2(xi,yi+1,s),d=h2(xi+1,yi+1,s);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
function fbm(x,y,s,o){var f=0,a=.5,fr=1;for(var i=0;i<o;i++){f+=a*vn(x*fr,y*fr,s+i*17);fr*=2;a*=.5}return f}
function T(c,srgb,rx,ry,wrap){var t=new THREE.CanvasTexture(c);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=wrap||THREE.RepeatWrapping;t.repeat.set(rx||1,ry||1);t.anisotropy=8;return t}
var b255=function(v){return clamp(v,0,255)|0};

function concrete(seed,tint){var N=512,c=mk(N,N),g=c.getContext('2d'),im=g.createImageData(N,N),d=im.data,cb=mk(N,N),gb=cb.getContext('2d'),ib=gb.createImageData(N,N),b=ib.data;
 for(var y=0;y<N;y++)for(var x=0;x<N;x++){var n=fbm(x/95,y/95,seed,5),bl=fbm(x/28,y/28,seed+31,3),f=vn(x/2.1,y/2.1,seed+7),pit=vn(x/1.3,y/1.3,seed+41)>.935?1:0;
  var v=.6+(n-.5)*.62+(bl-.5)*.2+(f-.5)*.1-pit*.2,i=(y*N+x)*4;d[i]=b255(v*tint[0]);d[i+1]=b255(v*tint[1]);d[i+2]=b255(v*tint[2]);d[i+3]=255;
  var hh=.5+(f-.5)*.5+(bl-.5)*.35-pit*.5;b[i]=b[i+1]=b[i+2]=b255(hh*255);b[i+3]=255}
 g.putImageData(im,0,0);gb.putImageData(ib,0,0);
 [g,gb].forEach(function(k,j){k.strokeStyle=j?'rgba(0,0,0,.85)':'rgba(0,0,0,.5)';k.lineWidth=3;[0,256].forEach(function(p){k.beginPath();k.moveTo(p+1.5,0);k.lineTo(p+1.5,N);k.moveTo(0,p+1.5);k.lineTo(N,p+1.5);k.stroke()});
  if(!j){k.strokeStyle='rgba(255,255,255,.07)';k.lineWidth=1;[0,256].forEach(function(p){k.beginPath();k.moveTo(p+4,0);k.lineTo(p+4,N);k.moveTo(0,p+4);k.lineTo(N,p+4);k.stroke()})}
  for(var a=0;a<4;a++)for(var e=0;e<4;e++){var px=64+a*128,py=64+e*128;if((a+e)%2)continue;k.fillStyle=j?'#000':'rgba(0,0,0,.6)';k.beginPath();k.arc(px,py,5,0,TAU);k.fill();if(!j){k.strokeStyle='rgba(255,255,255,.1)';k.lineWidth=1.5;k.beginPath();k.arc(px,py,7,0,TAU);k.stroke()}}});
 for(var s=0;s<9;s++){var sx=h2(s,1,seed)*N,sw=6+h2(s,2,seed)*26,gr=g.createLinearGradient(0,0,0,N);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(.25,'rgba(8,10,4,.2)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(sx,0,sw,N)}
 return[c,cb]}

function streakCanvas(){var W=512,H=256,c=mk(W,H),g=c.getContext('2d'),im=g.createImageData(W,H),d=im.data;
 for(var y=0;y<H;y++){var row=.5*h2(y,3,5)+.3*h2(y>>1,9,5)+.2*h2(y>>3,1,5),ph=h2(y>>2,7,5)*TAU;
  for(var x=0;x<W;x++){var u=x/W,al=.5+.25*Math.sin(u*TAU*3+ph)+.25*Math.sin(u*TAU*7+ph*2.3),sp=fbm(x/46,y/46,5,3)*(1-u)+fbm((x-W)/46,y/46,5,3)*u;
   var v=.66+(row-.5)*.4+(al-.5)*.12+(sp-.5)*.36,i=(y*W+x)*4;d[i]=d[i+1]=d[i+2]=b255(v*255);d[i+3]=255}}
 g.putImageData(im,0,0);return c}

function hazardCanvas(){var N=256,c=mk(N,N),g=c.getContext('2d');g.fillStyle='#d1920f';g.fillRect(0,0,N,N);g.fillStyle='#12130e';
 for(var k=-2;k<4;k++){g.beginPath();var o=k*128;g.moveTo(o,0);g.lineTo(o+64,0);g.lineTo(o+64-N,N);g.lineTo(o-N,N);g.closePath();g.fill()}
 var im=g.getImageData(0,0,N,N),d=im.data;for(var y=0;y<N;y++)for(var x=0;x<N;x++){var n=fbm(x/22,y/22,3,4),ch=vn(x/3,y/3,9)>.86&&n>.5,i=(y*N+x)*4,m=.72+n*.5;
  if(ch){d[i]=58;d[i+1]=60;d[i+2]=56}else{d[i]=b255(d[i]*m);d[i+1]=b255(d[i+1]*m);d[i+2]=b255(d[i+2]*m)}}
 g.putImageData(im,0,0);return c}

function fingerCanvas(){var c=mk(256,256),g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,256,256);g.save();g.beginPath();g.arc(128,128,116,0,TAU);g.clip();
 g.lineCap='round';g.lineWidth=4.8;g.strokeStyle='#fff';var cx=128,cy=142;
 for(var i=0;i<11;i++){var r=8+i*10.6,op=.5+i*.034;g.beginPath();g.ellipse(cx,cy-i*2.2,r*.84,r,0,Math.PI/2+op,Math.PI/2-op+TAU);g.stroke()}
 g.beginPath();g.arc(cx,cy+2,2.5,0,TAU);g.stroke();
 g.strokeStyle='#000';g.lineWidth=9;for(var k=0;k<13;k++){var rr=20+h2(k,1,2)*92,a=h2(k,2,2)*TAU;g.beginPath();g.ellipse(cx,cy-rr*.14,rr*.84,rr,0,a,a+.1);g.stroke()}
 g.restore();return c}

function glowCanvas(){var c=mk(128,128),g=c.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.25,'rgba(255,255,255,.45)');gr.addColorStop(.6,'rgba(255,255,255,.1)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);return c}

function arcText(g,txt,r,mid,font,fill,track){g.save();g.font=font;g.fillStyle=fill;g.textAlign='center';g.textBaseline='middle';var ws=[],tot=0;for(var i=0;i<txt.length;i++){var w=g.measureText(txt[i]).width+(track||0);ws.push(w);tot+=w}
 var low=Math.sin(mid)>.3,d=low?-1:1,a=mid-d*tot/(2*r);for(i=0;i<txt.length;i++){var am=a+d*ws[i]/(2*r);g.save();g.translate(512+Math.cos(am)*r,512+Math.sin(am)*r);g.rotate(am+(low?-Math.PI/2:Math.PI/2));g.fillText(txt[i],0,0);g.restore();a+=d*ws[i]/r}g.restore()}
function wear(g,N,seed,amt){g.save();g.globalCompositeOperation='destination-out';for(var i=0;i<amt;i++){var x=h2(i,1,seed)*N,y=h2(i,2,seed)*N,r=.6+h2(i,3,seed)*2.6;g.globalAlpha=.35+h2(i,4,seed)*.6;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}g.restore()}

var dialC=mk(1024,1024), signC=mk(1024,300);
function drawDial(){var g=dialC.getContext('2d'),K=500,i;g.clearRect(0,0,1024,1024);
 var amber='rgba(246,180,46,1)',bone='rgba(226,216,186,.92)';
 // painted marks
 for(i=0;i<72;i++){var a=i/72*TAU,maj=i%9===0,r0=(maj?.858:.872)*K,r1=.902*K;g.strokeStyle=maj?amber:bone;g.lineWidth=maj?5:2;g.beginPath();g.moveTo(512+Math.cos(a)*r0,512+Math.sin(a)*r0);g.lineTo(512+Math.cos(a)*r1,512+Math.sin(a)*r1);g.stroke()}
 var f1='400 46px "Saira Stencil One","Barlow Condensed",Impact,sans-serif',f2='400 30px "Saira Stencil One","Barlow Condensed",Impact,sans-serif';
 arcText(g,'25',.775*K,Math.PI,f1,amber,2);arcText(g,'50',.775*K,Math.PI*1.5,f1,amber,2);arcText(g,'75',.775*K,0,f1,amber,2);
 arcText(g,'TURN',.78*K,Math.PI*.75,f2,bone,3);arcText(g,'KNOX',.78*K,Math.PI*1.25,f2,bone,3);arcText(g,'V-01',.78*K,Math.PI*1.75,f2,bone,3);arcText(g,'OPEN',.78*K,Math.PI*.25,f2,bone,3);
 // arrow showing the way round, lower left
 g.strokeStyle=amber;g.lineWidth=5;g.beginPath();g.arc(512,512,.735*K,Math.PI*.62,Math.PI*.9);g.stroke();var ah=Math.PI*.9,ax=512+Math.cos(ah)*.735*K,ay=512+Math.sin(ah)*.735*K;g.save();g.translate(ax,ay);g.rotate(ah+Math.PI/2);g.fillStyle=amber;g.beginPath();g.moveTo(16,0);g.lineTo(-8,-12);g.lineTo(-8,12);g.closePath();g.fill();g.restore();
 wear(g,1024,77,2600);
 // scuffs from the grip, and grime where parts meet
 g.lineCap='round';for(i=0;i<260;i++){var rr=(.46+h2(i,5,8)*.4)*K,s=h2(i,6,8)*TAU,len=.05+h2(i,7,8)*.5;g.strokeStyle='rgba(205,212,205,'+(.03+h2(i,8,8)*.09)+')';g.lineWidth=.6+h2(i,9,8)*1.4;g.beginPath();g.arc(512,512,rr,s,s+len);g.stroke()}
 function ring(r,w,al){var gr=g.createRadialGradient(512,512,(r-w)*K,512,512,(r+w)*K);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(.5,'rgba(0,0,0,'+al+')');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.beginPath();g.arc(512,512,(r+w)*K,0,TAU);g.arc(512,512,Math.max(0,(r-w))*K,0,TAU,true);g.fill()}
 ring(.335,.09,.6);ring(.985,.05,.55);
 for(i=0;i<40;i++){var bx=h2(i,1,90)*1024,by=h2(i,2,90)*1024,br=30+h2(i,3,90)*110,gg=g.createRadialGradient(bx,by,0,bx,by,br);gg.addColorStop(0,'rgba(10,12,6,'+(.05+h2(i,4,90)*.12)+')');gg.addColorStop(1,'rgba(10,12,6,0)');g.fillStyle=gg;g.fillRect(bx-br,by-br,br*2,br*2)}}
function drawSign(){var g=signC.getContext('2d');g.clearRect(0,0,1024,300);g.textAlign='center';g.textBaseline='middle';g.fillStyle='rgba(216,203,166,.8)';
 g.font='400 196px "Saira Stencil One","Barlow Condensed",Impact,sans-serif';g.fillText('VAULT 01',512,120);
 g.font='600 36px "Barlow Condensed","Arial Narrow",sans-serif';g.fillStyle='rgba(216,203,166,.62)';var t='SECTOR K  ·  LEVEL B2  ·  AUTHORIZED PERSONNEL ONLY';var tw=g.measureText(t).width;g.save();g.translate(512,262);g.scale(Math.min(1,770/tw),1);g.fillText(t,0,0);g.restore();
 wear(g,1024,31,2200)}
drawDial();drawSign();
var dialT=T(dialC,true,1,1,THREE.ClampToEdgeWrapping), signT=T(signC,true,1,1,THREE.ClampToEdgeWrapping);
if(document.fonts&&document.fonts.load){Promise.all([document.fonts.load('46px "Saira Stencil One"'),document.fonts.load('600 36px "Barlow Condensed"')]).then(function(){drawDial();drawSign();dialT.needsUpdate=true;signT.needsUpdate=true;S.dirty=true}).catch(function(){})}

var streakC=streakCanvas();
function ST(rx,ry){return T(streakC,false,rx,ry)}
var cw=concrete(11,[150,153,138]), cf=concrete(57,[96,98,88]);
var wallMap=T(cw[0],true,1/2.6,1/2.6,THREE.MirroredRepeatWrapping), wallBump=T(cw[1],false,1/2.6,1/2.6,THREE.MirroredRepeatWrapping);
var floorMap=T(cf[0],true,3,2,THREE.MirroredRepeatWrapping), floorBump=T(cf[1],false,3,2,THREE.MirroredRepeatWrapping);
var hazT=T(hazardCanvas(),true,7,7), fingerT=T(fingerCanvas(),true,1,1,THREE.ClampToEdgeWrapping), glowT=T(glowCanvas(),true,1,1,THREE.ClampToEdgeWrapping);

/* ---------- reflections: a dark room with a few soft light panels ---------- */
(function(){var s=new THREE.Scene();s.add(new THREE.Mesh(new THREE.BoxGeometry(24,14,24),new THREE.MeshBasicMaterial({color:0x0a0c0b,side:THREE.BackSide})));
 function panel(w,h,col,k,x,y,z){var m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(k),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);s.add(m)}
 panel(7,3.4,0xfff1dc,7,-5.5,5.5,7);panel(2.6,7,0x9db6ff,1.7,9,1,4);panel(9,1.3,0xffab3a,2.4,1.5,-5.5,6);panel(11,2,0xffffff,.9,0,6.5,-1);panel(3,3,0xfff1dc,1.2,4,3,9);
 var pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(s,.035).texture;pm.dispose()})();

/* ---------- materials ---------- */
var SM=function(o){return new THREE.MeshStandardMaterial(o)};
var M={
 steel:SM({color:0xc6cace,metalness:1,roughness:.44,roughnessMap:ST(2,1),bumpMap:ST(2,1),bumpScale:.5,envMapIntensity:1.05}),
 chrome:SM({color:0xe6e9ec,metalness:1,roughness:.16,envMapIntensity:1.2}),
 dark:SM({color:0x4d5153,metalness:.95,roughness:.56,roughnessMap:ST(2,2),bumpMap:ST(2,2),bumpScale:.6,envMapIntensity:.85}),
 olive:SM({color:0x687548,metalness:.34,roughness:.58,roughnessMap:ST(3,2),bumpMap:ST(3,2),bumpScale:.9,envMapIntensity:.7}),
 frame:SM({color:0x363b31,metalness:.6,roughness:.62,roughnessMap:ST(4,1),bumpMap:ST(4,1),bumpScale:.8,envMapIntensity:.7}),
 haz:SM({map:hazT,metalness:.25,roughness:.7,envMapIntensity:.5}),
 wall:SM({map:wallMap,bumpMap:wallBump,bumpScale:3.2,roughness:.96,metalness:0,envMapIntensity:.12}),
 floor:SM({map:floorMap,bumpMap:floorBump,bumpScale:2.2,roughness:.82,metalness:0,envMapIntensity:.25}),
 glass:SM({color:0x050505,metalness:0,roughness:.1,emissive:0xf2a81d,emissiveMap:fingerT,emissiveIntensity:1.4,envMapIntensity:1.3}),
 box:SM({color:0xb8b1a0,metalness:1,roughness:.46,roughnessMap:ST(1,1),envMapIntensity:.9}),
 room:SM({color:0x1c1e1a,metalness:.5,roughness:.8,side:THREE.BackSide,envMapIntensity:.2}),
 brass:SM({color:0xb08c44,metalness:1,roughness:.4,envMapIntensity:.9}),
 part:SM({color:0x3d4336,metalness:.72,roughness:.5,envMapIntensity:.85}),
 black:SM({color:0x101110,metalness:.2,roughness:.7,envMapIntensity:.3})
};
function arcMat(col,start){return new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
 uniforms:{uP:{value:0},uBase:{value:0},uStart:{value:start},uT:{value:0},uDash:{value:0},uColor:{value:new THREE.Color(col)}},
 vertexShader:'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
 fragmentShader:'varying vec2 vP;uniform float uP;uniform float uBase;uniform float uStart;uniform float uT;uniform float uDash;uniform vec3 uColor;void main(){float a=atan(vP.y,vP.x);float c=mod(uStart-a,6.2831853)/6.2831853;float lit=step(c,uP)*step(0.0005,uP);float head=smoothstep(uP-0.12,uP,c);float dash=mix(1.0,smoothstep(0.35,0.5,fract(c*36.0-uT)),uDash);float i=lit*(0.5+1.4*head)+uBase*dash*(1.0-lit);if(i<0.004)discard;gl_FragColor=vec4(uColor*i,1.0);\n#include <colorspace_fragment>\n}'})}

/* ---------- geometry helpers ---------- */
var sh=function(m){m.castShadow=true;m.receiveShadow=true;return m};
function lathe(pts,seg,mat){var v=[];pts.forEach(function(p,i){v.push(new THREE.Vector2(p[0],p[1]));if(i>0&&i<pts.length-1&&!p[2])v.push(new THREE.Vector2(p[0],p[1]))});var m=sh(new THREE.Mesh(new THREE.LatheGeometry(v,seg||96),mat));m.rotation.x=Math.PI/2;return m}
function box(w,h,d,mat,x,y,z){var m=sh(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat));m.position.set(x||0,y||0,z||0);return m}
function cylX(r,len,mat,x,y,z,r2){var m=sh(new THREE.Mesh(new THREE.CylinderGeometry(r2||r,r,len,20),mat));m.rotation.z=-Math.PI/2;m.position.set(x||0,y||0,z||0);return m}
function cylZ(r,len,mat,x,y,z,seg){var m=sh(new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,seg||24),mat));m.rotation.x=Math.PI/2;m.position.set(x||0,y||0,z||0);return m}
var boltGeo=new THREE.CylinderGeometry(1,1,1,6),washGeo=new THREE.CylinderGeometry(1,1,1,20);
function boltRing(parent,n,rad,z,r,h,a0,mat){var im=new THREE.InstancedMesh(boltGeo,mat,n),iw=new THREE.InstancedMesh(washGeo,M.dark,n),o=new THREE.Object3D();
 for(var i=0;i<n;i++){var a=a0+i/n*TAU;o.position.set(Math.cos(a)*rad,Math.sin(a)*rad,z+h/2);o.quaternion.setFromEuler(new THREE.Euler(Math.PI/2,0,a,'ZYX'));o.scale.set(r,h,r);o.updateMatrix();im.setMatrixAt(i,o.matrix);
  o.position.z=z+h*.09;o.scale.set(r*1.45,h*.18,r*1.45);o.updateMatrix();iw.setMatrixAt(i,o.matrix)}
 sh(im);sh(iw);parent.add(im);parent.add(iw);return im}

/* ---------- the bunker: wall, floor, frame ---------- */
var world=new THREE.Group();scene.add(world);
(function(){var ws=new THREE.Shape();ws.moveTo(-10,-1.72);ws.lineTo(10,-1.72);ws.lineTo(10,7);ws.lineTo(-10,7);ws.closePath();var hole=new THREE.Path();hole.absarc(0,0,1.03,0,TAU,true);ws.holes.push(hole);
 var wall=new THREE.Mesh(new THREE.ShapeGeometry(ws,72),M.wall);wall.receiveShadow=true;world.add(wall);
 var floor=new THREE.Mesh(new THREE.PlaneGeometry(20,10),M.floor);floor.rotation.x=-Math.PI/2;floor.position.set(0,-1.72,5);floor.receiveShadow=true;world.add(floor);
 var sign=new THREE.Mesh(new THREE.PlaneGeometry(2.25,.66),SM({map:signT,transparent:true,roughness:.9,metalness:0,envMapIntensity:.1,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));sign.position.set(0,1.95,.004);sign.receiveShadow=true;world.add(sign)})();
world.add(lathe([[1.36,0],[1.36,.135],[1.335,.16],[1.055,.16],[1.02,.125],[1.02,-.6]],128,M.frame));
(function(){var hz=new THREE.Mesh(new THREE.RingGeometry(1.24,1.332,128),M.haz);hz.position.z=.1612;hz.receiveShadow=true;world.add(hz)})();
boltRing(world,16,1.15,.16,.036,.045,TAU/32,M.steel);
// hinge post, off to the left
world.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,.95,20),M.steel)).translateX(-1.5).translateZ(.36));
world.add(box(.24,.13,.4,M.part,-1.5,.36,.2));world.add(box(.24,.13,.4,M.part,-1.5,-.36,.2));
// warning beacons and their conduits
var beacons=[];
[-1,1].forEach(function(sx){world.add(cylZ(.085,.06,M.dark,sx*1.02,1.62,.03));var dm=new THREE.Mesh(new THREE.SphereGeometry(.062,20,12,0,TAU,0,Math.PI/2),new THREE.MeshBasicMaterial({color:0x4a2c06}));dm.rotation.x=Math.PI/2;dm.position.set(sx*1.02,1.62,.06);world.add(dm);
 world.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(.016,.016,4,10),M.dark)).translateX(sx*1.02).translateY(3.68).translateZ(.02));
 var pl=new THREE.PointLight(0xff9a1e,0,7,2);pl.position.set(sx*1.02,1.62,.5);world.add(pl);var gs=new THREE.Sprite(new THREE.SpriteMaterial({map:glowT,color:0xffa22a,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,opacity:0}));gs.scale.set(1.1,1.1,1);gs.position.set(sx*1.02,1.62,.14);world.add(gs);beacons.push({dome:dm,light:pl,glow:gs})});

/* ---------- the door ---------- */
var hinge=new THREE.Group();hinge.position.set(-1.5,0,.36);world.add(hinge);
var door=new THREE.Group();door.position.set(1.5,0,-.36);hinge.add(door);
door.add(lathe([[0,-.25],[.9,-.25],[.93,-.22],[.93,.04],[1,.04],[1,ZF-.022],[.978,ZF],[.335,ZF],[.325,ZF+.045],[.31,ZF+.06],[0,ZF+.06]],128,M.olive));
(function(){var dm=new THREE.Mesh(new THREE.CircleGeometry(.975,96),SM({map:dialT,transparent:true,roughness:.85,metalness:.05,envMapIntensity:.2,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3}));dm.position.z=ZF+.0015;dm.receiveShadow=true;door.add(dm)})();
boltRing(door,8,.95,ZF,.043,.05,0,M.steel);
var arc=new THREE.Mesh(new THREE.RingGeometry(.825,.848,128),arcMat(0xffa41c,-Math.PI/2));arc.position.z=ZF+.004;door.add(arc);
// hinge arm
door.add(box(.8,.3,.14,M.part,-1.12,0,.31));door.add(sh(new THREE.Mesh(new THREE.CylinderGeometry(.125,.125,.36,24),M.dark)).translateX(-1.5).translateZ(.36));
[[-.8,.09],[-.8,-.09],[-.96,.09],[-.96,-.09]].forEach(function(p){var b=sh(new THREE.Mesh(boltGeo,M.steel));b.scale.set(.034,.04,.034);b.rotation.x=Math.PI/2;b.position.set(p[0],p[1],.4);door.add(b)});
// the ring gear under the wheel
var gear=(function(){var s=new THREE.Shape(),n=40*4;for(var i=0;i<n;i++){var a=i/n*TAU,r=(i%4<2)?.305:.278,x=Math.cos(a)*r,y=Math.sin(a)*r;i?s.lineTo(x,y):s.moveTo(x,y)}s.closePath();var h=new THREE.Path();h.absarc(0,0,.2,0,TAU,true);s.holes.push(h);
 var m=sh(new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:.034,bevelEnabled:false,curveSegments:40}),M.steel));m.position.z=ZF+.061;door.add(m);return m})();
// eight locking bolts with their hydraulics, and the keepers on the frame
var lugs=[];
for(var li=0;li<8;li++){(function(i){var th=Math.PI/8+i*Math.PI/4,g=new THREE.Group();g.rotation.z=th;door.add(g);
 var bar=box(.36,.118,.076,M.steel,.94,0,ZF+.046);g.add(bar);bar.add(box(.05,.075,.05,M.dark,-.2,0,0));bar.add(box(.3,.05,.012,M.dark,.0,0,.043));
 g.add(box(.3,.03,.064,M.part,.8,.079,ZF+.032));g.add(box(.3,.03,.064,M.part,.8,-.079,ZF+.032));
 g.add(box(.078,.25,.028,M.part,.88,0,ZF+.1));
 [-1,1].forEach(function(s){var b=sh(new THREE.Mesh(boltGeo,M.steel));b.scale.set(.02,.022,.02);b.rotation.x=Math.PI/2;b.position.set(.88,s*.1,ZF+.122);g.add(b)});
 g.add(cylX(.038,.2,M.dark,.44,0,ZF+.052));g.add(cylX(.046,.028,M.steel,.345,0,ZF+.052));g.add(cylX(.046,.028,M.steel,.535,0,ZF+.052));g.add(box(.07,.11,.03,M.part,.37,0,ZF+.016));
 var rod=cylX(.017,1,M.chrome,.6,0,ZF+.052);g.add(rod);
 var kg=new THREE.Group();kg.rotation.z=th;world.add(kg);kg.add(box(.17,.036,.136,M.part,1.115,.087,.228));kg.add(box(.17,.036,.136,M.part,1.115,-.087,.228));kg.add(box(.17,.212,.03,M.part,1.115,0,.311));
 var led=new THREE.Mesh(new THREE.SphereGeometry(.017,12,8),new THREE.MeshBasicMaterial({color:0xff2a1a}));led.position.set(1.115,0,.33);kg.add(led);
 var lg=new THREE.Sprite(new THREE.SpriteMaterial({map:glowT,color:0xff2a1a,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,opacity:.55}));lg.scale.set(.2,.2,1);lg.position.set(1.115,0,.345);kg.add(lg);
 lugs.push({bar:bar,rod:rod,led:led,glow:lg,pair:i%4})})(li)}

/* ---------- the handwheel and the reader in its grip ---------- */
var wheel=new THREE.Group();wheel.position.z=ZW;door.add(wheel);
wheel.add(sh(new THREE.Mesh(new THREE.TorusGeometry(RIM,.055,22,120),M.steel)));
wheel.add(lathe([[.088,-.21],[.088,-.065],[.16,-.065],[.16,.04],[.143,.066],[.11,.08,1],[.06,.09,1],[0,.093]],48,M.steel));
[-90,30,150].forEach(function(dg){var a=dg*Math.PI/180,m=sh(new THREE.Mesh(new THREE.CylinderGeometry(.036,.05,.5,18),M.steel));m.position.set(Math.cos(a)*.385,Math.sin(a)*.385,0);m.rotation.z=a-Math.PI/2;wheel.add(m);
 wheel.add(sh(new THREE.Mesh(new THREE.SphereGeometry(.075,16,12),M.steel)).translateX(Math.cos(a)*RIM).translateY(Math.sin(a)*RIM))});
for(var hb=0;hb<6;hb++){var ha=hb/6*TAU,hm=sh(new THREE.Mesh(boltGeo,M.dark));hm.scale.set(.016,.02,.016);hm.rotation.x=Math.PI/2;hm.position.set(Math.cos(ha)*.118,Math.sin(ha)*.118,.072);wheel.add(hm)}
var eye=new THREE.Mesh(new THREE.SphereGeometry(.03,16,10),new THREE.MeshBasicMaterial({color:0xff3a1a}));eye.position.z=.088;wheel.add(eye);
var pod=new THREE.Group();pod.position.set(0,-RIM,.035);wheel.add(pod);
pod.add(lathe([[0,-.06],[.18,-.06],[.2,-.04],[.2,.04],[.185,.06],[.151,.06],[.146,.047],[0,.047]],64,M.dark));
pod.add(sh(new THREE.Mesh(new THREE.TorusGeometry(.2,.012,10,64),M.steel)).translateZ(-.005));
var sensor=new THREE.Mesh(new THREE.CircleGeometry(.146,48),M.glass);sensor.position.z=.0475;pod.add(sensor);
var scanRing=new THREE.Mesh(new THREE.RingGeometry(.154,.182,72),arcMat(0xffb02a,Math.PI/2));scanRing.position.z=.0612;pod.add(scanRing);
var scanBar=new THREE.Mesh(new THREE.PlaneGeometry(1,.016),new THREE.MeshBasicMaterial({color:0xfff1c4,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));scanBar.position.z=.049;pod.add(scanBar);
var ripple=new THREE.Mesh(new THREE.RingGeometry(.205,.222,64),new THREE.MeshBasicMaterial({color:0xffb02a,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));ripple.position.z=.03;pod.add(ripple);
var podGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowT,color:0xffa52a,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,opacity:.5}));podGlow.scale.set(.95,.95,1);podGlow.position.z=.09;pod.add(podGlow);
var podLight=new THREE.PointLight(0xffa52a,1.2,1.25,2);podLight.position.z=.26;pod.add(podLight);

/* ---------- inside the vault ---------- */
var inside=new THREE.Group();world.add(inside);
var inLight=new THREE.PointLight(0xffbf72,0,10,2),spill=new THREE.SpotLight(0xffc372,0,14,.62,.85,1.4),stripMat=new THREE.MeshBasicMaterial({color:0x000000});
(function(){inside.add(new THREE.Mesh(new THREE.BoxGeometry(5.3,3.4,3.2),M.room).translateY(.5).translateZ(-1.85));
 var bg=new THREE.BoxGeometry(.4,.24,.05),kg=new THREE.CylinderGeometry(.02,.02,.03,10),pg=new THREE.BoxGeometry(.1,.04,.008),o=new THREE.Object3D(),list=[];
 for(var r=0;r<12;r++){var y=-1.05+r*.28;for(var c=0;c<12;c++)list.push([-2.42+c*.44,y,-3.4,0]);for(c=0;c<7;c++){list.push([-2.6,y,-.55-c*.44,Math.PI/2]);list.push([2.6,y,-.55-c*.44,-Math.PI/2])}}
 var a=new THREE.InstancedMesh(bg,M.box,list.length),b=new THREE.InstancedMesh(kg,M.black,list.length),p=new THREE.InstancedMesh(pg,M.brass,list.length);
 list.forEach(function(q,i){o.position.set(q[0],q[1],q[2]);o.rotation.set(0,q[3],0);o.scale.set(1,1,1);o.updateMatrix();a.setMatrixAt(i,o.matrix);
  var dx=Math.cos(q[3]),dz=-Math.sin(q[3]),nx=Math.sin(q[3]),nz=Math.cos(q[3]);
  o.position.set(q[0]+dx*.12+nx*.03,q[1]-.02,q[2]+dz*.12+nz*.03);o.rotation.set(Math.PI/2,0,0);o.rotation.set(0,q[3],0);o.rotateX(Math.PI/2);o.updateMatrix();b.setMatrixAt(i,o.matrix);
  o.position.set(q[0]-dx*.09+nx*.028,q[1]+.06,q[2]-dz*.09+nz*.028);o.rotation.set(0,q[3],0);o.updateMatrix();p.setMatrixAt(i,o.matrix)});
 inside.add(a);inside.add(b);inside.add(p);
 inside.add(new THREE.Mesh(new THREE.BoxGeometry(2.2,.05,.22),stripMat).translateY(2.16).translateZ(-1.7));
 inLight.position.set(0,1.5,-1.7);inside.add(inLight);spill.position.set(0,.5,-1.6);spill.target.position.set(0,-1.3,4.5);inside.add(spill);inside.add(spill.target)})();
inside.visible=false;

/* ---------- lights, dust ---------- */
var key=new THREE.SpotLight(0xfff0dc,300,0,.44,.75,2);key.position.set(-3.1,4.3,6.3);key.target.position.set(.15,-.15,.2);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.near=3;key.shadow.camera.far=16;key.shadow.bias=-.0004;key.shadow.normalBias=.012;key.shadow.radius=4;scene.add(key);scene.add(key.target);
var hemi=new THREE.HemisphereLight(0x93a3b5,0x1a1b12,.3);scene.add(hemi);
var kick=new THREE.PointLight(0xff8a22,7,7,2);kick.position.set(1.9,-1.45,1.7);scene.add(kick);
var cool=new THREE.PointLight(0x6f8cff,5,8,2);cool.position.set(2.6,2.2,2.4);scene.add(cool);
function powerLights(){var p=S.power,f=p>=1?1:(p<=0?0:(!S.powerOn?smooth(p):(p<.62?(Math.sin(p*70)>-.2?p*1.25:p*.12):smooth((p-.62)/.38)*.25+.75)));key.intensity=300*f;hemi.intensity=.3*f;kick.intensity=7*f;cool.intensity=5*f}
var motes=(function(){var n=140,p=new Float32Array(n*3);for(var i=0;i<n;i++){p[i*3]=(h2(i,1,4)-.5)*4.6;p[i*3+1]=(h2(i,2,4)-.4)*4.6;p[i*3+2]=.6+h2(i,3,4)*3.6}var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));
 var m=new THREE.Points(g,new THREE.PointsMaterial({map:glowT,color:0xffe2b8,size:.035,transparent:true,opacity:.34,blending:THREE.AdditiveBlending,depthWrite:false,sizeAttenuation:true}));scene.add(m);return m})();
var puff=(function(){var n=70,p=new Float32Array(n*3),v=[];for(var i=0;i<n;i++)v.push([0,0,0]);var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));
 var m=new THREE.Points(g,new THREE.PointsMaterial({map:glowT,color:0xc9c2ae,size:.16,transparent:true,opacity:0,depthWrite:false,sizeAttenuation:true}));m.frustumCulled=false;scene.add(m);
 return{m:m,p:p,v:v,t:9,fire:function(){this.t=0;for(var i=0;i<n;i++){var a=h2(i,1,6)*TAU;p[i*3]=Math.cos(a)*1.01;p[i*3+1]=Math.sin(a)*1.01;p[i*3+2]=.2;v[i]=[Math.cos(a)*(.2+h2(i,2,6)*.5),Math.sin(a)*(.2+h2(i,3,6)*.5)+.1,.5+h2(i,4,6)*1.1]}},
  step:function(dt){if(this.t>1.6){m.material.opacity=0;return}this.t+=dt;for(var i=0;i<n;i++){p[i*3]+=v[i][0]*dt;p[i*3+1]+=v[i][1]*dt;p[i*3+2]+=v[i][2]*dt;v[i][2]*=1-dt*1.5}g.attributes.position.needsUpdate=true;m.material.opacity=.28*Math.max(0,1-this.t/1.6)}}})();

/* ---------- camera ---------- */
function fit(){var w=cv.clientWidth||innerWidth,h=cv.clientHeight||innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;var t=Math.tan(camera.fov*Math.PI/360);baseD=Math.max(1.2/(t*camera.aspect),1.82/t)+ZF;camera.updateProjectionMatrix();S.dirty=true}
on(window,'resize',fit);if(window.ResizeObserver){var ro=new ResizeObserver(fit);ro.observe(cv);cleanups.push(function(){ro.disconnect()})}fit();
var tAbs=0,lean=[0,0];
function placeCamera(){var t=S.openT,o=S.phase==='opening'||S.phase==='home',sx=S.simple?0:Math.sin(tAbs*.31)*.085,sy=S.simple?0:Math.cos(tAbs*.23)*.04;
 var px=sx,py=-.3+sy,pz=baseD-clamp(S.ang/TAU,0,1)*.28,tx=0,ty=.2,tz=.2;
 if(o){var peek=Math.sin(Math.PI*clamp((t-.3)/2.5,0,1))*.55,dl=easeIO((t-2.0)/2.1);px+=peek*(1-dl);pz=pz+(1.7-pz)*dl;py=py+(.05-py)*dl;ty=ty+(.1-ty)*dl;tz=tz+(-2.2-tz)*dl}
 var held=S.phase==='armed'||S.phase==='scanning',la=-Math.PI/2-S.ang,lk=S.simple?1:.06;lean[0]+=((held?Math.cos(la)*.3:0)-lean[0])*lk;lean[1]+=((held?Math.sin(la)*.2:0)-lean[1])*lk;if(!o){px+=lean[0];py+=lean[1]}
 if(S.shake>0){px+=(Math.random()-.5)*S.shake;py+=(Math.random()-.5)*S.shake}
 camera.position.set(px,py,pz);camera.lookAt(tx,ty,tz)}

/* ---------- pose the machine from the state ---------- */
var colAmber=new THREE.Color(0xf2a81d),colWhite=new THREE.Color(0xfff0c8),colOk=new THREE.Color(0x3dff8e),colBad=new THREE.Color(0xff3a22),cTmp=new THREE.Color();
function pose(dt){
 var a=S.ang+S.strain;wheel.rotation.z=-a;pod.rotation.z=a;gear.rotation.z=-S.ang/3;
 for(var k=0;k<4;k++){var Tk=(k+1)*Math.PI/2;S.lug[k]=S.phase==='opening'||S.phase==='home'||S.phase==='unlocked'?1:smooth((S.ang-(Tk-.56))/.5)}
 lugs.forEach(function(L){var f=S.lug[L.pair],s=.76-.176*f;L.bar.position.x=s+.18;var len=Math.max(.02,s-.02-.535);L.rod.scale.y=len;L.rod.position.x=.535+len/2;
  var g=f>.98;L.led.material.color.setHex(g?0x35ff7a:0xff2a1a);L.glow.material.color.setHex(g?0x35ff7a:0xff2a1a)});
 arc.material.uniforms.uP.value=clamp(S.ang/TAU,0,1);var eng=S.phase==='armed';arc.material.uniforms.uBase.value=eng?.34:.04;arc.material.uniforms.uDash.value=eng?1:0;arc.material.uniforms.uT.value=tAbs*1.6;arc.material.uniforms.uColor.value.copy(S.phase==='unlocked'||S.phase==='opening'?colOk:colAmber);
 // the reader
 var armed=S.phase==='armed'||S.phase==='unlocked'||S.phase==='opening'||(S.authed&&S.phase!=='scanning'),pulse=.5+.5*Math.sin(tAbs*2.6),ei,ring=0;
 if(S.flashRed>0){cTmp.copy(colBad);ei=2.4;S.flashRed-=dt}
 else if(armed){cTmp.copy(colOk);ei=1.9;ring=1}
 else if(S.phase==='scanning'){cTmp.copy(colAmber).lerp(colWhite,.3*S.scan);ei=1.5+1.1*S.scan+.45*Math.sin(tAbs*30);ring=S.scan}
 else{cTmp.copy(colAmber);ei=.95+.6*pulse}
 M.glass.emissive.copy(cTmp);M.glass.emissiveIntensity=ei;podGlow.material.color.copy(cTmp);podGlow.material.opacity=.16+ei*.07;podLight.color.copy(cTmp);podLight.intensity=.45+ei*.4;
 scanRing.material.uniforms.uP.value=ring;scanRing.material.uniforms.uColor.value.copy(cTmp);scanRing.material.uniforms.uBase.value=.12;
 if(S.phase==='scanning'){var by=Math.sin(tAbs*9)*.118;scanBar.position.y=by;scanBar.scale.x=2*Math.sqrt(Math.max(.0004,.146*.146-by*by));scanBar.material.opacity=.9}else scanBar.material.opacity=0;
 var rp=(tAbs*.55)%1,idle=S.phase==='idle'&&!S.authed;ripple.scale.setScalar(1+rp*.75);ripple.material.opacity=idle?.75*(1-rp)*(1-rp):0;
 eye.material.color.setHex(S.phase==='unlocked'||S.phase==='opening'||S.phase==='home'?0x35ff7a:(armed?0xffb02a:0xff3a1a));
 // opening
 var t=S.openT,op=S.phase==='opening'||S.phase==='home',sw=op?easeIO((t-.45)/2.9):0,th=sw*1.93,tb=t-3.35;if(op&&tb>0)th+=-.04*Math.exp(-tb*5)*Math.sin(tb*13);
 hinge.rotation.y=-th;door.position.z=-.36+(op&&t<.5?Math.sin(t*42)*.007*(1-t/.5):0);
 inside.visible=op;inLight.intensity=30*sw;spill.intensity=60*sw;stripMat.color.setRGB(2.6*sw,1.9*sw,1.0*sw);
 var bOn=(S.phase==='unlocked'||(op&&t<3.6))?1:0;beacons.forEach(function(b,i){var w=bOn*Math.pow(.5+.5*Math.sin(tAbs*8+i*Math.PI),2);b.light.intensity=10*w;b.glow.material.opacity=.85*w;b.dome.material.color.setRGB(.09+3.2*w,.045+1.6*w,.006+.1*w)});
 powerLights();motes.material.opacity=.34*S.power;
 motes.rotation.y=Math.sin(tAbs*.05)*.08;motes.position.y=Math.sin(tAbs*.11)*.12;
 placeCamera();
 if(S.phase==='opening'&&!S.simple){$('flash').style.opacity=String(smooth((t-3.25)/.8)*.96)}
}

/* ---------- phases ---------- */
function wake(){S.sleepAt=0;if(!S.powerOn){S.powerOn=true;Snd.thunk(false);Snd.groan(.9)}}
function toIdle(msg,soon){S.phase='idle';S.scan=0;S.turn=0;S.ang=0;S.strain=0;S.pid=null;S.spd=0;S.sleepAt=tAbs+(soon?1.3:25);
 if(S.authed)setPrompt('PIN accepted','Grab the handle and crank it clockwise.','ok');else if(msg)setPrompt(msg[0],msg[1],msg[2]);else setPrompt('Press and hold the reader','Keep your finger down. When it turns green, crank the wheel.');
 setState('SEALED',false);showBars()}
function arm(){S.phase='armed';S.turn=S.ang;S.strain=0;Snd.yes();Hap.hit('confirm');setPrompt('Confirmed. Turn clockwise','Keep your finger on the reader and crank a full circle.','ok')}
function release(){if(S.phase==='scanning'){S.phase=S.ang>.002?'returning':'idle';S.flashRed=.35;Snd.no();Hap.hit('fail');setPrompt('Hold a little longer','Keep your finger on the reader until it turns green.','bad')}
 else if(S.phase==='armed'){S.phase='returning';setPrompt('Let go too soon','Hold the reader and crank a full circle without lifting.','bad')}S.pid=null;S.key=false}
function unlocked(){S.phase='unlocked';S.unlockT=0;S.ang=TAU;S.shake=.05;Snd.thunk(true);Hap.hit('unlock');setPrompt('All bolts clear','The door is opening.','ok');setState('UNSEALED',true);
 for(var k=0;k<4;k++)S.lugIn[k]=true;showBars();try{if(S.pid!==null)cv.releasePointerCapture(S.pid)}catch(e){}S.pid=null}
function startOpen(){if(S.simple){goHome();return}S.phase='opening';S.openT=0;puff.fire();Snd.hiss();Snd.groan(3.1);Hap.hit('swing');$('hud').classList.add('hide');$('prompt').classList.add('hide')}
function goHome(){Hap.stop();Snd.rumble(0);S.phase='home';S.openT=9;pose(0);renderer.render(scene,camera);$('hud').classList.add('hide');$('prompt').classList.add('hide');$('stage').classList.add('dim');var h=$('home');h.hidden=false;void h.offsetWidth;h.classList.add('in');
 $('flash').style.transition='opacity .9s';$('flash').style.opacity='0';setTimeout(function(){$('flash').style.transition=''},950);try{$('btnLock').focus({preventScroll:true})}catch(e){}}
function seal(){var h=$('home');h.classList.remove('in');$('stage').classList.remove('dim');setTimeout(function(){h.hidden=true},720);
 $('flash').style.opacity='0';S.phase='relock';S.openT=0;S.ang=TAU;S.turn=0;S.authed=false;S.relock=0;$('hud').classList.remove('hide');$('prompt').classList.remove('hide');setPrompt('Sealing the vault','Bolts are locking.','');setState('SEALING',false);Snd.clack();loop()}

/* ---------- per-frame update ---------- */
var lastTick=0;
function update(dt){tAbs+=dt;var p=S.phase;
 if(S.powerOn){if(S.power<1)S.power=Math.min(1,S.power+dt)}else if(S.power>0)S.power=Math.max(0,S.power-dt/1.1);
 if(p==='idle'&&S.powerOn&&S.sleepAt&&tAbs>S.sleepAt&&S.pid===null&&!S.key&&$('pin').hidden){S.powerOn=false;S.sleepAt=0}
 adapt(dt);
 if(S.shake>0)S.shake=Math.max(0,S.shake-dt*.14);
 if(p==='scanning'){S.scan+=dt/.8;if(S.scan>=1){S.scan=1;arm()}}
 else if(S.scan>0&&p!=='armed'){S.scan=Math.max(0,S.scan-dt*4)}
 if(p==='armed'){var tg=S.turn<0?S.turn*.3:Math.min(S.turn,TAU),d=tg-S.ang,st=clamp(d*(1-Math.exp(-dt*55)),-10*dt,10*dt);S.ang+=st;if(dt>0)S.spd+=(Math.abs(st)/dt-S.spd)*Math.min(1,dt*14);if(S.ang>=TAU-.012&&S.turn>=TAU-.012)unlocked()}
 else if(p==='returning'){S.ang-=dt*(2+3*S.ang);if(S.ang<=0){S.ang=0;Snd.clack();Hap.hit('wound');S.shake=.012;toIdle(['Press and hold the reader','Then crank a full circle without lifting.',''])}}
 else if(p==='relock'){S.relock+=dt;S.ang=TAU*(1-easeIO(S.relock/1.5));if(S.relock>=1.5){S.ang=0;toIdle(null,true)}}
 else if(p==='unlocked'){S.unlockT+=dt;if(S.unlockT>.55)startOpen()}
 else if(p==='opening'){var t0=S.openT;S.openT+=dt;if(t0<3.3&&S.openT>=3.3){Snd.thunk(true);S.shake=.03;Hap.hit('doorStop')}if(S.openT>=4.1)goHome()}
 if(p==='scanning'||p==='idle'){S.strain+=(0-S.strain)*Math.min(1,dt*14)}
 // ratchet ticks and bolt thunks
 var tk=Math.floor(S.ang/(Math.PI/15));if(tk!==lastTick&&(p==='armed'||p==='returning'||p==='relock')){lastTick=tk;Snd.tick()}
 for(var k=0;k<4;k++){var Tk=(k+1)*Math.PI/2,inn=S.ang>=Tk-.07;if(p==='armed'||p==='returning'||p==='relock'){if(inn&&!S.lugIn[k]){S.lugIn[k]=true;Snd.thunk(false);Hap.hit('boltIn');S.shake=.028;showBars();if(p==='armed')$('pSub').textContent='Bolts released: '+(k+1)*2+' of 8'}
   else if(!inn&&S.lugIn[k]&&S.ang<Tk-.5){S.lugIn[k]=false;Snd.clack();Hap.hit('boltOut');S.shake=.012;showBars()}}}
 var lv=0;p=S.phase;if(p==='armed')lv=S.spd>.3?clamp(.18+S.spd/9,.18,.6):0;else if(p==='returning'||p==='relock')lv=.34;else if(p==='opening')lv=(S.openT>.45&&S.openT<3.25)?.3:0;
 if(dt>0){Hap.rumble(lv);Snd.rumble(lv)}
 puff.step(dt);pose(dt)}

var slow=0,seen=0,adapted=false;
function adapt(dt){if(adapted||S.still||S.phase==='boot'||dt<=0)return;seen++;if(dt>.04)slow++;if(seen>=70){adapted=true;if(slow>35){renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.25));key.shadow.mapSize.set(1024,1024);if(key.shadow.map){key.shadow.map.dispose();key.shadow.map=null}fit()}}}
var running=false,last=0;
function frame(now){if(disposed){running=false;return}var dt=Math.min(.05,(now-last)/1000);last=now;update(dt);renderer.render(scene,camera);
 if(S.phase==='home'||document.hidden||S.still){running=false;return}requestAnimationFrame(frame)}
function loop(){if(disposed||running||S.still)return;running=true;last=performance.now();requestAnimationFrame(frame)}
on(document,'visibilitychange',function(){if(!document.hidden)loop()});

/* ---------- touch: hold the reader, then crank ---------- */
var ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),plane=new THREE.Plane(new THREE.Vector3(0,0,1),-ZW),hit=new THREE.Vector3();
function onWheel(e){var r=cv.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);return ray.ray.intersectPlane(plane,hit)}
function podPos(){var a=-Math.PI/2-S.ang-S.strain;return[Math.cos(a)*RIM,Math.sin(a)*RIM]}
cv.addEventListener('contextmenu',function(e){e.preventDefault();Snd.unlock();if(S.pid!==null&&Hap.backend==='web')Hap.hit('touch')});
cv.addEventListener('pointerdown',function(e){if(S.pid!==null||!(S.phase==='idle'||S.phase==='returning'))return;var h=onWheel(e);if(!h)return;var pp=podPos(),dx=h.x-pp[0],dy=h.y-pp[1];
 if(dx*dx+dy*dy>.31*.31){if(S.phase==='idle'&&!S.authed){setPrompt('Press the glowing reader','It sits in the grip at the bottom of the wheel.','')}return}
 e.preventDefault();S.pid=e.pointerId;try{cv.setPointerCapture(e.pointerId)}catch(x){}S.phi=Math.atan2(h.y,h.x);S.phi0=S.phi;wake();Hap.hit('touch');
 if(S.authed){arm()}else{S.phase='scanning';S.scan=0;Snd.scan();setPrompt('Scanning. Hold still','','')}});
cv.addEventListener('pointermove',function(e){if(e.pointerId!==S.pid)return;var h=onWheel(e);if(!h)return;if(h.x*h.x+h.y*h.y<.16*.16)return;var phi=Math.atan2(h.y,h.x);
 if(S.phase==='scanning'){S.strain=clamp(-wrapPi(phi-S.phi0)*.2,-.06,.06);var pp=podPos(),dx=h.x-pp[0],dy=h.y-pp[1];if(dx*dx+dy*dy>.5*.5)release()}
 else if(S.phase==='armed'){S.turn=clamp(S.turn-wrapPi(phi-S.phi),-.4,TAU+.3)}
 S.phi=phi});
function up(e){if(e.pointerId!==S.pid)return;try{cv.releasePointerCapture(e.pointerId)}catch(x){}release()}
cv.addEventListener('pointerup',function(e){Snd.unlock();up(e)});cv.addEventListener('pointercancel',up);
// keyboard: hold Space to scan, right arrow to turn
cv.addEventListener('keydown',function(e){if(e.code==='Space'||e.code==='Enter'){e.preventDefault();if(e.repeat||S.key)return;if(S.phase==='idle'||S.phase==='returning'){S.key=true;wake();if(S.authed)arm();else{S.phase='scanning';S.scan=0;Snd.scan();setPrompt('Scanning. Keep holding','','')}}}
 else if((e.code==='ArrowRight'||e.code==='ArrowUp')&&S.phase==='armed'){e.preventDefault();S.turn=Math.min(TAU+.1,S.turn+Math.PI/8)}
 else if((e.code==='ArrowLeft'||e.code==='ArrowDown')&&S.phase==='armed'){e.preventDefault();S.turn=Math.max(0,S.turn-Math.PI/8)}});
cv.addEventListener('keyup',function(e){if((e.code==='Space'||e.code==='Enter')&&S.key){if(S.phase==='scanning')release();S.key=false}});
cv.addEventListener('blur',function(){if(S.key&&S.pid===null&&(S.phase==='armed'||S.phase==='scanning'))release()});

/* ---------- buttons ---------- */
$('btnSound').addEventListener('click',function(){var on=this.getAttribute('aria-pressed')!=='true';this.setAttribute('aria-pressed',on?'true':'false');Snd.set(on);if(on){Snd.unlock();setTimeout(function(){Snd.tick()},60)}});
$('btnMotion').addEventListener('click',function(){S.simple=this.getAttribute('aria-pressed')!=='true';this.setAttribute('aria-pressed',S.simple?'true':'false')});
$('btnLock').addEventListener('click',seal);
var pinVal='';
(function(){var ks=['1','2','3','4','5','6','7','8','9','CANCEL','0','DEL'],box=$('pinKeys');ks.forEach(function(k){var b=document.createElement('button');b.textContent=k;b.id='pk'+k;if(k.length>1)b.className='alt';b.addEventListener('click',function(){pinKey(k)});box.appendChild(b)})})();
function dots(){var d=$('pinDots').children;for(var i=0;i<6;i++)d[i].className=i<pinVal.length?'on':''}
function pinKey(k){if(k==='CANCEL'){$('pin').hidden=true;return}if(k==='DEL'){pinVal=pinVal.slice(0,-1);dots();return}if(pinVal.length>=6)return;pinVal+=k;dots();Snd.tick();
 if(pinVal.length===6){$('pinDots').classList.add('ok');Snd.yes();setTimeout(function(){$('pin').hidden=true;$('pinDots').classList.remove('ok');pinVal='';dots();S.authed=true;if(S.phase==='idle')toIdle();cv.focus({preventScroll:true})},420)}}
$('btnPin').addEventListener('click',function(){if(S.phase!=='idle')return;pinVal='';dots();$('pin').hidden=false;try{$('pk1').focus()}catch(e){}});
on(window,'keydown',function(e){if($('pin').hidden)return;if(e.key>='0'&&e.key<='9')pinKey(e.key);else if(e.key==='Backspace')pinKey('DEL');else if(e.key==='Escape')pinKey('CANCEL')});

/* ---------- go ---------- */
$('boot').classList.add('gone');$('hud').classList.remove('hide');$('prompt').classList.remove('hide');toIdle();
$('btnExit').addEventListener('click',function(){opts.onExit()});
root.__v={S:S,THREE:THREE,scene:scene,camera:camera,renderer:renderer,draw:function(dt){update(dt||0);renderer.render(scene,camera)},home:goHome};
cleanups.push(function(){
 Hap.stop();Snd.close();
 scene.traverse(function(o){if(o.geometry)o.geometry.dispose();var ms=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];ms.forEach(function(m){for(var k in m){var v=m[k];if(v&&v.isTexture)v.dispose()}m.dispose()})});
 if(scene.environment)scene.environment.dispose();
 renderer.dispose();try{renderer.forceContextLoss()}catch(e){}
});
loop();
}
start();

return function dispose() {
  if (disposed) return;
  disposed = true;
  for (var i = cleanups.length - 1; i >= 0; i--) { try { cleanups[i]() } catch (e) {} }
  cleanups = [];
  root.innerHTML = '';
  delete root.__v;
};
}
