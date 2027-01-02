import { expect, test } from '@playwright/test';

test.describe('Trackside Atelier Athlete & Community Suite', () => {
  test('Desktop: top-level Explorer, Badges (dedicated page w/ compact cards & activity provenance), Pods, WMA/Friends, Same-Race Pack & /w/mona-fartlek', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await expect(nav.getByTestId('nav-explorer')).toBeVisible({ timeout: 15000 });
    await expect(nav.getByTestId('nav-badges')).toBeVisible();
    await expect(nav.getByTestId('nav-pods')).toBeVisible();

    // Ensure all top-level nav links stay on a single line with zero horizontal overflow
    const overflowOnHome = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowOnHome).toBeLessThanOrEqual(2);

    // Street Explorer: configurable base map + color modes + map SVG
    await nav.getByTestId('nav-explorer').click();
    await expect(page.getByTestId('street-explorer-view')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('explorer-basemap-chalk').click();
    await page.getByTestId('explorer-color-new_this_month').click();
    await page.getByTestId('explorer-basemap-asphalt').click();
    await expect(page.getByTestId('explorer-map-svg')).toBeVisible();

    // Top-level Badges feature page (defaults to Earned, grouped by category, 112 total + 15 hidden)
    await nav.getByTestId('nav-badges').click();
    await expect(page.getByTestId('craft-badges-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('craft-badges-wall')).toBeVisible();
    await expect(page.getByTestId('badges-filter-earned')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('[data-testid^="badge-category-group-"]').count()).toBeGreaterThan(0);
    await expect(page.getByTestId('badges-filter-hidden')).toContainText('Hidden 15');
    await expect(page.getByTestId('badges-filter-all')).toContainText('All 112');
    await expect(page.getByTestId('badges-filter-upgradeable')).toBeVisible();
    await expect(page.getByTestId('signature-trophy-case')).toBeVisible();

    // Verify compact horizontal badge cards (not oversized square tiles)
    const firstCardBox = await page.locator('[data-testid^="craft-badge-"]').first().boundingBox();
    expect(firstCardBox).not.toBeNull();
    expect(firstCardBox!.height).toBeLessThanOrEqual(135);

    // Inspect earned badge provenance in sticky detail dossier & evolution strip
    await page.getByTestId('badges-filter-hidden').click();
    await page.getByTestId('badges-filter-earned').click();
    await expect(page.getByTestId('badge-detail-dossier')).toBeVisible();
    await expect(page.getByTestId('badge-evolution-strip')).toBeVisible();
    await expect(page.getByTestId('badge-dossier-explanation')).not.toBeEmpty();
    const openActBtn = page.getByTestId('badge-dossier-open-activity');
    if ((await openActBtn.count()) > 0 && (await openActBtn.isVisible())) {
      await openActBtn.click();
      await expect(page.getByTestId('telemetry-studio-workbench')).toBeVisible({ timeout: 15000 });
    }

    // Training Pods: clickable friend profile link, external race link, split convergence SVG,
    // Badge & PR Celebrations (kudos, comments, share) and Crew Chat
    await nav.getByTestId('nav-pods').click();
    await expect(page.getByTestId('training-pods-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('pod-friend-link-elliot-tally')).toHaveAttribute(
      'href',
      '/athlete/elliot-tally'
    );
    await expect(page.getByTestId('pod-race-register-race_eugene')).toHaveAttribute(
      'href',
      'https://www.eugenemarathon.com/'
    );
    await expect(page.getByTestId('pods-split-convergence-svg')).toBeVisible();
    await expect(page.getByTestId('pod-celebrations-feed')).toBeVisible();
    await expect(page.getByTestId('pod-crew-chat')).toBeVisible();

    const mayaKudosBtn = page.getByTestId('pod-celebration-kudos-cel_demo_maya_5k');
    await expect(mayaKudosBtn).toContainText('1');
    await mayaKudosBtn.click();
    await expect(mayaKudosBtn).toContainText('2');

    await page
      .getByTestId('pod-celebration-comment-input-cel_demo_maya_5k')
      .fill('Way to close strong!');
    await page.getByTestId('pod-celebration-comment-submit-cel_demo_maya_5k').click();
    await expect(page.getByText('Way to close strong!')).toBeVisible();

    await page.getByTestId('pod-share-celebration-btn').click();
    await expect(page.getByTestId('pod-share-celebration-form')).toBeVisible();
    await page.getByTestId('pod-share-celebration-note').fill('Felt smooth off the turn!');
    await page.getByTestId('pod-share-celebration-submit').click();
    await expect(page.getByText('Felt smooth off the turn!')).toBeVisible();

    await page.getByTestId('pod-chat-input').fill('Count me in for Saturday long run!');
    await page.getByTestId('pod-chat-send-btn').click();
    await expect(page.getByText('Count me in for Saturday long run!')).toBeVisible();

    const overflowOnPods = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowOnPods).toBeLessThanOrEqual(2);

    // Progress > Pace & Fitness: WMA & Peer Standing, Same-Race Pack (Tag as Race)
    await nav.getByTestId('nav-trends').click();
    await expect(page.getByTestId('progress-open-badges-btn')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('today-deep-dive-tab-trends').click();
    await expect(page.getByTestId('same-race-pack-panel')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('wma-peer-standing-panel')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('race-pack-tag-toggle-btn').click();

    // Workout Recipe Exchange (/w/mona-fartlek)
    await page.goto('/w/mona-fartlek');
    await expect(page.getByText(/Mona Fartlek/i).first()).toBeVisible({ timeout: 15000 });
    await page.getByTestId('share-recipe-card-toggle').click();
    await expect(page.getByTestId('recipe-qr-card-preview')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Mobile (390x844): 5-tab dock with Pods, Badges page via Progress shortcut & zero horizontal overflow', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const mobileDock = page.locator('nav[aria-label="Mobile primary workspaces"]');
    await expect(mobileDock.getByRole('button', { name: 'Pods' })).toBeVisible({ timeout: 15000 });
    await mobileDock.getByRole('button', { name: 'Pods' }).click();
    await expect(page.getByTestId('training-pods-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('pod-mobile-tab-celebrations')).toBeVisible();
    await expect(page.getByTestId('pod-mobile-tab-chat')).toBeVisible();
    await page.getByTestId('pod-mobile-tab-chat').click();
    await expect(page.getByTestId('pod-crew-chat')).toBeVisible();
    await page.getByTestId('pod-chat-input').fill('Mobile check-in from the track!');
    await page.getByTestId('pod-chat-send-btn').click();
    await expect(page.getByText('Mobile check-in from the track!')).toBeVisible();
    const mobilePodsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(mobilePodsOverflow).toBeLessThanOrEqual(2);

    await mobileDock.getByRole('button', { name: 'Progress' }).click();
    await expect(page.getByTestId('progress-open-badges-btn')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('progress-open-badges-btn').click();
    await expect(page.getByTestId('craft-badges-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('badges-filter-earned')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('[data-testid^="badge-category-group-"]').count()).toBeGreaterThan(0);

    // Mobile Settings: iOS-style index -> focused sub-screen drill-down
    await page.goto('/?demo=1#settings');
    await expect(page.getByTestId('profile-settings-page')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('settings-mobile-index')).toBeVisible();
    for (const sec of ['account', 'profile', 'connections', 'display']) {
      await expect(page.getByTestId(`settings-nav-${sec}`)).toBeVisible();
    }

    // Account & Age sub-screen
    await page.getByTestId('settings-nav-account').click();
    await expect(page.getByTestId('settings-age-verification-card')).toBeVisible();
    await expect(page.getByTestId('settings-birth-month-input')).toBeVisible();
    await expect(page.getByTestId('settings-verify-age-btn')).toBeVisible();
    await page.getByTestId('settings-mobile-back-to-index').click();
    await expect(page.getByTestId('settings-mobile-index')).toBeVisible();

    // Training Zones sub-screen (sport-adaptive + collapsed Z1-Z6)
    await page.getByTestId('settings-nav-profile').click();
    await expect(page.getByTestId('settings-toggle-multisport-fields')).toBeVisible();
    await expect(page.getByTestId('settings-toggle-zones-table')).toBeVisible();
    await page.getByTestId('settings-mobile-back-to-index').click();

    // Display sub-screen (compact theme swatches + 0 clipped pills + More display options)
    await page.getByTestId('settings-nav-display').click();
    await expect(page.getByTestId('settings-display-panel')).toBeVisible();
    await expect(page.getByTestId('settings-more-display-toggle')).toBeVisible();
    const pillClipCount = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('[data-testid="settings-display-panel"] .mr-pill-btn'));
      return btns.filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).length;
    });
    expect(pillClipCount).toBe(0);

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
