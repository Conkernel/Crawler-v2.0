import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try {
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    const page=await browser.newPage({viewport});
    try {
      page.on('pageerror',e=>console.error('PAGE ERROR',e.message));
      page.on('requestfailed',r=>console.error('REQUEST FAILED',r.url(),r.failure()?.errorText));
      page.on('response',r=>{if(r.status()>=400)console.error('HTTP ERROR',r.status(),r.url());});
      await page.goto('https://crawler.oloco.dpdns.org',{waitUntil:'load'});
      // Wait for the client effect to fetch stats: SSR markup alone is not hydrated.
      await page.locator('.index-stats summary').waitFor({timeout:45000});
      await page.locator('#keyword').fill('java');
      console.log('READY',viewport.width,viewport.height);
      async function submit(){
        const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/search?')&&r.request().method()==='GET'),page.getByRole('button',{name:'Buscar archivos',exact:true}).click()]);
        assert.equal(response.status(),200);
        await page.locator('.results-container[aria-busy="false"]').waitFor();
        return response.json();
      }
      console.log('TEST initial search');
      const first=await submit();
      assert.ok(first.total>0);
      await page.getByText('Filtros avanzados',{exact:true}).click();
      await page.locator('#sort').selectOption('name');
      console.log('TEST selection');
      const boxes=page.locator('.compact-results input[type=checkbox]');
      await boxes.first().check();
      await page.getByRole('button',{name:'Copiar selección (1)',exact:true}).waitFor();
      await page.getByRole('button',{name:'Seleccionar todos',exact:true}).click();
      assert.equal(await page.locator('.compact-results input:checked').count(),first.results.length);
      await page.getByRole('button',{name:'Deseleccionar todos',exact:true}).click();
      assert.equal(await page.locator('.compact-results input:checked').count(),0);
      console.log('TEST name ordering');
      const sorted=await submit();
      assert.notDeepEqual(first.results.map(x=>x.url),sorted.results.map(x=>x.url));
      assert.match(await page.locator('.applied-filters').first().innerText(),/Nombre A-Z/);
      await page.getByLabel('Incluir archivos con metadatos desconocidos').uncheck();
      console.log('TEST strict metadata');
      const strict=await submit();
      assert.ok(strict.results.every(x=>x.size_bytes!=null&&x.remote_modified!=null));
      assert.equal(await page.locator('.compact-results li').count(),strict.results.length);
      await page.getByLabel('Incluir archivos con metadatos desconocidos').check();
      await page.locator('#keyword').fill('java -javascript');
      const excluded=await submit();
      assert.ok(excluded.total>0);
      assert.ok(excluded.results.every(x=>/java/i.test(x.filename)&&!/javascript/i.test(x.filename)));
      console.log('PASS',viewport.width,viewport.height);
    }catch(e){
      console.error('FAILED viewport',viewport, 'URL',page.url());
      console.error('VISIBLE TEXT',(await page.locator('body').innerText()).slice(0,2000));
      throw e;
    }finally{await page.close();}
  }
}finally{await browser.close();}
