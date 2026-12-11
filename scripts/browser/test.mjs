import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try {
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport});
    try {
      await page.goto('https://crawler.oloco.dpdns.org',{waitUntil:'domcontentloaded'});
      await page.locator('#keyword').fill('java');
      async function submit(){
        const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/search?')&&r.request().method()==='GET'),page.getByRole('button',{name:'Buscar archivos',exact:true}).click()]);
        assert.equal(response.status(),200);
        await page.locator('.results-container[aria-busy="false"]').waitFor();
        return response.json();
      }
      const first=await submit();
      assert.ok(first.total>0);
      await page.locator('.advanced-filters summary').click();
      await page.locator('#sort').selectOption('name');
      const sorted=await submit();
      assert.notDeepEqual(first.results.map(x=>x.url),sorted.results.map(x=>x.url));
      assert.match(await page.locator('.applied-filters').first().innerText(),/Nombre A-Z/);
      await page.getByLabel('Incluir archivos con metadatos desconocidos').uncheck();
      const strict=await submit();
      assert.ok(strict.results.every(x=>x.size_bytes!=null&&x.remote_modified!=null));
      assert.equal(await page.locator('.compact-results li').count(),strict.results.length);
      console.log('PASS',viewport.width,viewport.height);
    }finally{await page.close();}
  }
}finally{await browser.close();}
