/* A new employee follows the visible next action from a blank incident to a
 * downloaded backup. Artificial records, local images and disposable Chrome only. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {chrome} from './browser-setup.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const option=k=>{const i=process.argv.indexOf(k);return i<0?null:process.argv[i+1];};
const modules=option('--modules'),out=option('--out')||'/tmp/stayup-beginner-flow';await mkdir(out,{recursive:true});
const {chromium}=await import(modules?pathToFileURL(path.join(modules,'playwright/index.mjs')).href:'playwright');
const server=createServer(async(req,res)=>{try{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+path.sep))throw Error('Invalid path');res.setHeader('Content-Type',p.endsWith('.html')?'text/html':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'application/json');res.setHeader('Cache-Control','no-store');res.end(await readFile(p));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=process.argv.includes('--file')?pathToFileURL(path.join(root,'stayup-dash.html')).href:'http://127.0.0.1:'+server.address().port+'/stayup-dash.html';
const browser=await chromium.launch({...chrome,headless:true});
const context=await browser.newContext({viewport:{width:1366,height:900},deviceScaleFactor:2,serviceWorkers:'block',reducedMotion:'reduce'});
const results=[],errors=[],dialogs=[];
const check=(name,pass,details)=>{results.push({name,pass:!!pass,details});console.log((pass?'PASS ':'FAIL ')+name);};
const page=await context.newPage();page.setDefaultTimeout(7000);
page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.accept();});
const state=()=>page.evaluate(()=>JSON.parse(exportPayload(true)));
async function next(expected){await page.locator('.step-nav .btn.primary').click();await page.waitForFunction(id=>consoleActiveSection==='sec-'+id,expected);check('다음 버튼으로 '+expected+' 입력 한 영역만 표시',await page.locator('[role="tabpanel"]:visible').count()===1&&await page.locator('#sec-'+expected).isVisible());}
async function sourceChoices(){const choices=page.locator('[data-map-source-choices]');if(!await choices.evaluate(e=>e.open))await page.locator('[data-stage-action="change"]').click();}
try{
  await page.goto(url);await page.waitForFunction(()=>typeof S==='object'&&ownsEditorLock());
  // Keep fake coordinates and browser downloads out of background timers.
  await page.evaluate(()=>{S.weather.auto=false;S.ui.autoSave=false;commitLight();});
  check('처음에는 상황 입력을 선택하고 쉬운 시작 버튼 제공',await page.locator('#tab-mission').getAttribute('aria-selected')==='true'&&await page.locator('[data-onboard-action="new"]').innerText()==='새 수색 준비');
  check('빈 시작 화면은 세 선택만 제공하고 입력 영역·메뉴·추가 설정은 숨김',await page.locator('[data-onboard-fold]').count()===0&&await page.locator('[role="tabpanel"]:visible').count()===0&&!await page.locator('.console-workspace-bar').isVisible());
  await page.screenshot({path:path.join(out,'start-1366.png'),scale:'css'});
  await page.locator('[data-onboard-action="new"]').click();
  check('시작하면 상황명에 초점을 두고 상황명과 장소만 펼침',await page.locator('[data-path="mission.title"]').evaluate(e=>e===document.activeElement)&&await page.locator('#sec-mission [data-path]:visible').count()===2&&await page.locator('[data-path="mission.location"]').isVisible());
  check('다음 이동과 수색 기록 바로 가기를 한 번씩 표시',await page.locator('.step-nav [data-quick-start]').isVisible()&&await page.locator('[data-sec="sec-subject"].primary:visible').count()===1);
  await page.locator('[data-path="mission.title"]').fill('가상 직원의 첫 수색');await page.locator('[data-path="mission.location"]').fill('가상 훈련 구역');
  await page.waitForFunction(()=>!consoleIdleTimer);
  const initial=await state();
  await page.locator('[data-quick-start]').click();
  check('바로 기록은 준비 안내만 닫고 입력 내용과 승인 상태를 유지',await page.locator('#sec-quick').isVisible()&&!await page.locator('#onboardingGuide').isVisible()&&isDeepStrictEqual(initial,await state()));
  await page.locator('#tab-mission').click();
  await page.locator('[data-onboard-action="toggle"]').click();
  await next('subject');await page.locator('[data-path="subject.name"]').fill('대상 A');
  await next('crew');await page.locator('#btnAddCrew').click();
  check('인원 추가 버튼은 충분한 높이와 새 입력 위치를 제공',await page.locator('#btnAddCrew').evaluate(e=>e.getBoundingClientRect().height>=44)&&await page.locator('[data-path="crew.0.name"]').evaluate(e=>e===document.activeElement));
  await page.locator('[data-path="crew.0.name"]').fill('조종 A');await page.locator('[data-path="crew.0.name"]').press('Tab');await page.waitForFunction(()=>!consoleIdleTimer);
  await next('drone');await page.locator('#btnAddDrone').click();
  check('드론 추가 버튼도 충분한 높이와 조종자 입력 초점을 제공',await page.locator('#btnAddDrone').evaluate(e=>e.getBoundingClientRect().height>=44)&&await page.locator('[data-path="drones.0.pilot"]').evaluate(e=>e===document.activeElement));
  await page.locator('[data-pilot-target]').first().selectOption('조종 A');await page.waitForFunction(()=>!consoleIdleTimer);
  check('작성한 인원과 드론 조종자를 연결하고 원래 이름 보존',await page.evaluate(()=>S.crew[0].name==='조종 A'&&S.drones[0].pilot==='조종 A'&&S.mission.title==='가상 직원의 첫 수색'));
  await next('grid');
  const beforeMapChoice=await state();
  for(const [width,height] of [[1366,768],[390,844],[320,800]]){
    await page.setViewportSize({width,height});await page.locator('#tab-grid').click();
    const firstChoice=await page.locator('[data-map-source-choices]').evaluate(el=>{
      const choice=el.querySelector('.map-stage-choices'),r=choice.getBoundingClientRect(),extra=el.querySelector('[data-stage-extra]'),map=document.querySelector('#consMap'),mapRect=map.getBoundingClientRect();
      const stick=consoleStickyEl(document.getElementById('consoleRoot')),top=stick?stick.getBoundingClientRect().bottom:0;
      const bottom=document.querySelector('.mobile-nav');const limit=bottom&&getComputedStyle(bottom).display!=='none'?bottom.getBoundingClientRect().top:innerHeight;
      return {open:el.open,count:choice.children.length,top:r.top,bottom:r.bottom,allowedTop:top,allowedBottom:limit,buttonHeights:[...choice.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height),extraOpen:extra.open,extraHeight:extra.querySelector('summary').getBoundingClientRect().height,placeholderBelow:map.getClientRects().length===0||r.bottom<=mapRect.top,overflow:document.documentElement.scrollWidth>innerWidth+1};
    });
    check(width+'px에서 사진·온라인·저장 지도·격자로 시작 네 선택과 접힌 추가 설정을 먼저 표시',firstChoice.open&&firstChoice.count===4&&firstChoice.top>=firstChoice.allowedTop-1&&firstChoice.bottom<=firstChoice.allowedBottom+1&&firstChoice.buttonHeights.every(h=>h>=44)&&!firstChoice.extraOpen&&firstChoice.extraHeight>=44&&firstChoice.placeholderBelow&&!firstChoice.overflow&&!await page.locator('[data-equipment-tools]').isVisible()&&!await page.locator('[data-position-action="open"]').isVisible(),firstChoice);
    const extra=page.locator('[data-stage-extra]');await extra.locator(':scope > summary').click();
    const accessible=[];
    for(const button of await extra.locator('button').all()){
      await button.scrollIntoViewIfNeeded();
      // Browser auto-scroll ignores the fixed mobile navigation. Use the same
      // wheel input as a person to reveal a control before hit-testing it.
      for(let i=0;i<2;i++){
        const scroll=await button.evaluate(e=>{const r=e.getBoundingClientRect(),bar=document.querySelector('.console-workspace-bar').getBoundingClientRect(),nav=document.querySelector('.mobile-nav'),limit=nav&&getComputedStyle(nav).display!=='none'?nav.getBoundingClientRect().top:innerHeight;return {needed:r.top<bar.bottom||r.bottom>limit,delta:(r.top+r.bottom-bar.bottom-limit)/2,x:r.left+r.width/2,y:Math.min(limit-20,bar.bottom+30)};});
        if(!scroll.needed)break;
        await page.mouse.move(scroll.x,scroll.y);await page.mouse.wheel(0,scroll.delta);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      }
      accessible.push(await button.evaluate(e=>{const r=e.getBoundingClientRect(),bar=document.querySelector('.console-workspace-bar').getBoundingClientRect(),nav=document.querySelector('.mobile-nav'),limit=nav&&getComputedStyle(nav).display!=='none'?nav.getBoundingClientRect().top:innerHeight;return {name:e.textContent.trim(),height:r.height,inside:r.top>=bar.bottom-1&&r.bottom<=limit+1,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===e};}));
    }
    check(width+'px 추가 지도 설정에서 기존 기능 세 개를 44px 이상으로 접근하고 업무값 유지',accessible.length===3&&accessible.every(x=>x.height>=44&&x.inside&&x.hit)&&isDeepStrictEqual(await state(),beforeMapChoice),accessible);
    await extra.locator(':scope > summary').click();await page.locator('#tab-grid').click();
    await page.screenshot({path:path.join(out,'empty-map-'+width+'.png'),scale:'css'});
  }
  await page.setViewportSize({width:1366,height:900});
  await sourceChoices();await page.getByRole('button',{name:'지역 지도 미리 저장',exact:true}).click();
  check('지역 지도 바로가기는 준비 안내를 펼치고 업무 자료를 유지',await page.locator('#offlinePreparation').isVisible()&&await page.locator('#sec-grid .setup-section').evaluate(e=>e.open)&&isDeepStrictEqual(await state(),beforeMapChoice));
  check('사진 파일과 저장 지역 지도 이름은 구분하고 저장 값은 유지',await page.locator('#mapSourceSelect option[value="image"]').innerText()==='지도·현장 사진'&&await page.locator('#mapSourceSelect option[value="offline"]').innerText()==='저장한 지역 지도'&&await page.locator('#consMap .mapnote').count()===0);
  await page.locator('#tab-grid').click();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1200;c.height=750;const g=c.getContext('2d');g.fillStyle='#dce9df';g.fillRect(0,0,c.width,c.height);g.fillStyle='#234a38';g.font='40px sans-serif';g.fillText('가상 지도 · 실제 지형 아님',60,100);return c.toDataURL('image/png').split(',')[1];});
  const fixture=path.join(out,'synthetic-map.png');await writeFile(fixture,Buffer.from(png,'base64'));
  const chooser=page.waitForEvent('filechooser');chooser.catch(()=>{});await page.locator('[data-act="mapfile"]').first().click();await(await chooser).setFiles(fixture);await page.waitForFunction(()=>S.grid.hasMap&&mapPayloadReady());
  const beforeLargeChoice=await state();
  await page.getByRole('button',{name:'지도 크게 보기',exact:true}).click();await page.locator('[data-map-tools-toggle]').click();await sourceChoices();await page.getByRole('button',{name:'지역 지도 미리 저장',exact:true}).click();
  check('준비된 큰 지도에서도 도구의 준비 바로가기가 지도를 닫고 안내에 초점을 연결',await page.locator('dialog.map-dialog').count()===0&&await page.locator('#offlinePreparation h3').evaluate(e=>e===document.activeElement)&&isDeepStrictEqual(await state(),beforeLargeChoice));
  await next('safety');check('순서 이동과 입력 현황을 실제 비행승인으로 처리하지 않음',await page.evaluate(()=>S.safety.approval==='unknown'&&flightVerdict(new Date()).lv!=='ok'));
  await next('quick');check('첫 수색 기록은 일반 메모인 특이사항으로 시작',await page.locator('#evType').inputValue()==='note');
  await page.locator('#evType').selectOption('heat');await page.locator('#evText').fill('가상 열원 확인 메모 작성 중');
  await page.locator('#tab-drone').click();await page.locator('#tab-quick').click();
  check('사용자가 고른 유형과 작성 중 내용은 메뉴 왕복 후 유지',await page.locator('#evType').inputValue()==='heat'&&await page.locator('#evText').inputValue()==='가상 열원 확인 메모 작성 중');
  await page.locator('#evType').selectOption('note');await page.locator('#evText').fill('가상 구역을 다시 확인함');await page.locator('#btnAddEv').click();
  check('쉬운 기록 버튼은 이력만 남기고 기체 상태를 바꾸지 않음',await page.evaluate(()=>S.events.at(-1).text==='가상 구역을 다시 확인함'&&S.drones[0].status==='ready'));
  await next('data');
  check('마지막 단계는 처음으로 돌지 않고 백업 저장으로 끝남',await page.locator('.onboarding-next .btn.primary').innerText()==='상황 백업 저장'&&await page.locator('.onboarding-next').innerText().then(t=>t.includes('8 / 8')));
  const before=await state(),downloaded=page.waitForEvent('download');downloaded.catch(()=>{});await page.locator('.onboarding-next .btn.primary').click();const file=await downloaded;const saved=path.join(out,'first-employee-backup.json');await file.saveAs(saved);
  check('마지막 버튼의 실제 백업에 전체 입력·사진·기록 포함',isDeepStrictEqual(JSON.parse(await readFile(saved,'utf8')),before)&&isDeepStrictEqual(await state(),before));
  check('파일 요청 뒤 다운로드 확인 안내를 보여 주고 보관 완료로 단정하지 않음',await page.locator('#sec-data [data-manual-backup-status]').innerText().then(t=>t.includes('요청')&&t.includes('파일을 확인')&&!t.includes('저장 완료')));
  check('백업 결과 안내는 업무 저장 형식에 새 필드를 넣지 않음',!Object.hasOwn(before,'lastManualBackup')&&!Object.hasOwn(before,'guidedStarted'));
  for(const [width,height,theme] of [[390,844,'light'],[320,800,'dark']]){
    await page.setViewportSize({width,height});await page.locator('[data-theme-target="console"][data-theme-value="'+theme+'"]').click();await page.locator('#tab-data').click();
    check(width+'px에서 첫 백업 버튼이 44px 이상으로 고정 메뉴 사이에 보임',await page.locator('#sec-data [data-act="export"]').evaluate(e=>{const r=e.getBoundingClientRect(),bar=document.querySelector('.console-workspace-bar').getBoundingClientRect(),bottom=document.querySelector('.mobile-nav').getBoundingClientRect();return r.height>=44&&r.top>=bar.bottom-1&&r.bottom<=bottom.top+1;})&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:path.join(out,'backup-'+width+'-'+theme+'.png'),scale:'css'});
  }
  await page.setViewportSize({width:1366,height:900});
  for(const key of ['mission','subject','crew','drone','grid','safety','quick','data','batt','ai'])await page.locator('#tab-'+key).click();
  check('일반 메뉴와 추가 기능 왕복이 전체 자료·사진을 보존',isDeepStrictEqual(await state(),before));
  await page.locator('#tab-mission').click();await page.locator('[data-path="mission.title"]').fill('가상 직원의 첫 수색 수정');await page.locator('[data-path="mission.title"]').press('Tab');await page.waitForFunction(()=>!consoleIdleTimer);await page.locator('#tab-data').click();
  check('백업 후 입력을 바꾸면 최신 내용 재백업을 안내',await page.locator('#sec-data [data-manual-backup-status]').innerText().then(t=>t.includes('입력이 바뀌었습니다')));
  const modified=await state();await page.evaluate(()=>{window.originalBeginnerDownload=download;download=function(){throw new Error('가상 다운로드 실패');};});
  try{await page.locator('#sec-data [data-act="export"]').click();}finally{await page.evaluate(()=>{download=originalBeginnerDownload;delete window.originalBeginnerDownload;});}
  check('백업 요청 실패도 명확히 표시하며 전체 내용 유지',dialogs.at(-1)==='가상 다운로드 실패'&&await page.locator('#sec-data [data-manual-backup-status]').innerText().then(t=>t.includes('요청이 실패했습니다'))&&isDeepStrictEqual(await state(),modified));
  const finalDownload=page.waitForEvent('download');finalDownload.catch(()=>{});await page.locator('#sec-data [data-act="export"]').click();await(await finalDownload).saveAs(path.join(out,'retry-backup.json'));
  await page.reload();await page.waitForFunction(()=>typeof S==='object'&&ownsEditorLock()&&mapPayloadReady());
  check('다시 열어도 모든 업무 값·사진·활동 이력이 복원',isDeepStrictEqual(await state(),modified));
  check('요청 안내는 세션에만 있고 재시작 후 저장 완료 표시로 남지 않음',await page.evaluate(()=>lastManualBackup===null));
  check('페이지 실행 오류 없음',errors.length===0);
}finally{await writeFile(path.join(out,'results.json'),JSON.stringify({passed:results.filter(r=>r.pass).length,total:results.length,failed:results.filter(r=>!r.pass),errors,results},null,2));await browser.close();await new Promise(r=>server.close(r));}
assert.equal(results.filter(r=>!r.pass).length,0,'Beginner flow validation failed');
