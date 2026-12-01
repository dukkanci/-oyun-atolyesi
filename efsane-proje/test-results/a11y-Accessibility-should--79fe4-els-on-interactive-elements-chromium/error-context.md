# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y.spec.js >> Accessibility >> should have proper ARIA labels on interactive elements
- Location: e2e\a11y.spec.js:108:3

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
        - generic [ref=f1e8]: ariauser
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
  3   | test.describe('Accessibility', () => {
  4   |   test.beforeEach(async ({ page }) => {
  5   |     await page.goto('/');
  6   |     await page.evaluate(() => localStorage.clear());
  7   |     await page.reload();
  8   |   });
  9   | 
  10  |   // Helper to close any open modals/dialogs
  11  |   async function closeModals(page) {
  12  |     // Aggressively close all known modal dialogs by ID
  13  |     const modalIds = [
  14  |       '#create-workshop-modal',
  15  |       '#join-workshop-modal',
  16  |       '#pop-settings',
  17  |       '#poll-pop',
  18  |       '#emoji-pop',
  19  |       '#replybar',
  20  |       '#chat-att'
  21  |     ];
  22  |     for (const id of modalIds) {
  23  |       const modal = page.locator(id);
  24  |       if (await modal.isVisible({ timeout: 500 }).catch(() => false)) {
  25  |         // Try to find close button within modal
  26  |         const closeBtn = modal.locator('.modal-close, button:has-text("İptal"), button:has-text("Cancel"), button:has-text("Kapat")');
  27  |         if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
  28  |           await closeBtn.click();
  29  |         } else {
  30  |           await page.keyboard.press('Escape');
  31  |         }
  32  |         await page.waitForTimeout(100);
  33  |       }
  34  |     }
  35  |     // Also try Escape key globally
  36  |     await page.keyboard.press('Escape');
  37  |     await page.waitForTimeout(100);
  38  | 
  39  |     // Verify no modals are open
  40  |     const openModals = page.locator('dialog.modal-overlay[open], dialog.modal-overlay:not([hidden]), .modal-overlay[open]');
  41  |     if (await openModals.count() > 0) {
  42  |       await page.keyboard.press('Escape');
  43  |       await page.waitForTimeout(100);
  44  |     }
  45  |   }
  46  | 
  47  |   // Helper to wait for post-login screen (welcome or lobby)
  48  |   async function waitForPostLogin(page) {
  49  |     // Wait for either welcome or lobby to be visible
  50  |     await Promise.race([
  51  |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  52  |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  53  |     ]);
  54  |   }
  55  | 
  56  |   async function goToLobby(page) {
  57  |     await waitForPostLogin(page);
  58  |     // If welcome screen is shown, click to go to lobby
  59  |     if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  60  |       await page.click('#btn-open-lobby');
  61  |     }
  62  |     // Wait for lobby to be visible
  63  |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  64  |     // Close any modals that might have opened during navigation
  65  |     await closeModals(page);
  66  |   }
  67  | 
  68  |   async function createWorkshopAndEnterApp(page, workshopName) {
  69  |     await goToLobby(page);
  70  |     // Ensure no modals are open by pressing Escape
  71  |     await page.keyboard.press('Escape');
  72  |     await page.waitForTimeout(200);
> 73  |     await page.click('#btn-create-workshop');
      |                ^ TimeoutError: page.click: Timeout 10000ms exceeded.
  74  |     await page.fill('#cw-game', workshopName);
  75  |     // Close join-workshop-modal if it's still open before clicking submit
  76  |     await page.evaluate(() => {
  77  |       const modal = document.querySelector('#join-workshop-modal[open]');
  78  |       if (modal) modal.close();
  79  |     });
  80  |     await page.waitForTimeout(100);
  81  |     await page.click('#create-workshop-modal button[type="submit"]', { force: true });
  82  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  83  |   }
  84  | 
  85  |   test('should have proper heading hierarchy', async ({ page }) => {
  86  |     await page.fill('#lg-username', 'a11yuser');
  87  |     await page.click('button[type="submit"]');
  88  |     await createWorkshopAndEnterApp(page, 'A11y Test');
  89  | 
  90  |     // Check heading hierarchy
  91  |     const h1 = page.locator('h1');
  92  |     await expect(h1.first()).toBeVisible();
  93  | 
  94  |     const h2 = page.locator('h2');
  95  |     await expect(h2.first()).toBeVisible();
  96  |   });
  97  | 
  98  |   test('should have skip link for keyboard navigation', async ({ page }) => {
  99  |     await page.fill('#lg-username', 'skipuser');
  100 |     await page.click('button[type="submit"]');
  101 |     await createWorkshopAndEnterApp(page, 'Skip Link Test');
  102 | 
  103 |     // Check skip link exists
  104 |     const skipLink = page.locator('.skip-link');
  105 |     await expect(skipLink).toHaveAttribute('href', '#main-content');
  106 |   });
  107 | 
  108 |   test('should have proper ARIA labels on interactive elements', async ({ page }) => {
  109 |     await page.fill('#lg-username', 'ariauser');
  110 |     await page.click('button[type="submit"]');
  111 |     await createWorkshopAndEnterApp(page, 'ARIA Test');
  112 | 
  113 |     // Check key elements have ARIA labels
  114 |     await expect(page.locator('#bell')).toHaveAttribute('aria-label');
  115 |     await expect(page.locator('#btn-settings')).toHaveAttribute('aria-expanded');
  116 |     await expect(page.locator('#chat-in')).toHaveAttribute('aria-label');
  117 |     await expect(page.locator('#emoji-btn')).toHaveAttribute('aria-label');
  118 |     await expect(page.locator('#poll-btn')).toHaveAttribute('aria-label');
  119 |     await expect(page.locator('#voice-btn')).toHaveAttribute('aria-label');
  120 |   });
  121 | 
  122 |   test('should support keyboard navigation', async ({ page }) => {
  123 |     await page.fill('#lg-username', 'keyboarduser');
  124 |     await page.click('button[type="submit"]');
  125 |     await createWorkshopAndEnterApp(page, 'Keyboard Test');
  126 | 
  127 |     // Tab through main interactive elements
  128 |     await page.keyboard.press('Tab');
  129 |     await expect(page.locator(':focus')).toBeVisible();
  130 | 
  131 |     // Tab to note title
  132 |     await page.keyboard.press('Tab');
  133 |     await page.keyboard.press('Tab');
  134 |     await page.keyboard.press('Tab');
  135 |     const focused = await page.locator(':focus').getAttribute('id');
  136 |     expect(focused).toBeTruthy();
  137 |   });
  138 | 
  139 |   test('should have sufficient color contrast', async ({ page }) => {
  140 |     await page.fill('#lg-username', 'contrastuser');
  141 |     await page.click('button[type="submit"]');
  142 |     await createWorkshopAndEnterApp(page, 'Contrast Test');
  143 | 
  144 |     // Check primary button has proper contrast
  145 |     const primaryBtn = page.locator('.btn.primary').first();
  146 |     const bgColor = await primaryBtn.evaluate(el => getComputedStyle(el).backgroundColor);
  147 |     const color = await primaryBtn.evaluate(el => getComputedStyle(el).color);
  148 |     expect(bgColor).toBeTruthy();
  149 |     expect(color).toBeTruthy();
  150 |   });
  151 | 
  152 |   test('should respect prefers-reduced-motion', async ({ page }) => {
  153 |     // Set reduced motion preference
  154 |     await page.emulateMedia({ reducedMotion: 'reduce' });
  155 |     await page.goto('/');
  156 |     await page.evaluate(() => localStorage.clear());
  157 |     await page.reload();
  158 | 
  159 |     await page.fill('#lg-username', 'motionuser');
  160 |     await page.click('button[type="submit"]');
  161 |     await createWorkshopAndEnterApp(page, 'Motion Test');
  162 | 
  163 |     // Check that animations are disabled
  164 |     const card = page.locator('.card').first();
  165 |     const transition = await card.evaluate(el => getComputedStyle(el).transitionDuration);
  166 |     // With reduced motion, transitions should be 0s or very fast
  167 |     expect(['0s', '0.01s']).toContain(transition);
  168 |   });
  169 | });
```