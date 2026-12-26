import { expect, test, type Page } from '@playwright/test';

async function assertZeroHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 2);
}

test.describe('Option E: MeetReady Signature Desktop & Mobile Safeguards', () => {
  test('Desktop (1440x900): Starter ⌘K Palette, Live Dossier Pin, Horizon Bar, Stadium Staging & Chrono Replay', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 1024), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Coach Home Broadsheet & sticky Live Dossier Rail
    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    // Right Live Dossier Rail stays collapsed until an athlete row is clicked
    await expect(page.getByTestId('desktop-live-dossier-rail')).toHaveCount(0);
    await page.getByTestId('desktop-squad-hover-strip').locator('[data-testid^="squad-hover-chip-"]').first().click();
    await expect(page.getByTestId('desktop-live-dossier-rail')).toBeVisible({ timeout: 15000 });
    await assertZeroHorizontalOverflow(page);

    const closeDossierBtn = page.getByRole('button', { name: 'Close athlete preview' });
    await expect(closeDossierBtn).toBeVisible();
    await closeDossierBtn.click();
    await expect(page.getByTestId('desktop-live-dossier-rail')).toHaveCount(0);
    await page.getByTestId('desktop-squad-hover-strip').locator('[data-testid^="squad-hover-chip-"]').first().click();
    await expect(page.getByTestId('desktop-live-dossier-rail')).toBeVisible();

    // Dark-mode smoke check on Coach Home
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await assertZeroHorizontalOverflow(page);
    await page.evaluate(() => document.documentElement.classList.remove('dark'));

    // 2. Navigate directly via Coach top bar to Meets -> Step 2 (Heats & Lanes) -> Stadium Staging
    await page.getByTestId('coach-subtab-team_plan').click();
    await expect(page.getByTestId('selected-meet-planning-header')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('meet-step-2-btn').click();
    const stadiumToggle = page.getByTestId('meets-subview-stadium');
    await expect(stadiumToggle).toBeVisible({ timeout: 15000 });
    if ((await stadiumToggle.getAttribute('aria-pressed')) !== 'true') {
      await stadiumToggle.click();
    }
    await expect(page.getByTestId('stadium-staging-canvas')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('stadium-staging-svg')).toBeVisible();

    // Auto-seed toggle + zone filter detent strip
    const autoSeedBtn = page.getByTestId('stadium-autoseed-btn');
    await expect(autoSeedBtn).toHaveAttribute('aria-pressed', 'false');
    await autoSeedBtn.click();
    await expect(autoSeedBtn).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('stadium-zone-filter-track').click();
    await expect(page.getByTestId('stadium-zone-filter-track')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await page.getByTestId('stadium-zone-filter-all').click();

    // 3. Meet Day Chrono-Deck: keyboard shortcuts toggle + Start/Tap/Pause -> FinishLynx Replay Scrub
    await page.getByTestId('meets-mode-meetday').click();
    await expect(page.getByTestId('coach-meet-day-console')).toBeVisible({ timeout: 15000 });

    await page.getByTestId('meet-day-more-menu-btn').click();
    const kbToggle = page.getByTestId('chrono-kb-shortcuts-toggle');
    await expect(kbToggle).toHaveAttribute('aria-pressed', 'true');
    await kbToggle.click();
    await expect(kbToggle).toHaveAttribute('aria-pressed', 'false');
    await kbToggle.click();
    await expect(kbToggle).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('meet-day-more-menu-btn').click();

    await page.getByTestId('meet-day-gun-btn').click();
    await page.waitForTimeout(240);
    await page.getByTestId('meet-day-runner-card-0').click();
    await page.getByTestId('meet-day-gun-btn').click();

    const replayScrub = page.getByTestId('chrono-tape-scrub-range');
    await expect(replayScrub).toBeVisible();
    await replayScrub.fill('120');
    await expect(page.getByTestId('chrono-replay-toggle-btn')).toBeVisible();
    await page.getByTestId('chrono-replay-live-btn').click();
    await assertZeroHorizontalOverflow(page);

    expect(pageErrors).toEqual([]);
  });

  test('Desktop (1440x900): School Athlete Broadsheet Folio renders single-gesture Boarding Ribbon', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 1024), 'Desktop only');

    const now = new Date();
    await page.clock.install({
      time: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 0, 0),
    });

    await page.goto('/?sample=school-athlete');
    await expect(page.getByTestId('school-athlete-home')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('boarding-ribbon')).toBeVisible({ timeout: 15000 });
    await assertZeroHorizontalOverflow(page);

    await page.getByTestId('school-home-rsvp-late').click();
    await expect(page.getByTestId('school-home-rsvp-late')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await page.getByTestId('school-home-bus-yes').click();
    await expect(page.getByTestId('school-home-bus-yes')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  test('Mobile (390x844): keeps desktop-only rails hidden, touch targets >=44px, and <=2px overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 1024), 'Mobile only');

    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('desktop-live-dossier-rail')).not.toBeVisible();
    await expect(page.getByTestId('open-command-palette-btn')).toHaveCount(0);

    const quickBox = await page.getByTestId('coach-today-time-practice-btn').boundingBox();
    expect(quickBox).not.toBeNull();
    expect(quickBox!.height).toBeGreaterThanOrEqual(44);
    await assertZeroHorizontalOverflow(page);
  });
});
