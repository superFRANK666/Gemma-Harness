import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Exercise the desktop layout with WebKit without requiring it in Chromium-only CI.
export default defineConfig({
  ...base,
  projects: [{ name: 'webkit', use: { browserName: 'webkit', viewport: { width: 1480, height: 940 } } }],
});
