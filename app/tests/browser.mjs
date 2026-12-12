import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:3000';
const file = {
  filename: 'Java Linux.pdf', url: 'https://elhacker.info/cursos/java.pdf',
  directory: 'https://elhacker.info/cursos/', extension: 'pdf', size_bytes: 4096,
  remote_modified: '2025-01-02T00:00:00Z',
};
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const downloads = new Map();
      const createObjectURL = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => {
        const url = createObjectURL(blob);
        downloads.set(url, blob);
        return url;
      };
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        const blob = downloads.get(this.href);
        if (!this.download || !blob) return click.call(this);
        blob.text().then(content => { window.crawlerTestExport = { name: this.download, content }; });
      };
    });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/stats') return route.fulfill({ json: { files: 1, directories: 1 } });
      if (url.pathname === '/api/search' && url.searchParams.get('q') === 'java linux') {
        return route.fulfill({ json: { results: [file], page: 1, total: 1, hasMore: false } });
      }
      if (url.pathname === '/api/search') return route.abort();
      return route.continue();
    });
    await page.goto(origin + '/?q=java+linux&extension=pdf&sort=name');
    await page.getByRole('link', { name: file.filename }).waitFor();
    assert.deepEqual(await page.locator('mark').allTextContents(), ['Java', 'Linux']);
    const favorite = page.getByRole('button', { name: 'Favorito: ' + file.filename, exact: true });
    await favorite.focus();
    await page.keyboard.press('Enter');
    assert.equal(await favorite.getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Seleccionar todos', exact: true }).click();
    assert.equal(await page.locator('.compact-results input:checked').count(), 1);
    await page.getByRole('button', { name: 'Exportar CSV (1)', exact: true }).click();
    await page.waitForFunction(() => window.crawlerTestExport);
    const exported = await page.evaluate(() => window.crawlerTestExport);
    assert.equal(exported.name, 'crawler-resultados.csv');
    assert.ok(exported.content.includes('"Java Linux.pdf"'));
    await page.getByText('Búsquedas guardadas', { exact: true }).click();
    await page.getByLabel('Nombre de la búsqueda').fill('Curso');
    await page.getByRole('button', { name: 'Guardar búsqueda', exact: true }).click();
    await page.getByText('Preferencias', { exact: true }).click();
    const row = page.locator('.compact-results li').first();
    const compactHeight = (await row.boundingBox()).height;
    if (width === 1440) assert.ok(compactHeight <= 75, 'Desktop compact row too tall: ' + compactHeight);
    await page.getByLabel('Densidad de resultados').selectOption('wide');
    await page.waitForFunction(() => document.querySelector('.app-container').dataset.density === 'wide');
    await page.waitForFunction(height => document.querySelector('.compact-results li').getBoundingClientRect().height > height, compactHeight);
    await page.waitForFunction(() => localStorage.getItem('crawler-density') === '"wide"');
    await page.getByLabel('Tema', { exact: true }).selectOption('dark');
    await page.waitForFunction(() => localStorage.getItem('crawler-theme') === '"dark"');
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.app-container').dataset.density === 'wide');
    await page.getByRole('button', { name: 'Favoritos', exact: true }).click();
    await page.getByLabel('Buscar favoritos').fill('Linux');
    await page.getByRole('link', { name: file.filename }).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByText('Búsquedas guardadas', { exact: true }).click();
    await page.getByRole('button', { name: 'Curso', exact: true }).click();
    await page.getByRole('heading', { name: 'Resultados', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
