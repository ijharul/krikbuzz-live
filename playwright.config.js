import { defineConfig } from '@playwright/test';

const externalUrl = process.env.E2E_URL?.trim();
const baseURL = externalUrl || 'http://127.0.0.1:4000';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  workers: 1,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'desktop',
      use: {
        viewport: { width: 1440, height: 900 }
      }
    },
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true
      }
    }
  ],
  ...(externalUrl
    ? {}
    : {
        webServer: {
          command: 'node server/src/index.js',
          url: 'http://127.0.0.1:4000/api/health',
          timeout: 120_000,
          reuseExistingServer: !process.env.CI,
          env: {
            ...process.env,
            USE_IN_MEMORY_MONGO: 'true',
            JWT_SECRET: 'e2e-local-secret-at-least-32-chars',
            LLM_PROVIDER: 'fallback',
            DEMO_BALL_INTERVAL_MS: '1500',
            NODE_ENV: 'test',
            PORT: '4000'
          }
        }
      })
});
