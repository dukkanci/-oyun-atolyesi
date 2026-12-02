# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: notes.spec.js >> Notes CRUD >> should create notes of different kinds
- Location: e2e\notes.spec.js:45:3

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
        - generic [ref=f1e8]: notesuser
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
  3   | test.describe('Notes CRUD', () => {
  4   |   test.beforeEach(async ({ page }) => {
  5   |     await page.goto('/');
  6   |     await page.evaluate(() => localStorage.clear());
  7   |     await page.reload();
  8   | 
  9   |     // Login and create/join workshop
  10  |     await page.fill('#lg-username', 'notesuser');
  11  |     await page.click('button[type="submit"]');
  12  | 
  13  |     // Wait for welcome or lobby
  14  |     await Promise.race([
  15  |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  16  |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  17  |     ]);
  18  | 
  19  |     if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  20  |       await page.click('#btn-open-lobby');
  21  |     }
  22  |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  23  | 
> 24  |     await page.click('#btn-create-workshop');
      |                ^ TimeoutError: page.click: Timeout 10000ms exceeded.
  25  |     await page.fill('#cw-game', 'Notes Test Atölyesi');
  26  |     await page.click('#create-workshop-modal button[type="submit"]');
  27  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  28  |   });
  29  | 
  30  |   test('should create a new note', async ({ page }) => {
  31  |     // Fill note form
  32  |     await page.fill('#nw-title', 'Test Not Başlığı');
  33  |     await page.fill('#nw-editor', 'Bu bir test notudur. Mekanik detayları burada.');
  34  | 
  35  |     // Select kind (Fikir)
  36  |     await page.click('#nw-kinds .chip:has-text("Fikir")');
  37  | 
  38  |     // Submit
  39  |     await page.click('#nw-submit');
  40  | 
  41  |     // Should appear in cards
  42  |     await expect(page.locator('.card:has-text("Test Not Başlığı")')).toBeVisible({ timeout: 5000 });
  43  |   });
  44  | 
  45  |   test('should create notes of different kinds', async ({ page }) => {
  46  |     const kinds = ['Fikir', 'Mekanik', 'Hikâye', 'Sanat & Ses', 'Görev', 'Hata', 'Videolar'];
  47  | 
  48  |     for (const kind of kinds) {
  49  |       await page.fill('#nw-title', `${kind} Notu`);
  50  |       await page.fill('#nw-editor', `${kind} türünde test içeriği`);
  51  |       await page.click(`#nw-kinds .chip:has-text("${kind}")`);
  52  |       await page.click('#nw-submit');
  53  |       await expect(page.locator(`.card:has-text("${kind} Notu")`)).toBeVisible({ timeout: 3000 });
  54  |     }
  55  |   });
  56  | 
  57  |   test('should filter notes by kind', async ({ page }) => {
  58  |     // Create notes of different kinds
  59  |     await page.fill('#nw-title', 'Fikir Notu');
  60  |     await page.fill('#nw-editor', 'Fikir içeriği');
  61  |     await page.click('#nw-kinds .chip:has-text("Fikir")');
  62  |     await page.click('#nw-submit');
  63  |     await expect(page.locator('.card:has-text("Fikir Notu")')).toBeVisible({ timeout: 3000 });
  64  | 
  65  |     await page.fill('#nw-title', 'Mekanik Notu');
  66  |     await page.fill('#nw-editor', 'Mekanik içeriği');
  67  |     await page.click('#nw-kinds .chip:has-text("Mekanik")');
  68  |     await page.click('#nw-submit');
  69  |     await expect(page.locator('.card:has-text("Mekanik Notu")')).toBeVisible({ timeout: 3000 });
  70  | 
  71  |     // Filter by Fikir
  72  |     await page.click('#flt-kinds .chip:has-text("Fikir")');
  73  |     await expect(page.locator('.card:has-text("Fikir Notu")')).toBeVisible();
  74  |     await expect(page.locator('.card:has-text("Mekanik Notu")')).toBeHidden();
  75  | 
  76  |     // Clear filter
  77  |     await page.click('#flt-kinds .chip[aria-pressed="true"]');
  78  |     await expect(page.locator('.card:has-text("Mekanik Notu")')).toBeVisible();
  79  |   });
  80  | 
  81  |   test('should search notes', async ({ page }) => {
  82  |     await page.fill('#nw-title', 'Arama Test Notu');
  83  |     await page.fill('#nw-editor', 'Benzersiz arama kelimesi: XYZ123');
  84  |     await page.click('#nw-kinds .chip:has-text("Fikir")');
  85  |     await page.click('#nw-submit');
  86  |     await expect(page.locator('.card:has-text("Arama Test Notu")')).toBeVisible({ timeout: 3000 });
  87  | 
  88  |     // Search
  89  |     await page.fill('#q', 'XYZ123');
  90  |     await expect(page.locator('.card:has-text("Arama Test Notu")')).toBeVisible();
  91  | 
  92  |     // Search non-existent
  93  |     await page.fill('#q', 'OLMAYANKELIME');
  94  |     await expect(page.locator('.card:has-text("Arama Test Notu")')).toBeHidden();
  95  |   });
  96  | 
  97  |   test('should star/unstar notes', async ({ page }) => {
  98  |     await page.fill('#nw-title', 'Yıldızlı Not');
  99  |     await page.fill('#nw-editor', 'Yıldızlanacak not');
  100 |     await page.click('#nw-kinds .chip:has-text("Fikir")');
  101 |     await page.click('#nw-submit');
  102 |     await expect(page.locator('.card:has-text("Yıldızlı Not")')).toBeVisible({ timeout: 3000 });
  103 | 
  104 |     // Click star button
  105 |     const card = page.locator('.card:has-text("Yıldızlı Not")').first();
  106 |     await card.locator('.star').click();
  107 | 
  108 |     // Should show in starred tab
  109 |     await page.click('#tab-star');
  110 |     await expect(page.locator('.card:has-text("Yıldızlı Not")')).toBeVisible();
  111 | 
  112 |     // Unstar
  113 |     await card.locator('.star.on').click();
  114 |     await expect(page.locator('.card:has-text("Yıldızlı Not")')).toBeHidden();
  115 |   });
  116 | });
```