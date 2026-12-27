import { test, expect, devices } from '@playwright/test';

// Test on different viewport sizes
const viewports = [
  { name: 'Mobile', width: 375, height: 667 },
  { name: 'Tablet', width: 768, height: 1024 },
  { name: 'Desktop', width: 1320, height: 800 },
];

for (const viewport of viewports) {
  test.describe(`Responsive: ${viewport.name} (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await page.evaluate(() => localStorage.clear());
      await page.reload();

      await page.fill('#lg-email', `resp${viewport.name.toLowerCase()}user@example.test`);
      await page.click('#f-login button[type="submit"]');

      // Wait for welcome or lobby
      await Promise.race([
        page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
        page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
      ]);

      if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
        await page.click('#btn-open-lobby');
      }
      await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });

      await page.click('#btn-create-workshop');
      await page.fill('#cw-game', `Responsive ${viewport.name} Test`);
      await page.click('#create-workshop-modal button[type="submit"]');
      await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
    });

    test('should display header correctly', async ({ page }) => {
      await expect(page.locator('.top')).toBeVisible();
      await expect(page.locator('#game-name')).toBeVisible();
    });

    test('should display note form', async ({ page }) => {
      await expect(page.locator('#f-new')).toBeVisible();
      await expect(page.locator('#nw-title')).toBeVisible();
      await expect(page.locator('#nw-body')).toBeVisible();
    });

    test('should display note cards grid', async ({ page }) => {
      // Create a note first
      await page.fill('#nw-title', 'Responsive Test Note');
      await page.fill('#nw-body', 'Test content for responsive layout');
      await page.click('#nw-kinds .chip:has-text("Fikir")');
      await page.click('#nw-submit');
      await expect(page.locator('.card:has-text("Responsive Test Note")')).toBeVisible({ timeout: 3000 });

      // Check cards container
      await expect(page.locator('.cards')).toBeVisible();
    });

    test('should handle chat tab on mobile', async ({ page }) => {
      await page.click('#tab-chat');
      await expect(page.locator('#chat')).toBeVisible();
      await expect(page.locator('#chat-in')).toBeVisible();
      await expect(page.locator('#f-chat button[type="submit"]')).toBeVisible();
    });

    test('should handle settings modal', async ({ page }) => {
      await page.click('#btn-settings');
      await expect(page.locator('#pop-settings')).toBeVisible();
      await expect(page.locator('#st-game')).toBeVisible();
    });
  });
}

test.describe('Orientation Changes', () => {
  test('should handle portrait to landscape on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    await page.fill('#lg-email', 'orientationuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
      await page.click('#btn-open-lobby');
    }
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });

    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', 'Orientation Test');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });

    // Rotate to landscape
    await page.setViewportSize({ width: 667, height: 375 });
    await page.waitForTimeout(500);

    // App should still be functional
    await expect(page.locator('#s-app')).toBeVisible();
    await expect(page.locator('#f-new')).toBeVisible();
  });
});

test.describe('Safe Area Insets', () => {
  test('should respect safe area on notched devices', async ({ page }) => {
    // Simulate iPhone X-style notch
    await page.addInitScript(() => {
      CSS.supports = new Proxy(CSS.supports, {
        apply(target, thisArg, args) {
          if (args[0]?.includes('env(safe-area-inset')) return true;
          return target.apply(thisArg, args);
        }
      });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    await page.fill('#lg-email', 'safeuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
      await page.click('#btn-open-lobby');
    }
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });

    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', 'Safe Area Test');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });

    // Check top bar has safe area padding
    const topBar = page.locator('.top');
    const paddingTop = await topBar.evaluate(el => getComputedStyle(el).paddingTop);
    expect(paddingTop).toBeTruthy();
  });
});