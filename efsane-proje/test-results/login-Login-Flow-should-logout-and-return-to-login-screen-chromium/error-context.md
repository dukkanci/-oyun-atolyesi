# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: login.spec.js >> Login Flow >> should logout and return to login screen
- Location: e2e\login.spec.js:54:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator:  locator('#s-login')
Expected: visible
Received: hidden
Timeout:  5000ms

Call log:
  - Expect "toBeVisible" locator('#s-login') with timeout 5000ms
  - waiting for locator('#s-login')
    14 × locator resolved to <section hidden="" id="s-login" class="gate">…</section>
       - unexpected value "hidden"

```

```yaml
- link "Ana içeriğe atla":
  - /url: "#main-content"
- heading "Hoş Geldiniz, logoutuser!" [level=1]
- paragraph: Atölyelerinizi görmek ve yönetmek için lobiyi açın.
- button "Lobi Listele"
- button "Çıkış Yap"
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('Login Flow', () => {
  4  |   test.beforeEach(async ({ page }) => {
  5  |     await page.goto('/');
  6  |     await page.evaluate(() => localStorage.clear());
  7  |     await page.reload();
  8  |   });
  9  | 
  10 |   test('should show login screen when no username stored', async ({ page }) => {
  11 |     await expect(page.locator('#s-login')).toBeVisible();
  12 |     await expect(page.locator('#lg-username')).toBeVisible();
  13 |     await expect(page.locator('button[type="submit"]')).toContainText('Giriş Yap');
  14 |   });
  15 | 
  16 |   test('should allow user to enter username and login', async ({ page }) => {
  17 |     await page.fill('#lg-username', 'testuser');
  18 |     await page.click('button[type="submit"]');
  19 | 
  20 |     // Should show welcome screen or lobby
  21 |     await Promise.race([
  22 |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  23 |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  24 |     ]);
  25 | 
  26 |     // Username should be stored
  27 |     const storedUsername = await page.evaluate(() => localStorage.getItem('atolye-username'));
  28 |     expect(storedUsername).toBe('testuser');
  29 |   });
  30 | 
  31 |   test('should show error for empty username', async ({ page }) => {
  32 |     await page.click('button[type="submit"]');
  33 |     await expect(page.locator('#lg-err')).toBeVisible();
  34 |   });
  35 | 
  36 |   test('should persist login across page reloads', async ({ page }) => {
  37 |     await page.fill('#lg-username', 'persistentuser');
  38 |     await page.click('button[type="submit"]');
  39 |     await Promise.race([
  40 |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  41 |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  42 |     ]);
  43 | 
  44 |     await page.reload();
  45 | 
  46 |     // Should not show login screen again
  47 |     await expect(page.locator('#s-login')).toBeHidden();
  48 |     await Promise.race([
  49 |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  50 |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  51 |     ]);
  52 |   });
  53 | 
  54 |   test('should logout and return to login screen', async ({ page }) => {
  55 |     await page.fill('#lg-username', 'logoutuser');
  56 |     await page.click('button[type="submit"]');
  57 |     await Promise.race([
  58 |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  59 |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  60 |     ]);
  61 | 
  62 |     // Click logout from welcome or lobby
  63 |     const logoutBtn = page.locator('#btn-logout-welcome, #btn-logout-lobby, #btn-logout').first();
  64 |     await logoutBtn.click();
  65 | 
  66 |     // Should return to login
> 67 |     await expect(page.locator('#s-login')).toBeVisible({ timeout: 5000 });
     |                                            ^ Error: expect(locator).toBeVisible() failed
  68 |   });
  69 | });
```