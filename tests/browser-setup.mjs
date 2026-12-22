/* 브라우저 검사가 함께 쓰는 준비 코드.
   기본은 설치된 Chrome이고, Chrome이 없는 PC에서는 STAYUP_CHROME에 Chromium 실행 파일 경로를 지정한다. */
export const chrome=process.env.STAYUP_CHROME?{executablePath:process.env.STAYUP_CHROME}:{channel:'chrome'};

/* v1.9.0부터 새 지도에는 격자가 없다. 사용자와 같은 순서로 지도 전체를 범위로 정하고 격자로 나눈다. */
export async function splitIntoGrid(page,rows=5,cols=6){
  await page.locator('[data-range-all]').click();
  await page.locator('.sector-setup summary').filter({hasText:'격자로 나누기'}).click();
  await page.locator('[data-range-size="rows"]').fill(String(rows));
  await page.locator('[data-range-size="cols"]').fill(String(cols));
  await page.locator('[data-sector-create]').click();
  await page.waitForFunction(n=>document.querySelectorAll('#consMap [data-cell]').length===n,rows*cols);
}

/* 앱은 입력을 마친 뒤 0.5초쯤에 입력 화면을 다시 그리고, 그 순간 잡고 있던 칸은 새 칸으로 바뀐다.
   예약된 다시 그리기가 끝난 뒤 위치를 잰다. 칸이 끝내 보이지 않으면 null이므로 검사는 그대로 실패한다. */
export async function settledBox(page,input){
  for(let i=0;i<20;i++){
    await page.waitForFunction(()=>!consoleIdleTimer);
    try{await input.scrollIntoViewIfNeeded();const box=await input.boundingBox();if(box)return box;}
    catch(e){if(!/not attached/i.test(e.message))throw e;}
  }
  return null;
}
