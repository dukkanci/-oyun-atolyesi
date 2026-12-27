import { test, expect } from '@playwright/test';

test.describe('Login Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('should show email login screen when no account session exists', async ({ page }) => {
    await expect(page.locator('#s-login')).toBeVisible();
    await expect(page.locator('#lg-email')).toBeVisible();
    // Use specific selector for login form submit button
    await expect(page.locator('#f-login button[type="submit"]')).toContainText('Giriş Yap');
  });

  test('should allow a guest to enter an email and continue', async ({ page }) => {
    await page.fill('#lg-email', 'testuser@example.test');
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

  test('should require an email address', async ({ page }) => {
    await page.click('#f-login button[type="submit"]');
    await expect(page.locator('#lg-err')).toBeVisible();
  });

  test('should persist login across page reloads', async ({ page }) => {
    await page.fill('#lg-email', 'persistentuser@example.test');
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

  test('should logout from the welcome screen and return to login', async ({ page }) => {
    await page.fill('#lg-email', 'logoutuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 });
    await page.click('#btn-logout-welcome');

    await expect(page.locator('#s-login')).toBeVisible({ timeout: 5000 });
  });

  test('should open email registration with the guest username prefilled', async ({ page }) => {
    await page.fill('#lg-email', 'guestname@example.test');
    await page.click('#f-login button[type="submit"]');
    await page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 });
    const welcomeButtons = await page.locator('#s-welcome .gate-card > button').evaluateAll(buttons =>
      buttons.map(button => button.id)
    );
    expect(welcomeButtons.indexOf('btn-account-register-welcome'))
      .toBe(welcomeButtons.indexOf('btn-open-lobby') + 1);
    await page.click('#btn-account-register-welcome');

    await expect(page.locator('#f-register')).toBeVisible();
    await expect(page.locator('#rg-email')).toHaveAttribute('type', 'email');
    await expect(page.locator('#rg-username')).toHaveValue('guestname');
    await expect(page.locator('#rg-username')).toBeEditable();
  });

  test('should reject mismatched registration passwords', async ({ page }) => {
    await page.fill('#lg-email', 'guestname@example.test');
    await page.click('#f-login button[type="submit"]');
    await page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 });
    await page.click('#btn-account-register-welcome');
    await page.fill('#rg-email', 'account@example.test');
    await page.fill('#rg-username', 'customname');
    await page.fill('#rg-password', 'first-password');
    await page.fill('#rg-password-confirm', 'different-password');
    await page.click('#f-register button[type="submit"]');

    await expect(page.locator('#rg-err')).toHaveText('Şifreler eşleşmiyor.');
  });
});