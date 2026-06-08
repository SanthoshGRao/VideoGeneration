import { test, expect } from './fixtures';

test.describe('Visual Regression', () => {
  test('Sidebar snapshot', async ({ page }) => {
    await page.goto('/');
    // Wait for the app to load
    await expect(page.locator('text=Uploads').first()).toBeVisible({ timeout: 15000 });
    
    const sidebar = page.locator('.w-\\[72px\\]').first(); // MenuList width or fallback to left div
    // We'll just screenshot the page to ensure we capture the editor
    await expect(page).toHaveScreenshot('editor-sidebar-layout.png', { maxDiffPixels: 100 });
  });
});
