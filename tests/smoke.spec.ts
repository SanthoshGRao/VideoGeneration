import { test, expect } from './fixtures';

test.describe('Smoke Test - Environment Health', () => {
  test('Verify editor loads and renders core components without crashing', async ({ page }) => {
    // 1. Launch browser & 2. Open editor route
    await page.goto('/');

    // 3. Wait for hydration
    // By waiting for a React-managed interactive element to appear and be stable
    const sidebar = page.locator('text=Uploads').first();
    await expect(sidebar).toBeVisible({ timeout: 15000 });

    // 4. Confirm page title
    // Assume standard Next.js default or "Video Editor" depending on actual title
    // Let's just ensure it's not a Next.js error page
    const title = await page.title();
    expect(title.length).toBeGreaterThan(0);
    expect(title).not.toContain('404');
    expect(title).not.toContain('500');

    // 5. Confirm sidebar exists
    const uploadsTab = page.locator('text=Uploads').first();
    await expect(uploadsTab).toBeVisible();

    // 6. Confirm canvas exists
    const canvas = page.locator('#designcombo-canvas-container').first();
    await expect(canvas).toBeVisible();

    // 7. Confirm timeline exists
    const timeline = page.locator('#designcombo-timeline-container').first();
    await expect(timeline).toBeVisible();
  });
});
