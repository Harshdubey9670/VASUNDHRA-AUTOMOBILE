import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: 'http://localhost:5179',
    trace: 'retain-on-failure',
    acceptDownloads: true,
    ...devices['Desktop Chrome'],
    channel: 'chrome',
  },
  webServer: [
    {
      command:
        'NODE_ENV=test PORT=5055 MONGODB_URI=mongodb://localhost:27017/autodesk_e2e CORS_ORIGIN=http://localhost:5179 RATE_LIMIT_MAX_REQUESTS=5000 LOGIN_RATE_LIMIT_MAX=100 OWNER_BOOTSTRAP_SECRET=autodesk_owner_bootstrap_secret_sultanpur_2026 npm run dev:api',
      url: 'http://localhost:5055/health/live',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command:
        'VITE_PORT=5179 VITE_API_BASE_URL=/api/v1 VITE_API_PROXY_TARGET=http://localhost:5055 npm run dev --workspace=@autodesk/web -- --port 5179',
      url: 'http://localhost:5179',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
