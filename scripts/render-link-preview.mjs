// Draws public/og-image.jpg, the picture other apps show for a shared link, from the app itself:
// Cairo at dusk on June 17, 2026, with the crescent Moon between Venus and Jupiter.
// Usage: npm run build && npm run preview, then node scripts/render-link-preview.mjs
// CHROMIUM_PATH names a browser to use in place of Playwright's own.
import { chromium } from 'playwright';

const origin = process.argv[2] ?? 'http://127.0.0.1:4173';
const moment = {
  version: 1,
  location: {
    id: 'cairo',
    name: 'Cairo',
    country: 'Egypt',
    latitude: 30.0444,
    longitude: 31.2357,
    elevation: 23,
    timezone: 'Africa/Cairo',
  },
  instant: '2026-06-17T17:45:00.000Z',
  camera: { heading: 278, altitude: 17, fov: 38 },
  layers: { stars: true, lines: false, labels: false },
  custom: null,
  clearSky: true,
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.route('https://**/*', (route) => route.abort());
  await page.goto(`${origin}/#sky=${encodeURIComponent(JSON.stringify(moment))}`);
  const sky = page.getByRole('img', { name: /^Sky view\./ });
  await sky.waitFor();
  // Only the sky and the name: the interface would be unreadable at the size of a preview. The stage
  // grows rather than the canvas, so the app renders the sky again at this shape.
  await page.addStyleTag({
    content: `
      .stage { position: fixed !important; inset: 0; width: 100vw !important; height: 100vh !important; z-index: 99999 }
      .stage > :not(:has(canvas)):not(canvas) { display: none !important }
      .link-preview { position: fixed; left: 84px; top: 236px; z-index: 100000; color: #eaf1f8;
        font: 650 84px/1 Inter, Arial, sans-serif; letter-spacing: -.04em }
      .link-preview span { color: #e5ceb1 }
      .link-preview p { margin: 26px 0 0; font-size: 30px; font-weight: 400; letter-spacing: 0; opacity: .86 }`,
  });
  await page.evaluate(() => {
    const name = document.createElement('div');
    name.className = 'link-preview';
    name.innerHTML = 'elsewhere<span>.</span><p>The sky from any place, at any time</p>';
    document.body.append(name);
  });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'public/og-image.jpg', type: 'jpeg', quality: 88 });
} finally {
  await browser.close();
}
