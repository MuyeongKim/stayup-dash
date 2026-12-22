import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {chrome} from './browser-setup.mjs';
// Run: node tests/online-sdk-contract.mjs --modules /absolute/node_modules
// Omitting --modules uses the project's installed playwright package.
const moduleIndex=process.argv.indexOf('--modules');
const moduleRoot=moduleIndex>=0?process.argv[moduleIndex+1]:process.env.STAYUP_TEST_MODULES;
if(moduleIndex>=0&&!moduleRoot)throw new Error('--modules requires an absolute node_modules directory');
const {chromium}=await import(moduleRoot?pathToFileURL(path.join(moduleRoot,'playwright/index.mjs')).href:'playwright');
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=fs.readFileSync(path.join(repoRoot,'stayup-dash.html'),'utf8');
const start=html.indexOf('var onlineSDK = (function () {');
const end=html.indexOf('\n/* 온라인 배경',start);
const source=html.slice(start,end);
const browser=await chromium.launch({headless:true,...chrome});
let passed=0;
async function context(config={}){
  const page=await browser.newPage();
  await page.route('**/*',route=>route.abort());
  const [W,H]=config.mapSize||[640,360];
  await page.setContent(`<div id="host" style="position:relative;width:${W}px;height:${H}px"><div id="map" style="width:${W}px;height:${H}px"></div></div>`);
  await page.evaluate(config=>{
    const append=document.head.appendChild.bind(document.head);
    window.requests=[];window.maps=[];window.fixture=config;
    document.head.appendChild=function(node){if(node.tagName==='SCRIPT'&&node.src){requests.push(node);return node;}return append(node);};
    const nativeTimeout=window.setTimeout.bind(window);
    if(config.fastTimeout)window.setTimeout=(fn,ms,...args)=>nativeTimeout(fn,ms>=10000?60:ms,...args);
    window.fakeApi=function(provider){
      if(provider==='kakao')return fakeKakao();
      class LatLng{constructor(lat,lng){this.a=lat;this.b=lng;}lat(){return this.a;}lng(){return this.b;}}
      class Point{constructor(x,y){this.x=x;this.y=y;}}
      class Bounds{constructor(sw,ne){this.sw=sw;this.ne=ne;}}
      class Map{
        constructor(el,opts){this.el=el;this.opts=opts;this.center=opts.center;this.zoom=opts.zoom;this.handlers={};this.overlays=[];this.destroyed=false;maps.push(this);
          // 실제 네이버 v3: 만든 직후 isReady=false, 잠시 뒤 'init'. 그 전에 fitBounds를 부르면 위치만 옮기고 idle은 보내지 않는다.
          if(fixture.naverInit){this.isReady=false;nativeTimeout(()=>{this.isReady=true;for(const fn of this.handlers.init||[])fn();},20);}}
        addListener(event,fn){(this.handlers[event]||(this.handlers[event]=[])).push(fn);return {remove:()=>{this.handlers[event]=this.handlers[event].filter(x=>x!==fn);}};}
        emit(event){for(const fn of this.handlers[event]||[])fn();if(!fixture.noProjection)for(const o of this.overlays)o.draw();}
        getCenter(){return this.center;}
        setCenter(c){this.center=c;this.emit('center_changed');}
        getZoom(){return this.zoom;}
        setZoom(z){this.zoom=Math.max(1,Math.min(21,Math.round(z)));this.emit('zoom_changed');}
        fitBounds(bounds){this.fitCalls=(this.fitCalls||0)+1;if(fixture.noFitIdle)return;if(fixture.naverInit&&!this.isReady){this.zoom=fixture.fitZoom||11;this.center=new LatLng(36,127);for(const fn of this.handlers.bounds_changed||[])fn();return;}const apply=()=>{this.zoom=fixture.fitZoom||11;this.center=new LatLng(36,127);this.emit('bounds_changed');this.emit('idle');};if(fixture.deferFit)nativeTimeout(apply,fixture.deferFit);else apply();}
        getProjection(){const m=this;return {
          fromCoordToOffset(p){return this.fromLatLngToContainerPixel(p);},
          fromOffsetToCoord(p){return this.fromContainerPixelToLatLng(p);},
          fromLatLngToContainerPixel(p){return new Point(320+(p.lng()-m.center.lng())*2**m.zoom,180+(m.center.lat()-p.lat())*2**m.zoom);},
          fromContainerPixelToLatLng(p){return new LatLng(m.center.lat()-(p.y-180)/2**m.zoom,m.center.lng()+(p.x-320)/2**m.zoom);}
        };}
        setSize(s){this.size=s;}
        destroy(){this.destroyed=true;}
        unbindAll(){this.destroyed=true;}
      }
      class OverlayView{
        setMap(map){this.map=map;if(!map){this.onRemove();return;}map.overlays.push(this);this.onAdd();if(!fixture.noProjection)nativeTimeout(()=>{if(this.map)this.draw();},0);}
        getProjection(){return this.map.getProjection();}
      }
      return {Map,LatLng,Point,Size:Point,LatLngBounds:Bounds,OverlayView,
        event:{addListener:(obj,e,fn)=>obj.addListener(e,fn),clearInstanceListeners:obj=>{obj.handlers={};}},
        Event:Object.assign({addListener:(obj,e,fn)=>obj.addListener(e,fn),removeListener:listener=>listener.remove()},fixture.naverInit?{once:(obj,e,fn)=>{const l=obj.addListener(e,()=>{l.remove();fn();});return l;}}:{}),
        MapTypeId:{HYBRID:'hybrid',NORMAL:'normal'},RenderingType:{RASTER:'RASTER'}};
    };
    /* 카카오 가짜 SDK: 확대 단계가 거꾸로(1이 가장 가까움)이고, 이벤트 해제가 (대상, 이름, 함수) 방식이다. */
    window.fakeKakao=function(){
      class LatLng{constructor(lat,lng){this.a=lat;this.b=lng;}getLat(){return this.a;}getLng(){return this.b;}}
      class Point{constructor(x,y){this.x=x;this.y=y;}}
      class Bounds{constructor(sw,ne){this.sw=sw;this.ne=ne;}}
      class Map{
        constructor(el,opts){this.el=el;this.opts=opts;this.center=opts.center;this.level=opts.level;this.handlers={};this.relayouts=0;maps.push(this);}
        on(event,fn){(this.handlers[event]||(this.handlers[event]=[])).push(fn);}
        off(event,fn){this.handlers[event]=(this.handlers[event]||[]).filter(x=>x!==fn);}
        emit(event){for(const fn of [...(this.handlers[event]||[])])fn();}
        listenerCount(){return Object.values(this.handlers).reduce((n,list)=>n+list.length,0);}
        getCenter(){return this.center;}
        setCenter(c){this.center=c;this.emit('center_changed');if(!fixture.noKakaoIdle)nativeTimeout(()=>this.emit('idle'),0);}
        getLevel(){return this.level;}
        setLevel(level,options){this.level=Math.max(1,Math.min(14,level));this.levelOptions=options;this.emit('zoom_changed');}
        setZoomable(value){this.zoomable=value;}
        relayout(){this.relayouts++;}
        // kakaoRound: 실제 카카오처럼 화면 좌표를 정수 점으로 반올림해 돌려준다.
        getProjection(){const m=this,scale=()=>2**(20-m.level),w=()=>m.el.clientWidth/2,h=()=>m.el.clientHeight/2,r=v=>fixture.kakaoRound?Math.round(v):v;return {
          containerPointFromCoords(p){return new Point(r(w()+(p.getLng()-m.center.getLng())*scale()),r(h()+(m.center.getLat()-p.getLat())*scale()));},
          coordsFromContainerPoint(p){return new LatLng(m.center.getLat()-(p.y-h())/scale(),m.center.getLng()+(p.x-w())/scale());}
        };}
      }
      // 주소·장소 검색(services): fixture.search.address / .places 로 답을 정한다. hang이면 답하지 않는다.
      const Status={OK:'OK',ZERO_RESULT:'ZERO_RESULT',ERROR:'ERROR'};
      const answer=(kind,query,cb,opts)=>{(window.searchCalls=window.searchCalls||[]).push({kind,query,opts});const f=(fixture.search||{})[kind]||{status:'ZERO_RESULT',items:[]};if(f.hang)return;if(f.throws)throw new Error('boom');nativeTimeout(()=>cb(f.items||[],Status[f.status]||f.status),0);};
      class Geocoder{addressSearch(q,cb,o){answer('address',q,cb,o);}}
      class Places{keywordSearch(q,cb,o){answer('places',q,cb,o);}}
      return {Map,LatLng,Point,LatLngBounds:Bounds,MapTypeId:{ROADMAP:1,SKYVIEW:2,HYBRID:3},
        ...(fixture.noServices?{}:{services:{Geocoder,Places,Status}}),
        event:{addListener:(obj,e,fn)=>{obj.on(e,fn);},removeListener:(obj,e,fn)=>{obj.off(e,fn);}}};
    };
    window.finishLoad=function(provider){
      const script=requests[requests.length-1];
      if(provider==='kakao'){
        // autoload=false인 실제 SDK처럼 처음에는 load만 있고, load가 끝나야 Map 등이 생긴다.
        window.kakao={maps:{load(cb){Object.assign(window.kakao.maps,fakeKakao());nativeTimeout(cb,0);}}};
        script.onload();return;
      }
      const api=fakeApi(provider),ready=window[new URL(script.src).searchParams.get('callback')];
      // 실제 네이버 SDK(v3.10)는 준비 신호를 먼저 부르고, 같은 실행 안에서 그 뒤에 naver.maps를 붙인다.
      if(provider==='naver'){ready();if(!fixture.naverNever)window.naver={maps:api};return;}
      window.google={maps:api};ready();
    };
    window.geo={north:36.01,south:35.99,east:127.02,west:126.98};
  },config);
  await page.addScriptTag({content:source});
  return page;
}
async function run(label,fn){await fn();passed++;console.log('PASS '+label);}
try {
await run('no network before explicit load; NAVER new parameter and key encoding',async()=>{
 const p=await context();const result=await p.evaluate(async()=>{const before=requests.length;const promise=onlineSDK.load('naver','abc&callback=evil');const same=promise===onlineSDK.load('naver','abc&callback=evil');const u=new URL(requests[0].src);finishLoad('naver');await promise;return {before,same,key:u.searchParams.get('ncpKeyId'),old:u.searchParams.has('ncpClientId'),callbacks:u.searchParams.getAll('callback').length};});assert.deepEqual(result,{before:0,same:true,key:'abc&callback=evil',old:false,callbacks:1});await p.close();
});
await run('Google load flags + ready key change rejected',async()=>{
 const p=await context();const result=await p.evaluate(async()=>{const promise=onlineSDK.load('google','test-google');const u=new URL(requests[0].src);finishLoad('google');await promise;let msg='';try{await onlineSDK.load('google','other-key');}catch(e){msg=e.message;}return {loading:u.searchParams.get('loading'),version:u.searchParams.get('v'),lang:u.searchParams.get('language'),count:requests.length,msg};});assert.equal(result.loading,'async');assert.equal(result.version,'quarterly');assert.equal(result.lang,'ko');assert.equal(result.count,1);assert.match(result.msg,/새로고침/);await p.close();
});
for(const provider of ['naver','google']){
 await run(provider+' invalid callback rejected',async()=>{const p=await context();const msg=await p.evaluate(async provider=>{const promise=onlineSDK.load(provider,'test-key').catch(e=>e.message);window[new URL(requests[0].src).searchParams.get('callback')]();return await promise;},provider);assert.match(msg,/SDK 준비/);await p.close();});
 await run(provider+' network and timeout errors reject with actionable Korean text',async()=>{
  for(const mode of ['network','timeout']){const p=await context({fastTimeout:true});const msg=await p.evaluate(async({provider,mode})=>{const promise=onlineSDK.load(provider,'test-key').catch(e=>e.message);if(mode==='network')requests[0].onerror();return await promise;},{provider,mode});assert.match(msg,/인터넷 연결/);await p.close();}
 });
 await run(provider+' auth failure pending load; active map callback and destruction',async()=>{
  const p=await context();const result=await p.evaluate(async provider=>{const promise=onlineSDK.load(provider,'test-key');finishLoad(provider);await promise;window.errors=[];const adapter=await onlineSDK.create(provider,document.getElementById('map'),{geo},()=>{},m=>errors.push(m));window[provider==='naver'?'navermap_authFailure':'gm_authFailure']();return {errors,destroyed:maps[0].destroyed,point:adapter.project({lat:36,lon:127})};},provider);assert.equal(result.errors.length,1);assert.match(result.errors[0],/인증/);assert.equal(result.destroyed,true);assert.equal(result.point,null);await p.close();
  const q=await context();const msg=await q.evaluate(async provider=>{const promise=onlineSDK.load(provider,'test-key').catch(e=>e.message);window[provider==='naver'?'navermap_authFailure':'gm_authFailure']();return await promise;},provider);assert.match(msg,/인증/);await q.close();
 });
 await run(provider+' projection methods, pan direction, gestures and attribution flags',async()=>{
  const p=await context();const result=await p.evaluate(async provider=>{const l=onlineSDK.load(provider,'test-key');finishLoad(provider);await l;let redraw=0;const a=await onlineSDK.create(provider,document.getElementById('map'),{geo,center:{lat:36,lon:127},zoom:16},()=>redraw++,()=>{});const origin=a.project({lat:36,lon:127});a.panBy(40,20);const after=a.project({lat:36,lon:127});const roundtrip=a.unproject(after);a.setZoom(17);for(let i=0;i<50&&!redraw;i++)await new Promise(r=>setTimeout(r,40));return {origin,after,roundtrip,zoom:a.getZoom(),redraw,opts:maps[0].opts};},provider);assert.deepEqual(result.origin,{x:320,y:180});assert.deepEqual(result.after,{x:280,y:160});assert.deepEqual(result.roundtrip,{lat:36,lon:127});assert.equal(result.zoom,17);assert.ok(result.redraw>0);assert.equal(result.opts.draggable,false);assert.equal(result.opts.keyboardShortcuts,false);assert.equal(result.opts.disableDoubleClickZoom,true);if(provider==='naver'){assert.equal(result.opts.logoControl,true);assert.equal(result.opts.mapDataControl,true);assert.equal(result.opts.pinchZoom,false);}else{assert.equal(result.opts.gestureHandling,'none');assert.equal(result.opts.renderingType,'RASTER');assert.equal(result.opts.tilt,0);}await p.close();
 });
 await run(provider+' projection timeout destroys incomplete map',async()=>{const p=await context({fastTimeout:true,noProjection:true});const result=await p.evaluate(async provider=>{const l=onlineSDK.load(provider,'test-key');finishLoad(provider);await l;const errors=[];let message='';try{await onlineSDK.create(provider,document.getElementById('map'),{geo},()=>{},m=>errors.push(m));}catch(e){message=e.message;}return {message,errors,destroyed:maps[0].destroyed};},provider);assert.match(result.message,/좌표 준비/);assert.equal(result.errors.length,1);assert.equal(result.destroyed,true);await p.close();});
}
await run('Kakao search: services library, address first then places, dedupe, cap 8',async()=>{
 const places=Array.from({length:9},(_,i)=>({place_name:'장소'+i,road_address_name:i===2?'':'도로 '+i,address_name:'지번 '+i,x:String(127.1+i*0.01),y:String(35.8+i*0.01)}));
 places[0].x='127.2409142';places[0].y='35.8998549'; // 주소 결과와 같은 곳(소수 5자리)은 한 번만
 const search={address:{status:'OK',items:[{address_name:'전북특별자치도 완주군 소양면 대흥리',x:'127.240914',y:'35.899855',address:{address_name:'전북특별자치도 완주군 소양면 대흥리'},road_address:null},{address_name:'완주군 소양면 소양로 161',x:'127.2258',y:'35.8541',address:{address_name:'완주군 소양면 신교리 1'},road_address:{address_name:'완주군 소양면 소양로 161'}}]},places:{status:'OK',items:places}};
 const p=await context({search});const r=await p.evaluate(async()=>{const promise=onlineSDK.search('test-key','  소양면  ');const u=new URL(requests[0].src);finishLoad('kakao');const list=await promise;return {libs:u.searchParams.get('libraries'),autoload:u.searchParams.get('autoload'),list,calls:searchCalls};});
 assert.equal(r.libs,'services');assert.equal(r.autoload,'false');
 assert.deepEqual(r.calls.map(c=>[c.kind,c.query,c.opts.size]),[['address','소양면',5],['places','소양면',8]]);
 assert.equal(r.list.length,8);assert.equal(r.list[0].name,'전북특별자치도 완주군 소양면 대흥리');assert.equal(r.list[0].kind,'주소');assert.equal(r.list[0].detail,'');
 assert.equal(r.list[1].detail,'지번 완주군 소양면 신교리 1');assert.equal(r.list[2].kind,'장소');assert.equal(r.list[2].name,'장소1');
 assert.ok(!r.list.some(x=>x.name==='장소0'),'같은 좌표의 장소는 빠져야 함');assert.equal(r.list.find(x=>x.name==='장소2').detail,'지번 2');
 assert.ok(r.list.every(x=>typeof x.lat==='number'&&typeof x.lon==='number'));assert.equal(r.list[0].lat,35.899855);
 await p.close();
});
await run('Kakao search: empty, zero results, one side failing, both failing, timeout, missing services',async()=>{
 const p=await context({fastTimeout:true});const r=await p.evaluate(async()=>{
  const empty=await onlineSDK.search('test-key','   ').catch(e=>e.message);const before=requests.length;
  const first=onlineSDK.search('test-key','없는곳');finishLoad('kakao');const none=await first;
  fixture.search={address:{status:'ERROR'},places:{status:'OK',items:[{place_name:'소양면행정복지센터',road_address_name:'소양로 161',x:'127.2258',y:'35.8541'}]}};const half=await onlineSDK.search('test-key','소양면사무소');
  fixture.search={address:{status:'ERROR'},places:{throws:true}};const both=await onlineSDK.search('test-key','소양').catch(e=>e.message);
  fixture.search={address:{hang:true},places:{hang:true}};const hung=await onlineSDK.search('test-key','소양').catch(e=>e.message);
  fixture.search={address:{status:'OK',items:[{address_name:'',x:'1',y:'2'},{address_name:'바다',x:'abc',y:'2'}]},places:{status:'ZERO_RESULT'}};const junk=await onlineSDK.search('test-key','소양');
  return {empty,before,none,half,both,hung,junk};});
 assert.match(r.empty,/찾을 주소/);assert.equal(r.before,0);assert.deepEqual(r.none,[]);
 assert.equal(r.half.length,1);assert.equal(r.half[0].name,'소양면행정복지센터');assert.equal(r.half[0].detail,'소양로 161');
 assert.match(r.both,/인터넷 연결과 카카오맵 사용 설정/);assert.match(r.hung,/인터넷 연결과 카카오맵 사용 설정/);assert.deepEqual(r.junk,[]);
 await p.close();
 const q=await context({noServices:true});const msg=await q.evaluate(async()=>{const promise=onlineSDK.search('test-key','소양').catch(e=>e.message);finishLoad('kakao');return await promise;});
 assert.match(msg,/카카오 주소 검색을 불러오지 못했습니다/);await q.close();
});
await run('Kakao load: appkey + autoload=false, no callback, waits for kakao.maps.load',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{let done=false;const raw=onlineSDK.load('kakao','abc&appkey=evil');const same=raw===onlineSDK.load('kakao','abc&appkey=evil');const promise=raw.then(()=>{done=true;});const u=new URL(requests[0].src);finishLoad('kakao');await new Promise(r=>setTimeout(r,0));const early=done;await promise;let msg='';try{await onlineSDK.load('kakao','other-key');}catch(e){msg=e.message;}return {same,host:u.host,path:u.pathname,key:u.searchParams.get('appkey'),autoload:u.searchParams.get('autoload'),callback:u.searchParams.has('callback'),keys:u.searchParams.getAll('appkey').length,early,count:requests.length,msg};});
 assert.equal(r.same,true);assert.equal(r.host,'dapi.kakao.com');assert.equal(r.path,'/v2/maps/sdk.js');assert.equal(r.key,'abc&appkey=evil');assert.equal(r.keys,1);assert.equal(r.autoload,'false');assert.equal(r.callback,false);assert.equal(r.count,1);assert.match(r.msg,/새로고침/);await p.close();
});
await run('Kakao request failure names key, domain and 카카오맵 사용 설정; timeout and missing SDK are actionable',async()=>{
 const p=await context();const msg=await p.evaluate(async()=>{const promise=onlineSDK.load('kakao','test-key').catch(e=>e.message);requests[0].onerror();return await promise;});assert.match(msg,/JavaScript 키/);assert.match(msg,/도메인/);assert.match(msg,/사용 설정/);assert.match(msg,/인터넷 연결/);await p.close();
 const q=await context({fastTimeout:true});const late=await q.evaluate(async()=>onlineSDK.load('kakao','test-key').catch(e=>e.message));assert.match(late,/인터넷 연결/);await q.close();
 const m=await context();const bad=await m.evaluate(async()=>{const promise=onlineSDK.load('kakao','test-key').catch(e=>e.message);requests[0].onload();return await promise;});assert.match(bad,/SDK 준비/);await m.close();
});
await run('Kakao projection, inverted zoom levels, pan direction, gestures off and map type',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;let redraw=0;const a=await onlineSDK.create('kakao',document.getElementById('map'),{geo,center:{lat:36,lon:127},zoom:16},()=>redraw++,()=>{});const level=maps[0].level;const origin=a.project({lat:36,lon:127});a.panBy(40,20);const after=a.project({lat:36,lon:127});const roundtrip=a.unproject(after);a.setZoom(17);const z17=[a.getZoom(),maps[0].level,maps[0].levelOptions&&maps[0].levelOptions.animate];a.setZoom(25);const top=[a.getZoom(),maps[0].level];a.setZoom(1);const far=maps[0].level;for(let i=0;i<50&&!redraw;i++)await new Promise(r=>setTimeout(r,40));
  const sat=await onlineSDK.create('kakao',document.getElementById('host'),{geo,center:{lat:36,lon:127},zoom:12,type:'satellite'},()=>{},()=>{});
  return {level,origin,after,roundtrip,z17,top,far,redraw,maxZoom:a.maxZoom,opts:maps[0].opts,zoomable:maps[0].zoomable,satType:maps[1].opts.mapTypeId,satLevel:maps[1].level};});
 assert.equal(r.level,4);assert.deepEqual(r.origin,{x:320,y:180});assert.deepEqual(r.after,{x:280,y:160});assert.deepEqual(r.roundtrip,{lat:36,lon:127});
 assert.deepEqual(r.z17,[17,3,false]);assert.deepEqual(r.top,[19,1]);assert.equal(r.far,14);assert.equal(r.maxZoom,19);assert.ok(r.redraw>0);
 assert.equal(r.opts.draggable,false);assert.equal(r.opts.scrollwheel,false);assert.equal(r.opts.disableDoubleClickZoom,true);assert.equal(r.opts.keyboardShortcuts,false);assert.equal(r.opts.mapTypeId,1);assert.equal(r.zoomable,false);
 assert.equal(r.satType,3);assert.equal(r.satLevel,8);await p.close();
});
await run('Kakao fit picks the closest level inside the 24/24/48 padding and settles before create resolves',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const a=await onlineSDK.create('kakao',document.getElementById('map'),{geo},()=>{},()=>{});const nw=a.project({lat:geo.north,lon:geo.west}),se=a.project({lat:geo.south,lon:geo.east});const first=[a.getZoom(),maps[0].level];const before=JSON.stringify([maps[0].level,maps[0].center.getLat(),maps[0].center.getLng()]);await a.fitBounds(geo);const after=JSON.stringify([maps[0].level,maps[0].center.getLat(),maps[0].center.getLng()]);return {first,nw,se,same:before===after};});
 // 0.04°×0.02° 범위는 592×288 칸 안에 확대 13(카카오 7단계)에서 들어가고 14에서는 넘친다.
 assert.deepEqual(r.first,[13,7]);assert.ok(Math.abs((r.nw.x+r.se.x)/2-320)<0.01);assert.ok(Math.abs((r.nw.y+r.se.y)/2-168)<0.01);
 assert.ok(r.se.x-r.nw.x<=592&&r.se.y-r.nw.y<=288);assert.equal(r.same,true);await p.close();
});
await run('Kakao fit waits for a hidden map area and finishes when it gets a size',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const el=document.getElementById('map');el.style.display='none';let resolved=false;const promise=onlineSDK.create('kakao',el,{geo},()=>{},()=>{}).then(a=>{resolved=true;return a;});await new Promise(r=>setTimeout(r,60));const early=resolved;el.style.display='block';const a=await promise;return {early,zoom:a.getZoom(),relayouts:maps[0].relayouts};});
 assert.equal(r.early,false);assert.equal(r.zoom,13);assert.ok(r.relayouts>0);await p.close();
});
await run('Kakao destroy removes every listener, empties the area and stops projecting',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const el=document.getElementById('map');const a=await onlineSDK.create('kakao',el,{geo,center:{lat:36,lon:127},zoom:15},()=>{},()=>{});el.appendChild(document.createElement('i'));const live=maps[0].listenerCount();a.destroy();return {live,left:maps[0].listenerCount(),children:el.childElementCount,point:a.project({lat:36,lon:127})};});
 assert.ok(r.live>0);assert.equal(r.left,0);assert.equal(r.children,0);assert.equal(r.point,null);await p.close();
});
await run('external SDK global is not silently adopted',async()=>{const p=await context();const result=await p.evaluate(async()=>{window.google={maps:fakeApi('google')};let msg='';try{await onlineSDK.load('google','test-key');}catch(e){msg=e.message;}return {msg,count:requests.length};});assert.match(result.msg,/이미 존재/);assert.equal(result.count,0);await p.close();});
await run('external Kakao SDK global is not silently adopted',async()=>{const p=await context();const result=await p.evaluate(async()=>{window.kakao={maps:fakeKakao()};let msg='';try{await onlineSDK.load('kakao','test-key');}catch(e){msg=e.message;}return {msg,count:requests.length};});assert.match(result.msg,/이미 존재/);assert.equal(result.count,0);await p.close();});
await run('Naver initial fit waits for the SDK init signal instead of timing out',async()=>{
 const p=await context({naverInit:true,fastTimeout:true,fitZoom:11});const r=await p.evaluate(async()=>{const l=onlineSDK.load('naver','test-key');finishLoad('naver');await l;const errors=[];const a=await Promise.race([onlineSDK.create('naver',document.getElementById('map'),{geo},()=>{},e=>errors.push(e.message)),new Promise(r=>setTimeout(()=>r(null),1500))]);return {ok:!!a,zoom:a&&a.getZoom(),errors,fits:maps[0].fitCalls,readyAtFit:maps[0].isReady};});assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.zoom,11);assert.deepEqual(r.errors,[]);assert.equal(r.fits,1);assert.equal(r.readyAtFit,true);await p.close();
});
await run('initial asynchronous fit settles before create resolves',async()=>{
 const p=await context({deferFit:100,fitZoom:11});const r=await p.evaluate(async()=>{const l=onlineSDK.load('google','test-key');finishLoad('google');await l;let resolved=false;const promise=onlineSDK.create('google',document.getElementById('map'),{geo},()=>{},()=>{}).then(a=>{resolved=true;return a;});await new Promise(r=>setTimeout(r,35));const early=resolved;const a=await promise;return {early,zoom:a.getZoom()};});assert.equal(r.early,false);assert.equal(r.zoom,11);await p.close();
});
await run('reset Promise waits for fit and repeated no-op fit completes',async()=>{
 const p=await context({deferFit:100,fitZoom:11});const r=await p.evaluate(async()=>{const l=onlineSDK.load('google','test-key');finishLoad('google');await l;const a=await onlineSDK.create('google',document.getElementById('map'),{geo,center:{lat:36,lon:127},zoom:18},()=>{},()=>{});let settled=false;const fitting=a.fitBounds(geo).then(()=>{settled=true;});await new Promise(r=>setTimeout(r,35));const early=settled;await fitting;const zoom=a.getZoom(),calls=maps[0].fitCalls;await a.fitBounds(geo);return {early,zoom,calls,repeatedCalls:maps[0].fitCalls};});assert.equal(r.early,false);assert.equal(r.zoom,11);assert.equal(r.repeatedCalls,r.calls);await p.close();
});
await run('first no-op fit proves projected extent and returns without native idle',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{const l=onlineSDK.load('google','test-key');finishLoad('google');await l;const a=await onlineSDK.create('google',document.getElementById('map'),{geo,center:{lat:36,lon:127},zoom:11},()=>{},()=>{});const z=2**11,mid=36+12/z;const exact={north:mid+72/z,south:mid-72/z,east:127+296/z,west:127-296/z};await a.fitBounds(exact);return {calls:maps[0].fitCalls||0,zoom:a.getZoom()};});assert.equal(r.calls,0);assert.equal(r.zoom,11);await p.close();
});
await run('pending fit rejects on destroy and manual zoom without stale completion',async()=>{
 for(const action of ['destroy','zoom']){const p=await context({deferFit:100,fitZoom:11});const r=await p.evaluate(async action=>{const l=onlineSDK.load('google','test-key');finishLoad('google');await l;const a=await onlineSDK.create('google',document.getElementById('map'),{geo,center:{lat:36,lon:127},zoom:18},()=>{},()=>{});const pending=a.fitBounds(geo).then(()=>'',e=>e.message);if(action==='destroy')a.destroy();else a.setZoom(17);return await pending;},action);assert.match(r,/취소/);await p.close();}
});
await run('fit timeout rejects and reports actionable error',async()=>{
 const p=await context({fastTimeout:true,noFitIdle:true});const r=await p.evaluate(async()=>{const l=onlineSDK.load('google','test-key');finishLoad('google');await l;const errors=[];const a=await onlineSDK.create('google',document.getElementById('map'),{geo,center:{lat:36,lon:127},zoom:18},()=>{},m=>errors.push(m));let message='';try{await a.fitBounds(geo);}catch(e){message=e.message;}return {message,errors};});assert.match(r.message,/범위 맞춤 시간/);assert.equal(r.errors.length,1);await p.close();
});
await run('Naver callback that runs before naver.maps exists still connects',async()=>{
 const p=await context();const r=await p.evaluate(async()=>{const promise=onlineSDK.load('naver','test-key');finishLoad('naver');const api=await promise;return {same:api===window.naver.maps,map:typeof api.Map};});
 assert.equal(r.same,true);assert.equal(r.map,'function');await p.close();
});
await run('Naver SDK that never attaches naver.maps fails with refresh message',async()=>{
 const p=await context({naverNever:true});const r=await p.evaluate(async()=>{const t=Date.now();const promise=onlineSDK.load('naver','test-key');finishLoad('naver');let msg='';try{await promise;}catch(e){msg=e.message;}return {msg,ms:Date.now()-t};});
 assert.match(r.msg,/SDK 준비를 확인할 수 없습니다/);assert.ok(r.ms>=2500&&r.ms<8000,'waited '+r.ms);await p.close();
});
for(const [label,size,area] of [['odd-sized area',[641,363],null],['very large area',[640,360],{north:45,south:25,east:140,west:115}],['tiny area',[641,361],{north:36.00001,south:35.99999,east:127.00001,west:126.99999}]]){
 await run('Kakao fit with integer-rounded pixels and no idle finishes: '+label,async()=>{
  const p=await context({fastTimeout:true,kakaoRound:true,noKakaoIdle:true,mapSize:size});const r=await p.evaluate(async area=>{const g=area||geo;const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const errors=[];const a=await onlineSDK.create('kakao',document.getElementById('map'),{geo:g},()=>{},m=>errors.push(m));const nw=a.project({lat:g.north,lon:g.west}),se=a.project({lat:g.south,lon:g.east});await a.fitBounds(g);await new Promise(r=>setTimeout(r,150));return {errors,level:maps[0].level,nw,se,alive:!!a.project({lat:g.north,lon:g.west})};},area);
  assert.deepEqual(r.errors,[]);assert.equal(r.alive,true);
  if(!area){assert.ok(r.nw.x>=24&&r.se.x<=size[0]-24&&r.nw.y>=24&&r.se.y<=size[1]-48,JSON.stringify(r));}
  await p.close();
 });
}
await run('Kakao resize keeps the centre when relayout already kept it',async()=>{
 const p=await context({kakaoRound:true});const r=await p.evaluate(async()=>{const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const el=document.getElementById('map');const a=await onlineSDK.create('kakao',el,{geo,center:{lat:36.0001234,lon:127.0004321},zoom:16},()=>{},()=>{});const c0=maps[0].center;let sets=0;const orig=maps[0].setCenter.bind(maps[0]);maps[0].setCenter=c=>{sets++;orig(c);};for(let i=0;i<5;i++)a.resize();return {sets,same:maps[0].center===c0};});
 assert.equal(r.sets,0);assert.equal(r.same,true);await p.close();
});
for(const provider of ['kakao','google']){
 await run(provider+' map hidden longer than every time limit connects once it is shown',async()=>{
  const p=await context({fastTimeout:true});const r=await p.evaluate(async provider=>{const l=onlineSDK.load(provider,'test-key');finishLoad(provider);await l;const el=document.getElementById('map');el.style.display='none';const errors=[];let resolved=false,failed='';const promise=onlineSDK.create(provider,el,{geo},()=>{},m=>errors.push(m)).then(a=>{resolved=true;return a;},e=>{failed=e.message;});await new Promise(r=>setTimeout(r,700));const hiddenState={resolved,failed,errors:errors.slice()};el.style.display='block';const a=await promise;await new Promise(r=>setTimeout(r,150));return {hiddenState,errors,zoom:a&&a.getZoom(),point:a&&a.project({lat:36,lon:127})};},provider);
  assert.deepEqual(r.hiddenState,{resolved:false,failed:'',errors:[]});assert.deepEqual(r.errors,[]);assert.ok(Number.isFinite(r.zoom));assert.ok(r.point&&Number.isFinite(r.point.x));await p.close();
 });
}
await run('map area that collapses to zero height inside a visible box reports an error instead of waiting forever',async()=>{
 const p=await context({fastTimeout:true});const r=await p.evaluate(async()=>{const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const el=document.getElementById('map');el.style.height='0px';const errors=[];let msg='';try{await onlineSDK.create('kakao',el,{geo},()=>{},m=>errors.push(m));}catch(e){msg=e.message;}return {msg,errors};});
 assert.match(r.msg,/시간이 초과/);assert.equal(r.errors.length,1);await p.close();
});
/* 다른 창에 가려진 창(현황 화면 창 등): 브라우저가 document.hidden=true로 두고 화면 그리기(rAF)를 멈춘다. */
const pauseDrawing=`window.__rafQueue=[];window.__hidden=true;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__hidden});
 window.__realRaf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>{if(window.__hidden||window.__rafStopped){window.__rafQueue.push(fn);return window.__rafQueue.length;}return window.__realRaf(fn);};
 window.__show=()=>{window.__hidden=false;window.__rafStopped=false;const q=window.__rafQueue.splice(0);q.forEach(fn=>window.__realRaf(fn));};`;
for(const provider of ['kakao','naver']){
 await run(provider+' map in a covered window waits without error and connects when the window shows',async()=>{
  const p=await context({fastTimeout:true});await p.addScriptTag({content:pauseDrawing});
  const r=await p.evaluate(async provider=>{const l=onlineSDK.load(provider,'test-key');finishLoad(provider);await l;const errors=[];let failed='',resolved=false;const promise=onlineSDK.create(provider,document.getElementById('map'),{geo},()=>{},m=>errors.push(m)).then(a=>{resolved=true;return a;},e=>{failed=e.message;});await new Promise(r=>setTimeout(r,700));const covered={resolved,failed,errors:errors.slice()};__show();const a=await promise;return {covered,errors,ok:!!(a&&a.project({lat:36,lon:127}))};},provider);
  assert.deepEqual(r.covered,{resolved:false,failed:'',errors:[]});assert.deepEqual(r.errors,[]);assert.equal(r.ok,true);await p.close();
 });
}
await run('map that is ready but whose redraw never ran is accepted at the time limit instead of failing',async()=>{
 const p=await context({fastTimeout:true});await p.addScriptTag({content:pauseDrawing});
 const r=await p.evaluate(async()=>{window.__hidden=false;window.__rafStopped=true;const l=onlineSDK.load('kakao','test-key');finishLoad('kakao');await l;const errors=[];let failed='';const a=await onlineSDK.create('kakao',document.getElementById('map'),{geo},()=>{},m=>errors.push(m)).catch(e=>{failed=e.message;return null;});return {failed,errors,ok:!!(a&&a.project({lat:36,lon:127}))};});
 assert.equal(r.failed,'');assert.deepEqual(r.errors,[]);assert.equal(r.ok,true);await p.close();
});
console.log(JSON.stringify({passed,scope:'Browser contract tests with fake provider SDKs; no real API keys or remote requests.'},null,2));
} finally {
  await browser.close();
}
