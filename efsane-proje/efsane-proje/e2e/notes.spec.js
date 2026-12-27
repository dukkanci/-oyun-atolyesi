import { test, expect } from '@playwright/test';

test.describe('Notes CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Login and create/join workshop
    await page.fill('#lg-email', 'notesuser@example.test');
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
    await page.fill('#cw-game', 'Notes Test Atölyesi');
    await page.click('#create-workshop-modal button[type="submit"]');
    await expect(page.locator('#s-app')).toBeVisible({ timeout: 5000 });
  });

  test('should create a new note', async ({ page }) => {
    // Fill note form
    await page.fill('#nw-title', 'Test Not Başlığı');
    await page.fill('#nw-body', 'Bu bir test notudur. Mekanik detayları burada.');

    // Select kind (Fikir)
    await page.click('#nw-kinds .chip:has-text("Fikir")');

    // Submit
    await page.click('#nw-submit');

    // Should appear in cards
    await expect(page.locator('.card:has-text("Test Not Başlığı")')).toBeVisible({ timeout: 5000 });
  });

  test('should preview and render uploaded images and videos', async ({ page }) => {
    const videoBytes = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext('2d');
      const stream = canvas.captureStream(2);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks = [];
      recorder.addEventListener('dataavailable', event => {
        if (event.data.size) chunks.push(event.data);
      });
      const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
      recorder.start();
      context.fillStyle = '#4b79a1';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await new Promise(resolve => setTimeout(resolve, 500));
      recorder.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      return Array.from(new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()));
    });

    await page.locator('#nw-file').setInputFiles([
      {
        name: 'media-test.png',
        mimeType: 'image/png',
        buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkVQAAAAASUVORK5CYII=', 'base64')
      },
      { name: 'media-test.webm', mimeType: 'video/webm', buffer: Buffer.from(videoBytes) }
    ]);
    await expect(page.locator('#nw-thumbs img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    await expect(page.locator('#nw-thumbs video')).toHaveAttribute('src', /^data:video\/webm;base64,/);

    await page.fill('#nw-title', 'Image and video media test');
    await page.fill('#nw-body', 'Verify uploaded media renders through the asset URL adapter.');
    await page.click('#nw-submit');

    const card = page.locator('.card:has-text("Image and video media test")');
    await expect(card.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    await card.click();
    await expect(page.locator('#sh-gallery video')).toHaveAttribute('src', /^data:video\/webm;base64,/);
  });

  test('should create notes of different kinds', async ({ page }) => {
    const kinds = ['Fikir', 'Mekanik', 'Hikâye', 'Sanat & Ses', 'Gorev', 'Hata', 'Videolar'];

    for (const kind of kinds) {
      await page.fill('#nw-title', `${kind} Notu`);
      await page.fill('#nw-body', `${kind} türünde test içeriği`);
      await page.click(`#nw-kinds .chip:has-text("${kind}")`);
      await page.click('#nw-submit');
      await expect(page.locator(`.card:has-text("${kind} Notu")`)).toBeVisible({ timeout: 3000 });
    }
  });

  test('should filter notes by kind', async ({ page }) => {
    // Create notes of different kinds
    await page.fill('#nw-title', 'Fikir Notu');
    await page.fill('#nw-body', 'Fikir içeriği');
    await page.click('#nw-kinds .chip:has-text("Fikir")');
    await page.click('#nw-submit');
    await expect(page.locator('.card:has-text("Fikir Notu")')).toBeVisible({ timeout: 3000 });

    await page.fill('#nw-title', 'Mekanik Notu');
    await page.fill('#nw-body', 'Mekanik içeriği');
    await page.click('#nw-kinds .chip:has-text("Mekanik")');
    await page.click('#nw-submit');
    await expect(page.locator('.card:has-text("Mekanik Notu")')).toBeVisible({ timeout: 3000 });

    // Filter by Fikir
    await page.click('#flt-kinds .chip:has-text("Fikir")');
    await expect(page.locator('.card:has-text("Fikir Notu")')).toBeVisible();
    await expect(page.locator('.card:has-text("Mekanik Notu")')).toBeHidden();

    // Clear filter
    await page.click('#flt-kinds .chip:has-text("Hepsi")');
    await expect(page.locator('.card:has-text("Mekanik Notu")')).toBeVisible();
  });

  test('should search notes', async ({ page }) => {
    await page.fill('#nw-title', 'Arama Test Notu');
    await page.fill('#nw-body', 'Benzersiz arama kelimesi: XYZ123');
    await page.click('#nw-kinds .chip:has-text("Fikir")');
    await page.click('#nw-submit');
    await expect(page.locator('.card:has-text("Arama Test Notu")')).toBeVisible({ timeout: 3000 });

    // Search
    await page.fill('#q', 'XYZ123');
    await expect(page.locator('.card:has-text("Arama Test Notu")')).toBeVisible();

    // Search non-existent
    await page.fill('#q', 'OLMAYANKELIME');
    await expect(page.locator('.card:has-text("Arama Test Notu")')).toBeHidden();
  });

  test('should star/unstar notes', async ({ page }) => {
    await page.fill('#nw-title', 'Yıldızlı Not');
    await page.fill('#nw-body', 'Yıldızlanacak not');
    await page.click('#nw-kinds .chip:has-text("Fikir")');
    await page.click('#nw-submit');
    await expect(page.locator('.card:has-text("Yıldızlı Not")')).toBeVisible({ timeout: 3000 });

    // Click star button
    const card = page.locator('.card:has-text("Yıldızlı Not")').first();
    await card.locator('.star').click();

    // Should show in starred tab
    await page.click('#tab-star');
    await expect(page.locator('.card:has-text("Yıldızlı Not")')).toBeVisible();

    // Unstar
    await card.locator('.star.on').click();
    await expect(page.locator('.card:has-text("Yıldızlı Not")')).toBeHidden();
  });
});