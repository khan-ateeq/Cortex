import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:3200' },
  webServer: { command: 'npx next start -p 3200', url: 'http://localhost:3200/api/health', timeout: 180_000, reuseExistingServer: true },
});
