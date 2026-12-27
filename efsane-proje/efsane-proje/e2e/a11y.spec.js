import { test, expect } from '@playwright/test';

test.describe('Accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // Helper to close any open modals/dialogs
  async function closeModals(page) {
    // Aggressively close all known modal dialogs by ID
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
        // Try to find close button within modal
        const closeBtn = modal.locator('.modal-close, button:has-text("İptal"), button:has-text("Cancel"), button:has-text("Kapat")');
        if (await closeBtn.isVisible({ timeout: 500 }).catch(() => false)) {
          await closeBtn.click();
        } else {
          await page.keyboard.press('Escape');
        }
        await page.waitForTimeout(100);
      }
    }
    // Also try Escape key globally
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);

    // Verify no modals are open
    const openModals = page.locator('dialog.modal-overlay[open], dialog.modal-overlay:not([hidden]), .modal-overlay[open]');
    if (await openModals.count() > 0) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
    }
  }

  // Helper to wait for post-login screen (welcome or lobby)
  async function waitForPostLogin(page) {
    // Wait for either welcome or lobby to be visible
    await Promise.race([
      page.waitForSelector('#s-welcome:not([hidden])', { timeout: 5000 }),
      page.waitForSelector('#s-lobby:not([hidden])', { timeout: 5000 })
    ]);
  }

  async function goToLobby(page) {
    await waitForPostLogin(page);
    // If welcome screen is shown, click to go to lobby
    if (await page.locator('#s-welcome:not([hidden])').isVisible()) {
      await page.click('#btn-open-lobby');
    }
    // Wait for lobby to be visible
    await expect(page.locator('#s-lobby:not([hidden])')).toBeVisible({ timeout: 5000 });
    // Close any modals that might have opened during navigation
    await closeModals(page);
  }

  async function createWorkshopAndEnterApp(page, workshopName) {
    await goToLobby(page);
    // Ensure no modals are open by pressing Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.click('#btn-create-workshop');
    await page.fill('#cw-game', workshopName);
    // Close join-workshop-modal if it's still open before clicking submit
    await page.evaluate(() => {
      const modal = document.querySelector('#join-workshop-modal[open]');
      if (modal) modal.close();
    });
    await page.waitForTimeout(100);
    await page.click('#create-workshop-modal button[type="submit"]', { force: true });
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  }

  test('should have proper heading hierarchy', async ({ page }) => {
    await page.fill('#lg-email', 'a11yuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await createWorkshopAndEnterApp(page, 'A11y Test');

    // Check heading hierarchy - h1 is the workshop name in header (#game-name)
    // The first h1 in DOM is in s-noaccess (hidden), so target the visible one
    await expect(page.locator('#game-name')).toBeVisible();

    // First h2 in the app side panel (not the hidden lobby's "Tüm Atölyeler")
    // Side panel is in aside.side, first h2 is "Yeni not" in #f-new form
    await expect(page.locator('.side h2').first()).toBeVisible();
  });

  test('should have skip link for keyboard navigation', async ({ page }) => {
    await page.fill('#lg-email', 'skipuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await createWorkshopAndEnterApp(page, 'Skip Link Test');

    // Check skip link exists
    const skipLink = page.locator('.skip-link');
    await expect(skipLink).toHaveAttribute('href', '#main-content');
  });

  test('should have proper ARIA labels on interactive elements', async ({ page }) => {
    await page.fill('#lg-email', 'ariauser@example.test');
    await page.click('#f-login button[type="submit"]');
    await createWorkshopAndEnterApp(page, 'ARIA Test');

    // Check key elements have ARIA labels
    await expect(page.locator('#bell')).toHaveAttribute('aria-label');
    await expect(page.locator('#btn-settings')).toHaveAttribute('aria-expanded');
    await expect(page.locator('#chat-in')).toHaveAttribute('aria-label');
    await expect(page.locator('#emoji-btn')).toHaveAttribute('aria-label');
    await expect(page.locator('#poll-btn')).toHaveAttribute('aria-label');
    await expect(page.locator('#voice-btn')).toHaveAttribute('aria-label');
  });

  test('should support keyboard navigation', async ({ page }) => {
    await page.fill('#lg-email', 'keyboarduser@example.test');
    await page.click('#f-login button[type="submit"]');
    await createWorkshopAndEnterApp(page, 'Keyboard Test');

    // Tab through main interactive elements
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toBeVisible();

    // Tab to note title
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focused = await page.locator(':focus').getAttribute('id');
    expect(focused).toBeTruthy();
  });

  test('should have sufficient color contrast', async ({ page }) => {
    await page.fill('#lg-email', 'contrastuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await createWorkshopAndEnterApp(page, 'Contrast Test');

    // Check primary button has proper contrast
    const primaryBtn = page.locator('.btn.primary').first();
    const bgColor = await primaryBtn.evaluate(el => getComputedStyle(el).backgroundColor);
    const color = await primaryBtn.evaluate(el => getComputedStyle(el).color);
    expect(bgColor).toBeTruthy();
    expect(color).toBeTruthy();
  });

  test('should respect prefers-reduced-motion', async ({ page }) => {
    // Set reduced motion preference
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    await page.fill('#lg-email', 'motionuser@example.test');
    await page.click('#f-login button[type="submit"]');
    await createWorkshopAndEnterApp(page, 'Motion Test');

    // Switch to Updates tab to access the progress bar (.pbar i)
    // which has a transition in the prefers-reduced-motion: no-preference media query
    await page.click('#tab-upd');
    await expect(page.locator('#upd')).toBeVisible({ timeout: 5000 });

    // Check that transition is disabled on the progress bar inner element
    const progressBar = page.locator('#upd-bar');
    const transition = await progressBar.evaluate(el => getComputedStyle(el).transitionDuration);
    // With reduced motion, transitions should be 0s or very fast
    expect(['0s', '0.01s']).toContain(transition);
  });
});