const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/test-editor');
  await page.waitForSelector('text=Uploads');
  const html = await page.evaluate(() => document.body.innerHTML);
  console.log('Includes sidebar-uploads-btn:', html.includes('sidebar-uploads-btn'));
  console.log('Includes data-testid:', html.includes('data-testid'));
  await browser.close();
})();
