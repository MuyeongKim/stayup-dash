// Run with node --test tests/map-track.mjs. GPX XML parsing needs a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const app=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
const source=app.split('<!-- STAY_TRACK_BEGIN -->')[1].split('<script>')[1].split('</script>')[0];
function session(){
  const listeners={};
  const env={
    window:{},document:{addEventListener(name,fn){listeners[name]=fn;},getElementById(){return null;}},
    SESSION_EPOCH:'test',stateLifecycleSeq:1,isOnlineMap:()=>false
  };
  vm.runInNewContext(source.replace('return {html:html,paint:paint};',
    'return {html,parse,clip,path,track:()=>track,set:value=>track=value};'),env);
  const api=env.window.stayTrack;
  return {api,env,toggle(){
    listeners.click({target:{closest:()=>({dataset:{trackAction:'toggle'}})}});
  },read(file){
    return listeners.change({target:{matches:()=>true,files:[file]}});
  }};
}
test('경로 CSV 위경도 열 순서, 따옴표, 거리와 구간 경계를 보존한다',()=>{
  const {api}=session();
  const item=api.parse('\uFEFF"설명",경도,위도\r\n"A,B",0,0\r\nC,1,0\r\n\r\nD,10,0\r\nE,11,0','csv');
  assert.equal(item.parts.length,2);
  assert.equal(item.count,4);
  assert.ok(Math.abs(item.meters-222390)<1);
  api.set(item);
  assert.equal(api.path(null,{west:0,east:20,north:1,south:-1}),'M0 5000L500 5000M5000 5000L5500 5000');
});
test('경계를 통과하는 경로만 잘라 표시하고 지도 밖의 선을 가장자리에 붙이지 않는다',()=>{
  const {api}=session();
  api.set(api.parse('latitude,longitude\n0,-2\n0,2\n2,2\n2,-2','csv'));
  assert.equal(api.path(null,{west:-1,east:1,north:1,south:-1}),'M0 5000L10000 5000');
  assert.equal(api.track().partial,true);
  assert.ok(Math.abs(api.track().inside-222390)<1);
  assert.equal(api.path(null,{west:20,east:30,north:5,south:-5}),'');
  assert.equal(api.track().inside,0);
  api.set(api.parse('lat,lon\n0,0\n0,0\n\n2,2\n3,3','csv'));
  assert.equal(api.path(null,{west:-1,east:1,north:1,south:-1}),'');
});
test('파일 교체 시 선과 요약을 함께 갱신하고, 숨기거나 잘못된 파일을 열어도 경로는 유지한다',async()=>{
  const {api,env,read,toggle}=session();
  let svg;
  const fit={clientWidth:400,clientHeight:400,getBoundingClientRect:()=>({width:400,height:400}),
    querySelector:()=>svg,appendChild(node){svg=node;}};
  const status={classList:{toggle(){}}},button={};
  const panel={querySelector:s=>s==='.track-status'?status:button};
  Object.assign(env,{S:{grid:{geo:{west:-1,east:1,north:1,south:-1}}},geoOK:()=>true,effectiveMapSource:()=>'photo'});
  Object.assign(env.document,{
    getElementById:()=>({id:'consMap',querySelector:()=>fit}),
    querySelector:()=>panel,
    createElementNS:()=>({dataset:{},setAttribute(k,v){this[k]=v;},appendChild(node){this.line=node;},remove(){svg=null;}})
  });
  const file=rows=>({name:'route.csv',text:async()=>'lat,lon\n'+rows});
  await read(file('0,-2\n0,2'));
  assert.equal(svg.line.d,'M0 5000L10000 5000');
  assert.match(status.textContent,/일부만 표시 · 지도 범위 안 약 222\.39 km/);
  await read(file('1,0\n-1,0'));
  assert.equal(svg.line.d,'M5000 0L5000 10000');
  assert.match(status.textContent,/전체 경로 표시/);
  const saved=api.track();
  toggle();assert.equal(svg,null);
  await read(file('invalid'));
  assert.equal(api.track(),saved);
  assert.equal(svg,null);
  toggle();assert.equal(svg.line.d,'M5000 0L5000 10000');
  await read(file('2,2\n3,3'));
  assert.equal(svg,null);
  assert.match(status.textContent,/지도 범위 안에 경로가 없습니다/);
});
test('값 누락·범위 오류·과도한 경로점 및 외부 XML 정의를 거부한다',()=>{
  const {api}=session();
  for(const rows of ['0,0\n,1','0,0\n-91,1','0,0\n1,181','0,0\n1,1,2','1,1','1,1\n1,1']){
    assert.throws(()=>api.parse('lat,lon\n'+rows,'csv'));
  }
  assert.throws(()=>api.parse('lat,lon\n'+'0,1\n'.repeat(12001),'csv'),/12,000/);
  assert.throws(()=>api.parse('<!DOCTYPE gpx><gpx/>','gpx'),/외부/);
});
test('잘못된 파일과 지연된 이전 읽기는 새 경로를 지우거나 다른 출동에 전달하지 않는다',async()=>{
  const {api,env,read}=session();
  const file={name:'valid.csv',text:async()=> 'lat,lng\n0,0\n1,1'};
  let release;
  const slow={name:'old.csv',text:()=>new Promise(resolve=>release=resolve)};
  const pending=read(slow);
  await read(file);
  release(await file.text());await pending;
  assert.equal(api.track().name,'valid.csv');
  await read({name:'bad.csv',text:async()=>''});
  assert.equal(api.track().name,'valid.csv');
  let readBig=false;
  await read({name:'big.csv',size:2097153,text:()=>{readBig=true;}});
  assert.equal(readBig,false);
  assert.equal(api.track().name,'valid.csv');
  const stale=read(slow);env.stateLifecycleSeq++;
  release(await file.text());await stale;
  assert.equal(api.track(),null);
});
