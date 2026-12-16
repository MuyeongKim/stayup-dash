import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const source=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
const api={};
function part(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i);
  return source.slice(i,j);
}
vm.runInNewContext(part('/* FIELD_GEOMETRY_BEGIN:','/* FIELD_GEOMETRY_END */')+
  part('/* SECTOR_MATH_BEGIN */','/* SECTOR_MATH_END */')+
  part('/* MAP_AUDIT_BEGIN */','/* MAP_AUDIT_END */'),api);
const path=(...coords)=>coords.map(([x,y])=>({x,y}));
const square=path([0,0],[1,0],[1,1],[0,1]);
const notch=path([0,0],[1,0],[1,1],[.6,1],[.6,.3],[.4,.3],[.4,1],[0,1]);
function area(a,b){return api.auditIntersection(a,b).reduce((n,p)=>n+api.SectorGeometry.area(p),0);}
test('공유 경계와 점 접촉을 중복 면적에서 제외한다',()=>{
  assert.equal(area(square,path([1,0],[2,0],[2,1],[1,1])),0);
  assert.equal(area(square,path([1,1],[1,2],[2,1])),0);
});
test('오목한 도형, 비스듬한 경계와 분리된 겹침 면적을 계산한다',()=>{
  assert.ok(Math.abs(area(notch,path([0,.5],[1,.5],[1,1],[0,1]))-.4)<1e-10);
  assert.equal(area(square,path([-.5,.5],[.5,-.5],[1.5,.5],[.5,1.5])),1);
  assert.ok(Math.abs(area(notch,square)-.86)<1e-10);
  assert.ok(Math.abs(area(path([0,0],[1,1],[0,1]),path([0,1],[1,0],[1,1]))-.25)<1e-10);
});
test('경로 표본 수와 무관하게 구역에 진입한 횟수만 표시한다',()=>{
  assert.equal(api.auditPasses(square,[path([0,0],[1,0])]),0);
  assert.equal(api.auditPasses(square,[path([-.2,.5],[1.2,.5])]),1);
  assert.equal(api.auditPasses(square,[path([.2,.5],[.3,.5],[.4,.5],[.8,.5])]),1);
  assert.equal(api.auditPasses(notch,[path([-.2,.5],[1.2,.5])]),2);
  assert.equal(api.auditPasses(square,[path([-1,.5],[-.2,.5]),path([1.2,.5],[2,.5])]),0);
});
