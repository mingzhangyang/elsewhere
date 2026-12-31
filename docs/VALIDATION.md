# Validation and supported behavior

Use Node 22.13 or later in the 22.x line, or Node 24+. Run `npm ci` and `npm run validate`. The workflow checks TypeScript, ESLint, domain/component tests, the production build, bundle budgets, and generated service-worker behavior. Run `npm run format:check` for formatting and `npm run test:watch` during development. All automated tests use fixtures or mocked requests; live API probes are separate.

## Baseline

The original source and roadmap are preserved in local commit `dfe27f5`; phase 0 is commit `1b95b88`. Phase 1 converts both known failures to ordinary regression tests and extends coverage to missing data, provenance, request cancellation, forecast boundaries, DST folds, half-hour transitions, and civil-day events.

Run `node scripts/weather-smoke.mjs` separately to exercise live current, recent, historical, and final-horizon requests. All four succeeded on November 13, 2026; historical visibility correctly remained unavailable. The final forecast day is clipped to the provider's UTC horizon, and hours beyond that coverage remain unavailable.

The development server supports `?scenario=day`, `?scenario=night`, `?scenario=rain`, `?scenario=unavailable`, and, for planets, `?scenario=venus` (an evening Venus) and `?scenario=jupiter` (a midnight Jupiter). These inject a fixed instant and synthetic, explicitly developer-owned weather. They do not access the weather network and are excluded from production. Precipitation is seeded for repeatability. Use a fixed viewport and pause atmospheric motion when comparing individual image pixels.

Baseline production JavaScript: 741.22 kB / 209.95 kB gzip. Baseline assessment screenshots were inspected at 1280 × 720 and 390 × 844. Automated test timings are not device-performance evidence. Measurements on a physical midrange phone, integrated-GPU laptop, iOS Safari, and assistive technology remain part of release qualification.

The `minimatch` override selects the patched 11.x API used by the lint dependencies. Remove it when both upstream dependency paths require a patched version themselves. Audit the lockfile after dependency updates. The phase 0 install reports zero known vulnerabilities.

## Supported numerical contract

- Product scope: educational sky exploration, 1900 through 2100 inclusive. Reject instants outside the interval rather than implying accuracy for arbitrary years.
- Observer coordinates: WGS84 latitude in degrees north, longitude in degrees east, elevation in meters above sea level. Device geolocation explicitly assumes sea level because browser altitude is ellipsoidal, not mean-sea-level elevation.
- Horizontal coordinates: altitude above the mathematical horizon; azimuth clockwise from north. The generic drawn ridge is not measured local terrain.
- Sun, Moon, planet, and star displayed altitudes use Astronomy Engine's normal refraction, so near-horizon objects share one convention. Stellar coordinates also apply proper motion and precession. Sun, Moon, and planet `geometricAltitude` remains airless for reference comparisons.
- Rise/set follows Astronomy Engine's limb and atmospheric conventions at the specified elevation. A civil day runs from local midnight to the next local midnight, not a fixed number of elapsed hours.
- Missing daily events are meaningful domain states. They must remain distinct from calculation failure. Weather data never changes calculated celestial coordinates.
- Independent samples meet 0.02-degree Sun, Moon, and planet coordinate-component limits and 2-minute ordinary-event limits, and planet magnitude, phase, range, size, and elongation limits. See [SCIENCE.md](SCIENCE.md) for actual errors, dates, reference conventions, and limits of the sample coverage. Near-horizon, polar, and extreme-elevation differences still require review.

## Repeatable browser checks

1. Open each development scenario on desktop and mobile. Confirm a canvas and a useful textual summary, no uncaught errors, and correct location/date/source state.
2. Change location, scrub time, start/pause playback, return to now, and reset the camera. Verify local time changes while an unchanged instant is preserved across locations.
3. Open weather, switch to custom conditions, change precipitation, and return to sourced weather. Missing values must be shown as unavailable.
4. Test search and all core controls with a keyboard. Check narrow portrait, short landscape, and zoomed views for blocked controls.
5. Exercise delayed, failed, partial, and stale provider data; change location while a request is pending. Check that no old source appears under the new observer.
6. Check a spring DST gap, both instances of a fall repeated hour, a half-hour transition, a quarter-hour zone, polar day/night, and local midnight.

Store actual hardware, browser version, viewport, scenarios, results, and unresolved limitations alongside release evidence. Do not mark physical-device or independent scientific review complete from emulation or same-library comparisons.

### Phase 3 implementation check (November 13)

The single inspector and separate timeline were checked in the in-app Chromium browser at desktop size and 390 × 844. Keyboard ArrowUp/Enter selection reached the last preset, restored focus to the picker, and preserved the instant across New York and McMurdo. The mobile weather inspector scrolls independently with its close control and timeline visible. Native dialog focus trapping and broader device qualification remain in the release checklist. The deterministic suite now contains 45 passing checks, including share-link validation and preference recovery. The UI distinguishes paused, accelerated playback, and following real time. No new runtime errors appeared after a clean navigation (earlier HMR hook-order diagnostics were from changing hook structure during development).

### Phase 4 implementation check (November 13)

The catalog now contains 5,070 HYG v4.1 stars with stable IDs, color index, and proper motion. A single foreground cloud pass attenuates every celestial layer per pixel. Moon orientation uses the IAU body frame; the NASA surface map is locally bundled. Labels use screen-space sizing and collision suppression. Rain/snow recycle in all axes and share meteorological downwind conventions with the clouds. Settings offer dark/suburban/city brightness and an unobstructed or illustrative ridge horizon. Asset provenance and the NASA download-mirror limitation are in `docs/ASSETS.md`.

49 automated checks passed, including catalog integrity, lunar near-side orientation in both hemispheres, and a simulated 30-minute precipitation run. In-app Chromium checks confirmed the expanded night sky, centered near-full Moon, and complete occlusion of stars/labels under 100% overcast. This is not a physical-device or independent ephemeris qualification. Additional reproducible scenarios: `sunset`, `moon`, `south`, `polar`, `overcast`, and `snow`.

### Phase 5 implementation check (November 13)

Static scenes now render on invalidation, animation suspends while the document is hidden, and reduced motion stops atmosphere animation. Automatic quality adjusts pixel ratio using bounded frame samples. Renderer disposal also covers partially failed initialization. A simulated WebGL loss was exercised in Chromium: retry restored the selected time and 3° camera heading. A browser-only scheduling bug found during that check was corrected at its source (native animation-frame functions must keep their Window receiver).

Weather requests now have reusable leases, cancellation, in-memory deduplication, bounded coverage caching, and explicitly labeled stale-cache recovery. No exact device coordinates are persisted by that cache. Production builds include a versioned service worker that caches only local shell/assets; API requests and shared URLs are not stored. Generated-worker behavior is checked in phase 6; an actual browser offline lifecycle and physical-device behavior remain separate gates.

Measurements: Node 24.22.1, 100 warm position updates with 5,070 stars and reused daily events: median 3.54 ms, p95 4.74 ms. In-app Chromium, 1280 × 720, DPR 1, rain scenario: observed p95 frame interval 17.0 ms and p95 CPU render submission 0.4 ms over a short run. These are local observations, not GPU-time measurements or the named phone/laptop acceptance matrix. No worker was introduced. 52 automated checks pass. The 30-minute real renderer soak remains open; the precipitation soak alone does not qualify GPU/resource stability.

### Phase 6 local qualification (November 13)

The suite now has 93 passing tests across 12 files. Domain projects run without a DOM; interface tests use jsdom. Independent JPL/USNO fixtures cover northern/southern/polar positions and ordinary events. Regression work corrected observer-relative lunar illumination, matched geometric lunar-distance conventions, and handled valid UTC boundary instants whose local civil day crosses outside the supported year range. Numerical results and remaining scientific limits are in [SCIENCE.md](SCIENCE.md).

axe-core checks the shell, location dialog, weather/custom controls, layers, objects, and sharing. The jsdom suite excludes contrast because it has no layout engine. Additional in-app Chromium audits include contrast for the shell, weather, settings, and objects; no automated violations were reported. Keyboard location selection/focus return, graphic recovery, and responsive panel reachability were exercised in that browser. Manual screen-reader and physical-touch validation are still required.

Production preview was checked at 1280 × 720 and 390 × 844, with development layout checks also at 320 × 568 and 844 × 390. The narrow view had no horizontal overflow; inspector close, Now, and the timeline remained reachable. Share restoration recovered the chosen instant, camera, layers, and custom weather. Keyboard selection of McMurdo preserved the instant, changed local time from 23:00 to 17:00, and returned focus to the location trigger. Reload restored the original shared New York view. The clean production tab reported no console errors or warnings and displayed no development controls. Screenshots are saved in [evidence](evidence/README.md).

Production JavaScript after the product-refinement pass is approximately 421 kB gzip, with the largest raw chunk 481 kB. The build enforces 500 kB total compressed JavaScript, 500 kB per raw JavaScript chunk, and 600 kB for the lunar map. This is larger in total than the original 210 kB gzip because the catalog, time-zone handling, and reliable civil-time implementation are now included; chunk separation alone is not a startup-performance claim. No chunk-size warning remains. The generated service worker passes cache installation, scoped cleanup, offline navigation fallback, and third-party API exclusion checks in a simulated cache environment. Real browser offline tests are authored separately.

`npm run test:browser` defines 25 browser cases across Chromium, Firefox, WebKit, mobile Chromium, and production offline. All 25 now pass locally on Windows; see the offline qualification below. The pinned GitHub Actions workflow runs validation/format/audit on Linux and Windows with Node 22/24, plus the Linux browser matrix and retained build/test artifacts. There is no configured Git remote and no CI run to report. See [RELEASE.md](RELEASE.md) for explicit outstanding gates and deployment/rollback instructions.

### Product refinement after preview review (November 13)

Revisited the primary discovery and viewing tasks after the preview evaluation. Local validation now passes 101 tests across 14 files, TypeScript, lint, the production build, runtime notices, build budgets, generated-worker contracts, and repository formatting. The browser matrix discovers 25 cases, including below-horizon discovery and reversible clear-sky preview; discovery is not execution evidence.

In-app Chromium checks covered 1280 × 720, 390 × 844, 320 × 568, and 844 × 390 viewports. The time dock measures 132, 130, 126, and 78 px respectively. The previous 390 × 844 dock measured 275 px. In short landscape, inspector content height increased from 62 to 172 px by placing time controls in one row and moving the exploration toolbar beside the inspector. No horizontal page overflow was observed. Native date/time editing fits on the smallest checked viewport; a repeated New York 01:30 offered both offsets and correctly selected UTC-05:00. Closing the time editor returns focus to its trigger.

Objects opens with immediately visible search and an above-horizon list. Tests cover searching the below-horizon Moon, jumping to its next rise, returning focus, preserving selection feedback through cloud changes, and keeping original source/custom weather when clearing the rendered sky. The Moon's daytime foreground atmosphere, night illumination, daylit ground, and curved cloud deck were inspected visually. A selected object's marker remained visible under 100% cloud cover. Graphics Retry preserved the target and created exactly one marker. A Chromium axe audit of the selected-object flow found no automated violations; structural audits include the time dialog, object details, and selected-object region. This does not replace assistive-technology testing.

The rebuilt production preview restored a shared clear-sky state while retaining the original custom 100% cloud cover. Restore brought that cloud cover back; clearing again kept keyboard focus on the corresponding Restore action. The production tab contained no development controls and reported no console warnings/errors. New [desktop and mobile captures](evidence/README.md) record the refined interface. The external phase 6 gates remain unchanged.

### Offline qualification and cache correction (November 13)

The first full browser run passed 24/25 cases and reproduced a blank production page after an offline reload. The HTML was cached, but asset lookups missed: installation used URL-only requests, browser script/style requests included `Origin`, and Vite preview returned `Vary: Origin`. The simulated cache originally compared URLs alone and could not expose that failure.

Manifest lookups now use the same URL-only request identity as installation. The cache version includes worker code as well as asset contents, keeping worker-only updates separate from the active worker's cache. The strengthened build check respects `Vary`, reproduces the original failure before the correction, and verifies offline JavaScript, CSS, and image bytes. It also checks that third-party APIs, unlisted same-origin URLs, asset query variants, and non-GET requests remain outside the cache handler.

On Windows with Node 24.22.1 and Playwright 1.65.0, all 25 browser cases pass without retries across Chromium, Firefox, WebKit, mobile Chromium, and production offline. The offline case now verifies a reload, a place change, and a shared-link reopen in a fresh offline tab with the 3D renderer and no page errors. All 101 domain/component tests, TypeScript, lint, formatting, the production build, and build budgets also pass. Generated Playwright reports are excluded from source linting so retaining failure evidence does not break subsequent validation. Physical-device, assistive-technology, sustained GPU, remote CI, and broader scientific qualification remain open.

### Evaluation follow-up: performance, structure and presentation (November 14)

Linux, Node 22.23.4, Playwright 1.65 with the preinstalled Chromium 153 (software GL via SwiftShader). 179 domain/component tests across 24 files, TypeScript, lint, formatting, the production build and build budgets pass. 39 Chromium cases pass (desktop, mobile emulation and production offline); Firefox and WebKit were not run in this environment.

- **Star pipeline.** Proper motion and precession run once per UTC day; each instant only rotates the catalog. 100 warm position updates for New York: median 1.0 ms, p95 1.8 ms (previously 2.4 ms / 4.4 ms on the same machine). The renderer no longer loops over the catalog per tick: refraction, extinction and the magnitude limit run in the star vertex shader, generated from the CPU model's constants. A pixel diff of the night scenario against the previous renderer found no pixel differing by more than 40/255. During playback the sky turns about the celestial pole between ticks (tested against advancing sidereal time to within 0.01° over a night).
- **Playback review fixes (PR #4).** The between-tick turn is now derived afresh each frame and is zero whenever playback stops or motion is reduced; a browser case pauses mid-tick at a 2° field and recenters, and the marker stays within 3 px of center (the previous renderer left it 46 px off). Labels, constellation lines, the target marker, the Sun, the Moon and star picking are all placed by turning the geometric direction and then refracting, as the star shader does; a unit case shows this matches a horizon star 120 s later to within 0.005°, while turning the refracted position was off by more than 0.03°.
- **Zoom and picking.** The field of view reaches 2°; centering the Sun or Moon frames the disc at about a quarter of the view, and the target ring grows to circle it. A browser run exposed a pre-existing race: a tap right after centering picked with the previous camera orientation. Picking now updates camera matrices first, and taps on stars within 2 px (Mizar and its 19″ companion) choose the brighter star.
- **Structure.** Exploration state is a reducer with its own tests; App delegates settings, sharing and the object card to components. `src/domain` imports nothing from the app, network or renderer, enforced by `tests/architecture.test.ts`.
- **Bundle.** Total JS 422 kB gzip including the Temporal polyfill, which now loads only where native Temporal is missing (about 45 kB gzip skipped on Chrome, Edge and Firefox). Chromium 153 here has native Temporal, so the browser cases exercise the native path and the unit tests the polyfill. The catalog is a separate chunk downloaded in parallel; it is still required before the first sky renders.
- **Presentation.** Each fact appears once on screen at a given size; text follows an 11/13/14 px scale. Desktop and 390 × 844 captures were inspected; physical-device, assistive-technology and contrast audits of the new sizes remain open.

### Leftovers after #4 (November 14)

183 domain/component tests, TypeScript, lint, formatting, the build and build budgets pass; 47 Chromium cases and the Firefox suite (under Xvfb, as in CI) pass locally (desktop, mobile emulation, production offline). CI runs the same suite on Firefox and WebKit.

- **Catalog off the startup path.** Startup now loads only the app and Astronomy Engine (about 100 kB gzip, previously about 218 kB with the catalog). The sky first shows the Sun and Moon; stars, labels and patterns appear when the catalog arrives, and a failed load offers a retry. A browser case holds the catalog request and checks that the sky and Objects panel work before it is released. The catalog stays in the offline cache.
- **Catalog recovery (PR #5 review).** The catalog is fetched as a JSON asset rather than imported as a module, because browsers may keep rejecting a failed module import without a new request. Any failure while loading or installing clears the attempt. A browser case aborts the first catalog request, restores the connection, and recovers through **Try again**; the failure notice is then withdrawn (passes in Chromium and in Firefox under Xvfb). The build budget now counts the catalog JSON with the JavaScript.
- **Labels and panels.** Elements drawn over the sky carry `data-occludes-sky`; label layout treats them as occupied, so a label like Deneb no longer sits under the place title.
- **Contrast.** axe's colour-contrast rule found no violations across 20 views (desktop and 390 × 844; night, day; home, each panel, a selected object). It could not judge 55 text elements over gradients or the live sky, so each was measured directly: text hidden, the background behind it captured, and contrast taken against its 98th-percentile brightest pixel, across night, day and sunset. Six failed by day (place line, eyebrow, Forecast pill, compass, the hint's button; lowest 1.8:1). A soft scrim behind the title, a backing for the compass, and more opaque pill and hint backgrounds bring all 65 measured elements to their requirement; the tightest is 4.9:1 against 4.5:1. Browser cases now run axe colour-contrast on the night and day sky. Screen-reader and physical-device checks remain open.
- **Remote CI.** The earlier note that no remote CI run existed is out of date: GitHub Actions runs the Linux/Windows Node 22/24 checks and the Linux browser matrix on every push to `main`; it passed for #5 (`30009f8`).

### Cloudflare deployment (November 14)

Checked with Wrangler 4.156.0's local runtime serving `dist/` with `wrangler.jsonc`:

- **Headers.** `/` and `/sw.js` return `Cache-Control: no-cache`; hashed files under `/assets/`, including the now-bundled Moon map, return `public, max-age=31536000, immutable`; other files keep Cloudflare's revalidating default. `/_headers` returns 404.
- **Redirects.** Cloudflare answers `/index.html` and `/credits.html` with 307 redirects to `/` and `/credits`. With the previous service worker, every offline navigation in Chromium failed (`net::ERR_FAILED`): it cached the redirected responses, and a navigation cannot be answered with one. The service worker now stores plain copies; offline, `/`, a shared-link URL, `/credits.html` and `/credits` all open, and the sky renders with no page errors. `scripts/check-build.mjs` simulates the redirects and asserts this.
- **Smoke check.** `npm run check:deployment` passed against the local runtime. For the production origin, see the next section.

### Production (November 15)

`https://elsewhere.orangely.xyz`, deployed by Cloudflare's Git integration from `main` at `fd79931`.

- **Same build.** The live service worker's cache is `elsewhere-2079230adcf3`, the name computed from every file of the build tested locally, so the deployed files match it.
- **Deployment check.** Cache headers, all 14 precached files and the hidden `_headers` pass. Of about 400 further requests from this environment, one failed to connect; the agent proxy's log attributes it to its own egress gateway, as it does two 503 responses during the first minute.
- **Browser.** Chromium loaded the app, the service worker took control, and with the network off `/`, `/credits.html` and `/credits` opened and the sky rendered as it did online.
- **Injected script.** Cloudflare adds its JavaScript detections script (bot detection, `/cdn-cgi/challenge-platform/scripts/jsd/main.js`, in a hidden iframe) to every HTML response, and the browser sends a report to `/cdn-cgi/rum`. It is not visitor analytics. The owner chose to keep it, so `public/credits.html` now discloses Cloudflare's role and the script, and the deployment check allows only this script: any other `/cdn-cgi/` script or Cloudflare's analytics beacon fails it. Offline, the script fails to load without affecting the app.
- **Weather.** Open-Meteo answered 429 from this environment, whose outbound address is shared; the app showed "Weather unavailable · neutral sky" as designed. Weather in production still needs a check from an ordinary connection.

### Planets (November 15)

Linux, Node 22.23.4, Playwright 1.65 with the preinstalled Chromium (software GL). 299 domain/component tests across 27 files, TypeScript, lint, formatting, the production build and build budgets pass. 53 Chromium cases pass (desktop, mobile emulation and production offline); Firefox and WebKit were not run in this environment and are left to CI.

- **Reference.** 90 Horizons observer samples (five planets, three places, six instants) and 10 rise/set days meet the limits in [SCIENCE.md](SCIENCE.md#independent-regression-fixtures); the largest differences are 0.005° in position, 0.12 mag in brightness and 60 s in rise and set, the last set by the reference's one-minute steps.
- **"What is that bright point?"** Browser cases open an evening Venus (`?scenario=venus`) and a midnight Jupiter (`?scenario=jupiter`), check that the planet heads the above-horizon list after the Sun and Moon, center it, and tap the middle of the sky; the Objects panel opens on the planet. Unit cases check that it is the brightest point up, that Venus is described as visible at civil dusk while Arcturus is still washed out, and that Venus at sunset is still washed out.
- **Share links.** A link made while a planet is centered carries an optional `focus` field and reopens centered on it, with its marker; links without the field still open, and malformed values are rejected. The share dialog names the centered object.
- **Cost.** 100 warm position updates for New York: median 1.08 ms, p95 1.71 ms with planets (1.02 ms and 2.11 ms without, on the same machine; within noise). The startup chunk is unchanged at 75 kB gzip.
- **Review fixes (PR #8).** A tap compares the nearest planet and the nearest star by screen distance (points within 2 px of each other go to the brighter). On January 19, 2026, Jupiter passes 0.46° from Wasat (δ Gem); a browser case zooms until they are about 10 px apart and taps each in turn. With the previous code the tap on Wasat opened Jupiter. A link records the selected object only while the view is still within 5% of the field of view of it, so after panning away or letting time move it, the link says nothing about centering and opens without a selection (a unit case and a browser case cover this). While the Sun is up, a planet within 15° of it gets an eye-safety warning whatever its twilight or weather; a unit case checks Venus at a Sun altitude of +1°, when it is already faintly drawn. 303 unit tests and 57 Chromium cases pass.
- **Presentation.** Evening Venus and midnight Jupiter were inspected at 1280 × 800: the planet is a labelled point drawn on the star scale, its label takes priority over star labels, and the details show magnitude, Venus's phase, its side of the Sun, rise and set, distance and apparent size. Physical-device and screen-reader checks remain open.

### Chinese and English (November 15)

Linux, Node 22.23.4, Playwright 1.65 with the preinstalled Chromium (software GL). 336 domain/component tests across 30 files, TypeScript, lint, formatting, the production build and build budgets pass. 64 Chromium cases pass (desktop, mobile emulation and production offline); Firefox and WebKit were not run in this environment and are left to CI.

- **Missing keys.** `zh-Hans.ts` is typed as the English catalog's `Messages`, so a missing or extra key fails type checking; `tests/i18n.test.ts` also compares the two catalogs' key paths and value kinds, and checks that the comparison fails when a key is removed or added.
- **No English left in Chinese.** `tests/fixtures/latin.ts` collects every text node and every `aria-label`, `aria-valuetext`, `placeholder`, `title` and `alt`, and reports any run of two or more Latin letters other than a short allowlist (Open-Meteo, Astronomy Engine, Elsewhere, HYG, NASA, LROC, km, km/h, mm/h, hPa, UTC, GMT, J2000, HTTP, PNG and the Home key). Elements marked with another `lang` (catalog star names kept in Latin, the "English" option) are skipped. A jsdom case walks the primary flows in Chinese (time editor, places, weather and custom weather, layers, objects, a planet, a centered object, the Moon below the horizon and its next rise, sharing) and finds nothing; the same scan finds over 50 words in the English interface, so it is not vacuous. A browser case (`tests/browser/language.spec.ts`) repeats the walk at 1280 × 800 and 390 × 844 and attaches a screenshot of each step; the screenshots were inspected. Every visibility explanation, weather problem and network failure is checked in Chinese by unit cases.
- **Accessibility.** The jsdom axe audit (all rules but contrast) passes at each step of the Chinese walk. In the browser, axe colour contrast passes over the night and day skies in Chinese, and the full WCAG 2 A/AA rule set passes with the Objects panel open in both languages. The existing English contrast cases are unchanged and pass.
- **Startup budget.** `scripts/check-build.mjs` now enforces startup JavaScript: the entry chunk, its static imports and the larger language catalog with its imports, under 115 kB gzip; each catalog under 15 kB gzip; no three.js at startup; no catalog text in startup chunks. Measured: entry 74 kB, English catalog 6.6 kB, Chinese 9.4 kB, so 108 kB (English) and 111 kB (Chinese) with Astronomy Engine, up from 102.5 kB before. Total JavaScript and data is 442 kB gzip (was 426 kB).
- **Sky labels.** Labels wait for the label font (`document.fonts.load`, with a timeout) before they are drawn, use Chinese system faces after Arial, and are as wide as they measure. A language change redraws them and frees the old textures (a unit case spies on each texture's `dispose`); a browser case checks that the canvas name and the target label (`木星 · 位置`) change. A unit case lays out English and Chinese labels in four directions at 92° on a 390 × 700 view and finds no overlaps.
- **Language choice.** Detection, the Settings override and its persistence (preferences saved before the field existed read as automatic), `lang` on the document, and a shared link that opens in the recipient's language are covered by unit and browser cases. The English text is unchanged: all earlier tests pass with their English assertions.
- **Known limits.** Native date and time inputs are drawn by the browser in its own interface language (e.g. "11:00 PM" in an English browser showing the Chinese app). Open-Meteo's provider error reasons are quoted in English. Fainter named stars without a confirmed Chinese name keep their catalog name. Traditional Chinese is not offered.
- **Review fixes (PR #9).** A language choice now commits against the latest preferences, so settings changed while its catalog downloads survive; when choices overlap, only the latest is saved, whichever download finishes last (`tests/languageChoice.test.tsx` gates each download to force both orders). Time-editor and place errors, and the Objects count announcement, are kept as codes and worded at render, so one already showing follows a language change. The three regression cases fail on the previous code and pass now.
- **Second review (PR #9).** A change of the browser's language, followed while the setting is automatic, now takes its turn in the same sequence as choices made in Settings, and a choice is saved only if its language is the one showing. A gated-download case fires `languagechange` while a Chinese choice is loading: the app stays in English and the setting stays automatic (it saved Chinese before).

### Sky moment prototype (November 15)

Linux, Node 22, Playwright 1.65 with the preinstalled Chromium (software GL). 359 domain/component tests across 33 files, TypeScript, lint, formatting, the production build and build budgets pass. 70 Chromium cases pass (desktop, mobile emulation and production offline; six are new); Firefox and WebKit were not run in this environment and are left to CI.

- **Image contents.** Postcards were generated in Chromium at 1280 × 800 and 390 × 844, in English and Chinese, for a midnight Jupiter, an evening Venus at dusk and a cloudy sunset, in every style and horizon, and inspected. Each shows the place name (never coordinates; a device location reads "My location"), local date, time and zone, the subject and facing, the Moon's phase, conditions with cloud cover, the provenance line for the weather source (forecast, recent, reanalysis, custom, clear-sky preview or none), a note that positions are calculated and the horizon and cloud shapes illustrative, and the Open-Meteo (CC BY 4.0) and HYG (CC BY-SA 4.0) credits. The illustrated style adds "Illustration" beside the time. Chinese text wraps between characters and keeps Latin names whole (unit case).
- **Same places in both styles.** The illustrated drawing's projection matches three.js's camera to six decimals over four views, including a 0.46 aspect and a 92° field (`tests/moment.test.ts`); in the generated images, Jupiter, Venus and the named stars sit at the same pixels in both styles. The ridge drawn on images is the renderer's ridge (shared `src/renderer/ridge.ts`), and every silhouette stays below 2° at all azimuths.
- **Capture.** The renderer copies its canvas in the same frame it draws (`capture`), with labels laid out as if no interface covered the sky; a browser case checks that the realistic image is 1200 px wide and not blank, that each style and horizon draws a new image, and that **Save image** names the file by date. Export is at screen resolution, scaled up on phones; off-screen high-resolution rendering is left to phase 4.
- **Links.** `subject` round-trips for objects and patterns; malformed values reject the link like any malformed field; links without it, and links with unknown fields, open as before (unit cases). Browser cases: a link with a subject starts away from its view and ends facing it with the object card; a key press during the turn stops it; with reduced motion it opens on the subject; an older link without a subject opens where it was left. The share dialog says the link turns to its subject. Device coordinates are shared rounded to 0.1° by default and exactly only when ticked (component case).
- **Language.** All new text is in both catalogs; the Chinese walk now also opens the keepsake image and finds no English in the dialog. The image itself is canvas pixels and is checked by inspection only.
- **Startup budget.** 113.6 kB gzip with the Chinese catalog (was about 111 kB), under the 115 kB limit; English catalog 7.3 kB, Chinese 10.2 kB. The image code (6.4 kB gzip) is a separate chunk loaded only on **Make an image**. Total JavaScript and data 452 kB gzip (was 442 kB).
- **Not done.** No user sessions (the owner runs them with [SKY-MOMENT-TEST.md](SKY-MOMENT-TEST.md)); no physical-phone check of capture memory or **Send image**; Firefox and WebKit capture not run locally.
- **Review fixes (PR #10).** "Copied" now belongs to the exact link written to the clipboard: after copying the precise link and unticking **Share my exact location**, the button offers to copy again, and a copy still in flight is not confirmed for a changed link. The previous image is withdrawn as soon as another variant or language starts drawing, so it cannot be saved or sent under the new choice; work pending when the dialog closes allocates no object URL. The view buttons and centering stop the arrival turn, like the visitor's own look. Illustrated images fade pattern lines by twilight and weather as the renderer does (none by day) and print no star names with Labels off. Saved files are named by the moment's local date. Each fix has a regression case (`tests/shareDialog.test.tsx`, `tests/momentImage.test.tsx`, `tests/moment.test.ts`, and a Zoom-in-during-the-turn browser step) that fails on the previous code.
- **Picture-book illustration (PR #10).** The illustrated style was repainted in a Japanese picture-book manner: palettes keyed to the Sun's altitude (night, blue hour, dusk, sunset, golden hour, day), watercolour washes and horizon mist, clouds from the low/mid/high cover (stratus streaks, soft shaded cumulus up to three tiers, altocumulus, cirrus) placed across the view, pastel stars with halos and twinkles, a larger glowing Moon with a faint earthshine, three hill layers with gouache texture and mist in the valleys, a house whose window lights at dusk with a thread of chimney smoke, a framing foreground tree, wildflowers by day, a picture-book town and a sea with a moon path and a far boat; paper grain, blooms, a vignette and a deckled panel edge finish the image. Inspected for a midnight Jupiter, an evening Venus, a 30% cloud sunset, midday, a full Moon and a clear night, in every horizon. Scenery above the horizon stays under 2° (town roofs 1.95°, boat mast 0.9°); the tree and house are placed only where they stay below the horizon line. Each image draws in 0.3–0.5 s in software-GL Chromium. The illustration unit cases (lines by day, labels off) and the browser image case still pass.

### Illustration repaint (November 16)

Linux, Node 22, Playwright 1.65 with the preinstalled Chromium (software GL). 364 domain/component tests across 33 files, TypeScript, lint, formatting, the production build and build budgets pass. 70 Chromium cases pass (desktop, mobile emulation and production offline); Firefox and WebKit were not run in this environment and are left to CI. Only the illustrated image changed: the realistic image, the live view, calculations and data sources are untouched.

- **What was repainted.** The illustrated style is now built from brush-like marks instead of flat vector shapes, in watercolour and gouache as a picture book would paint it (original artwork; no existing work's characters, scenes or compositions). `src/moment/paint.ts` holds the palettes (13 colours for each of six lights, by the Sun's altitude) and the marks; `clouds.ts` heaps cumulus from masses and smaller billows on one flat base, lights each billow from where the Sun or Moon is on the canvas, glows the bellies under a low Sun and burns the rim when the light stands behind; `landscape.ts` paints the horizon variant, then hill layers with lit and shaded slopes, small trees that fade with distance, a tree crown in three values, tapered grass, petalled flowers, a cottage, two onlookers, a headland by the sea, conifers under the mountains and a town stepping down the slopes under the city skyline. Stars are small uneven sparks with their own tilt; names are lettered in an italic book face (a brush-written face for Chinese where the device has one) over a soft shadow, and go above their object when below would fall on the land. The finish in `postcard.ts` adds diffusion (a small smoothed copy laid back over the painting), uneven pigment at two sizes, and a border of bare paper with a wandering painted edge; the compass becomes an inked paper disc.
- **Four rounds, each compared with the last.** Images were generated through the real share dialog for a midnight Jupiter, an evening Venus, a 30% cloud sunset, midday, a full Moon, a clear night, a 60% cloud noon and an overcast night, in all four horizons, at 1280 × 800 in English and 390 × 844 in Chinese (plus Chinese desktop and English phone for two scenes, and a centered Jupiter for the target ring), and inspected one by one. Round 1 replaced the flat shapes; round 2 removed the "pile of balls" clouds, the round-capped slope light and the wavy stamp-like paper edge, and dropped a ring around the Moon that read as a halo; round 3 removed seams in the slope light, spiky black grass and boulder-like garden trees; round 4 joined cloud bases that had broken into rows of separate puffs and softened the ends of the slope glazes. Before and after: [sunset, ridge](evidence/illustration-sunset-ridge.jpg), [night, city](evidence/illustration-night-city.jpg), [day, mountains](evidence/illustration-day-mountains.jpg), [dusk, sea](evidence/illustration-venus-sea.jpg), [60% cloud](evidence/illustration-windy-ridge.jpg), [phone, Chinese](evidence/illustration-phone-zh.jpg), and [the sunset through the rounds](evidence/illustration-rounds.jpg).
- **Still calculated.** The projection, the visibility model's choice of stars and planets, the Moon's phase and bright-limb angle and the fading of pattern lines are the same code as before; in the before-and-after pairs Venus and Sirius sit within a pixel of where they were, and the Sun and Moon in the same places. The Sun, the Moon, the planets and first-magnitude stars are painted after the clouds, so no illustrative cloud can cover them, whatever its shape (including the sheet drawn for an overcast sky). Clouds are also placed by their full painted footprint so that they usually pass beside these objects rather than behind; when no gap among bright stars can be found, a cloud may pass behind one and the star is painted over it, so the amount of cloud still follows the cover. Fainter stars can still go behind illustrative cloud, as before. A unit case draws a low Sun and a low Moon under full cover at every level and checks that every cloud is painted before the disc; it fails on the code before this fix (review on PR #11).
- **Nothing invented in the sky.** No Milky Way, meteors or aurora; the sky washes are level and shapeless on purpose. The number of clouds of each kind follows the low, mid and high cover as before.
- **The 2° rule.** Above the horizon line there is only the chosen variant: the ridge and mountains from `horizonAltitude`, town roofs to 1.95°, islands to 1.2° and a mast to 0.9° (named constants in `scenery.ts`, checked by a unit case). Hills, trees, houses, grass and people are drawn inside a clip that starts one pixel under the horizon line, so they cannot cover sky whatever their size; a unit case with a recording context checks, for each variant, that this clip exists and that the ground is drawn inside it. Another checks that a setting Sun's name is lettered above it, not across the hills.
- **Labels and wording.** With Labels off no name is drawn (existing unit case). "Illustration", the note that the Moon and planets are enlarged, the provenance line and the credits are unchanged.
- **Time to draw.** 0.03–0.31 s per image in software-rendered Chromium across the scenes above, with four pages drawing at once (measured from the image's canvas being created to PNG encoding starting). No `ctx.filter`; soft edges use gradients and `shadowBlur`.
- **Budgets.** Startup is unchanged at 114 kB gzip with the Chinese catalog. The image chunk, loaded only on **Make an image**, grew from 12.0 to 19.4 kB gzip; total JavaScript and data 465 kB gzip (was 458 kB), under the 500 kB limit.
- **Not done.** No user sessions and no physical phones. The brush-written Chinese face and the italic book face depend on the device's fonts; this environment has neither Kaiti nor Palatino, so the images here show the fallbacks (the system Chinese face, a generic serif italic). Looking straight up, with no horizon in view, the image is a washed sky with stars and nothing else. The illustration is still drawn only on the image; the live view is unchanged.

### Daytime clouds, twilight Moon and title legibility (November 19)

Linux, Node 22, Playwright 1.65 with the preinstalled Chromium (software GL). 390 domain/component tests, TypeScript, lint, formatting, the build and budgets pass; all 58 desktop Chromium browser cases pass, and the new pixel cases also pass under mobile emulation. Firefox and WebKit were not run here.

- **Clouds.** The daytime cloud shader is lit from below: thickness darkens cores to a sky-tinted base, a short march toward the Sun lights sunward lobes, thin margins glow when backlit and distant clouds fade into the horizon sky. The coverage threshold is fitted to the noise so mean opacity follows the reported cover. Compared before and after in `day`, `windy`, `sunset`, `rain`, `snow`, `overcast` and `polar`, facing north, south and upward, at 1280 × 720 and 390 × 844.
- **Twilight Moon.** The unlit hemisphere had been drawn as about 0.4× the surrounding sky between roughly −1.4° and −9° solar altitude, a dark hole around a young crescent. It now shows the sky in front of it plus earthshine; the opaque disc still hides stars by depth. New scenario `dusk` (civil dusk, 12% crescent).
- **Title.** Over a bright cloud the place line and eyebrow fell to about 1.2:1 between glyph outline and background. A tight, layered text shadow and a brighter place line raise this to about 3.1–3.4:1 over pure white, without a scrim.
- **Pixel checks.** `tests/browser/sky-pixels.spec.ts` samples the rendered canvas: the zoomed crescent's unlit side against the sky beside it, and each title line over a forced white backdrop. Both cases fail on the previous code.
- **Not done.** No physical GPU or phone; cloud shading cost rose from about 10 to about 15 noise lookups per pixel and has not been measured on a midrange device.

### Share-menu postcard: default Clear Sky

- **Default:** Both illustrated and realistic postcards start with Clear Sky enabled.
- **Scope:** The choice affects only the image, not the live weather or shared link.
- **Science:** The instant, astronomy, daylight visibility and location remain unchanged.
- **Capture:** Realistic WebGL uses temporary image-only weather and restores live weather in `finally`.
- **Disclosure:** The PNG prints the localized Clear Sky label and identifies removed cloud cover.
- **Choice:** Unticking Clear Sky uses the original captured weather for the postcard.
- **Tests:** `tests/moment.test.ts`, `tests/momentImage.test.tsx` and the Playwright postcard test.
- **Limits:** Device save/share and screenshot aesthetics still require separate visual qualification.

### Cloudy watercolor postcard refinement

- **Cumulus:** Joined, uneven cloud banks use seed-deterministic, asymmetric rounded crowns.
- **Other clouds:** Mid-level ribbons, high cirrus and overcast veils remain translucent and restrained.
- **Composition:** Fewer cloud masses preserve space around the light, Sun, Moon and stars.
- **Unchanged:** Live WebGL, weather provenance, science projection and real sky states.
- **Tests:** `tests/cloudArtwork.test.ts` checks contours and Canvas state.
- **Screenshots:** Playwright captures wind, rain, sunset and overcast with Clear Sky unchecked.
- **Review gate:** Inspect the final browser PNGs before accepting artistic quality.

### PR #31: density-field watercolor clouds

- Cumulus uses overlapping seeded cloud masses, multi-scale noise, soft alpha and local pigment lighting.
- Each cloud renders to a small offscreen Canvas 2D bitmap and is smoothed into the postcard.
- Recording-only contexts use a gradient fallback; neither path touches the live sky or astronomy.
- The Cloud Field unit tests check reproducibility, soft transparent edges and balanced Canvas state.
- Browser artwork screenshots must still be reviewed manually for visual quality.

## Interface polish and repainted landscapes (December 31, 2026)

- **Land of a place.** `packages/sky-engine/test/placeLandscapes.test.ts` paints each horizon without artwork and checks that one place and hour always give the same picture, that another place gives another one, that the outlines of the range and the headland do not change between noon and midnight, and that the range is never cut off flat. Pictures were inspected at 1200 × 990 and 1200 × 800 for day, golden hour, sunset, dusk and night in four seasons.
- **Clouds.** The thickest paint of a heaped cloud covers less than 82 % of the sky behind it and a broken deck less than half (`cloudArtwork.test.ts`). The Sun, the Moon, the planets and the brightest stars are still painted after every cloud.
- **Offline.** The app downloads no landscape artwork any more; a browser case paints mountains and the sea for the first time while offline.
- **Time slider.** Its colours turn at the calculated sunrise, sunset and civil twilight; `tests/daylight.test.ts` checks their places, their order from 78° south to 70° north in six months, and polar day and night.
- **Keepsake text.** The place, the direction, the Moon and the weather were inspected in both languages; no line starts with a closing Chinese punctuation mark.
- **Browser suites.** 218 cases pass in the preinstalled Chromium (desktop, phone emulation and production offline; 41 skip themselves by condition). Firefox and WebKit were not run in this environment and are left to CI.
- **Inspected by eye** at 1440 × 900, 1280 × 900, 390 × 844 and 360 × 760, in both languages: the main view, all panels, the place, time and share dialogs and the star map page.

## Bundle budget governance (PR #35)

`npm run build` automatically runs `scripts/check-build.mjs` via the npm
`postbuild` hook. It prints the full distribution before enforcing the hard
gates, so an over-budget build still shows the exact largest contributors.

`npm run validate` runs the built-in Node tests for `scripts/build-budget.mjs`,
builds the production files, and invokes the existing `scripts/check-build.mjs`.
The same script still tests service-worker installation, offline asset recovery,
the `Vary: Origin` policy, navigation fallbacks and API exclusions.

The report lists **exact byte counts**, not rounded kB: all JS and JSON chunks
(including dynamic imports and `stars.json`), startup static imports plus the
larger language graph, individual language bundles, the largest raw JS file,
the hashed Moon image, dynamic import edges, and per-module deltas from the
committed PR #34 baseline in `scripts/build-budget-baseline.json`.
Name comparisons ignore content hashes only; **no bytes are excluded**.
The baseline was measured from the successful PR #34 CI `elsewhere-preview`
artifact (same source tree as main merge `1c08f892`), with
`gzipSync` default compression on emitted bytes.

Strict existing gates remain total JS/JSON gzip < 540,000 B (raised from 500,000 B so the
illustrated keepsakes can paint their scenery), startup gzip
< 115,000 B, each language gzip < 15,000 B, largest raw JS chunk < 500,000 B,
Moon image < 600,000 B, and hashed immutable production assets.
Nonblocking warnings start if total gzip exceeds 520,000 B or the largest
raw JS chunk exceeds 480,000 B. Growth over 5,000 B from the recorded baseline
is also warned. Re-baseline only after documenting and reviewing actual changes.

### Lossless star catalog packaging (#35)

`src/data/stars.json` retains all **5,070** HYG v4.1 stars (347 named), in the
original magnitude order. The import script now writes eight columns instead of
5,070 row arrays. Decimal numbers are stored as scaled integers **only if** the
full JavaScript double round-trips exactly; coordinates needing eight decimal
places remain decimal strings. The browser fetches the hashed JSON asset and
decodes the columns before the existing retryable catalog installation. Its
network, offline cache, star identifiers, astrometry and reference fixtures
are unchanged. `tests/starCatalogEncoding.test.ts` compares the SHA-256 of
the complete decoded row-major catalog to the pre-optimization source digest
`0d079f39f6ae31ead9dd9968d8974801266934272b7013f4fe7b3baf83c1e172`.
