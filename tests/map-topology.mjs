import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
const section=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const math=section('var SectorGeometry=', '/* SECTOR_MATH_END */')+section('function planTiles(', 'function normalizePlan(');
const context={};
runInNewContext(math,context);
const {SectorGeometry:g,planTiles}=context;
const ring=(...points)=>points.map(([x,y])=>({x,y}));
const rect=(x,y,r,b)=>ring([x,y],[r,y],[r,b],[x,b]);
const square=rect(0,0,1,1);
const path=ring([0,.4],[.2,.55],[.35,.25],[.67,.74],[1,.44]);
const tiles=(parts,base=square)=>planTiles(base,parts.map(points=>({points})));

test('Bent cuts keep intermediate coordinates and can be merged in either winding',()=>{
  for(const line of [path,path.slice().reverse()]){
    const parts=g.splitPath(square,line);
    assert.equal(parts.length,2);
    assert.ok(tiles(parts));
    for(const part of parts)for(const p of line)assert.ok(part.includes(p));
    for(const b of [parts[1],parts[1].slice().reverse()]){
      const joined=g.merge(parts[0],b);
      assert.ok(g.valid(joined)&&tiles([joined]));
    }
  }
  assert.ok(tiles(g.splitPath(square,ring([0,0],[.4,.6],[1,1]))));
  assert.ok(tiles(g.splitPath(square,ring([0,.2],[.4,.4],[0,.6]))));
});

test('Reject invalid cuts without mutating input',()=>{
  const notch=ring([0,0],[1,0],[1,1],[.6,1],[.6,.5],[.4,.5],[.4,1],[0,1]);
  const before=JSON.stringify(notch);
  for(const line of [[],ring([0,.2],[.2,.2]),ring([0,.8],[.3,.8],[.7,.8],[1,.8]),
    ring([0,.2],[.8,.4],[.2,.4],[1,.2]),ring([0,.2],[.4,.5],[1,.3]),ring([0,.2],[0,.8])]){
    assert.equal(g.splitPath(notch,line),null);
  }
  assert.equal(JSON.stringify(notch),before);
});

test('Merge accepts a partial shared side, rejects corners, overlap and holes',()=>{
  const left=rect(0,0,.5,1),top=rect(.5,0,1,.5),bottom=rect(.5,.5,1,1);
  const joined=g.merge(left,top);
  assert.ok(g.valid(joined)&&tiles([joined,bottom]));
  assert.ok(tiles([g.merge(joined,bottom)]));
  assert.equal(g.merge(rect(0,0,.5,.5),bottom),null);
  assert.equal(g.merge(left,rect(.4,0,1,1)),null);
  assert.equal(g.merge(left,left),null);
  const c=ring([0,0],[.8,0],[.8,.2],[.2,.2],[.2,.8],[.8,.8],[.8,1],[0,1]);
  assert.equal(g.merge(c,rect(.8,0,1,1)),null);
});

// Run actual draft transitions with just the map projection and storage stubbed.
function editor(){
  const noop=()=>{},inactive={active:()=>false};
  const sectors=g.grid(square,1,2).map((points,i)=>({points,id:String(i),name:'S'+i,by:['crew:'+i],s:2,hazard:i===0}));
  const c={document:{addEventListener:noop,querySelector:()=>null},window:{addEventListener:noop},
    S:{grid:{plan:{sectors}}},PlanOps:{selected:()=>'0'},equipmentScope:()=>'',ownsEditorLock:()=>true,
    mapEditsAllowed:()=>true,stayTimeline:inactive,stayMeasure:inactive,planMeters:()=>({w:1,h:1}),planBoundary:()=>square,
    fieldEdit:null,equipmentDraft:null,lineDraft:null,circleDraft:null,pinMode:null,painting:false,mapGesture:null,
    mapExpandedTarget:null,setMapEditMode:noop,mapStageMount:noop,fieldHint:noop,focusFieldMap:noop,fieldPaintAll:noop,
    $:()=>null,fieldPixels:(_,p)=>p,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),mapMsg:noop,
    planCommitSectors:items=>{c.saved=items;return !c.fail;}};
  const draw=section('var PlanDraw=', '/* PLAN_OPS_BEGIN */').replace('return {active:active,mount:mount',
    'return {begin,preview,apply,get draft(){return draft},removeVertex,move(h,p){drag={before:snapshot()};moveEdge(h,p);drag=null},active:active,mount:mount');
  runInNewContext(math+draw,c);
  return c;
}

test('Auto preview needs explicit apply, supports cancel and retains draft on save failure',()=>{
  const c=editor(),d=c.PlanDraw;
  c.S.grid.plan.sectors=[];
  d.auto(g.divide(square,4));d.preview();
  assert.ok(d.draft.valid&&!c.saved);
  d.cancel();assert.ok(!d.active()&&!c.saved);
  d.auto([square]);c.fail=true;d.apply();assert.ok(d.active());
  c.fail=false;d.apply();assert.ok(!d.active());assert.equal(c.saved.length,1);
});

test('Edit only the target, preserve hazard and exclusion across subdivision',()=>{
  const c=editor(),d=c.PlanDraw,original=c.S.grid.plan.sectors;
  d.begin('exclude');d.apply();
  assert.ok(c.saved[0].excluded&&c.saved[0].hazard);
  assert.equal(c.saved[0].s,0);assert.equal(c.saved[0].by.length,0);
  assert.equal(original[0].s,2);
  c.S.grid.plan.sectors=c.saved;
  d.begin('merge');d.draft.partner='1';d.preview();assert.ok(!d.draft.valid);d.cancel();
  d.begin('resplit');d.draft.count=128;d.preview();assert.ok(!d.draft.valid);
  d.draft.count=3;d.apply();assert.equal(c.saved.length,4);
  assert.ok(c.saved.slice(0,3).every(a=>a.excluded&&a.hazard&&!a.by.length));
  assert.equal(JSON.stringify(c.saved[3]),JSON.stringify(original[1]));
  d.begin('exclude');d.apply();assert.equal(c.saved[0].excluded,false);
  c.S.grid.plan.sectors=original;
  d.begin('path');d.draft.points=ring([.02,.3],[.22,.6],[.48,.4]);d.apply();
  assert.equal(c.saved.length,3);assert.ok(planTiles(square,c.saved));
  d.begin('merge');d.draft.partner='1';d.apply();
  assert.equal(c.saved.length,1);assert.ok(c.saved[0].hazard&&planTiles(square,c.saved));
});

test('Insert, drag and remove shared boundary vertices on both sides',()=>{
  const c=editor(),d=c.PlanDraw;
  d.begin('edges');
  const p={x:.5,y:.5},q={x:.65,y:.5};
  d.move({outer:-1,p},p);
  assert.ok(d.draft.sectors.every(s=>s.points.length===5));
  d.move({outer:-1,p},q);d.preview();assert.ok(d.draft.valid);
  d.removeVertex({p:q});d.preview();assert.ok(d.draft.valid);
  assert.ok(d.draft.sectors.every(s=>s.points.length===4));
});
