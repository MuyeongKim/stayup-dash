/* 지도에서 고른 칸은 화면이 다시 그려져도 그대로여야 한다. 풀리면 Enter가 무시되고, 첫 칸으로 바뀌면 엉뚱한 곳에 놓인다.
   가상 상황과 가상 지도만 쓴다. node tests/map-keyboard-browser.mjs --modules /absolute/path/to/node_modules */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chrome} from './browser-setup.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const option=k=>{const i=process.argv.indexOf(k);return i<0?null:process.argv[i+1];};
const modules=option('--modules'),out=option('--out')||'/tmp/stayup-map-keyboard';await mkdir(out,{recursive:true});
const {chromium}=await import(modules?pathToFileURL(path.join(modules,'playwright/index.mjs')).href:'playwright');
const onlineTests=await readFile(path.join(root,'tests/online-maps.js'),'utf8');
const onlineFixture=onlineTests.slice(onlineTests.indexOf('function onlineMapInstallSdk('),onlineTests.indexOf('async function onlineMapReady('));
const server=createServer(async(req,res)=>{try{const f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!f.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'application/json');res.end(await readFile(f));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/stayup-dash.html';
const browser=await chromium.launch({...chrome,headless:true}),results=[],errors=[];
const check=(name,pass,detail)=>{results.push({name,pass:!!pass,detail});console.log((pass?'PASS ':'FAIL ')+name+(pass?'':' '+JSON.stringify(detail??'')));};
const dialog=page=>page.locator('dialog.field-dialog[open]');
/* 창은 닫힌 뒤 사라지면서 초점을 지도로 돌려보낸다. 그 뒤에 키를 누른다. */
const closed=page=>page.locator('dialog.field-dialog').waitFor({state:'detached'});
const at=page=>page.evaluate(()=>{const e=document.activeElement;return e?.dataset?.cell||e?.tagName||'';});
async function open(hash=''){
  const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block',reducedMotion:'reduce'}),page=await context.newPage();
  await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(url);await page.waitForFunction(()=>typeof S==='object'&&ownsEditorLock());
  await page.evaluate(()=>{loadSample();S.weather.auto=false;S.ui.autoSave=false;S.grid.cells={E5:{s:1,by:''}};S.grid.equipment=[];S=migrate(S);commit();});
  if(hash){
    /* 현황 화면 위에 입력 화면을 겹쳐 연다. 저장할 때 지도만 먼저 다시 그린 뒤 입력 화면을 그리는 경로다. */
    await page.goto('about:blank');await page.goto(url+hash);await page.waitForFunction(()=>typeof S==='object');
    await page.evaluate(()=>{openDrawer();if(acquireEditorLock())renderAll();});await page.waitForFunction(()=>ownsEditorLock());
  }
  await page.locator('#tab-grid').click();
  await page.locator('#consMap .gcell').first().waitFor();
  return {context,page};
}
/* Tab으로 지도에 들어간 것과 같은 자리(탭 순서가 있는 칸)에서 방향키로 B2까지 간다. */
async function arrowsToB2(page){
  await page.locator('#consMap .gcell[tabindex="0"]').focus();
  for(let i=0;i<12;i++)await page.keyboard.press('ArrowUp');
  for(let i=0;i<12;i++)await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowDown');
}
const redraws={
  저장:page=>page.evaluate(()=>commit()),
  '즉시 다시 그리기':page=>page.evaluate(()=>renderConsole(document.getElementById('consoleRoot').hidden?document.getElementById('drawerIn'):document.getElementById('consoleRoot'))),
  '예약된 다시 그리기':page=>page.evaluate(()=>new Promise(done=>{
    const base=renderConsole;renderConsole=root=>{base(root);renderConsole=base;done();};
    scheduleConsoleRefresh(document.getElementById('consoleRoot').hidden?document.getElementById('drawerIn'):document.getElementById('consoleRoot'));
  }))
};
async function survives(page,where){
  for(const [name,redraw] of Object.entries(redraws)){
    await arrowsToB2(page);const before=await at(page);await redraw(page);const after=await at(page);
    await page.keyboard.press('ArrowRight');const next=await at(page);
    check(where+' · 방향키로 고른 칸이 '+name+' 뒤에도 그대로이고 이어서 움직임',before==='B2'&&after==='B2'&&next==='B3',[before,after,next]);
  }
}
async function beginPlace(page,name){
  await page.locator('[data-equipment-kind="ambulance"]').first().click();await dialog(page).waitFor();
  await dialog(page).locator('#equipmentName').fill(name);
  await dialog(page).locator('[data-equipment-action="place"]').click();await closed(page);
  await page.waitForFunction(()=>!!equipmentDraft&&!!document.activeElement.dataset.cell);
}
/* 놓인 장비가 어느 칸의 한가운데인지 */
const placedIn=(page,name)=>page.evaluate(name=>{
  const p=S.grid.equipment.find(e=>e.name===name);if(!p)return '없음';
  const u=(p.x/100)*gridCols(),v=(p.y/100)*gridRows();
  return Math.abs(u%1-.5)<.02&&Math.abs(v%1-.5)<.02?String.fromCharCode(65+Math.floor(v))+(Math.floor(u)+1):[p.x,p.y];
},name);
try{
  {
    const {context,page}=await open();
    await survives(page,'입력 화면');
    for(const [name,redraw] of Object.entries(redraws)){
      await beginPlace(page,'구급 '+name);await arrowsToB2(page);await redraw(page);await page.keyboard.press('Enter');
      const cell=await placedIn(page,'구급 '+name);check('장비 배치 중 '+name+' 뒤에도 Enter는 고른 칸 가운데에 놓음',cell==='B2',cell);
      await page.evaluate(()=>equipmentCancel());
    }
    /* 마우스로 누른 칸에서 키보드 조작을 잇는다. */
    for(const [name,redraw] of Object.entries(redraws)){
      await page.locator('#consMap [data-cell="C3"]').click({position:{x:6,y:6}});const before=await at(page);await redraw(page);const after=await at(page);
      check('마우스로 누른 칸도 '+name+' 뒤에 그대로',before==='C3'&&after==='C3',[before,after]);
    }
    await beginPlace(page,'구급 마우스');await page.keyboard.press('Enter');
    check('마우스로 누른 칸에서 장비 배치를 시작',await placedIn(page,'구급 마우스')==='C3',await placedIn(page,'구급 마우스'));
    check('탭 순서가 있는 칸은 언제나 하나',await page.locator('#consMap .gcell[tabindex="0"]').count()===1);

    await page.evaluate(()=>{S.ui.paintS=2;S.ui.paintBy=null;setMapEditMode('paint');});
    await arrowsToB2(page);await redraws['예약된 다시 그리기'](page);
    await page.evaluate(()=>{if(mapEditMode!=='paint')setMapEditMode('paint');});
    await page.keyboard.press('Enter');
    const painted=await page.evaluate(()=>Object.keys(S.grid.cells).filter(id=>S.grid.cells[id].s===2));
    check('구역 칠하기도 다시 그린 뒤 고른 칸만 칠함',painted.join()==='B2',painted);
    check('칠한 뒤에도 같은 칸에서 이어짐',await at(page)==='B2',await at(page));
    await page.evaluate(()=>setMapEditMode('view'));

    await page.locator('[data-draw-line="route"]').click();await dialog(page).waitFor();
    await page.locator('[data-line-action="start"]').click();await closed(page);
    /* 그리기를 막 시작하면 초점이 칸이 아니라 지도 전체에 있다. 이때 다시 그려져도 지도에 남아야 Tab으로 들어갈 수 있다. */
    const whole=await page.evaluate(()=>document.activeElement.id);await redraws.저장(page);
    check('그리기를 시작한 직후 저장돼도 초점이 지도에 남음',whole==='consMap'&&await page.evaluate(()=>!!document.activeElement.closest('#consMap')),[whole,await at(page)]);
    await arrowsToB2(page);await page.keyboard.press('Enter');await redraws['예약된 다시 그리기'](page);await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
    const line=await page.evaluate(()=>lineDraft&&lineDraft.points.map(p=>String.fromCharCode(65+Math.floor(p.y*gridRows()))+(Math.floor(p.x*gridCols())+1)));
    check('선 긋기도 다시 그린 뒤 다음 칸으로 이어짐',line&&line.join()==='B2,B3',line);
    await page.evaluate(()=>drawCancel(true));

    /* 지도가 아닌 곳에 있던 초점은 가져오지 않는다. */
    await arrowsToB2(page);await page.locator('#tab-mission').click();
    const title=page.locator('#consoleRoot [data-path="mission.title"]');await title.focus();
    await page.evaluate(()=>{renderGridAll();commit();});
    check('글자를 입력하던 칸의 초점은 지도가 가져가지 않음',await page.evaluate(()=>document.activeElement.getAttribute('data-path')==='mission.title'));

    await page.locator('#tab-grid').click();
    await page.locator('#consMap .gcell[tabindex="0"]').focus();for(let i=0;i<12;i++){await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowRight');}
    const last=await at(page);await page.evaluate(()=>{const n=JSON.parse(JSON.stringify(S));n.grid.rows=2;n.grid.cols=2;n.grid.cells={A1:{s:1,by:''}};S=migrate(n);commit();});
    check('격자를 줄여 고른 칸이 없어져도 오류 없이 지도 구역 안에 머묾',/^[A-L]\d+$/.test(last)&&await page.evaluate(()=>gridRows()===2&&!!document.activeElement.closest('#sec-grid')&&document.querySelectorAll('#consMap .gcell[tabindex="0"]').length===1),[last,await at(page)]);
    await context.close();
  }
  {
    const {context,page}=await open();
    await page.evaluate(()=>openMapWorkspace('consMap'));await survives(page,'지도 크게 보기');
    check('다시 그려도 큰 지도는 열린 채로 유지',await page.evaluate(()=>!!mapDialog&&mapDialog.open&&mapDialog.contains(document.activeElement)));
    await context.close();
  }
  {
    const {context,page}=await open('#display');
    check('준비: 현황 화면 위에 입력 화면이 겹쳐 열림',await page.evaluate(()=>MODE==='display'&&!document.getElementById('board').hidden&&document.getElementById('drawer').contains(document.getElementById('consMap'))));
    await survives(page,'현황 화면에 겹친 입력 화면');
    await context.close();
  }
  {
    const {context,page}=await open();
    await page.evaluate(()=>{S.grid.geo={north:35.94,south:35.86,west:127.18,east:127.26,src:'manual',at:Date.now()};S=migrate(S);commit();window.W=window;});
    await page.addScriptTag({content:onlineFixture});
    await page.evaluate(()=>{window.keyboardSdk=onlineMapInstallSdk(false);saveOnlineKeys({naver:'synthetic-keyboard-key',google:''});applyMapSource('naver','roadmap');});
    await page.waitForFunction(()=>keyboardSdk.current()&&onlineMapReady(document.getElementById('consMap')));
    await survives(page,'온라인 지도(모의)');
    await context.close();
  }
  check('실행 오류 없음',errors.length===0,errors);
}finally{
  await writeFile(path.join(out,'report.json'),JSON.stringify(results,null,2));await browser.close();server.close();
}
const failed=results.filter(r=>!r.pass);console.log('검사 '+results.length+'개 · 실패 '+failed.length+'개');
assert.equal(failed.length,0);
