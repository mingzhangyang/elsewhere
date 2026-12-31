import { expect, test } from '@playwright/test';

// The preview server sends the /* block of public/_headers, so a policy that would break the
// deployed site breaks this first.
test('the content security policy admits everything the app does', async ({ page, context }) => {
  test.setTimeout(90000);
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      void (window as unknown as { reportViolation: (text: string) => void }).reportViolation(
        `${event.effectiveDirective} blocked ${event.blockedURI}`,
      );
    });
  });
  // A request the policy blocks never gets as far as this.
  const hosts = new Set<string>();
  await context.route('https://**/*', (route) => {
    hosts.add(new URL(route.request().url()).host);
    return route.fulfill({ status: 429, json: {}, headers: { 'Access-Control-Allow-Origin': '*' } });
  });

  const response = await page.goto('/');
  const headers = response!.headers();
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  await expect(page.getByRole('img', { name: /^Sky view\./ })).toBeVisible();
  await expect.poll(() => [...hosts]).toContain('api.open-meteo.com');

  await page.getByRole('button', { name: /Change location/ }).click();
  await page.getByRole('combobox', { name: 'Search for a location' }).fill('Oslo');
  await expect.poll(() => [...hosts]).toContain('geocoding-api.open-meteo.com');
  await page.getByRole('button', { name: 'Close locations' }).click();

  await page.getByRole('button', { name: 'Change date and time' }).click();
  await page.getByLabel('Date', { exact: true }).fill('1999-08-11');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => [...hosts]).toContain('archive-api.open-meteo.com');

  // Images are drawn, encoded and shown from blob: URLs.
  await page.getByRole('button', { name: 'Share this sky' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share this sky' });
  const image = dialog.getByRole('img', { name: /^Keepsake image/ });
  await expect(image).toBeVisible({ timeout: 30000 });
  const realistic = await image.getAttribute('src');
  await dialog.getByRole('button', { name: 'Illustrated', exact: true }).click();
  await dialog.getByRole('button', { name: 'Mountains', exact: true }).click();
  await expect(image).not.toHaveAttribute('src', realistic!, { timeout: 30000 });
  await dialog.getByRole('button', { name: 'Make a star map of this moment' }).click();
  await expect(page.getByText('Your image is ready to save, share or explore.')).toBeVisible({
    timeout: 45000,
  });

  await page.goto('/credits.html');
  await expect(page.locator('body')).toHaveCSS('max-width', '780px');
  expect(violations).toEqual([]);
});
