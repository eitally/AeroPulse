import { expect, test, type Page } from '@playwright/test';

async function assertZeroHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
}

test.describe('Phase 2: Coach 5-Tab Home/Workouts Split, Calendar Feed & RSVP Ops E2E', () => {
  test('Desktop (1440x900): clean 3-section Coach Home -> Workouts tab -> Roll Call Apply RSVPs -> Meets & Plan Conflict Scratch -> Athlete RSVP', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Coach Demo Mode -> clean 3-section Home (panel links, alerts, messaging only)
    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-quick-ops-strip')).toBeVisible();
    await expect(page.getByTestId('coach-home-alerts')).toBeVisible();
    await expect(page.getByTestId('coach-home-messaging')).toBeVisible();

    // Roll Call and Workout Builder must NOT render on initial Home overview
    await expect(page.getByTestId('roll-call-save-btn')).toHaveCount(0);
    await expect(page.getByTestId('coach-clipboard-builder')).toHaveCount(0);

    // 2. Navigate to unified Training tab -> Today's Practice & Workout Builder
    await page.getByTestId('coach-subtab-workouts').click();
    await expect(page.getByTestId('coach-workouts-screen')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-practice-live-panel')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('training-subtab-builder').click();
    await expect(page.getByTestId('coach-clipboard-builder')).toBeVisible({ timeout: 15000 });

    // 3. Return to Home -> open Roll Call sub-pane -> Apply RSVPs -> Back to Home
    await page.getByTestId('coach-subtab-clipboard').click();
    await page.getByTestId('quick-ops-roll-call-btn').click();
    await expect(page.getByTestId('coach-daily-ops-panel')).toBeVisible({ timeout: 15000 });
    const applyRsvpsBtn = page.getByTestId('roll-call-apply-rsvps-btn');
    await expect(applyRsvpsBtn).toBeVisible();
    await applyRsvpsBtn.click();
    await expect(page.getByTestId('roll-call-saved-banner')).toBeVisible();
    await page.getByTestId('coach-back-to-home-btn').click();
    await expect(page.getByTestId('coach-quick-ops-strip')).toBeVisible();

    // 4. Open Training Calendar sub-tab inside Training (separate from Meets)
    await page.getByTestId('coach-subtab-workouts').click();
    await page.getByTestId('training-subtab-plan').click();
    await expect(page.getByTestId('coach-training-plan-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('meet-day-packet-modal')).toHaveCount(0);

    // 5. Open Meets -> Full-Width Meet Switcher Header -> Slide-Over Calendar Drawer & Calendar Subscribe Popover
    await page.getByTestId('coach-subtab-team_plan').click();
    await expect(page.getByTestId('season-horizon-bar')).toHaveCount(0);
    await expect(page.getByTestId('selected-meet-planning-header')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('meet-calendar-drawer-toggle').click();
    await expect(page.getByTestId('meet-calendar-drawer')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-meet-calendar-rail')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-team-events-bar')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('coach-events-calendar-subscribe-btn').click();
    await expect(page.getByTestId('ics-apple-webcal-link')).toBeVisible();
    await expect(page.getByTestId('ics-google-calendar-link')).toBeVisible();
    const rotateBtn = page.getByTestId('ics-rotate-token-btn');
    await expect(rotateBtn).toBeVisible();
    const beforeCopyHref = await page.getByTestId('ics-apple-webcal-link').getAttribute('href');
    await rotateBtn.click();
    const afterRotateHref = await page.getByTestId('ics-apple-webcal-link').getAttribute('href');
    expect(afterRotateHref).not.toBe(beforeCopyHref);
    await page.getByTestId('meet-calendar-drawer-close').click();

    // 6. Step 1 Roster & Events: RSVP conflict banner + Scratch Conflicted button
    await page.getByTestId('meets-subview-meetday').click();
    const conflictBanner = page.getByTestId('meet-rsvp-conflict-banner');
    await expect(conflictBanner).toBeVisible({ timeout: 15000 });
    await page.getByTestId('meet-scratch-conflict-btn').click();
    await expect(conflictBanner).toHaveCount(0);

    // 7. Relays RSVP exclusion toggle inside Step 1
    await page.getByTestId('meets-subview-relays').click();
    const relayToggle = page.getByTestId('relay-exclude-rsvp-out-toggle');
    await expect(relayToggle).toBeVisible({ timeout: 15000 });
    await expect(relayToggle).toBeChecked();

    // 8. Step 3 Review, Bus & Publish: Staff Area Readiness Table + Coach Bus RSVP roster
    await page.getByTestId('meets-subview-logistics').click();
    await expect(page.getByTestId('meet-coach-readiness-strip')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('coach-bus-rsvp-roster')).toBeVisible({ timeout: 10000 });

    // 9. Switch to Meet Day Console via top tab (no duplicate Open Meet Day button!) -> verify calendar is gone, bespoke 400m Oval & Finish Tape render, and live timer saves a split
    await page.getByTestId('meets-mode-meetday').click();
    await expect(page.getByTestId('coach-meet-day-console')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-meet-calendar-rail')).toHaveCount(0);
    await expect(page.getByTestId('meet-day-oval-svg')).toBeVisible();
    await expect(page.getByTestId('meet-day-finish-tape')).toBeVisible();
    await expect(page.getByTestId('meet-day-order-of-events')).toBeVisible();
    await expect(page.getByTestId('meet-day-queue-athletes-0')).not.toBeEmpty();
    await page.getByTestId('meet-day-gun-btn').click();
    await page.waitForTimeout(180);
    await page.getByTestId('meet-day-runner-card-0').click();
    await expect(page.getByTestId('meet-day-recorded-splits-table')).toContainText(/:\d{2}\.\d/);
    await page.getByTestId('meet-day-save-next-btn').click();
    await expect(page.getByTestId('meet-day-save-feedback')).toContainText(/Saved 1 .* race mark/i);

    // 10. Switch to Meet Report tab
    await page.getByTestId('meets-mode-report').click();
    await expect(page.getByTestId('coach-meet-report-view')).toBeVisible({ timeout: 10000 });

    // 11. Return Home -> launch Messaging Drawer from Coach Home card
    await page.getByTestId('coach-subtab-clipboard').click();
    await page.getByTestId('coach-home-open-messaging-btn').click();
    await expect(page.getByTestId('team-messaging-drawer')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Close Team Messaging' }).click();

    // 8. Athlete Mode -> verify Upcoming RSVP 1-tap toggle works cleanly
    await page.goto('/?demo=1');
    const rsvpSection = page.getByTestId('athlete-upcoming-rsvp-section');
    await expect(rsvpSection).toBeVisible({ timeout: 15000 });
    const firstGoingBtn = rsvpSection.locator('[data-testid^="athlete-rsvp-"]').first();
    await firstGoingBtn.click();
    await expect(firstGoingBtn).toHaveAttribute('aria-pressed', 'true');

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): 5-tab Coach MobileDock, dedicated Workouts screen, and zero horizontal overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-quick-ops-strip')).toBeVisible();
    await expect(page.getByTestId('coach-home-alerts')).toBeVisible();
    await expect(page.getByTestId('coach-home-messaging')).toBeVisible();
    await assertZeroHorizontalOverflow(page);

    const mobileDock = page.locator('nav[aria-label="Mobile primary workspaces"]');
    await expect(mobileDock.getByTestId('mobile-dock-coach-workouts')).toBeVisible();
    await mobileDock.getByTestId('mobile-dock-coach-workouts').click();
    await expect(page.getByTestId('coach-workouts-screen')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-practice-live-panel')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('training-subtab-builder').click();
    await expect(page.getByTestId('coach-clipboard-builder')).toBeVisible({ timeout: 15000 });
    await assertZeroHorizontalOverflow(page);

    expect(pageErrors).toEqual([]);
  });
});
