import { test, expect } from './fixtures';

test.describe('Text Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('Add and edit text', async ({ page }) => {
    await page.locator('text=Texts').first().click();
    await page.locator('text=Add text').first().click();
    
    // Properties panel should show up
    await expect(page.locator('text=Properties')).toBeVisible({ timeout: 10000 });
    
    // Check for font family or size inputs
    // Assuming standard labels
  });
});
