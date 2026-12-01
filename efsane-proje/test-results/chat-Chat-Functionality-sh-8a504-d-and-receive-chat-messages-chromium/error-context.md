# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: chat.spec.js >> Chat Functionality >> should send and receive chat messages
- Location: e2e\chat.spec.js:29:3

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
        - generic [ref=f1e8]: chatuser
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
  3   | test.describe('Chat Functionality', () => {
  4   |   test.beforeEach(async ({ page }) => {
  5   |     await page.goto('/');
  6   |     await page.evaluate(() => localStorage.clear());
  7   |     await page.reload();
  8   | 
  9   |     await page.fill('#lg-username', 'chatuser');
  10  |     await page.click('button[type="submit"]');
  11  | 
  12  |     // Wait for welcome or lobby
  13  |     await Promise.race([
  14  |       page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
  15  |       page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
  16  |     ]);
  17  | 
  18  |     if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
  19  |       await page.click('#btn-open-lobby');
  20  |     }
  21  |     await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  22  | 
> 23  |     await page.click('#btn-create-workshop');
      |                ^ TimeoutError: page.click: Timeout 10000ms exceeded.
  24  |     await page.fill('#cw-game', 'Chat Test Atölyesi');
  25  |     await page.click('#create-workshop-modal button[type="submit"]');
  26  |     await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  27  |   });
  28  | 
  29  |   test('should send and receive chat messages', async ({ page }) => {
  30  |     // Go to chat tab
  31  |     await page.click('#tab-chat');
  32  |     await expect(page.locator('#chat')).toBeVisible();
  33  | 
  34  |     // Send message
  35  |     await page.fill('#chat-in', 'Merhaba, bu bir test mesajıdır!');
  36  |     await page.click('#f-chat button[type="submit"]');
  37  | 
  38  |     // Should appear in chat log
  39  |     await expect(page.locator('.msg:has-text("Merhaba, bu bir test mesajıdır!")')).toBeVisible({ timeout: 3000 });
  40  |   });
  41  | 
  42  |   test('should support emoji picker', async ({ page }) => {
  43  |     await page.click('#tab-chat');
  44  |     await expect(page.locator('#chat')).toBeVisible();
  45  | 
  46  |     // Open emoji picker
  47  |     await page.click('#emoji-btn');
  48  |     await expect(page.locator('#emoji-pop')).toBeVisible();
  49  | 
  50  |     // Click an emoji
  51  |     await page.click('#emoji-pop .egrid button:has-text("😀")');
  52  | 
  53  |     // Should be inserted into input
  54  |     const inputValue = await page.locator('#chat-in').inputValue();
  55  |     expect(inputValue).toContain('😀');
  56  |   });
  57  | 
  58  |   test('should create and vote on polls', async ({ page }) => {
  59  |     await page.click('#tab-chat');
  60  |     await expect(page.locator('#chat')).toBeVisible();
  61  | 
  62  |     // Open poll creator
  63  |     await page.click('#poll-btn');
  64  |     await expect(page.locator('#poll-pop')).toBeVisible();
  65  | 
  66  |     // Fill poll
  67  |     await page.fill('#poll-pop .field[placeholder="Oylama sorusu"]', 'Hangi mekanik daha iyi?');
  68  |     await page.fill('#poll-pop .field[placeholder="Seçenek"]', 'Mekanik A');
  69  |     await page.click('#poll-pop .btn:has-text("Ekle")');
  70  |     await page.fill('#poll-pop .field[placeholder="Seçenek"]', 'Mekanik B');
  71  |     await page.click('#poll-pop .btn:has-text("Ekle")');
  72  | 
  73  |     // Create poll
  74  |     await page.click('#poll-pop .btn.primary:has-text("Oylama oluştur")');
  75  | 
  76  |     // Should appear in chat
  77  |     await expect(page.locator('.poll:has-text("Hangi mekanik daha iyi?")')).toBeVisible({ timeout: 3000 });
  78  | 
  79  |     // Vote
  80  |     await page.click('.poll .popt:has-text("Mekanik A")');
  81  |     await expect(page.locator('.poll .popt.on:has-text("Mekanik A")')).toBeVisible();
  82  |   });
  83  | 
  84  |   test('should reply to messages', async ({ page }) => {
  85  |     await page.click('#tab-chat');
  86  | 
  87  |     // Send first message
  88  |     await page.fill('#chat-in', 'İlk mesaj');
  89  |     await page.click('#f-chat button[type="submit"]');
  90  |     await expect(page.locator('.msg:has-text("İlk mesaj")')).toBeVisible({ timeout: 3000 });
  91  | 
  92  |     // Reply to it
  93  |     const msg = page.locator('.msg:has-text("İlk mesaj")').first();
  94  |     await msg.hover();
  95  |     await msg.locator('button:has-text("Yanıtla")').click();
  96  | 
  97  |     // Should show reply bar
  98  |     await expect(page.locator('#replybar')).toBeVisible();
  99  | 
  100 |     // Send reply
  101 |     await page.fill('#chat-in', 'Bu bir yanıttır');
  102 |     await page.click('#f-chat button[type="submit"]');
  103 | 
  104 |     // Should appear as reply
  105 |     await expect(page.locator('.msg:has-text("Bu bir yanıttır")')).toBeVisible({ timeout: 3000 });
  106 |   });
  107 | });
```