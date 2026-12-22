/* 저장공간이 꽉 찼을 때 본 기록이 자동 복구본보다 먼저 저장되는지 실제 브라우저 저장소로 확인한다.
   node tests/storage-full-browser.mjs --modules /absolute/path/to/node_modules */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chrome} from './browser-setup.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const option=k=>{const i=process.argv.indexOf(k);return i<0?null:process.argv[i+1];};
const modules=option('--modules'),out=option('--out')||'/tmp/stayup-storage-full';await mkdir(out,{recursive:true});
const {chromium}=await import(modules?pathToFileURL(path.join(modules,'playwright/index.mjs')).href:'playwright');
const server=createServer(async(req,res)=>{try{const f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!f.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'application/json');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/stayup-dash.html';
const browser=await chromium.launch({...chrome,headless:true}),results=[],errors=[];
const check=(name,pass,detail)=>{results.push({name,pass:!!pass,detail});console.log((pass?'PASS ':'FAIL ')+name+(pass?'':' '+JSON.stringify(detail??'')));};
/* 기록 300건과 자동 복구본 5세대를 만들고, 빈 공간을 room 글자만 남긴다. */
async function full(room){
  const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
  await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);await page.waitForFunction(()=>typeof S==='object'&&ownsEditorLock());
  await page.evaluate(room=>{
    window.line='B3 능선 수색 완료, 특이사항 없음. 지상 2팀 다음 구역 이동';
    S.weather.auto=false;S.ui.autoSave=false;S.mission.title='저장공간 시험';commit();
    for(let i=0;i<300;i++)addEvent('note',line,'B3',true);
    for(let i=0;i<5;i++){touch();persist();createSnapshot('자동');}
    let lo=0,hi=6e6;
    while(hi-lo>1){const m=(lo+hi)>>1;try{localStorage.setItem('filler','x'.repeat(m));lo=m;}catch{hi=m;}}
    localStorage.setItem('filler','x'.repeat(lo-room));refreshEditorLock();
  },room);
  return {context,page};
}
try{
  {
    const {context,page}=await full(60);
    const before=await page.evaluate(()=>({events:S.events.length,snaps:getSnapshots().map(s=>s.t)}));
    check('준비: 복구본 5세대가 있고 빈 공간은 기록 한 건보다 작음',before.snaps.length===5&&await page.evaluate(()=>{try{localStorage.setItem('probe','x'.repeat(200));localStorage.removeItem('probe');return false;}catch{return true;}}));
    const found=await page.evaluate(()=>addEvent('found','대상자 발견 · B3 계곡부, 의식 있음, 구급대 요청','B3'));
    const after=await page.evaluate(()=>({raw:JSON.parse(localStorage.getItem(KEY)),snaps:getSnapshots().map(s=>s.t),status:SAVE_STATUS.ok,alert:document.getElementById('systemAlert').textContent}));
    check('공간이 없어도 발견 기록을 저장',found===true&&after.status&&after.raw.events.length===before.events+1&&after.raw.events.at(-1).type==='found',after.status);
    check('가장 오래된 자동 복구본부터 비우고 최근 것은 남김',after.snaps.length>0&&after.snaps.length<5&&JSON.stringify(after.snaps)===JSON.stringify(before.snaps.slice(-after.snaps.length)),after.snaps.length);
    check('복구본을 줄였으니 백업하라고 화면에 알림',after.alert.includes('복구본')&&after.alert.includes('상황 백업'),after.alert);
    check('유인기 경보와 이어지는 일반 기록 20건도 저장',await page.evaluate(()=>{if(!setMannedAlert(true))return false;for(let i=0;i<20;i++){createSnapshot('자동');if(!addEvent('note',line,'B3'))return false;}const raw=JSON.parse(localStorage.getItem(KEY));return raw.safety.manned===true&&raw.events.length===S.events.length;}));
    const count=await page.evaluate(()=>S.events.length);await page.reload();await page.waitForFunction(()=>typeof S==='object'&&ownsEditorLock());
    check('다시 열어도 발견·유인기 경보와 기록이 그대로',await page.evaluate(n=>S.events.length===n&&S.safety.manned&&S.events.some(e=>e.type==='found'),count));
    await context.close();
  }
  {
    const {context,page}=await full(60);
    check('지도 범위 변경 같은 작업 전 복구점도 자동 복구본을 비워 확보',await page.evaluate(()=>{const first=getSnapshots().length,ok=saveRecoveryPoint('범위 변경 전');return ok&&JSON.parse(localStorage.getItem(RECOVERY_KEY)).state.events.length===S.events.length&&getSnapshots().length>=1&&getSnapshots().length<first;}));
    await context.close();
  }
  {
    const {context,page}=await full(60);
    /* 복구본을 모두 비워도 들어갈 수 없는 크기: 실패해야 하며 복구본과 기존 기록은 그대로여야 한다. */
    const r=await page.evaluate(()=>{
      const snaps=localStorage.getItem(SNAPKEY),state=localStorage.getItem(KEY),n=S.events.length;
      for(let i=0;i<3000;i++)addEvent('note',line,'B3',true);
      const ok=commit();
      return {ok,snaps:localStorage.getItem(SNAPKEY)===snaps,state:localStorage.getItem(KEY)===state,rolled:S.events.length===n,alert:document.getElementById('systemAlert').textContent};
    });
    check('모두 비워도 부족하면 저장 실패를 알리고 복구본·기존 기록을 그대로 둠',r.ok===false&&r.snaps&&r.state&&r.rolled&&r.alert.includes('저장 실패'),r);
    await context.close();
  }
  check('실행 중 JavaScript 오류 없음',errors.length===0,errors);
}catch(e){check('전체 시나리오 완료',false,e.stack);}
finally{await writeFile(path.join(out,'results.json'),JSON.stringify({results,errors},null,2));await browser.close();await new Promise(r=>server.close(r));}
assert.equal(results.filter(r=>!r.pass).length,0,'저장공간 부족 검사 실패');
