# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive.spec.js >> Orientation Changes >> should handle portrait to landscape on mobile
- Location: e2e\responsive.spec.js:78:3

# Error details

```
TimeoutError: page.click: Timeout 10000ms exceeded.
Call log:
  - waiting for locator('#btn-create-workshop')
    - locator resolved to <button type="button" class="btn primary" id="btn-create-workshop">Yeni Atölye Oluştur</button>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <button type="button" class="btn ghost" id="btn-cancel-join">İptal</button> from <dialog class="modal-overlay" id="join-workshop-modal">…</dialog> subtree intercepts pointer events
    - retrying click action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <button type="button" class="btn ghost" id="btn-cancel-join">İptal</button> from <dialog class="modal-overlay" id="join-workshop-modal">…</dialog> subtree intercepts pointer events
    - retrying click action
      - waiting 100ms
    19 × waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <button type="button" class="btn ghost" id="btn-cancel-join">İptal</button> from <dialog class="modal-overlay" id="join-workshop-modal">…</dialog> subtree intercepts pointer events
     - retrying click action
       - waiting 500ms

```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - link "Ana içeriğe atla" [ref=f1e2] [cursor=pointer]:
    - /url: "#main-content"
  - generic [ref=f1e4]:
    - generic [ref=f1e5]:
      - heading "Oyun Atölyesi" [level=1] [ref=f1e6]
      - generic [ref=f1e7]:
        - generic [ref=f1e8]: orientationuser
        - button "Çıkış" [ref=f1e9] [cursor=pointer]
    - generic [ref=f1e10]:
      - generic [ref=f1e11]:
        - heading "Tüm Atölyeler" [level=2] [ref=f1e12]
        - generic [ref=f1e13]: Henüz atölye yok. Yeni atölye oluşturun.
      - generic [ref=f1e15]:
        - button "Yeni Atölye Oluştur" [ref=f1e16] [cursor=pointer]
        - button "Davet Kodu ile Katıl" [ref=f1e17] [cursor=pointer]
        - button "🔄 Yenile" [ref=f1e18] [cursor=pointer]
    - dialog [ref=f1e19]:
      - generic [ref=f1e20]:
        - generic [ref=f1e21]:
          - heading "Yeni Atölye Oluştur" [level=3] [ref=f1e22]
          - button "Kapat" [ref=f1e23] [cursor=pointer]: ×
        - generic [ref=f1e24]:
          - generic [ref=f1e25]: Atölye Adı
          - textbox "Atölye Adı" [ref=f1e26]:
            - /placeholder: ör. Proje Fener
          - paragraph [ref=f1e27]
          - button "Oluştur" [ref=f1e28] [cursor=pointer]
          - button "İptal" [ref=f1e29] [cursor=pointer]
    - dialog [ref=f1e30]:
      - generic [ref=f1e31]:
        - generic [ref=f1e32]:
          - heading "Davet Kodu ile Katıl" [level=3] [ref=f1e33]
          - button "Kapat" [ref=f1e34] [cursor=pointer]: ×
        - generic [ref=f1e35]:
          - generic [ref=f1e36]: Davet Kodu
          - textbox "Davet Kodu" [ref=f1e37]:
            - /placeholder: ör. a1b2c3d4e5f6
          - paragraph [ref=f1e38]
          - button "Katıl" [ref=f1e39] [cursor=pointer]
          - button "İptal" [ref=f1e40] [cursor=pointer]
```

# Test source

```ts
  1   | import { test, expect, devices } from '@playwright/test';
  2   | 
  3   | // Test on different viewport sizes
  4   | const viewports = [
  5   |   { name: 'Mobile', width: 375, height: 667 },
  6   |   { name: 'Tablet', width: 768, height: 1024 },
  7   |   { name: 'Desktop', width: 1320, height: 800 },
  8   | ];
  9   | 
  10  | for (const viewport of viewports) {
  11  |   test.describe(`Responsive: ${viewport.name} (${viewport.width}x${viewport.height})`, () => {
  12  |     test.use({ viewport: { width: viewport.width, height: viewport.height } });
  13  | 
  14  |     test.beforeEach(async ({ page }) => {
  15  |       await page.goto('/');
  16  |       await page.evaluate(() => localStorage.clear());
  17  |       await page.reload();
  18  | 
  19  |       await page.fill('#lg-username', `resp${viewport.name.toLowerCase()}user`);
  20  |       await page.click('button[type="submit"]');
  21  | 
  22  |       // Wait for welcome or lobby
  23  |       await Promise.race([
  24  |         page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  25  |         page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  26  |       ]);
  27  | 
  28  |       if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  29  |         await page.click('#btn-open-lobby');
  30  |       }
  31  |       await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  32  | 
  33  |       await page.click('#btn-create-workshop');
  34  |       await page.fill('#cw-game', `Responsive ${viewport.name} Test`);
  35  |       await page.click('#create-workshop-modal button[type="submit"]');
  36  |       await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  37  |     });
  38  | 
  39  |     test('should display header correctly', async ({ page }) => {
  40  |       await expect(page.locator('.top')).toBeVisible();
  41  |       await expect(page.locator('#game-name')).toBeVisible();
  42  |     });
  43  | 
  44  |     test('should display note form', async ({ page }) => {
  45  |       await expect(page.locator('#f-new')).toBeVisible();
  46  |       await expect(page.locator('#nw-title')).toBeVisible();
  47  |       await expect(page.locator('#nw-editor')).toBeVisible();
  48  |     });
  49  | 
  50  |     test('should display note cards grid', async ({ page }) => {
  51  |       // Create a note first
  52  |       await page.fill('#nw-title', 'Responsive Test Note');
  53  |       await page.fill('#nw-editor', 'Test content for responsive layout');
  54  |       await page.click('#nw-kinds .chip:has-text("Fikir")');
  55  |       await page.click('#nw-submit');
  56  |       await expect(page.locator('.card:has-text("Responsive Test Note")')).toBeVisible({ timeout: 3000 });
  57  | 
  58  |       // Check cards container
  59  |       await expect(page.locator('.cards')).toBeVisible();
  60  |     });
  61  | 
  62  |     test('should handle chat tab on mobile', async ({ page }) => {
  63  |       await page.click('#tab-chat');
  64  |       await expect(page.locator('#chat')).toBeVisible();
  65  |       await expect(page.locator('#chat-in')).toBeVisible();
  66  |       await expect(page.locator('#f-chat button[type="submit"]')).toBeVisible();
  67  |     });
  68  | 
  69  |     test('should handle settings modal', async ({ page }) => {
  70  |       await page.click('#btn-settings');
  71  |       await expect(page.locator('#pop-settings')).toBeVisible();
  72  |       await expect(page.locator('#st-game')).toBeVisible();
  73  |     });
  74  |   });
  75  | }
  76  | 
  77  | test.describe('Orientation Changes', () => {
  78  |   test('should handle portrait to landscape on mobile', async ({ page }) => {
  79  |     await page.setViewportSize({ width: 375, height: 667 });
  80  |     await page.goto('/');
  81  |     await page.evaluate(() => localStorage.clear());
  82  |     await page.reload();
  83  | 
  84  |     await page.fill('#lg-username', 'orientationuser');
  85  |     await page.click('button[type="submit"]');
  86  |     await Promise.race([
  87  |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  88  |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  89  |     ]);
  90  | 
  91  |     if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  92  |       await page.click('#btn-open-lobby');
  93  |     }
  94  |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  95  | 
> 96  |     await page.click('#btn-create-workshop');
      |                ^ TimeoutError: page.click: Timeout 10000ms exceeded.
  97  |     await page.fill('#cw-game', 'Orientation Test');
  98  |     await page.click('#create-workshop-modal button[type="submit"]');
  99  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  100 | 
  101 |     // Rotate to landscape
  102 |     await page.setViewportSize({ width: 667, height: 375 });
  103 |     await page.waitForTimeout(500);
  104 | 
  105 |     // App should still be functional
  106 |     await expect(page.locator('#s-app')).toBeVisible();
  107 |     await expect(page.locator('#f-new')).toBeVisible();
  108 |   });
  109 | });
  110 | 
  111 | test.describe('Safe Area Insets', () => {
  112 |   test('should respect safe area on notched devices', async ({ page }) => {
  113 |     // Simulate iPhone X-style notch
  114 |     await page.addInitScript(() => {
  115 |       CSS.supports = new Proxy(CSS.supports, {
  116 |         apply(target, thisArg, args) {
  117 |           if (args[0]?.includes('env(safe-area-inset')) return true;
  118 |           return target.apply(thisArg, args);
  119 |         }
  120 |       });
  121 |     });
  122 | 
  123 |     await page.setViewportSize({ width: 375, height: 812 });
  124 |     await page.goto('/');
  125 |     await page.evaluate(() => localStorage.clear());
  126 |     await page.reload();
  127 | 
  128 |     await page.fill('#lg-username', 'safeuser');
  129 |     await page.click('button[type="submit"]');
  130 |     await Promise.race([
  131 |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  132 |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  133 |     ]);
  134 | 
  135 |     if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  136 |       await page.click('#btn-open-lobby');
  137 |     }
  138 |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  139 | 
  140 |     await page.click('#btn-create-workshop');
  141 |     await page.fill('#cw-game', 'Safe Area Test');
  142 |     await page.click('#create-workshop-modal button[type="submit"]');
  143 |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  144 | 
  145 |     // Check top bar has safe area padding
  146 |     const topBar = page.locator('.top');
  147 |     const paddingTop = await topBar.evaluate(el => getComputedStyle(el).paddingTop);
  148 |     expect(paddingTop).toBeTruthy();
  149 |   });
  150 | });
```