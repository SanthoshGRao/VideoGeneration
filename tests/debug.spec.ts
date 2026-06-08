import { test, expect } from '@playwright/test';
import * as fs from 'fs';

test('debug editor DOM', async ({ page }) => {
  await page.goto('http://localhost:3000/test-editor');
  await page.waitForTimeout(5000); // Wait for everything to settle
  
  const html = await page.content();
  fs.writeFileSync('debug-dom.html', html);
  
  const consoleLogs: string[] = [];
  page.on('console', msg => consoleLogs.push(msg.text()));
  
  await page.waitForTimeout(1000);
  fs.writeFileSync('debug-console.txt', consoleLogs.join('\n'));
});
