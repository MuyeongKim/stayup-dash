/* 주소·장소·좌표 찾기 칸을 실제 화면 조작으로 확인한다(좌표 선택 창, 새 수색 범위 만들기, 네이버지도 위치 맞추기).
 * 카카오 검색은 tests/online-maps.js의 대역이 정해진 검색어에만 답한다. 실제 카카오 키·서버는 확인하지 않는다.
 * Run: node tests/place-search-browser.mjs --modules /absolute/node_modules [--out dir] */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chrome} from './browser-setup.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const option=k=>{const i=process.argv.indexOf(k);return i<0?null:process.argv[i+1];};
const modules=option('--modules'),out=option('--out')||'/tmp/stayup-place-search';await mkdir(out,{recursive:true});
const {chromium}=await import(modules?pathToFileURL(path.join(modules,'playwright/index.mjs')).href:'playwright');
const fixture=await readFile(path.join(root,'tests/online-maps.js'),'utf8');
const installCode=fixture.slice(fixture.indexOf('function onlineMapInstallSdk('),fixture.indexOf('async function onlineMapReady('));
const server=createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':'application/json');res.setHeader('Cache-Control','no-store');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/stayup-dash.html';
const browser=await chromium.launch({...chrome,headless:true}),context=await browser.newContext({viewport:{width:1366,height:900},serviceWorkers:'block',reducedMotion:'reduce'}),page=await context.newPage();
const results=[],errors=[];const check=(name,pass,detail)=>{results.push({name,pass:!!pass,detail});console.log((pass?'PASS ':'FAIL ')+name);};
await context.route('**/*',r=>{const u=new URL(r.request().url());return u.protocol==='file:'||u.hostname==='127.0.0.1'?r.continue():r.abort();});
page.on('pageerror',e=>errors.push(e.stack));page.on('dialog',d=>d.accept());page.setDefaultTimeout(8000);
const KEYS={naver:'synthetic-naver-key',google:'synthetic-google-key',kakao:'synthetic-kakao-key'};
async function mock(p){await p.addScriptTag({content:'var W=window;'+installCode+';window.placeMock=onlineMapInstallSdk(false);'});}
const searches=()=>page.evaluate(()=>placeMock.searches.length);
const box=sel=>page.locator(sel).locator('xpath=ancestor::div[@data-place-search][1]');
const note=sel=>box(sel).locator('[data-place-note]').innerText();
const status=()=>page.locator('dialog[open] .field-status').first().innerText();
async function openNaver(){
 const open=page.locator('[data-position-action="open"]');
 if(!await open.isVisible()){
  const choices=page.locator('[data-map-source-choices]');
  if(!await choices.evaluate(e=>e.open))await page.locator('[data-stage-action="change"]').click();
  await page.locator('[data-stage-action="online"]').click();
 }
 await open.click();
}
try{
 await page.goto(url);await page.waitForFunction(()=>typeof S==='object'&&ownsEditorLock());await mock(page);
 await page.evaluate(keys=>{loadSample();S.weather.auto=false;S.ui.autoSave=false;commit();saveOnlineKeys(keys);},KEYS);

 /* ── 1. 좌표 선택 창 ── */
 await page.locator('#tab-mission').click();await page.locator('[data-field-action="coordinate"]').click();
 check('좌표 선택 창에 주소·장소·좌표 찾기 칸이 지도 위에 있음',await page.locator('#coordinatePlaceQuery').isVisible()&&await page.evaluate(()=>{const q=document.querySelector('#coordinatePlaceQuery').getBoundingClientRect(),m=document.querySelector('.coordinate-map').getBoundingClientRect();return q.bottom<=m.top;}));
 await page.locator('#coordinatePlaceQuery').fill('소양면');await page.locator('#coordinatePlaceQuery').press('Enter');
 await page.waitForFunction(()=>document.querySelectorAll('dialog[open] .place-result').length===3);
 check('Enter로 검색하면 카카오 키로 한 번 찾고 후보 3곳을 보여 줌',await page.evaluate(k=>placeMock.searches.length===1&&placeMock.searches[0].key===k&&placeMock.searches[0].query==='소양면',KEYS.kakao)&&(await note('#coordinatePlaceQuery')).includes('3곳'));
 const second=await page.locator('dialog[open] .place-result').nth(1).innerText();
 check('후보에 이름과 종류·주소를 함께 표시',second.includes('소양면행정복지센터')&&second.includes('장소 · 전북특별자치도 완주군 소양면 소양로 161'));
 await page.locator('dialog[open] .place-result').nth(1).click();
 check('후보를 누르면 위도·경도 칸에 들어가고 반영 단추가 켜짐',await page.locator('#coordinatePair').inputValue()==='35.854180, 127.225855'&&!await page.locator('#coordinateApply').isDisabled()&&await page.locator('dialog[open] .place-result').nth(1).getAttribute('aria-pressed')==='true');
 check('고르기만 해서는 상황 좌표가 저장되지 않음',await page.evaluate(()=>S.mission.lat!==35.85418));
 await page.locator('#coordinatePlaceQuery').fill('소양면사무소');await box('#coordinatePlaceQuery').locator('[data-place-go]').click();
 await page.waitForFunction(()=>document.querySelector('dialog[open] [data-place-note]').textContent.includes('찾은 곳'));
 check('결과가 한 곳이면 바로 고름',(await note('#coordinatePlaceQuery')).includes('소양면행정복지센터')&&await page.locator('dialog[open] .place-result').count()===0&&await page.locator('#coordinatePair').inputValue()==='35.854180, 127.225855');
 const beforeDms=await searches();
 await page.locator('#coordinatePlaceQuery').fill('35°53\'23.6"N 127°13\'16"E');await page.locator('#coordinatePlaceQuery').press('Enter');
 check('도·분·초 좌표는 검색 없이 바로 읽음',await page.locator('#coordinatePair').inputValue()==='35.889889, 127.221111'&&await searches()===beforeDms&&(await note('#coordinatePlaceQuery')).includes('좌표로 읽었습니다'));
 await page.locator('#coordinatePlaceQuery').fill('127.2211, 35.8899');await page.locator('#coordinatePlaceQuery').press('Enter');
 check('경도·위도 순서로 넣으면 바꿔 읽고 알려 줌',await page.locator('#coordinatePair').inputValue()==='35.889900, 127.221100'&&(await note('#coordinatePlaceQuery')).includes('바꿔 읽었습니다'));
 await page.locator('#coordinatePlaceQuery').fill('없는곳');await page.locator('#coordinatePlaceQuery').press('Enter');
 await page.waitForFunction(()=>document.querySelector('dialog[open] [data-place-note]').textContent.includes('찾지 못했습니다'));
 check('찾지 못하면 다시 검색할 방법을 알려 줌',(await note('#coordinatePlaceQuery')).includes('리 이름이나 건물·장소 이름'));
 await page.locator('#coordinatePlaceQuery').fill('');await page.locator('#coordinatePlaceQuery').press('Enter');
 check('빈 칸으로 찾으면 입력 안내',(await note('#coordinatePlaceQuery')).includes('입력하세요'));
 await page.locator('#coordinatePair').fill('북위 35도 53분 23.6초 동경 127도 13분 16초');
 check('위도·경도 칸에 도·분·초를 붙여넣어도 반영 가능',!await page.locator('#coordinateApply').isDisabled()&&(await status()).includes('35.889889, 127.221111'));
 await page.locator('#coordinatePair').fill('127.2211 35.8899');
 check('위도·경도 칸에 경도부터 넣어도 바꿔 읽고 알려 줌',(await status()).includes('바꿔 읽었습니다'));
 await page.locator('#coordinatePair').fill('999, 127');check('범위 밖 숫자는 계속 반영 차단',await page.locator('#coordinateApply').isDisabled());
 await page.locator('#coordinateConnect').click();await page.waitForFunction(()=>placeMock.instances.some(i=>!i.isDestroyed()));
 await page.locator('#coordinatePlaceQuery').fill('소양면사무소');await page.locator('#coordinatePlaceQuery').press('Enter');
 await page.waitForFunction(()=>{const a=placeMock.instances.filter(i=>!i.isDestroyed()).pop(),c=a&&a.adapter.getCenter();return c&&Math.abs(c.lat-35.85418)<1e-6;});
 check('지도를 연결한 뒤 찾으면 지도가 그곳으로 이동하고 표시가 나옴',await page.evaluate(()=>{const a=placeMock.instances.filter(i=>!i.isDestroyed()).pop().adapter,c=a.getCenter();return Math.abs(c.lon-127.225855)<1e-6&&a.getZoom()>=14;})&&!await page.locator('.coordinate-marker').isHidden());
 await page.locator('#coordinateApply').click();
 check('반영하면 상황 좌표에 저장되고 현장 확인이 다시 필요',await page.evaluate(()=>S.mission.lat===35.85418&&S.mission.lon===127.225855&&!S.mission.coordsConfirmedAt));

 /* ── 2. 새 수색 범위 만들기 ── */
 await page.locator('#tab-grid').click();
 const openArea=()=>page.evaluate(()=>{const area=document.querySelector('#onlineAreaSetup');for(let d=area;d;d=d.parentElement){if(d.tagName==='DETAILS'){d.open=true;if(d.dataset.fold)consoleFolds[d.dataset.fold]=true;}}area.scrollIntoView();});
 await openArea();
 check('새 수색 범위 만들기에 중심 위치 찾기 칸이 있음',await page.locator('#onlinePlaceQuery').isVisible());
 await page.locator('#onlinePlaceQuery').fill('소양면사무소');await page.locator('#onlinePlaceQuery').press('Enter');
 await page.waitForFunction(()=>document.querySelector('#onlineLat').value==='35.854180');
 check('찾은 곳이 중심 위도·경도 칸에 들어감',await page.locator('#onlineLon').inputValue()==='127.225855'&&(await note('#onlinePlaceQuery')).includes('이 좌표로 새 수색 범위 만들기'));
 await page.evaluate(()=>renderAll());await openArea();
 check('화면이 다시 그려져도 넣은 중심 좌표와 검색어 유지',await page.locator('#onlineLat').inputValue()==='35.854180'&&await page.locator('#onlineLon').inputValue()==='127.225855'&&await page.locator('#onlinePlaceQuery').inputValue()==='소양면사무소');
 await page.locator('#mapSourceSelect').selectOption('kakao');await page.locator('[data-online-action="area"]').click();
 await page.waitForFunction(()=>S.grid.geo&&S.grid.geo.src==='online');
 check('그 좌표를 중심으로 새 수색 범위를 만들고 임시 값은 비움',await page.evaluate(()=>{const g=S.grid.geo;return Math.abs((g.north+g.south)/2-35.85418)<1e-6&&Math.abs((g.east+g.west)/2-127.225855)<1e-6&&onlineAreaDraft===null;}));

 /* ── 3. 네이버지도 위치 맞추기 ── */
 await openNaver();await page.waitForFunction(()=>!document.querySelector('#mapPositionApply').disabled);
 check('위치 맞추기 창의 ② 아래에 찾기 칸이 있음',await page.locator('#mapPositionPlaceQuery').isVisible());
 await page.locator('#mapPositionPlaceQuery').fill('소양면');await page.locator('#mapPositionPlaceQuery').press('Enter');
 await page.waitForFunction(()=>document.querySelectorAll('dialog[open] .place-result').length===3);
 await page.locator('dialog[open] .place-result').nth(2).click();
 await page.waitForFunction(()=>document.querySelector('#mapPositionCamera').textContent.includes('35.855100, 127.226900'));
 check('후보를 누르면 미리보기 지도가 그곳으로 옮겨지고 위도·경도 칸도 채워짐',await page.locator('#mapPositionLat').inputValue()==='35.855100'&&await page.locator('#mapPositionLon').inputValue()==='127.226900');
 await page.locator('#mapPositionPlaceQuery').fill('N 35° 53.393\' E 127° 13.266\'');await page.locator('#mapPositionPlaceQuery').press('Enter');
 await page.waitForFunction(()=>document.querySelector('#mapPositionCamera').textContent.includes('35.889883, 127.221100'));
 check('도·분(소수) 좌표로도 이동',true);
 await page.locator('#mapPositionApply').click();await page.waitForFunction(()=>S.grid.viewLock&&!document.querySelector('dialog[open]'));
 check('고정하면 찾은 위치가 지도 화면 고정값이 됨',await page.evaluate(()=>Math.abs(S.grid.viewLock.lat-35.8898833)<1e-6&&Math.abs(S.grid.viewLock.lon-127.2211)<1e-6));

 /* ── 4. 카카오 키가 없을 때 · 좁은 화면 ── */
 await page.evaluate(()=>{localStorage.setItem(ONLINE_KEYS_KEY,JSON.stringify({naver:'synthetic-naver-key',google:'synthetic-google-key'}));});
 await page.locator('#tab-mission').click();await page.locator('[data-field-action="coordinate"]').click();
 const beforeNoKey=await searches();
 await page.locator('#coordinatePlaceQuery').fill('소양면');await page.locator('#coordinatePlaceQuery').press('Enter');
 check('카카오 키가 없으면 검색하지 않고 키 저장 또는 좌표 입력을 안내',await searches()===beforeNoKey&&(await note('#coordinatePlaceQuery')).includes('카카오 JavaScript 키'));
 await page.locator('#coordinatePlaceQuery').fill('35.8899, 127.2211');await page.locator('#coordinatePlaceQuery').press('Enter');
 check('카카오 키가 없어도 좌표는 바로 읽음',await page.locator('#coordinatePair').inputValue()==='35.889900, 127.221100');
 await page.locator('dialog[open] [data-field-close]').last().click();
 await page.evaluate(keys=>saveOnlineKeys(keys),KEYS);
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});await page.locator('[data-field-action="coordinate"]').click();
  await page.locator('#coordinatePlaceQuery').fill('소양면');await page.locator('#coordinatePlaceQuery').press('Enter');await page.waitForFunction(()=>document.querySelectorAll('dialog[open] .place-result').length===3);
  check(width+'px 좌표 창의 찾기 칸·후보가 가로로 넘치지 않음',await page.locator('dialog.field-dialog[open]').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&[...e.querySelectorAll('.place-search-row input,.place-search-row .btn,.place-result')].every(x=>x.getBoundingClientRect().right<=e.getBoundingClientRect().right+1)));
  check(width+'px 찾기 단추·후보 높이 44px 이상',await page.locator('dialog.field-dialog[open]').evaluate(e=>[...e.querySelectorAll('[data-place-go],.place-result')].every(x=>x.getBoundingClientRect().height>=44)));
  await page.screenshot({path:path.join(out,'place-search-'+width+'.png'),scale:'css'});
  await page.locator('dialog[open] [data-field-close]').last().click();
 }
 check('실행 중 자바스크립트 오류 없음',errors.length===0,errors);
}catch(error){check('시나리오 실행 완료',false,error.stack);await page.screenshot({path:path.join(out,'failure.png'),fullPage:true}).catch(()=>{});}
finally{await writeFile(path.join(out,'results.json'),JSON.stringify({results,errors},null,2));await browser.close();server.close();}
assert.equal(results.filter(x=>!x.pass).length,0,JSON.stringify(results.filter(x=>!x.pass)));
