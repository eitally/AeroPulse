import { expect, test } from '@playwright/test';

test.describe('Trackside Atelier Athlete & Community Suite', () => {
  test('Desktop: top-level Explorer, Pods, Badges (100 + hidden), WMA/Friends, Same-Race Pack, Shoe Rotation & /w/mona-fartlek', async ({
    page,
  }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width < 768), 'Desktop only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const nav = page.locator('nav[aria-label="Primary workspaces"]');
    await expect(nav.getByTestId('nav-explorer')).toBeVisible({ timeout: 15000 });
    await expect(nav.getByTestId('nav-pods')).toBeVisible();

    // Street Explorer: configurable base map + color modes + map SVG
    await nav.getByTestId('nav-explorer').click();
    await expect(page.getByTestId('street-explorer-view')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('explorer-basemap-chalk').click();
    await page.getByTestId('explorer-color-new_this_month').click();
    await page.getByTestId('explorer-basemap-asphalt').click();
    await expect(page.getByTestId('explorer-map-svg')).toBeVisible();

    // Training Pods: clickable friend profile link, external race link, split convergence SVG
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

    // Badges (100 + 15 hidden) specimen wall inside Progress
    await nav.getByTestId('nav-trends').click();
    await expect(page.getByTestId('open-hallmarks-drawer-btn')).toContainText('Badges');
    await page.getByTestId('open-hallmarks-drawer-btn').click();
    await expect(page.getByTestId('craft-badges-wall')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('badges-filter-hidden')).toContainText('Hidden 15');
    await expect(page.getByTestId('badges-filter-all')).toContainText('All 100');
    await page.getByTestId('badges-filter-hidden').click();
    await page.getByTestId('badges-filter-earned').click();
    await page.keyboard.press('Escape');

    // Progress > Pace & Fitness: WMA & Peer Standing, Same-Race Pack (Tag as Race)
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

  test('Mobile (390x844): 5-tab dock with Pods & zero horizontal overflow', async ({ page }) => {
    test.skip(Boolean(page.viewportSize() && page.viewportSize()!.width >= 768), 'Mobile only');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?demo=1');
    const mobileDock = page.locator('nav[aria-label="Mobile primary workspaces"]');
    await expect(mobileDock.getByRole('button', { name: 'Pods' })).toBeVisible({ timeout: 15000 });
    await mobileDock.getByRole('button', { name: 'Pods' }).click();
    await expect(page.getByTestId('training-pods-view')).toBeVisible({ timeout: 15000 });

    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowPx).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });
});
