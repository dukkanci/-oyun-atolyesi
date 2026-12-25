import { test, expect } from '@playwright/test';

test.describe('Workshop Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Login first
    await page.fill('#lg-username', 'workshopuser');
    await page.click('#f-login button[type="submit"]');

    // Wait for welcome or lobby
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    // If welcome screen, go to lobby
    if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
      await page.click('#btn-open-lobby');
    }
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
  });

  // Helper to close any open modals/dialogs
  async function closeModals(page) {
    const modalIds = [
      '#create-workshop-modal',
      '#join-workshop-modal',
      '#pop-settings',
      '#poll-pop',
      '#emoji-pop',
      '#replybar',
      '#chat-att'
    ];
    for (const id of modalIds) {
      const modal = page.locator(id);
      if (await modal.isVisible({ timeout: 500 }).catch(() => false)) {
        const closeBtn = modal.locator('.modal-close, button:has-text("İptal"), button:has-text("Cancel"), button:has-text("Kapat")');
        if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
          await closeBtn.click();
        } else {
          await page.keyboard.press('Escape');
        }
        await page.waitForTimeout(100);
      }
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
  }

  test('should create a new workshop', async ({ page }) => {
    await page.click('#btn-create-workshop');
    await expect(page.locator('#create-workshop-modal')).toBeVisible();

    await page.fill('#cw-game', 'Test Oyun Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');

    // Should switch to the new workshop
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#game-name')).toContainText('Test Oyun Atölyesi');
  });

  test('should close and reopen a native workshop dialog', async ({ page }) => {
    const modal = page.locator('#create-workshop-modal');
    await page.click('#btn-create-workshop');
    await expect(modal).toBeVisible();
    await page.click('#create-workshop-modal .modal-close');
    await expect(modal).not.toHaveAttribute('open', '');

    await page.click('#btn-create-workshop');
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveAttribute('open', '');
  });

  test('should show workshop in lobby list', async ({ page }) => {
    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', 'Lobi Test Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });

    // Go back to lobby - navigate via settings
    await page.click('#btn-settings');
    await expect(page.locator('#pop-settings')).toBeVisible();
    await page.click('#btn-logout-lobby');
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });

    // Verify it's in the list by checking localStorage
    const workshops = await page.evaluate(() => JSON.parse(localStorage.getItem('atolye-workshops') || '[]'));
    expect(workshops.some(w => w.game === 'Lobi Test Atölyesi')).toBeTruthy();
  });

  test('should join workshop via invite code', async ({ page, context }) => {
    // Create first workshop and get invite code
    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', 'Invite Test Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });

    // Open settings to get invite code
    await page.click('#btn-settings');
    await expect(page.locator('#pop-settings')).toBeVisible();
    await page.click('#btn-generate-invite');
    const inviteCode = await page.locator('#inv-link-value').textContent();
    await page.click('#pop-settings .modal-close, #btn-settings'); // Close settings

    // Open new browser context (simulate another user)
    const page2 = await context.newPage();
    await page2.goto('/');
    await page2.evaluate(() => localStorage.clear());
    await page2.reload();

    await page2.fill('#lg-username', 'inviteeuser');
    await page2.click('#f-login button[type="submit"]');
    await Promise.race([
      page2.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page2.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);

    if (await page2.locator('#s-welcome:not([hidden])').isVisible()) {
      await page2.click('#btn-open-lobby');
    }
    await expect(page2.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });

    // Join via invite code
    await page2.click('#btn-join-workshop');
    await expect(page2.locator('#join-workshop-modal')).toBeVisible();
    await page2.fill('#jw-code', inviteCode.trim());
    await page2.click('#join-workshop-modal button[type="submit"]');

    // Should join the workshop
    await expect(page2.locator('#s-app')).toBeVisible({ timeout: 5000 });
    await expect(page2.locator('#game-name')).toContainText('Invite Test Atölyesi');

    await page2.close();
  });
});