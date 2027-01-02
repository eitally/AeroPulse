import { expect, test, type Page } from '@playwright/test';

interface ButtonAuditViolation {
  text: string;
  testId: string;
  ariaLabel: string;
  borderRadius: string;
  textDecorationLine: string;
  width: number;
  height: number;
  className: string;
  reason: 'underline' | 'non-oval';
}

const PARENT_HUB_TEAM = {
  brand: {
    teamId: 'team_parent_xc_demo',
    slug: 'willow-glen-xc',
    joinCode: 'WGXC26',
    name: 'Willow Glen High School XC',
    shortName: 'WGHS XC',
    orgType: 'HIGH_SCHOOL',
    primarySport: 'Running',
    programDiscipline: 'CROSS_COUNTRY',
    primaryHex: '#B83A24',
    secondaryHex: '#D8FF2A',
    defaultSafeSportShield: true,
    enableParentGuardianCc: true,
    coachDisplayName: 'Coach Morales',
    createdAt: '2026-08-01T00:00:00Z',
  },
  myRole: 'PARENT_FOLLOWER',
  myMembershipId: 'mem_parent_1',
  myLinkedChildMembershipIds: [] as string[],
  memberships: [
    {
      membershipId: 'mem_parent_1',
      teamId: 'team_parent_xc_demo',
      role: 'PARENT_FOLLOWER',
      squadGroup: 'Parents & Families',
      invitedName: 'Sarah Chen',
      invitedEmail: 'sarah.chen@example.com',
      pendingChildName: 'Maya Chen',
      isMinorU18: false,
      status: 'ACTIVE',
      invitedAt: '2026-09-01T00:00:00Z',
    },
    {
      membershipId: 'mem_ath_1',
      teamId: 'team_parent_xc_demo',
      role: 'ATHLETE',
      squadGroup: 'Varsity',
      eventGroup: 'DISTANCE',
      invitedName: 'Maya Chen',
      isMinorU18: true,
      status: 'ACTIVE',
      invitedAt: '2026-09-01T00:00:00Z',
    },
  ],
  announcements: [
    {
      id: 'ann_1',
      teamId: 'team_parent_xc_demo',
      title: 'BVAL Center Meet #2 Bus Departure',
      body: 'Bus leaves Willow Glen Main Gate at 1:30 PM sharp. Bring spikes & flats.',
      category: 'MEET_LOGISTICS',
      authorName: 'Coach Morales',
      createdAt: '2026-10-15T18:00:00Z',
    },
  ],
  broadcastWorkouts: [],
  teamEvents: [
    {
      eventId: 'ev_xc_1',
      teamId: 'team_parent_xc_demo',
      eventType: 'MEET',
      title: 'BVAL Center Meet #2 (Crystal Springs)',
      courseDistanceLabel: '2.95 mi',
      date: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      scheduledTime: '15:30',
      busDepartureTime: '13:30',
      locationName: 'Crystal Springs Course',
      busMode: 'TEAM_BUS',
      createdAt: '2026-10-01T00:00:00Z',
    },
  ],
  teamMessages: [],
  staffDirectory: [
    {
      membershipId: 'mem_coach_1',
      displayName: 'Coach Morales',
      role: 'HEAD_COACH',
      specialtyTitle: 'Head Cross Country Coach',
    },
  ],
};

async function mockGoogleFonts(page: Page) {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock */' })
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
  );
}

async function setupParentHubRoutes(page: Page) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        authenticated: true,
        user: {
          id: 'usr_parent_1',
          name: 'Sarah Chen',
          email: 'sarah.chen@example.com',
          onboardingCompleted: true,
          primarySport: 'Running',
          distanceUnit: 'mi',
        },
      }),
    })
  );
  await page.route('**/api/status*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        stravaConnected: false,
        garminConnected: false,
        intervalsConnected: false,
        wahooConnected: false,
        polarConnected: false,
        corosConnected: false,
      }),
    })
  );
  await page.route('**/api/teams/mine*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, resendConfigured: true, teams: [PARENT_HUB_TEAM] }),
    })
  );
  await page.route('**/api/teams/team_parent_xc_demo/events*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        events: PARENT_HUB_TEAM.teamEvents,
        myRsvps: [],
        rsvpsByEventId: {},
      }),
    })
  );
}

async function auditWorkspaceView(page: Page, viewName: string) {
  // Check horizontal overflow (scrollWidth <= innerWidth + 1)
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect.soft(
    overflow.scrollWidth,
    `${viewName}: horizontal overflow detected (scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth})`
  ).toBeLessThanOrEqual(overflow.innerWidth + 1);

  const violations = await page.evaluate((): ButtonAuditViolation[] => {
    const results: ButtonAuditViolation[] = [];
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button'));

    for (const btn of buttons) {
      const style = window.getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
        continue;
      }
      const rect = btn.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const testId = btn.getAttribute('data-testid') || '';
      const ariaLabel = btn.getAttribute('aria-label') || '';
      const title = btn.getAttribute('title') || '';
      const text = (btn.innerText || btn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);

      // 1. Check underlined workspace buttons
      if (style.textDecorationLine.includes('underline')) {
        results.push({
          text,
          testId,
          ariaLabel,
          borderRadius: style.borderRadius,
          textDecorationLine: style.textDecorationLine,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          className: btn.className,
          reason: 'underline',
        });
      }

      // 2. Check rectangular/square radius exclusions:
      // - Top header underline nav tabs & mobile primary dock tabs
      const inHeaderOrPrimaryNav = Boolean(
        btn.closest('header nav') ||
          btn.closest('nav[aria-label*="rimary"]') ||
          btn.closest('nav[aria-label*="Mobile primary"]') ||
          testId.startsWith('school-athlete-nav-')
      );
      if (inHeaderOrPrimaryNav) continue;

      // - Horizontal underline sub-tab nav bars (e.g. training-subtab-*, meets-mode-*, team-subview-*)
      const isUnderlineSubTab =
        /^(training-subtab-|meets-mode-|team-subview-|coach-subtab-|today-deep-dive-tab-|settings-nav-)/.test(
          testId
        ) ||
        (btn.getAttribute('role') === 'tab' &&
          parseFloat(style.borderTopWidth) === 0 &&
          parseFloat(style.borderLeftWidth) === 0 &&
          parseFloat(style.borderRightWidth) === 0);
      if (isUnderlineSubTab) continue;

      // - Leaflet +/- map controls
      if (btn.closest('.leaflet-control') || btn.className.includes('leaflet-')) continue;

      // - Calendar day grid cells, scheduled workout stripes, medal showcase tiles, and annual heatmap squares
      if (
        btn.closest('[data-testid="calendar-desktop-grid"]') ||
        btn.closest('[data-testid^="calendar-day-"]') ||
        (btn.closest('[data-testid="school-athlete-medal-case"]') && testId.startsWith('craft-badge-')) ||
        title === 'Click to edit workout in place' ||
        title.includes('(Scheduled Workout):') ||
        (btn.className.includes('aspect-square') && btn.className.includes('rounded-[2.5px]'))
      ) {
        continue;
      }

      // - Full-width accordion/row toggles, card selectors, and chart column bars
      const parentRect = btn.parentElement?.getBoundingClientRect();
      const fillsParentRow = Boolean(
        parentRect && parentRect.width > 0 && rect.width >= parentRect.width * 0.82 && rect.width >= 200
      );
      const isAccordionToggle = btn.hasAttribute('aria-expanded') && rect.width >= 200;
      const isCardTileSelector =
        btn.className.includes('rounded-2xl') && rect.width >= 200 && rect.height >= 120;
      const isChartBarColumn =
        btn.className.includes('flex-col') && btn.className.includes('justify-end') && rect.height >= 100;
      const isFullWidthCardOrRowSelector =
        (fillsParentRow && rect.height >= 28) ||
        isAccordionToggle ||
        isCardTileSelector ||
        isChartBarColumn;
      if (isFullWidthCardOrRowSelector) continue;

      // Require oval/pill/circle radius: corner radii >= min(width, height) / 2 - 1 (or >= 999)
      const radii = [
        parseFloat(style.borderTopLeftRadius) || 0,
        parseFloat(style.borderTopRightRadius) || 0,
        parseFloat(style.borderBottomLeftRadius) || 0,
        parseFloat(style.borderBottomRightRadius) || 0,
      ];
      const minHalfDim = Math.min(rect.width, rect.height) / 2 - 1.5;
      const isOval = radii.every((r) => r >= 999 || r >= minHalfDim);

      if (!isOval) {
        results.push({
          text,
          testId,
          ariaLabel,
          borderRadius: style.borderRadius,
          textDecorationLine: style.textDecorationLine,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          className: btn.className,
          reason: 'non-oval',
        });
      }
    }

    return results;
  });

  expect.soft(
    violations,
    `${viewName}: found design-system button violations: ${JSON.stringify(violations, null, 2)}`
  ).toEqual([]);
}

test.describe('Design System Consistency Guard (Desktop 1440x900 & Mobile 390x844)', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies();
    await mockGoogleFonts(page);
  });

  test('Primary Athlete views (Today, Activities, Calendar, Progress, Plans, Settings) enforce oval buttons, zero underlines, and zero overflow', async ({
    page,
  }) => {
    // 1. Today
    await page.goto('/?demo=1#today');
    await expect(page.getByTestId('cockpit-content-stage')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#main-content')).toBeVisible();
    await auditWorkspaceView(page, 'Today');

    // 2. Activities
    await page.goto('/?demo=1#activities');
    await expect(
      page.locator('[data-testid="telemetry-studio-workbench"], [data-testid="activities-mobile-cards"]').first()
    ).toBeVisible({ timeout: 15000 });
    await auditWorkspaceView(page, 'Activities');

    // 3. Calendar
    await page.goto('/?demo=1#calendar');
    await expect(page.locator('main')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(300);
    await auditWorkspaceView(page, 'Calendar');

    // 4. Progress
    await page.goto('/?demo=1#progress');
    await expect(page.locator('#main-content')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(300);
    await auditWorkspaceView(page, 'Progress');

    // 5. Plans
    await page.goto('/?demo=1#plan-builder');
    await expect(page.getByTestId('plans-race-simulator-toggle')).toBeVisible({ timeout: 15000 });
    await auditWorkspaceView(page, 'Plans');

    // 6. Settings
    await page.goto('/?demo=1#settings');
    await expect(page.getByTestId('settings-nav-connections')).toBeVisible({ timeout: 15000 });
    await auditWorkspaceView(page, 'Settings');
  });

  test('Coach Home, School Athlete, and Parent Hub enforce oval buttons, zero underlines, and zero overflow', async ({
    page,
  }) => {
    // 7. Coach Home
    await page.goto('/?demo=1&sample=coach');
    await expect(page.getByTestId('coach-workspace-view')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('coach-home-messaging')).toBeVisible();
    await auditWorkspaceView(page, 'Coach Home');

    // 8. School Athlete
    await page.goto('/?sample=school-athlete');
    await expect(page.getByTestId('school-athlete-home')).toBeVisible({ timeout: 15000 });
    await auditWorkspaceView(page, 'School Athlete');

    // 9. Parent Hub (mocked authenticated parent session)
    await setupParentHubRoutes(page);
    await page.goto('/');
    await expect(page.getByTestId('parent-family-workspace')).toBeVisible({ timeout: 15000 });
    await auditWorkspaceView(page, 'Parent Hub');
  });
});
