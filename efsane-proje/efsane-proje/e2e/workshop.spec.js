import { test, expect } from '@playwright/test';

test.describe('Workshop Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Login first
    await page.fill('#lg-email', 'workshopuser@example.test');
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

  test('should list workshop members in a closable dialog', async ({ page }) => {
    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', 'Üye Listesi Test Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
    await page.click('#btn-settings');
    await expect(page.locator('#pop-settings')).toBeVisible();

    await page.evaluate(() => {
      const workshop = S.workshops.find(item => item.id === S.currentWorkshop);
      workshop.members['friend-user-12345678'] = { joinedAt: Date.now(), lastSeen: Date.now() };
      workshop.memberCount = Object.keys(workshop.members).length;
    });

    const dialog = page.locator('dialog.modal-overlay[open]');
    await page.click('#btn-user-list');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.user-item')).toHaveCount(2);
    await expect(dialog.locator('.user-name').filter({ hasText: 'Arkadaşın friend-' })).toBeVisible();
    await expect(dialog.locator('.user-remove')).toHaveCount(1);

    await dialog.locator('.modal-close').click();
    await expect(dialog).not.toBeVisible();
    await page.click('#btn-settings');
    await page.click('#btn-user-list');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  });

  test('should show workshop in lobby list', async ({ page }) => {
    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', 'Lobi Test Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });

    await page.click('#btn-settings');
    await expect(page.locator('#pop-settings')).toBeVisible();
    const inviteCode = (await page.locator('#inv-link-value').textContent()).trim();
    expect(inviteCode).toBeTruthy();

    // Return to the lobby by logging back in.
    await page.click('#btn-logout');
    await page.fill('#lg-email', 'workshopuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await page.click('#btn-open-lobby');
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
    const workshopName = page.locator('#s-lobby .workshop-name');
    await expect(workshopName).toHaveCount(1);
    await expect(workshopName).toHaveText('Lobi Test Atölyesi');

    const workshop = page.locator('#lobby-workshops .workshop-item');
    await workshop.getByRole('button', { name: 'Davet Kodu ile Aç' }).click();
    await expect(page.locator('#join-workshop-modal')).toBeVisible();
    await expect(page.locator('#jw-workshop-name')).toHaveText('Atölye: Lobi Test Atölyesi');
    await page.fill('#jw-code', 'wrong-code');
    await page.click('#f-join-workshop button[type="submit"]');
    await expect(page.locator('#jw-err')).toHaveText('Bu atölye için davet kodu geçersiz.');
    await expect(page.locator('#s-app')).toBeHidden();

    await page.fill('#jw-code', inviteCode);
    await page.click('#f-join-workshop button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#game-name')).toContainText('Lobi Test Atölyesi');
  });

  test('should join workshop via invite code', async ({ page }) => {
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
    const migratedInviteCode = await page.evaluate(() => {
      const workshop = window.localStorageBackend.exportData().collections.workshops[S.currentWorkshop];
      return workshop.inviteToken;
    });
    expect(migratedInviteCode).toBe(inviteCode.trim());

    // Local-storage mode shares data only within the same browser profile.
    await page.click('#btn-logout');
    await page.fill('#lg-email', 'inviteeuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 });
    await page.click('#btn-open-lobby');
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });

    // Join via invite code
    await page.click('#btn-join-workshop');
    await expect(page.locator('#join-workshop-modal')).toBeVisible();
    await page.evaluate(() => { S.workshops = []; });
    await page.fill('#jw-code', inviteCode.trim());
    await page.click('#join-workshop-modal button[type="submit"]');

    // Should join the workshop
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#game-name')).toContainText('Invite Test Atölyesi');
  });
});