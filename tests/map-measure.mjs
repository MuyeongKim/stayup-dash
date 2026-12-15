// Run with node --test tests/map-measure.mjs
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
const math=source.split('// MAP_MEASURE_MATH_BEGIN')[1].split('// MAP_MEASURE_MATH_END')[0];
const {measureGeo,measureUnits,pointIssue}=vm.runInNewContext(math+'\n({measureGeo,measureUnits,pointIssue})');
const equator=[{lat:0,lon:0},{lat:0,lon:1}];
const rectangle=[...equator,{lat:1,lon:1},{lat:1,lon:0}];

test('거리 측정 시 마지막 점과 첫 점을 연결하지 않는다',()=>{
  const line=measureGeo(rectangle.slice(0,3),false);
  assert.ok(Math.abs(line.meters-222390.16)<.1);
  assert.equal(line.squareMeters,0);
  assert.equal(measureUnits(line.meters,false),'222.39 km');
});

test('구면 사각형 면적과 둘레는 점 순서를 뒤집어도 같다',()=>{
  const a=measureGeo(rectangle,true),b=measureGeo([...rectangle].reverse(),true);
  assert.ok(Math.abs(a.squareMeters-12363718145)<10);
  assert.ok(Math.abs(a.meters-444763)<1);
  assert.ok(Math.abs(a.squareMeters-b.squareMeters)<.001);
  assert.ok(Math.abs(a.meters-b.meters)<.001);
  assert.equal(measureUnits(123.25,true),'123.3 m²');
  assert.equal(measureUnits(1250000,true),'1.250 km²');
});

test('같은 경도 간격이라도 고위도에서는 동서 거리가 감소한다',()=>{
  const far=measureGeo(equator.map(pt=>({...pt,lat:60})),false);
  assert.ok(Math.abs(far.meters-55597)<1);
});

const [a,b,c,d]=[{x:0,y:0},{x:1,y:1},{x:0,y:1},{x:1,y:0}];
test('면적은 첫 점을 자동으로 닫고 중복·교차·되짚는 선을 받지 않는다',()=>{
  const path=[a,b,c];
  assert.match(pointIssue(path,a,true),/자동/);
  assert.match(pointIssue(path,b,true),/이미/);
  assert.match(pointIssue(path,c,true),/직전/);
  assert.match(pointIssue(path,d,true),/교차/);
  assert.match(pointIssue(path,{x:.7,y:1},true),/겹칩니다/);
  assert.match(pointIssue(path,{x:.5,y:.5},true),/교차/);
  assert.deepEqual(path,[a,b,c]);
});

test('거리 측정은 돌아오기와 교차를 허용하고 연속 중복점만 거른다',()=>{
  assert.equal(pointIssue([a,b,c],a,false),'');
  assert.equal(pointIssue([a,b,c],d,false),'');
  assert.match(pointIssue([a,b,c],{...c,x:.000001},false),/직전/);
  assert.match(pointIssue(Array(32).fill(a),b,false),/32/);
});

test('오목한 경계를 그리는 도중 임시 닫힘선의 교차는 후속 입력을 막지 않는다',()=>{
  const path=[a,{x:.4,y:0},{x:.4,y:.7},{x:.6,y:.7},{x:.6,y:0},d,b,c];
  path.forEach((p,i)=>assert.equal(pointIssue(path.slice(0,i),p,true),''));
});

test('거절된 입력 뒤에도 직전 유효 면적과 둘레가 결과에 남는다',()=>{
  const geometry='/*'+source.split('/* FIELD_GEOMETRY_BEGIN:')[1].split('/* FIELD_GEOMETRY_END */')[0];
  const module='window.stayMeasure='+source.split('window.stayMeasure=')[1].split('</script>')[0];
  const context={window:{addEventListener(){}},S:{grid:{}},geoOK:()=>true,isOnlineMap:()=>false,
    mapPositionScope:()=>'', $:()=>null,geoAt:(x,y)=>({lon:x,lat:y})};
  vm.runInNewContext(geometry+'\n'+module.replace('return {html:html,paint:paint', "mode='area';return {add,result,html:html,paint:paint"),context);
  const m=context.window.stayMeasure;
  assert.match(m.result(),/자동/);
  m.add(a);m.add(b);
  assert.match(m.result(),/세 번째/);
  m.add(c);
  const before=m.result();
  assert.match(before,/3점 · 면적 약 .*둘레 약/);
  m.add(d);
  assert.match(m.result(),/교차/);
  assert.ok(m.result().endsWith(before));
  m.add(a);
  assert.ok(m.result().endsWith(before));
});
