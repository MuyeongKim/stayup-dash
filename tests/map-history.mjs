// Run with node --test tests/map-history.mjs
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
function section(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a!==-1&&b>a,start);
  return source.slice(a,b);
}
const logic=section('function replayZoneIds(','function replaySteps(')+
  section('function gridStats(){','/* 기체 잔여 비행시간')+
  section('/* MAP_HISTORY_BEGIN */','/* MAP_HISTORY_END */')
    .replace('window.stayTimeline=', 'window.steps=mapHistorySteps;window.controls=historyControls;window.stayTimeline=');
function fixture(){
  const api={window:{addEventListener(){}},document:{addEventListener(){}},
    gridPending:()=>false,gridRows:()=>2,gridCols:()=>3,num:(v,d)=>v??d,
    cellId:(r,c)=>String.fromCharCode(65+r)+(c+1),
    S:{events:[],grid:{generation:'current',cells:{A1:{s:2},B3:{s:3},A2:{s:1}},history:[{at:100}],regions:[{s:2}]}}};
  vm.runInNewContext(logic,api);
  return api;
}
test('격자 완료율과 자유 구역 수는 서로 분리한다',()=>{
  const api=fixture(),view=api.window.stayProgress.html();
  assert.match(view,/17% · 1 \/ 6칸/);
  assert.match(view,/수색중 1 · 재수색 1 · 미수색 3/);
  assert.match(view,/자유 구역 1곳 중 1곳 완료/);
  api.gridPending=()=>true;
  assert.doesNotMatch(api.window.stayProgress.html(),/격자 완료/);
});
test('현재 격자의 유효한 기록만 발생 시각 순으로 모으고 원본은 유지한다',()=>{
  const api=fixture();
  api.S.events=[
    {t:250,recordedAt:251,zoneStates:{A1:3,L12:2}},
    {t:255,recordedAt:256,gridGeneration:'other',zoneStates:{A2:2}},
    {t:75,recordedAt:150,gridGeneration:'current',zoneStates:{A1:2}},
    {t:125,voided:true,zoneStates:{B2:2}},
    {t:45,recordedAt:95,zoneStates:{A3:2}},
    {t:180,type:'zone',zone:'B2',text:'B1~B2 구역 수색완료'}
  ];
  const before=JSON.stringify(api.S);
  const steps=JSON.parse(JSON.stringify(api.window.steps()));
  assert.deepEqual(steps.map(s=>s.time),[75,180,250]);
  assert.deepEqual(steps.map(s=>s.changes),[{A1:2},{B1:2,B2:2},{A1:3}]);
  assert.equal(JSON.stringify(api.S),before);
});
test('기록이 없는 칸은 현재 상태로 추정하지 않는다',()=>{
  const api=fixture();
  assert.deepEqual(Array.from(api.window.steps()),[]);
  assert.match(api.window.controls(),/기록이 없습니다/);
});
