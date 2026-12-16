import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';

const html=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
const block=html.split('/* SECTOR_MATH_BEGIN */')[1]?.split('/* SECTOR_MATH_END */')[0];
const context={};
assert.ok(block,'Missing inline sector geometry');
runInNewContext(block,context);
const g=context.SectorGeometry;
const ring=(...pairs)=>pairs.map(([x,y])=>({x,y}));
const square=ring([0,0],[1,0],[1,1],[0,1]);
const u=ring([0,0],[1,0],[1,1],[.75,1],[.75,.25],[.25,.25],[.25,1],[0,1]);
const circle=Array.from({length:64},(_,i)=>({x:.5+.48*Math.cos(i*Math.PI/32),y:.5+.3*Math.sin(i*Math.PI/32)}));

function check(base,parts,n,equal=false){
  assert.ok(parts);
  assert.equal(parts.length,n);
  const area=g.area(base);
  assert.ok(Math.abs(parts.reduce((s,p)=>s+g.area(p),0)-area)<1e-9);
  for(const part of parts){
    assert.ok(g.valid(part));
    if(equal)assert.ok(Math.abs(g.area(part)-area/n)<1e-9);
    assert.ok(g.contains(part,g.center(part),false));
    assert.ok(g.contains(base,g.center(part)));
    for(const p of part)assert.ok(g.contains(base,p));
  }
  for(let row=0;row<20;row++)for(let col=0;col<20;col++){
    const p={x:(col+.317)/20,y:(row+.541)/20};
    assert.equal(parts.filter(part=>g.contains(part,p)).length,Number(g.contains(base,p)));
  }
}

test('Reject degenerate, nonfinite, out-of-map, crossing and backtracking boundaries',()=>{
  for(const shape of [null,{},[],[...square,square[0]],[...square,{x:NaN,y:.5}],[...square,{x:-1,y:.5}],
    ring([0,0],[1,1],[1,0],[0,1]),ring([0,0],[1,0],[.25,0],[1,1],[0,1])])assert.equal(g.valid(shape),false);
  assert.ok(g.valid(ring([0,0],[.25,0],[1,0],[1,1],[0,1])));
  assert.equal(g.area(u),.625);
  assert.ok(g.contains(u,g.center(u),false));
  assert.ok(g.contains(u,{x:.25,y:.3}));
  assert.equal(g.contains(u,{x:.5,y:.3}),false);
});

test('A manual line cuts two simple rings or returns null',()=>{
  check(square,g.split(square,{x:.2,y:.2},{x:.4,y:.4}),2,true);
  check(u,g.split(u,{x:.125,y:0},{x:.125,y:1}),2);
  for(const [a,b] of [[u[0],u[1]],[u[0],u[0]],[{x:0,y:.6},{x:1,y:.6}],[null,u[0]]])assert.equal(g.split(u,a,b),null);
});

test('Equal area subdivision preserves orientation-independent coverage and count',()=>{
  for(const base of [square,u,circle,u.slice().reverse()]){
    const snapshot=JSON.stringify(base);
    for(const n of [1,2,3,7,16,31,128])check(base,g.divide(base,n,1.5),n,true);
    assert.equal(JSON.stringify(base),snapshot);
  }
  for(const n of [0,1.5,NaN,129])assert.equal(g.divide(square,n),null);
});

test('Grid clips to the outline including notches and disconnected rows',()=>{
  check(square,g.grid(square,4,5),20,true);
  check(u,g.grid(u,2,1),3);
  check(u,g.grid(u,4,4),10,true);
  check(u,g.grid(u,3,3),7);
  check(circle,g.grid(circle,4,4),16);
  assert.equal(g.grid(square,1,129),null);
  assert.equal(g.grid(square,0,1),null);
});

test('Winding boundaries can use local chords when full lines cross multiple arms',()=>{
  const arm=offset=>Array.from({length:45},(_,i)=>{
    const a=i*Math.PI/8,r=.08+i*.008+offset;
    return {x:.5+r*Math.cos(a),y:.5+r*Math.sin(a)};
  });
  const spiral=arm(0).concat(arm(.04).reverse());
  check(spiral,g.divide(spiral,5),5,true);
});

const planBlock=html.split('/* SECTOR_PLAN_BEGIN */')[1].split('/* SECTOR_PLAN_END */')[0];
Object.assign(context,{clamp:(x,min,max)=>Math.min(Math.max(x,min),max),sanText:(s,n)=>String(s).slice(0,n)});
runInNewContext(planBlock,context);
const sector=(points,i)=>({id:'s'+i,name:'S'+i,s:0,by:[],points});
test('A diagonal boundary can be subdivided at a T junction and saved',()=>{
  const diamond=ring([.05,.5],[.5,.05],[.95,.5],[.5,.95]);
  for(const count of [3,5,7,9,12,15]){
    const sectors=g.divide(diamond,count).map(sector);
    assert.equal(context.normalizePlan({boundary:diamond,sectors}).sectors.length,count);
  }
});
test('Validate imported boundaries, unique assignees and history references',()=>{
  const plan={boundary:square,sectors:g.divide(square,2).map(sector)};
  const [a,b]=plan.sectors;
  a.by=['crew:x1'];
  plan.frames=[{time:1,reason:'배정',changes:[a]}];
  const saved=context.normalizePlan(plan);
  a.by.push('drone:x2');
  assert.deepEqual(saved.sectors[0].by,['crew:x1']);
  b.by=['crew:x1'];
  assert.throws(()=>context.normalizePlan(plan));
  b.by=[];
  plan.frames[0].changes=[{...a,id:'unknown'}];
  assert.throws(()=>context.normalizePlan(plan));
  plan.frames=[];
  b.points=a.points;
  assert.throws(()=>context.normalizePlan(plan),'equal total area must not hide overlaps or gaps');
  plan.boundary=[null];
  assert.throws(()=>context.normalizePlan(plan));
});
