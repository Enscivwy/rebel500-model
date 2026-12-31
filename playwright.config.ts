import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke, flow and accessibility tests against the production build. Headless
 * Chromium draws WebGL with SwiftShader on the CPU, so the 3D checks are few and
 * run one at a time. Set NO_PROXY=127.0.0.1 where an HTTP proxy is configured.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4310',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        launchOptions: {
          args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
        },
      },
    },
  ],
  webServer: {
    // The e2e configuration leaves public/models out of the build, so the tests use the fixture.
    command: 'npx ng build --configuration production,e2e && node e2e/serve.mjs',
    url: 'http://127.0.0.1:4310',
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
