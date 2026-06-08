import { test as base } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    
    page.on('console', msg => {
      const text = msg.text();
      if (msg.type() === 'error' && !text.includes('404 (Not Found)') && !text.includes('Failed to fetch voices') && !text.includes('Failed to fetch SFX') && !text.includes('Failed to fetch music')) {
        errors.push(`Console Error: ${text}`);
      }
      if (text.includes('Warning: React')) {
        errors.push(`React Warning: ${text}`);
      }
      if (text.includes('Warning: Each child in a list should have a unique "key" prop')) {
        errors.push(`Missing Key Warning: ${text}`);
      }
      if (text.includes('Hydration failed') || text.includes('Text content does not match server-rendered HTML')) {
        errors.push(`Hydration Warning: ${text}`);
      }
    });

    // Track unhandled exceptions
    page.on('pageerror', exception => {
      errors.push(`Uncaught Exception: ${exception.message}\nStack: ${exception.stack}`);
    });

    // Track failed network requests
    page.on('requestfailed', request => {
      const url = request.url();
      const errorText = request.failure()?.errorText || '';
      if (url.includes('_next/static/chunks') && errorText.includes('ERR_ABORTED')) {
        return; // Ignore flaky Next.js chunk fetch aborts during dev mode
      }
      errors.push(`Failed Request: ${url} - ${errorText}`);
    });

    // Track bad HTTP responses
    page.on('response', response => {
      const status = response.status();
      // Ignore 404s for specific Next.js dev server hot-reload files or mock test APIs
      if (status === 404 && !response.url().includes('webpack') && !response.url().includes('/api/')) {
        errors.push(`404 Not Found: ${response.url()}`);
      }
      if (status >= 500) {
        errors.push(`Server Error ${status}: ${response.url()}`);
      }
    });

    await use(page);

    if (errors.length > 0) {
      throw new Error(`Test failed due to the following errors/warnings:\n${errors.join('\n')}`);
    }
  },
});

export { expect } from '@playwright/test';
