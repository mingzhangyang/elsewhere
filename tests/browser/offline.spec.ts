import { expect, test } from '@playwright/test';

test('an installed production shell can reopen and explore offline', async ({ page, context }) => {
  await page.route('https://**/*', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'New York', exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'New York', exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Sky view\./ })).toBeVisible();
  await page.getByRole('button', { name: /Change location/ }).click();
  await page.getByRole('option', { name: /Sydney/ }).click();
  await expect(page.getByRole('heading', { name: 'Sydney', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sky summary' })).toContainText('Sun altitude');
  await page.getByRole('button', { name: 'Share this sky', exact: true }).click();
  const sharedUrl = await page.getByRole('textbox', { name: 'Sky link' }).inputValue();
  await page.close();

  // A fresh document cannot rely on the original tab's loaded modules or renderer.
  const reopened = await context.newPage();
  const errors: string[] = [];
  reopened.on('pageerror', (error) => errors.push(error.message));
  await reopened.goto(sharedUrl);
  await expect(reopened.getByRole('heading', { name: 'Sydney', exact: true })).toBeVisible();
  await expect(reopened.getByRole('img', { name: /^Sky view\./ })).toBeVisible();
  await expect(reopened.getByRole('region', { name: 'Sky summary' })).toContainText('Sun altitude');
  await expect(reopened.getByRole('button', { name: 'Change date and time' })).toContainText('Paused');
  await expect(reopened.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a painted landscape is stored when first used, not on install', async ({ page, context }) => {
  test.setTimeout(90000);
  await page.route('https://**/*', (route) => route.abort());
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const landscapes = () =>
    page.evaluate(async () => {
      const keys = await Promise.all(
        (await caches.keys()).map(async (name) => (await caches.open(name)).keys()),
      );
      return keys.flat().filter((request) => request.url.endsWith('.webp')).length;
    });
  expect(await landscapes()).toBe(0);
  const dialog = page.getByRole('dialog', { name: 'Share this sky' });
  const image = dialog.getByRole('img', { name: /^Keepsake image/ });
  const paint = async () => {
    await page.getByRole('button', { name: 'Share this sky' }).click();
    await expect(image).toBeVisible({ timeout: 30000 });
    const realistic = await image.getAttribute('src');
    await dialog.getByRole('button', { name: 'Mountains', exact: true }).click();
    await dialog.getByRole('button', { name: 'Illustrated', exact: true }).click();
    await expect(image).not.toHaveAttribute('src', realistic!, { timeout: 30000 });
    await expect(dialog.getByText('The image could not be drawn.')).toHaveCount(0);
  };
  await paint();
  await expect.poll(landscapes).toBe(1);

  await context.setOffline(true);
  await page.reload();
  await paint();
});
