import { test, expect } from './fixtures';

test.describe('Sidebar Functionality', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the unauthenticated test editor route
    await page.goto('/test-editor');
    // Wait for the MediaSidebar or MenuList to mount
    await expect(page.getByTestId('sidebar-uploads-btn')).toBeVisible({ timeout: 10000 });
  });

  const tools = [
    { id: 'uploads', name: 'Uploads' },
    { id: 'layers', name: 'Layers' },
    { id: 'texts', name: 'Texts' },
    { id: 'videos', name: 'Videos' },
    { id: 'captions', name: 'Captions' },
    { id: 'images', name: 'Images' },
    { id: 'audio', name: 'Audio' },
    { id: 'transitions', name: 'Transitions' },
    { id: 'ai-voice', name: 'AI Voice' },
    { id: 'sfx', name: 'SFX' }
  ];

  for (const tool of tools) {
    test(`Verify ${tool.name} panel opens and displays content`, async ({ page }) => {
      // Find the menu item by its stable data-testid
      const button = page.getByTestId(`sidebar-${tool.id}-btn`);
      await button.click();

      // Ensure the corresponding panel renders expected content by checking the panel testid
      const panel = page.getByTestId(`panel-${tool.id}`);
      await expect(panel).toBeVisible();

      // Ensure no runtime errors were captured by the fixture (this is automatic)
    });
  }
});
