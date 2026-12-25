import { test, expect } from '@playwright/test';

test.describe('Chat Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    await page.fill('#lg-username', 'chatuser');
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
    await page.fill('#cw-game', 'Chat Test Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  });

  test('should send and receive chat messages', async ({ page }) => {
    // Go to chat tab
    await page.click('#tab-chat');
    await expect(page.locator('#chat')).toBeVisible();

    // Send message
    await page.fill('#chat-in', 'Merhaba, bu bir test mesajıdır!');
    await page.click('#f-chat button[type="submit"]');

    // Should appear in chat log
    await expect(page.locator('.msg:has-text("Merhaba, bu bir test mesajıdır!")')).toBeVisible({ timeout: 3000 });
  });

  test('should support emoji picker', async ({ page }) => {
    await page.click('#tab-chat');
    await expect(page.locator('#chat')).toBeVisible();

    // Open emoji picker
    await page.click('#emoji-btn');
    await expect(page.locator('#emoji-pop')).toBeVisible();

    // Click an emoji
    await page.click('#emoji-pop .egrid button:has-text("😀")');

    // Should be inserted into input
    const inputValue = await page.locator('#chat-in').inputValue();
    expect(inputValue).toContain('😀');
  });

  test('should create and vote on polls', async ({ page }) => {
    await page.click('#tab-chat');
    await expect(page.locator('#chat')).toBeVisible();

    // Open poll creator
    await page.click('#poll-btn');
    await expect(page.locator('#poll-pop')).toBeVisible();

    // Fill poll
    await page.fill('#poll-pop .field[placeholder="Oylama sorusu"]', 'Hangi mekanik daha iyi?');
    await page.fill('#poll-pop .field[placeholder="Seçenek"]', 'Mekanik A');
    await page.click('#poll-pop .btn:has-text("Ekle")');
    await page.fill('#poll-pop .field[placeholder="Seçenek"]', 'Mekanik B');
    await page.click('#poll-pop .btn:has-text("Ekle")');

    // Create poll
    await page.click('#poll-pop .btn.primary:has-text("Oylama oluştur")');

    // Should appear in chat
    await expect(page.locator('.poll:has-text("Hangi mekanik daha iyi?")')).toBeVisible({ timeout: 3000 });

    // Vote
    await page.click('.poll .popt:has-text("Mekanik A")');
    await expect(page.locator('.poll .popt.on:has-text("Mekanik A")')).toBeVisible();
  });

  test('should reply to messages', async ({ page }) => {
    await page.click('#tab-chat');

    // Send first message
    await page.fill('#chat-in', 'İlk mesaj');
    await page.click('#f-chat button[type="submit"]');
    await expect(page.locator('.msg:has-text("İlk mesaj")')).toBeVisible({ timeout: 3000 });

    // Reply to it
    const msg = page.locator('.msg:has-text("İlk mesaj")').first();
    await msg.hover();
    await msg.locator('button:has-text("Yanıtla")').click();

    // Should show reply bar
    await expect(page.locator('#replybar')).toBeVisible();

    // Send reply
    await page.fill('#chat-in', 'Bu bir yanıttır');
    await page.click('#f-chat button[type="submit"]');

    // Should appear as reply
    await expect(page.locator('.msg:has-text("Bu bir yanıttır")')).toBeVisible({ timeout: 3000 });
  });
});