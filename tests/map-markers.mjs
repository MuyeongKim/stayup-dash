import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
const logic=source.slice(source.indexOf('function equipmentClusters('),source.indexOf('function equipmentSuggestedName('));

test('겹친 표식은 연속된 아이콘까지 한 그룹으로 표시하고 원본 위치를 보존한다',()=>{
  const api={};vm.runInNewContext(logic,api);
  const points=[0,56,28,200,200,300].map(x=>Object.freeze({x,y:10}));
  const groups=api.equipmentClusters(Object.freeze(points),30);
  assert.deepEqual(Array.from(groups,g=>Array.from(g,p=>p.x)),[[0,28,56],[200,200]]);
  assert.deepEqual(points.map(p=>p.x),[0,56,28,200,200,300]);
});

test('화면상 아이콘이 떨어지면 개별 선택으로 돌아간다',()=>{
  const api={};vm.runInNewContext(logic,api);
  const points=[{x:0,y:0},{x:18,y:24}];
  assert.equal(api.equipmentClusters(points,36).length,1);
  assert.equal(api.equipmentClusters(points,30).length,0);
});

test('표식 선택은 해당 ID의 정보만 열고 사라진 표식을 다시 열지 않는다',()=>{
  const selected=[],items=['aa1','bb2'].map(id=>({id,kind:'clue'}));
  let stale=false;
  const button={dataset:{stackId:'bb2'}};
  const api={S:{grid:{equipment:items}},equipmentDialog:(_,id)=>selected.push(id),
    equipmentScope:()=>1,equipmentName:p=>p.id,equipmentIcon:()=>'',equipmentRole:()=>'',esc:v=>v,
    EQUIPMENT_TYPES:{clue:'단서'},fieldDialog:()=>({querySelectorAll:()=>[button]}),fieldStatus:()=>{stale=true;}};
  vm.runInNewContext(logic,api);
  const marker={dataset:{equipmentId:'aa1'}};
  api.equipmentSelectMarker(marker);
  marker.equipmentStack=['aa1','bb2'];
  api.equipmentSelectMarker(marker);
  button.onclick();
  items.pop();
  button.onclick();
  assert.deepEqual(selected,['aa1','bb2']);
  assert.equal(stale,true);
});
