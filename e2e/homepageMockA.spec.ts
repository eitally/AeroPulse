import { expect, test } from '@playwright/test';

test.describe('MeetReady Homepage v3 — Editorial Split Stage (Desktop & Mobile)', () => {
  test.beforeEach(async ({ page, context }) => {
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock */' })
    );
    await page.route('https://fonts.gstatic.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
    );
    await context.clearCookies();
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('renders v3 Editorial Split Stage, No Advertising Ever, unified Coach/Athlete auth, Athletic.net/TFRRS benefits, and clickable COPPA 13+ modal in Light & Dark modes', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const viewport = page.viewportSize();
    if (!viewport || viewport.width >= 640) {
      await expect(page.locator('header a[href="/for-athletic-directors"]')).toBeVisible({
        timeout: 15000,
      });
    }
    const sampleCard = page.getByTestId('splash-sample-card');
    await expect(sampleCard).toContainText('01:08.42');
    await sampleCard.getByRole('tab', { name: /Visual Workout Planner & Pace Pods/i }).click();
    await expect(sampleCard).toContainText('3:04');
    await sampleCard.getByRole('tab', { name: /Offline Stopwatch & Field Sheets/i }).click();
    await expect(sampleCard).toContainText('01:08.42');
    await expect(
      page.getByRole('heading', { name: /Every event\. Every mark\.\s*One team platform\./i })
    ).toBeVisible();
    await expect(page.getByTestId('hero-trust-strip')).toContainText(
      'Always free for individual athletes & parents'
    );
    await expect(page.getByTestId('homepage-m-underlay')).toBeVisible();
    await expect(page.getByTestId('hero-track-svg')).toBeVisible();
    await expect(page.getByTestId('hero-static-product-preview')).toBeVisible();

    // Seasonal editions switcher toggles hero artwork + unique season-specific feature spotlight cleanly
    await expect(page.getByTestId('homepage-season-switcher')).toBeVisible();
    const spotlight = page.getByTestId('homepage-season-spotlight');
    await expect(spotlight).toBeVisible();
    await page.getByTestId('season-edition-xc').click();
    await expect(page.getByTestId('hero-track-svg')).toHaveAttribute('data-edition', 'xc');
    await expect(spotlight).toContainText('Offline Rapid Finish-Chute Queue');
    await page.getByTestId('season-edition-indoor').click();
    await expect(page.getByTestId('hero-track-svg')).toHaveAttribute('data-edition', 'indoor');
    await expect(spotlight).toContainText('Flat, Banked 200m & Altitude Conversions');
    await page.getByTestId('season-edition-championship').click();
    await expect(page.getByTestId('hero-track-svg')).toHaveAttribute('data-edition', 'championship');
    await expect(spotlight).toContainText('HS State, Nationals & NCAA Benchmarks');
    await page.getByTestId('season-edition-track').click();
    await expect(page.getByTestId('hero-track-svg')).toHaveAttribute('data-edition', 'track');
    await expect(spotlight).toContainText('0.01s Oval Splits & Live Field Pit Sheets');

    // Ensure inline fake athlete telemetry preview is permanently gone from splash
    await expect(page.getByTestId('homepage-live-cockpit-preview')).toHaveCount(0);
    await expect(page.getByTestId('specimen-coach-panel')).toHaveCount(0);
    await expect(page.getByTestId('specimen-atl-value')).toHaveCount(0);

    // Zero em-dashes rendered anywhere on the homepage
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toContain('—');

    // Hero copy & above-the-fold Option B Horizon Chapter Bar
    await expect(page.getByTestId('explore-coach-sample-btn')).toHaveText('Explore Coach Sample');
    await expect(page.getByTestId('try-athlete-sample-btn')).toHaveText('Explore Analytics');
    await expect(page.getByTestId('hero-get-started-btn')).toContainText('Get Started Free');
    await expect(
      page.locator('section[aria-label="MeetReady Track, Field and Cross Country Overview"] button')
    ).toHaveCount(3);
    await expect(
      page.locator('#for-school-athletes').getByTestId('try-school-athlete-sample-btn')
    ).toHaveText('School Athlete Sample');
    await expect(page.getByTestId('open-fan-stopwatch-btn')).toHaveText('Fan Stopwatch');

    // Option B Horizon Chapter Bar uses updated labels: Cross Country, Winter Indoor, Track & Field, Playoffs
    await expect(page.getByTestId('season-edition-indoor')).toContainText('Winter Indoor');
    await expect(page.getByTestId('season-edition-track')).toContainText('Track & Field');
    await expect(page.getByTestId('season-edition-championship')).toContainText('Playoffs');

    // Four equal vertical-rail showcases (Coaches, Individual Athletes, School Athletes, Parents & Fans)
    const matrix = page.getByTestId('splash-benefits-matrix');
    await expect(matrix).toContainText('For Coaches');
    await expect(matrix).toContainText('Run full team practices');
    await expect(matrix).not.toContainText('80-athlete');
    await expect(matrix).toContainText('Parent/Guardian CC');
    await expect(matrix).not.toContainText('two-adult');
    await expect(matrix).toContainText('Hy-Tek, Athletic.net & FinishLynx Sync');
    await expect(matrix).toContainText('For Individual Athletes');
    await expect(matrix).toContainText('Dual-Engine Cardio + Orthopedic Load');
    await expect(matrix).toContainText('For School & Team Athletes');
    await expect(matrix).toContainText('Built for Athletic Directors & District Safety');
    await expect(matrix).toContainText('For Parents & Fans');
    await expect(matrix).not.toContainText('Team OS');
    await expect(matrix).not.toContainText('60s');

    // Sign-in card starts hidden behind top-bar Sign in button & Get Started Free CTA
    await expect(page.getByTestId('homepage-auth-card')).toHaveCount(0);
    await expect(page.getByTestId('open-signin-modal-btn')).toBeVisible();
    await page.getByTestId('open-signin-modal-btn').click();

    // Unified auth modal card: neutral Email address placeholder (zero .edu bias)
    const authCard = page.getByTestId('homepage-auth-card');
    await expect(authCard).toBeVisible();
    await expect(authCard.getByTestId('no-ads-guarantee-card')).toContainText('No Advertising. Ever.');
    const emailInput = authCard.getByLabel('Email address');
    await expect(emailInput).toBeVisible();
    await expect(emailInput).toHaveAttribute('placeholder', 'Email address');
    await expect(emailInput).toHaveValue('');
    await expect(authCard.getByTestId('continue-with-email-btn')).toBeVisible();
    await expect(authCard.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(authCard.getByRole('button', { name: /Connect with Strava/i })).toBeVisible();

    // Responsive geometry & >=44px mobile touch targets
    const authBox = await authCard.boundingBox();
    expect(authBox).not.toBeNull();

    const isMobile = Boolean(page.viewportSize() && page.viewportSize()!.width < 900);
    if (isMobile) {
      const touchTargets = [
        page.getByTestId('onboarding-role-coach'),
        page.getByTestId('onboarding-role-athlete'),
        page.getByTestId('continue-with-email-btn'),
        page.getByRole('button', { name: /Continue with Google/i }),
        page.getByRole('button', { name: /Connect with Strava/i }),
        page.getByTestId('coppa-explainer-trigger'),
      ];
      for (const locator of touchTargets) {
        const box = await locator.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    } else {
      expect(authBox!.width).toBeGreaterThanOrEqual(360);
      expect(authBox!.width).toBeLessThanOrEqual(460);
    }

    // Toggle Coach <-> Athlete <-> Parent role helper inside Sign-In modal
    await expect(page.getByTestId('homepage-role-helper')).toContainText('Team Setup');
    await page.getByTestId('onboarding-role-athlete').click();
    await expect(page.getByRole('heading', { name: /Sign In or Get Started/i })).toBeVisible();
    await expect(page.getByTestId('homepage-role-helper')).toContainText('auto-join');
    await expect(authCard.getByRole('button', { name: /Connect with Strava/i })).toBeVisible();
    await page.getByTestId('onboarding-role-parent').click();
    await expect(page.getByTestId('homepage-role-helper')).toContainText('Family Hub');
    await expect(authCard.getByRole('button', { name: /Connect with Strava/i })).toHaveCount(0);
    await page.getByTestId('onboarding-role-coach').click();

    // Zero-code homepage: team code prompt lives in Step 2 (or QR /join/:code link), never cluttering Step 1
    await expect(page.getByTestId('header-team-code-btn')).toHaveCount(0);
    await expect(page.getByTestId('homepage-drawer-teamcode')).toHaveCount(0);

    // Clickable COPPA 13+ explainer modal
    await page.getByTestId('coppa-explainer-trigger').click();
    const coppaModal = page.getByTestId('coppa-explainer-modal');
    await expect(coppaModal).toBeVisible();
    await expect(coppaModal).toContainText('13 or older');
    await expect(coppaModal).toContainText('Trackside Stopwatch');
    await expect(coppaModal).toContainText('Parent / Guardian visibility');
    await expect(coppaModal).toContainText('No Advertising. Ever.');
    await page.getByTestId('coppa-explainer-close').click();
    await expect(coppaModal).toHaveCount(0);

    // Close Sign-In modal cleanly
    await page.getByTestId('close-signin-modal-btn').click();
    await expect(page.getByTestId('homepage-auth-card')).toHaveCount(0);

    const overflowLight = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowLight).toBe(false);

    // Dark mode toggle + zero horizontal overflow
    await page.getByRole('button', { name: /Toggle color theme/i }).click();
    const overflowDark = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowDark).toBe(false);

    // Footer links remain present
    await expect(page.locator('footer a[href="/privacy"]')).toBeVisible();
    await expect(page.locator('footer a[href="/terms"]')).toBeVisible();
    await expect(page.locator('footer a[href="/procurement"]')).toBeVisible();
    await expect(page.locator('footer')).toContainText('Track, Field & Cross Country');
    await expect(page.locator('footer a[href="/for-athletic-directors"]')).toHaveCount(0);

    // Verify logged-in Clay (Team) vs. Asphalt (Individual Athlete) workspace surface differentiation
    await page.getByTestId('explore-coach-sample-btn').click();
    await expect(page.locator('[data-workspace-surface="team"]')).toBeVisible({ timeout: 15000 });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('try-athlete-sample-btn').click();
    await expect(page.locator('[data-workspace-surface="individual"]')).toBeVisible({
      timeout: 15000,
    });
    if (!isMobile) {
      await expect(page.getByTestId('workspace-surface-badge')).toContainText(/Personal|Individual/i);
    }

    expect(pageErrors).toEqual([]);
  });
});
