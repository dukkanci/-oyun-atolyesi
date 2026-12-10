import { test, expect } from '@playwright/test';

test.describe('Login Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('should show login screen when no username stored', async ({ page }) => {
    await expect(page.locator('#s-login')).toBeVisible();
    await expect(page.locator('#lg-username')).toBeVisible();
    // Use specific selector for login form submit button
    await expect(page.locator('#f-login button[type="submit"]')).toContainText('Giriş Yap');
  });

  test('should allow user to enter username and login', async ({ page }) => {
    await page.fill('#lg-username', 'testuser');
    await page.click('#f-login button[type="submit"]');

    // Should show welcome screen or lobby
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    // Username should be stored
    const storedUsername = await page.evaluate(() => localStorage.getItem('atolye-username'));
    expect(storedUsername).toBe('testuser');
  });

  test('should show error for empty username', async ({ page }) => {
    await page.click('#f-login button[type="submit"]');
    await expect(page.locator('#lg-err')).toBeVisible();
  });

  test('should persist login across page reloads', async ({ page }) => {
    await page.fill('#lg-username', 'persistentuser');
    await page.click('#f-login button[type="submit"]');
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    await page.reload();

    // Wait for welcome or lobby to appear (boot process completes)
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);
    // Login should be hidden now
    await expect(page.locator('#s-login')).toBeHidden();
  });

  test('should logout and return to login screen', async ({ page }) => {
    await page.fill('#lg-username', 'logoutuser');
    await page.click('#f-login button[type="submit"]');
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    // Click logout from welcome or lobby
    const logoutBtn = page.locator('#btn-logout-welcome, #btn-logout-lobby, #btn-logout').first();
    await logoutBtn.click();

    // Should return to login
    await expect(page.locator('#s-login')).toBeVisible({ timeout: 5000 });
  });
});