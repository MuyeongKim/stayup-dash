import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
function slice(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a,'구간을 찾지 못함: '+from);return source.slice(a,b);}
const logic=slice('var EQUIPMENT_TYPES=','/* MAP_MARKER_TOOLS_LOGIC_END */');
const normalize=slice('function equipmentNormalize(','function equipmentScope(');

function load(extra={}){
  const api=Object.assign({
    isPlainObject:v=>!!v&&typeof v==='object'&&!Array.isArray(v),
    sanText:(v,n)=>String(v==null?'':v).slice(0,n),
    fieldEdit:null,lineDraft:null,circleDraft:null,pinMode:null,painting:null,mapEditMode:'view',
    PlanDraw:{active:()=>false},window:{},ownsEditorLock:()=>true,mapStageReady:()=>true,
    document:{querySelector:()=>null},S:{grid:{equipment:[],spatialReview:false}}
  },extra);
  vm.runInNewContext(logic+'\n'+normalize,api);
  return api;
}
const base=(id,extra={})=>Object.assign({id,kind:'team',name:id,droneId:'',positionRole:'team',x:10,y:20,updatedAt:1000},extra);

test('정규화는 즐겨찾기·근거·보고시각·과거 위치를 보존하고 기본값은 저장하지 않는다',()=>{
  const api=load();
  const [plain]=api.equipmentNormalize([base('aa1')]);
  assert.deepEqual(Object.keys(plain).sort(),['droneId','id','kind','name','positionRole','updatedAt','x','y'].sort());
  const [rich]=api.equipmentNormalize([base('bb2',{fav:true,basis:'estimate',reportedAt:900,trail:[{x:1,y:2,t:500,b:'plan'},{x:3,y:4,t:600,b:'report'}]})]);
  assert.equal(rich.fav,true);assert.equal(rich.basis,'estimate');assert.equal(rich.reportedAt,900);
  assert.deepEqual(JSON.parse(JSON.stringify(rich.trail)),[{x:1,y:2,t:500,b:'plan'},{x:3,y:4,t:600}]);
  const [bad]=api.equipmentNormalize([base('cc3',{fav:'yes',basis:'gps',reportedAt:-1,trail:[{x:200,y:1,t:1},{x:1,y:1},'x',{x:5,y:5,t:7}]})]);
  assert.equal(bad.fav,undefined);assert.equal(bad.basis,undefined);assert.equal(bad.reportedAt,undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(bad.trail)),[{x:5,y:5,t:7}]);
});

test('과거 위치는 표식마다 최근 5개, 전체 120개로 묶어 재생 스냅샷이 커지지 않는다',()=>{
  const api=load();
  const many=Array.from({length:9},(_,i)=>({x:i,y:i,t:100+i}));
  const [one]=api.equipmentNormalize([base('aa1',{trail:many})]);
  assert.equal(one.trail.length,api.EQUIPMENT_TRAIL_MAX);
  assert.equal(one.trail[0].t,104,'오래된 위치부터 버린다');
  const items=Array.from({length:30},(_,k)=>base('id'+String(k).padStart(3,'0'),{trail:Array.from({length:5},(_,i)=>({x:1,y:1,t:1000+k*10+i}))}));
  const out=api.equipmentNormalize(items);
  const total=out.reduce((s,p)=>s+(p.trail?p.trail.length:0),0);
  assert.equal(total,api.EQUIPMENT_TRAIL_TOTAL);
  assert.equal(out[0].trail,undefined,'가장 오래된 표식의 이력부터 정리');
  assert.equal(out[29].trail.length,5);
  assert.ok(JSON.stringify(out).length<20000,'최대 크기 상한');
});

test('위치가 바뀔 때만 직전 위치를 이력에 남기고 수동 보고 시각을 갱신한다',()=>{
  const api=load();
  const old=base('aa1',{reportedAt:800,updatedAt:900});
  const same=api.equipmentTracked([old],[Object.assign({},old,{name:'이름만',updatedAt:950})])[0];
  assert.equal(same.trail,undefined);assert.equal(same.reportedAt,800);
  const moved=api.equipmentTracked([old],[Object.assign({},old,{x:50,y:60,updatedAt:2000})])[0];
  assert.deepEqual(JSON.parse(JSON.stringify(moved.trail)),[{x:10,y:20,t:800}]);
  assert.equal(moved.reportedAt,2000);
  const planOld=base('bb2',{basis:'plan',updatedAt:700});
  const planMoved=api.equipmentTracked([planOld],[Object.assign({},planOld,{x:1,updatedAt:3000})])[0];
  assert.equal(planMoved.trail[0].b,'plan');assert.equal(planMoved.reportedAt,undefined,'계획 위치는 보고 시각을 만들지 않음');
  const fresh=api.equipmentTracked([],[base('cc3',{updatedAt:4000})])[0];
  assert.equal(fresh.reportedAt,4000);
  const restored=api.equipmentTracked([old],[Object.assign({},old,{x:3,y:4,reportedAt:500,updatedAt:5000,trail:[]})])[0];
  assert.equal(restored.reportedAt,500,'되돌리기는 원래 보고 시각 유지');
  assert.equal(restored.trail.length,1);
});

test('보고 경과 표시: 30분이 지나면 확인 필요, 추정·계획은 구분',()=>{
  const api=load(),now=10*3600000;
  assert.deepEqual({...api.equipmentMetaText(base('a',{reportedAt:now-5*60000}),now)},{text:'보고 5분 전',stale:false});
  assert.equal(api.equipmentMetaText(base('a',{reportedAt:now-95*60000}),now).text,'보고 1시간 35분 전 · 확인 필요');
  assert.equal(api.equipmentMetaText(base('a',{reportedAt:now-95*60000}),now).stale,true);
  assert.equal(api.equipmentMetaText(base('a',{basis:'plan'}),now).text,'계획 위치');
  assert.match(api.equipmentMetaText(base('a',{basis:'estimate',reportedAt:now}),now).text,/^추정 위치/);
  assert.equal(api.equipmentMetaText(base('a',{updatedAt:0}),now).stale,true);
});

test('구획 그리기·선·핀·거리 재기 중에는 표식이 손짓을 가로채지 않고 길게 누르기도 막는다',()=>{
  assert.equal(load().equipmentToolBusy(),false);
  assert.equal(load().equipmentLongPressBlocked(),false);
  for(const extra of [{PlanDraw:{active:()=>true}},{lineDraft:{}},{circleDraft:{}},{pinMode:'last'},{fieldEdit:{}},{window:{stayMeasure:{active:()=>true}}}]){
    if(extra.window){extra.window.stayMeasure&&(extra.stayMeasure=extra.window.stayMeasure);}
    const api=load(extra);
    assert.equal(api.equipmentToolBusy(),true,JSON.stringify(Object.keys(extra)));
    assert.equal(api.equipmentLongPressBlocked(),true);
  }
  for(const extra of [{ownsEditorLock:()=>false},{mapEditMode:'paint'},{painting:{}},{equipmentDraft:{}},{document:{querySelector:()=>({})}},{mapStageReady:()=>false},{S:{grid:{spatialReview:true}}}]){
    const api=load(extra);if(extra.equipmentDraft)api.equipmentDraft=extra.equipmentDraft;
    assert.equal(api.equipmentLongPressBlocked(),true,JSON.stringify(Object.keys(extra)));
  }
});

test('저장 경로와 화면 연결이 한 곳에서 이어진다',()=>{
  assert.match(source,/next\.grid\.equipment=equipmentNormalize\(equipmentTracked\(S\.grid\.equipment,items\)\)/);
  assert.match(source,/equipment:equipmentNormalize\(old\.equipment\)/,'구역 이력 스냅샷도 같은 정규화를 사용');
  assert.match(source,/equipmentDecorate\(host,layer,items\);/);
  assert.match(source,/#consMap\.plan-editing \.equipment-marker/);
  assert.ok(!/<script[^>]+src=/i.test(source.slice(source.indexOf('MAP_MARKER_TOOLS_UI'),source.indexOf('/* MAP_EQUIPMENT_END */'))));
});
