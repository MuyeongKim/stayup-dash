// Run with node --test tests/map-command.mjs
// Sector command data: start/report times, notes, frame history and excluded-sector guards.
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
const logic=section('/* SECTOR_MATH_BEGIN */','/* SECTOR_MATH_END */')+
  section('/* SECTOR_PLAN_BEGIN */','/* SECTOR_PLAN_END */')+
  section('function planCommitSectors(','/* Unsaved map drafts')+
  section('var PlanOps=(function(){','/* PLAN_OPS_END */');
const square=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
const left=[{x:0,y:0},{x:.5,y:0},{x:.5,y:1},{x:0,y:1}],right=[{x:.5,y:0},{x:1,y:0},{x:1,y:1},{x:.5,y:1}];
function fixture(){
  let n=0;
  const api={
    window:{addEventListener(){}},document:{addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]},
    setInterval(){},CELL_ST:['미수색','수색중','완료','재수색'],
    clamp:(v,a,b)=>v<a?a:v>b?b:v,sanText:(v,max)=>(v==null?'':String(v)).slice(0,max||500),
    uid:()=>'id'+(++n),mapMsg(text){api.messages.push(text);},messages:[],saved:[],
    PlanDraw:{active:()=>false},planCanSave:()=>true,gridPending:()=>true,
    migrate:s=>JSON.parse(JSON.stringify(s)),archiveFieldGrid(){},
    savePlan(next,reason){api.saved.push(reason);api.S=next;return true;},
    equipmentScope:()=>'scope',mapEditsAllowed:()=>true,
    fieldEdit:null,lineDraft:null,circleDraft:null,equipmentDraft:null,pinMode:false,painting:false,mapGesture:null,
    S:{crew:[],drones:[],grid:{equipment:[],plan:{boundary:square,circle:null,frames:[],sectors:[
      {id:'a',name:'S1',points:left,s:0,by:[],hazard:false},
      {id:'b',name:'S2',points:right,s:0,by:[],hazard:false,excluded:true}]}}}
  };
  vm.runInNewContext(logic+';this.PlanOps=PlanOps;',api);
  api.S.grid.plan=api.normalizePlan(api.S.grid.plan);
  return api;
}
test('기존 섹터는 시작·보고 시각 0과 빈 특이사항으로 읽는다',()=>{
  const api=fixture(),a=api.S.grid.plan.sectors[0];
  assert.equal(a.startedAt,0);assert.equal(a.reportedAt,0);assert.deepEqual(JSON.parse(JSON.stringify(a.notes)),[]);
});
test('특이사항은 최근 30개만 보관하고 잘못된 값은 버린다',()=>{
  const api=fixture(),raw=JSON.parse(JSON.stringify(api.S.grid.plan));
  raw.sectors[0].notes=Array.from({length:40},(_,i)=>({at:1000+i,text:'메모 '+i})).concat([{at:'x',text:'bad'},{at:5,text:'  '}]);
  raw.sectors[0].startedAt=-3;raw.sectors[0].reportedAt=1234.7;
  const a=api.normalizePlan(raw).sectors[0];
  assert.equal(a.notes.length,30);assert.equal(a.notes[0].text,'메모 10');assert.equal(a.notes.at(-1).text,'메모 39');
  assert.equal(a.startedAt,0);assert.equal(a.reportedAt,1234);
});
test('상태 변경은 시작·보고 시각을 남기고 프레임에 기록한다',()=>{
  const api=fixture(),s=api.S.grid.plan.sectors[0];
  api.PlanOps.select('a');
  const before=Date.now();
  assert.ok(api.PlanOps.addNote(s,'  하천   건너편 미확인 '));
  const after=api.S.grid.plan.sectors[0];
  assert.equal(after.notes.length,1);assert.equal(after.notes[0].text,'하천 건너편 미확인');
  assert.ok(after.reportedAt>=before);
  assert.equal(api.saved.at(-1),'S1 특이사항: 하천 건너편 미확인');
  const frame=api.S.grid.plan.frames.at(-1);
  assert.equal(frame.reason,'S1 특이사항: 하천 건너편 미확인');
  assert.equal(frame.changes[0].notes[0].text,'하천 건너편 미확인');
  assert.equal(frame.changes.length,1,'바뀐 섹터만 기록');
});
test('경계를 다시 커밋해도 활동 기록을 유지한다',()=>{
  const api=fixture(),s=api.S.grid.plan.sectors[0];
  api.PlanOps.addNote(s,'첫 보고');
  const items=JSON.parse(JSON.stringify(api.S.grid.plan.sectors));
  items[0].s=1;items[0].startedAt=111;
  assert.ok(api.planCommitSectors(items,'S1 · 수색중'));
  const a=api.S.grid.plan.sectors[0];
  assert.equal(a.startedAt,111);assert.equal(a.notes[0].text,'첫 보고');
  const frame=api.S.grid.plan.frames.at(-1);
  assert.equal(frame.changes[0].startedAt,111);
});
test('특이사항은 프레임에 최신 1개만 남겨 재생 데이터를 줄인다',()=>{
  const api=fixture();
  for(let i=0;i<3;i++)api.PlanOps.addNote(api.S.grid.plan.sectors[0],'보고 '+i);
  assert.equal(api.S.grid.plan.sectors[0].notes.length,3);
  assert.equal(api.S.grid.plan.frames.at(-1).changes[0].notes.length,1);
  assert.equal(api.S.grid.plan.frames.at(-1).changes[0].notes[0].text,'보고 2');
});
test('수색 제외 구역은 배정·상태를 바꾸지 않고 특이사항은 남긴다',()=>{
  const api=fixture();
  api.S.crew=[{id:'c1',name:'김',role:'수색',outAt:0}];
  api.PlanOps.select('b');
  const frames=api.S.grid.plan.frames.length;
  const ex=api.S.grid.plan.sectors[1];
  assert.ok(ex.excluded);
  assert.ok(api.PlanOps.addNote(ex,'출입 통제'));
  assert.equal(api.S.grid.plan.frames.length,frames+1);
  assert.equal(api.S.grid.plan.sectors[1].s,0);
  assert.equal(api.S.grid.plan.sectors[1].by.length,0);
});
test('빈 특이사항은 저장하지 않는다',()=>{
  const api=fixture();
  assert.equal(api.PlanOps.addNote(api.S.grid.plan.sectors[0],'   '),false);
  assert.equal(api.saved.length,0);
});
test('수색중으로 바꾸면 시작 시각을 한 번만 기록하고 보고 시각은 매번 갱신한다',()=>{
  const api=fixture();
  assert.ok(api.PlanOps.update(api.S.grid.plan.sectors[0],{s:1},'S1 · 수색중'));
  const started=api.S.grid.plan.sectors[0].startedAt;
  assert.ok(started>0);
  assert.ok(api.PlanOps.update(api.S.grid.plan.sectors[0],{s:2},'S1 · 완료'));
  assert.equal(api.S.grid.plan.sectors[0].startedAt,started);
  assert.ok(api.S.grid.plan.sectors[0].reportedAt>=started);
});
test('제외 구역의 상태·배정 변경은 거부한다',()=>{
  const api=fixture(),ex=api.S.grid.plan.sectors[1];
  assert.equal(api.PlanOps.update(ex,{s:1},'S2 · 수색중'),false);
  assert.equal(api.PlanOps.update(ex,{by:['crew:c1']},'S2 배정'),false);
  assert.equal(api.saved.length,0);
  assert.match(api.messages.at(-1),/수색 제외 구역/);
});
