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
