import { expect, Page, test } from '@playwright/test';

async function mockGoogleFonts(page: Page) {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock */' })
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
  );
}

test.describe('Sitewide Seasonal Color Schemes (Homepage -> Workspace -> Appearance -> Public Pages)', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies();
    await mockGoogleFonts(page);
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('thresh_theme_dark', '0');
      localStorage.setItem('thresh_sundown_policy', 'DAYTIME_ONLY');
    });
    await page.reload();
  });

  test('propagates homepage seasonal pick into Individual workspace, supports live Appearance switching + reload persistence, and preserves School colors in Team view', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const viewport = page.viewportSize()!;
    const isMobile = viewport.width < 640;

    // 1. Select Cross Country on homepage -> verify :root tokens + dataset
    await expect(page.getByTestId('season-edition-xc')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('season-edition-xc').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme-source', 'seasonal');
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'xc');
    const rootXcAccent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--ap-school-accent-light').trim()
    );
    expect(rootXcAccent.toUpperCase()).toBe('#1E4D36');

    // 2. Enter Independent Athlete Demo -> verify .ap-surface-individual inherits XC (#1E4D36)
    await page.goto('/?sample=athlete');
    const individualShell = page.locator('[data-workspace-surface="individual"]');
    await expect(individualShell).toBeVisible({ timeout: 15000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme-source', 'seasonal');
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'xc');

    const computedIndividualAccent = await individualShell.evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--ap-school-accent').trim()
    );
    expect(computedIndividualAccent.toUpperCase()).toBe('#1E4D36');

    // 3. Open Account -> Settings & Profile -> Themes & Display and verify live switching + mobile touch targets
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-profile-zones').click();
    await page.getByTestId('settings-nav-display').click();
    await page.getByTestId('settings-more-display-toggle').click();
    const schemeSection = page.getByTestId('appearance-seasonal-scheme');
    await expect(schemeSection).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('seasonal-scheme-team-override-note')).toHaveCount(0);

    if (isMobile) {
      const targetAudit = await schemeSection.evaluate((el) => {
        const buttons = Array.from(el.querySelectorAll('button'));
        const undersized = buttons
          .filter((b) => b.getBoundingClientRect().height < 43.5)
          .map((b) => `${b.getAttribute('data-testid')}=${b.getBoundingClientRect().height.toFixed(1)}px`);
        return {
          count: buttons.length,
          undersized,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      expect(targetAudit.count).toBe(5);
      expect(targetAudit.undersized).toEqual([]);
      expect(targetAudit.overflow).toBe(false);
    }

    // Switch through Finals -> Indoor -> Track -> Auto -> Finals
    await page.getByTestId('seasonal-scheme-championship').click();
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'championship');
    expect(
      (
        await individualShell.evaluate((el) =>
          getComputedStyle(el).getPropertyValue('--ap-school-accent').trim()
        )
      ).toUpperCase()
    ).toBe('#121413');

    await page.getByTestId('seasonal-scheme-indoor').click();
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'indoor');
    expect(
      (
        await individualShell.evaluate((el) =>
          getComputedStyle(el).getPropertyValue('--ap-school-accent').trim()
        )
      ).toUpperCase()
    ).toBe('#1D3557');

    await page.getByTestId('seasonal-scheme-track').click();
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'track');
    expect(
      (
        await individualShell.evaluate((el) =>
          getComputedStyle(el).getPropertyValue('--ap-school-accent').trim()
        )
      ).toUpperCase()
    ).toBe('#B83A24');

    await page.getByTestId('seasonal-scheme-auto').click();
    const expectedAuto = await page.evaluate(() => {
      const now = new Date();
      const m = now.getMonth();
      const d = now.getDate();
      if (m >= 7 && m <= 10) return 'xc';
      if (m === 11 || m <= 1) return 'indoor';
      if ((m === 4 && d >= 15) || m === 5) return 'championship';
      return 'track';
    });
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', expectedAuto);

    // Explicitly pick Finals and verify reload persistence inside /?demo=1&sample=athlete
    await page.getByTestId('seasonal-scheme-championship').click();
    await page.goto('/?demo=1&sample=athlete');
    await expect(page.locator('[data-workspace-surface="individual"]')).toBeVisible({
      timeout: 15000,
    });
    await page.waitForTimeout(300);
    await expect(page.locator('html')).toHaveAttribute('data-theme-source', 'seasonal');
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'championship');

    // 4. Enter Coach Sample -> school color takes precedence and override note displays
    await page.goto('/');
    await page.getByTestId('explore-coach-sample-btn').click();
    await expect(page.locator('[data-workspace-surface="team"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme-source', 'school');
    const schoolAccent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--ap-school-accent-light').trim()
    );
    expect(schoolAccent.toUpperCase()).toBe('#B83A24');

    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-profile-zones').click();
    await page.getByTestId('settings-nav-display').click();
    await page.getByTestId('settings-more-display-toggle').click();
    await expect(page.getByTestId('seasonal-scheme-team-override-note')).toBeVisible();

    // 5. Static public pages (/for-athletic-directors & /procurement) reflect persisted XC preference
    await page.evaluate(() => {
      localStorage.setItem('thresh_seasonal_color_scheme', 'xc');
    });
    await page.goto('/for-athletic-directors');
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'xc');
    const adHeaderAccent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--header-accent').trim()
    );
    expect(adHeaderAccent.toLowerCase()).toBe('#1e4d36');

    await page.goto('/procurement');
    await expect(page.locator('html')).toHaveAttribute('data-season-edition', 'xc');
    const procBtnBg = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--btn-primary-bg').trim()
    );
    expect(procBtnBg.toLowerCase()).toBe('#1e4d36');

    expect(pageErrors).toEqual([]);
  });
});
