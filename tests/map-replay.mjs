import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
function section(start,end){
  const i=html.indexOf(start),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i,start);
  return html.slice(i,j);
}
const logic=section('/* SECTOR_MATH_BEGIN */','/* SECTOR_MATH_END */')+
  section('/* SECTOR_PLAN_BEGIN */','/* SECTOR_PLAN_END */')+
  section('function sanText(','function sanBool(')+
  section('var EQUIPMENT_TYPES=','/* 표식 묶음')+
  section('function equipmentNormalize(','function equipmentScope(')+
  section('function persistCandidate(','function touchState(')+
  section('function resetSpatialGrid(','var gridDimensionsDraft')+
  section('/* MAP_REPLAY_BEGIN */','/* MAP_REPLAY_END */')+
  section('function replayZoneIds(','function replaySteps(')+
  section('/* MAP_HISTORY_BEGIN */','/* MAP_HISTORY_END */').replace('window.stayTimeline=',
    'window.start=h=>history=h;window.seek=showFrame;window.steps=mapHistorySteps;window.progress=frameProgress;window.controls=historyControls;window.paint=paintReplay;window.stayTimeline=');
function fixture(){
  let saved;
  const api={S:{meta:{},grid:{plan:null,equipment:[],mapVer:1},events:[],drones:[{id:'uav',name:'기체1'}]},
    window:{addEventListener(){}},document:{addEventListener(){},createElementNS:()=>({style:{},setAttribute(){}})},
    gridPending:()=>false,gridRows:()=>2,gridCols:()=>2,num:(n,d)=>n??d,uid:()=>'new',
    isPlainObject:v=>!!v&&typeof v==='object'&&!Array.isArray(v),clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),
    SESSION_EPOCH:1,KEY:'state',epochCurrent:()=>true,ownsEditorLock:()=>true,setSaveStatus(){},
    localStorage:{setItem(k,v){saved=v;},getItem(){return saved;}},
    esc:s=>s.replaceAll('<','&lt;'),shortDateTime:String,fieldPixels:(host,p)=>p,CELL_ST:['미수색','수색중','완료','재수색']};
  vm.runInNewContext(logic,api);
  api.save=edit=>{
    const next=structuredClone(api.S);edit(next.grid,next);
    assert.ok(api.persistCandidate(next));api.S=next;
  };
  return api;
}
const rect=(l,r)=>[{x:l,y:0},{x:r,y:0},{x:r,y:1},{x:l,y:1}];
const sector=(id,l,r,s)=>({id,name:id,points:rect(l,r),by:[],s});
const marker={id:'air',kind:'drone',droneId:'uav',positionRole:'reported',name:'',updatedAt:1,x:20,y:50};

test('경계와 제외 면적을 복원하고 실행 취소도 독립된 시점으로 보관한다',()=>{
  const a=fixture();
  a.save(g=>g.plan={boundary:rect(0,1),frames:[],sectors:[sector('a',0,.25,2),sector('b',.25,1,0)]});
  const before=structuredClone(a.S.grid.plan);
  a.save(g=>{g.plan.sectors=[sector('a',0,.5,2),{...sector('b',.5,1,0),excluded:true}];});
  a.save((g,n)=>{g.plan=before;n.events.push({text:'실행 취소'});});
  const replay=a.normalizeMapReplay(a.S.grid.replay);
  assert.equal(replay.length,3);
  assert.match(a.window.progress(replay[0].plan),/25%/);
  assert.match(a.window.progress(replay[1].plan),/100% · 섹터 완료 1\/1/);
  assert.equal(replay[2].reason,'실행 취소');
  assert.equal(a.window.steps()[1].frame.plan.sectors[0].points[1].x,.5);
  replay[0].plan.boundary[0].x=9;
  assert.throws(()=>a.normalizeMapReplay(replay));
});

test('수동 보고·팀·단서와 격자 사건을 합치고 과거 표식은 당시 이름과 좌표만 그린다',()=>{
  const a=fixture();
  a.S.events.push({t:10,zoneStates:{A1:2}});
  a.save(g=>g.equipment.push(marker));
  a.save(g=>{g.equipment[0].x=70;g.equipment.push({...marker,id:'team',kind:'team',droneId:'',positionRole:'team'});});
  a.save(g=>g.equipment.push({...marker,id:'clue',kind:'clue',positionRole:'team',droneId:'',name:'<단서>'}));
  a.save(g=>g.equipment.shift());
  a.S.drones[0].name='현재 이름';
  const steps=a.window.steps();
  assert.equal(steps[0].changes.A1,2);
  assert.equal(steps[2].frame.equipment[0].x,70);
  assert.equal(steps[4].frame.equipment.length,2);
  assert.match(a.window.controls(),/data-history-jump/);
  let svg;
  const fit={querySelectorAll:()=>[],appendChild:el=>svg=el.innerHTML};
  a.window.paint({frame:steps[1].frame,host:{querySelector:()=>fit}});
  assert.match(svg,/cx="0.2".*기체 보고 위치 · 기체1/);
  assert.doesNotMatch(svg,/현재 이름|단서|지상팀/);
  a.window.paint({frame:steps[3].frame,host:{querySelector:()=>fit}});
  assert.match(svg,/지상팀.*&lt;단서/);
});

test('저장 실패·재시도, 비지도 작업, 새 지도 초기화, 크기와 복원 검증',()=>{
  const a=fixture(),next=structuredClone(a.S),storage=a.localStorage;
  next.grid.equipment.push(marker);
  a.localStorage={setItem(){throw Error('quota');}};
  assert.equal(a.persistCandidate(next),false);assert.equal(a.S.grid.replay,undefined);
  assert.equal(next.grid.replay,undefined);
  a.localStorage=storage;assert.ok(a.persistCandidate(next));a.S=next;
  a.save((g,n)=>n.events.push({text:'일반 기록'}));
  assert.equal(a.S.grid.replay.length,1);
  for(let i=0;i<155;i++)a.save(g=>g.pinLast={x:i%100,y:20});
  assert.equal(a.S.grid.replay.length,150);
  const replay=a.normalizeMapReplay(a.S.grid.replay);
  replay[0].equipment[0].x=-1;assert.throws(()=>a.normalizeMapReplay(replay));
  replay[0].reason='x'.repeat(400001);assert.throws(()=>a.normalizeMapReplay(replay));
  a.save((g,n)=>{a.resetSpatialGrid(n,true);g.mapVer++;});
  assert.equal(a.S.grid.replay.length,0);
});

test('기존 섹터 이력에서 새 경계로 넘어간 뒤 되감으면 이후 표식과 상태가 사라진다',()=>{
  const a=fixture(),old=sector('old',0,1,0);
  a.S.grid.plan={boundary:rect(0,1),sectors:[old],frames:[{time:1,reason:'시작',changes:[old]}]};
  assert.equal(a.window.steps().length,1);
  a.save(g=>{g.equipment.push(marker);g.plan.sectors=[sector('new',0,1,2)];g.plan.frames=[];});
  let svg;
  const fit={querySelectorAll:()=>[],appendChild:el=>svg=el.innerHTML};
  const host={isConnected:true,dataset:{},toggleAttribute(){},querySelector:()=>fit,querySelectorAll:()=>[]};
  const output={setAttribute(){}},box={isConnected:true,dataset:{},querySelector:()=>output};
  Object.assign(a,{mapIdentity:()=>1,p2:String,clearInterval(){}});
  a.document.querySelector=()=>null;
  a.window.start({host,box,scope:1,index:0,cells:{},steps:a.window.steps()});
  a.window.seek(2);
  assert.match(svg,/new · 완료.*기체1/);
  assert.match(output.textContent,/100%/);
  a.window.seek(1);
  assert.match(svg,/old · 미수색/);
  assert.doesNotMatch(svg,/new|기체1/);
  assert.equal(a.window.stayTimeline.past().old.s,0);
  a.window.seek(0);
  assert.equal(svg,'');
  assert.equal(Object.keys(a.window.stayTimeline.past()).length,0);
});
