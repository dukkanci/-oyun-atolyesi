# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: login.spec.js >> Login Flow >> should show login screen when no username stored
- Location: e2e\login.spec.js:10:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('button[type="submit"]')
Expected substring: "Giriş Yap"
Error: strict mode violation: locator('button[type="submit"]') resolved to 8 elements:
    1) <button type="submit" class="btn primary">Giriş Yap</button> aka getByRole('button', { name: 'Giriş Yap' })
    2) <button type="submit" class="btn primary">Oluştur</button> aka getByText('Oluştur', { exact: true })
    3) <button type="submit" class="btn primary">Katıl</button> aka locator('#f-join-workshop').getByText('Katıl')
    4) <button class="btn" type="submit">Adı kaydet</button> aka getByText('Adı kaydet')
    5) <button type="submit" id="nw-submit" class="btn primary">Notu ekle</button> aka getByText('Notu ekle', { exact: true })
    6) <button type="submit" class="btn primary">Gönder</button> aka getByText('Gönder', { exact: true })
    7) <button type="submit" class="btn primary">Güncellemeyi yayınla</button> aka getByText('Güncellemeyi yayınla')
    8) <button type="submit" id="bd-submit" class="btn primary">Sürümü yükle</button> aka getByText('Sürümü yükle')

Call log:
  - Expect "toContainText" locator('button[type="submit"]') with timeout 5000ms
  - waiting for locator('button[type="submit"]')

```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - link "Ana içeriğe atla" [ref=f1e2] [cursor=pointer]:
    - /url: "#main-content"
  - generic [ref=f1e4]:
    - heading "Oyun Atölyesi" [level=1] [ref=f1e10]
    - paragraph [ref=f1e11]: Kullanıcı adınızı girip atölyeye girin.
    - generic [ref=f1e12]:
      - generic [ref=f1e13]: Kullanıcı adı
      - textbox "Kullanıcı adı" [ref=f1e14]:
        - /placeholder: ör. oyuncu1
      - paragraph [ref=f1e15]
      - button "Giriş Yap" [ref=f1e16] [cursor=pointer]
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
> 13 |     await expect(page.locator('button[type="submit"]')).toContainText('Giriş Yap');
     |                                                         ^ Error: expect(locator).toContainText(expected) failed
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
  67 |     await expect(page.locator('#s-login')).toBeVisible({ timeout: 5000 });
  68 |   });
  69 | });
```