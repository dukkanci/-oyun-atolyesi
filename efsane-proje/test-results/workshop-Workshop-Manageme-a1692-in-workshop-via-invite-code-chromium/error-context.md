# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: workshop.spec.js >> Workshop Management >> should join workshop via invite code
- Location: e2e\workshop.spec.js:82:3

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
      - <div class="modal">…</div> from <dialog class="modal-overlay" id="join-workshop-modal">…</dialog> subtree intercepts pointer events
    - retrying click action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div class="modal">…</div> from <dialog class="modal-overlay" id="join-workshop-modal">…</dialog> subtree intercepts pointer events
    - retrying click action
      - waiting 100ms
    19 × waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <div class="modal">…</div> from <dialog class="modal-overlay" id="join-workshop-modal">…</dialog> subtree intercepts pointer events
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
        - generic [ref=f1e8]: workshopuser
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
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | test.describe('Workshop Management', () => {
  4   |   test.beforeEach(async ({ page }) => {
  5   |     await page.goto('/');
  6   |     await page.evaluate(() => localStorage.clear());
  7   |     await page.reload();
  8   | 
  9   |     // Login first
  10  |     await page.fill('#lg-username', 'workshopuser');
  11  |     await page.click('button[type="submit"]');
  12  | 
  13  |     // Wait for welcome or lobby
  14  |     await Promise.race([
  15  |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  16  |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  17  |     ]);
  18  | 
  19  |     // If welcome screen, go to lobby
  20  |     if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  21  |       await page.click('#btn-open-lobby');
  22  |     }
  23  |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  24  |   });
  25  | 
  26  |   // Helper to close any open modals/dialogs
  27  |   async function closeModals(page) {
  28  |     const modalIds = [
  29  |       '#create-workshop-modal',
  30  |       '#join-workshop-modal',
  31  |       '#pop-settings',
  32  |       '#poll-pop',
  33  |       '#emoji-pop',
  34  |       '#replybar',
  35  |       '#chat-att'
  36  |     ];
  37  |     for (const id of modalIds) {
  38  |       const modal = page.locator(id);
  39  |       if (await modal.isVisible({ timeout: 500 }).catch(() => false)) {
  40  |         const closeBtn = modal.locator('.modal-close, button:has-text("İptal"), button:has-text("Cancel"), button:has-text("Kapat")');
  41  |         if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
  42  |           await closeBtn.click();
  43  |         } else {
  44  |           await page.keyboard.press('Escape');
  45  |         }
  46  |         await page.waitForTimeout(100);
  47  |       }
  48  |     }
  49  |     await page.keyboard.press('Escape');
  50  |     await page.waitForTimeout(100);
  51  |   }
  52  | 
  53  |   test('should create a new workshop', async ({ page }) => {
  54  |     await page.click('#btn-create-workshop');
  55  |     await expect(page.locator('#create-workshop-modal')).toBeVisible();
  56  | 
  57  |     await page.fill('#cw-game', 'Test Oyun Atölyesi');
  58  |     await page.click('#create-workshop-modal button[type="submit"]');
  59  | 
  60  |     // Should switch to the new workshop
  61  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  62  |     await expect(page.locator('#game-name')).toContainText('Test Oyun Atölyesi');
  63  |   });
  64  | 
  65  |   test('should show workshop in lobby list', async ({ page }) => {
  66  |     await page.click('#btn-create-workshop');
  67  |     await page.fill('#cw-game', 'Lobi Test Atölyesi');
  68  |     await page.click('#create-workshop-modal button[type="submit"]');
  69  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  70  | 
  71  |     // Go back to lobby - navigate via settings
  72  |     await page.click('#btn-settings');
  73  |     await expect(page.locator('#pop-settings')).toBeVisible();
  74  |     await page.click('#btn-logout-lobby');
  75  |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  76  | 
  77  |     // Verify it's in the list by checking localStorage
  78  |     const workshops = await page.evaluate(() => JSON.parse(localStorage.getItem('atolye-workshops') || '[]'));
  79  |     expect(workshops.some(w => w.game === 'Lobi Test Atölyesi')).toBeTruthy();
  80  |   });
  81  | 
  82  |   test('should join workshop via invite code', async ({ page, context }) => {
  83  |     // Create first workshop and get invite code
> 84  |     await page.click('#btn-create-workshop');
      |                ^ TimeoutError: page.click: Timeout 10000ms exceeded.
  85  |     await page.fill('#cw-game', 'Invite Test Atölyesi');
  86  |     await page.click('#create-workshop-modal button[type="submit"]');
  87  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  88  | 
  89  |     // Open settings to get invite code
  90  |     await page.click('#btn-settings');
  91  |     await expect(page.locator('#pop-settings')).toBeVisible();
  92  |     await page.click('#btn-generate-invite');
  93  |     const inviteCode = await page.locator('#inv-link-value').textContent();
  94  |     await page.click('#pop-settings .modal-close, #btn-settings'); // Close settings
  95  | 
  96  |     // Open new browser context (simulate another user)
  97  |     const page2 = await context.newPage();
  98  |     await page2.goto('/');
  99  |     await page2.evaluate(() => localStorage.clear());
  100 |     await page2.reload();
  101 | 
  102 |     await page2.fill('#lg-username', 'inviteeuser');
  103 |     await page2.click('button[type="submit"]');
  104 |     await Promise.race([
  105 |       page2.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  106 |       page2.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  107 |     ]);
  108 | 
  109 |     if (await page2.locator('#s-welcome:not([hidden])').isVisible()) {
  110 |       await page2.click('#btn-open-lobby');
  111 |     }
  112 |     await expect(page2.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  113 | 
  114 |     // Join via invite code
  115 |     await page2.click('#btn-join-workshop');
  116 |     await expect(page2.locator('#join-workshop-modal')).toBeVisible();
  117 |     await page2.fill('#jw-code', inviteCode.trim());
  118 |     await page2.click('#join-workshop-modal button[type="submit"]');
  119 | 
  120 |     // Should join the workshop
  121 |     await expect(page2.locator('#s-app')).toBeVisible({ timeout: 5000 });
  122 |     await expect(page2.locator('#game-name')).toContainText('Invite Test Atölyesi');
  123 | 
  124 |     await page2.close();
  125 |   });
  126 | });
```