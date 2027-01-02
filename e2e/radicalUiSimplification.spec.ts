import { expect, test, type Page } from '@playwright/test';

const PARENT_LINKED_TEAM = {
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
  myLinkedChildMembershipIds: ['mem_ath_1'],
  memberships: [
    {
      membershipId: 'mem_parent_1',
      teamId: 'team_parent_xc_demo',
      role: 'PARENT_FOLLOWER',
      squadGroup: 'Parents & Families',
      invitedName: 'Sarah Chen',
      invitedEmail: 'sarah.chen@example.com',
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
      body: 'Bus leaves Willow Glen Main Gate at 1:30 PM sharp.',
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

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!text.includes('fonts.googleapis') && !text.includes('fonts.gstatic')) {
        errors.push(text);
      }
    }
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    dims.scrollWidth,
    `${label}: horizontal overflow (scrollWidth=${dims.scrollWidth}, innerWidth=${dims.innerWidth})`
  ).toBeLessThanOrEqual(dims.innerWidth + 1);
}

async function mockParentRoutes(page: Page) {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '/* mock */' })
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: '' })
  );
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
      body: JSON.stringify({ ok: true, resendConfigured: true, teams: [PARENT_LINKED_TEAM] }),
    })
  );
  await page.route('**/api/teams/team_parent_xc_demo/events*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        events: PARENT_LINKED_TEAM.teamEvents,
        myRsvps: [],
        rsvpsByEventId: {},
      }),
    })
  );
  await page.route('**/api/athlete/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, state: null }),
    })
  );
  await page.route('**/api/athlete-state*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, state: null }),
    })
  );
  await page.route('**/api/teams/sync-snapshot*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    })
  );
  await page.route('**/api/push/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, configured: false }),
    })
  );
}

test.describe('Radical UI Simplification Guardrails (Desktop 1440×900 & Mobile 390×844)', () => {
  test('Coach header <= 4 outside-tab controls, calm Home with 1 red CTA, Stopwatch single clock & unclipped Team Health CTA', async ({
    page,
    isMobile,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/?sample=coach');
    await expect(page.getByTestId('coach-quick-ops-strip')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow(page, 'Coach Home');

    if (!isMobile) {
      // Desktop header has <= 4 visible buttons outside primary nav tabs (Home | Practice | Meets | Team)
      const outsideTabButtons = await page.evaluate(() => {
        const header = document.querySelector('header');
        if (!header) return -1;
        const primaryIds = new Set([
          'coach-subtab-clipboard',
          'coach-subtab-workouts',
          'coach-subtab-team_plan',
          'coach-subtab-roster',
        ]);
        const buttons = Array.from(header.querySelectorAll<HTMLButtonElement>('button')).filter(
          (b) => {
            const st = window.getComputedStyle(b);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) {
              return false;
            }
            const r = b.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return false;
            const id = b.getAttribute('data-testid') || '';
            return !primaryIds.has(id);
          }
        );
        return buttons.length;
      });
      expect(outsideTabButtons).toBeLessThanOrEqual(4);

      // Desk & Switch to Athlete live inside Account ▾ menu
      await expect(page.getByTestId('coach-subtab-desk')).toHaveCount(0);
      await expect(page.getByTestId('toggle-coach-workspace')).toHaveCount(0);
      await page.getByTestId('header-account-menu-trigger').click();
      await expect(page.getByTestId('coach-subtab-desk')).toBeVisible();
      await expect(page.getByTestId('toggle-coach-workspace')).toBeVisible();
      await page.keyboard.press('Escape');
    } else {
      // Sample banner mobile buttons must all be >= 44px
      const sampleStrip = page.getByTestId('mobile-sample-preview-strip');
      if (await sampleStrip.isVisible()) {
        const heights = await sampleStrip.locator('button').evaluateAll((btns) =>
          btns.map((b) => Math.round(b.getBoundingClientRect().height))
        );
        expect(heights.length).toBeGreaterThan(0);
        for (const h of heights) {
          expect(h).toBeGreaterThanOrEqual(44);
        }
      }
    }

    // Coach Home: single red Time Practice CTA, calm Needs Attention list, no duplicate shortcut row
    await expect(page.getByTestId('coach-today-time-practice-btn')).toBeVisible();
    await expect(page.getByTestId('coach-today-time-practice-btn')).toContainText(/Time Practice/i);
    await expect(page.getByTestId('quick-ops-meet-day-btn')).toHaveCount(0);
    await expect(page.getByTestId('quick-ops-roster-btn')).toHaveCount(0);
    if (!isMobile) {
      await expect(page.getByTestId('desktop-squad-hover-strip')).toContainText(/Needs Attention/i);
      // Selected Athlete right rail is collapsed until a row is clicked
      await expect(page.getByTestId('desktop-live-dossier-rail')).toHaveCount(0);
    }

    // Stopwatch via Time Practice: 1 clock / Start Gun inside Practice > Track, clean 2-way Track | Field tablist (no Waves tab)
    await page.getByTestId('coach-today-time-practice-btn').click();
    const gunBtn = page.getByTestId('meet-day-gun-btn').or(page.getByTestId('stopwatch-gun-btn'));
    await expect(gunBtn).toBeVisible({ timeout: 10000 });
    const practiceTablist = page.locator('[role="tablist"][aria-label="Practice timing instrument"]');
    const practiceTabs = practiceTablist.getByRole('tab');
    await expect(practiceTabs).toHaveCount(2);
    await expect(practiceTabs).toHaveText([/Track/i, /Field/i]);
    await expect(practiceTablist.getByRole('tab', { name: /Waves/i })).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 'Coach Stopwatch');
    expect(await gunBtn.count()).toBe(1);
    await expect(page.getByTestId('stopwatch-mobile-thumb-bar')).toHaveCount(0);

    // Team Health mobile CTA unclipped (right <= 390, height >= 44)
    if (isMobile) {
      await page.getByTestId('mobile-dock-coach-roster').click();
    } else {
      await page.getByTestId('coach-subtab-roster').click();
    }
    await expect(page.getByTestId('team-subview-health')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('team-subview-health').click();
    const injuryBtn = page.getByTestId('injury-hub-new-case-btn');
    await expect(injuryBtn).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow(page, 'Team Health');
    if (isMobile) {
      const box = await injuryBtn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    // XC-only Practice: 0 redundant mode tabs in header
    await page.goto('/?sample=coach&program=xc');
    await expect(page.getByTestId('coach-today-time-practice-btn')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('coach-today-time-practice-btn').click();
    await expect(page.getByTestId('meet-day-gun-btn')).toBeVisible({ timeout: 10000 });
    await expect(
      page.locator('[role="tablist"][aria-label="Practice timing instrument"] [role="tab"]')
    ).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 'XC Practice Live');

    expect(errors).toEqual([]);
  });

  test('Team Athlete Calendar is read-only (<= 8 toolbar controls, no CTL/Form/+ Schedule/Copy Week/trash)', async ({
    page,
    isMobile,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/?sample=school-athlete&program=xc');
    await expect(page.getByTestId('school-athlete-home')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow(page, 'School Athlete Home');

    if (isMobile) {
      await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    } else {
      await page.getByTestId('school-athlete-nav-calendar').click();
    }
    await expect(page.getByTestId('calendar-bar-stopwatch-btn')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('calendar-bar-stopwatch-btn')).toContainText(/Live Timer/i);
    await assertNoHorizontalOverflow(page, 'School Athlete Calendar');

    // Read-only invariants: no CTL/Form/Copy Week/+ Schedule/delete controls
    await expect(page.getByTestId('calendar-mobile-add-btn')).toHaveCount(0);
    await expect(page.getByTestId('calendar-mobile-tools-trigger')).toHaveCount(0);
    const bodyText = await page.locator('main').innerText();
    expect(bodyText).not.toMatch(/\bCTL\b|\bForm\b|\bCopy Week\b|\+\s*Schedule\b/);

    const toolbarBtns = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="calendar-bar-stopwatch-btn"]')?.closest('div');
      if (!bar) return 0;
      return Array.from(bar.parentElement?.querySelectorAll('button') || []).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length;
    });
    expect(toolbarBtns).toBeLessThanOrEqual(8);
    expect(errors).toEqual([]);
  });

  test('Parent Hub has 0 auto-open blocking Workspace Guide popover, Message Coach visible, and read-only Calendar (<= 6 controls)', async ({
    page,
    isMobile,
  }) => {
    const errors = trackConsoleErrors(page);
    await mockParentRoutes(page);
    await page.goto('/');
    await expect(page.getByTestId('parent-family-workspace')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow(page, 'Parent Hub');

    // 0 auto-open blocking Workspace Guide popover
    await page.waitForTimeout(800);
    await expect(page.getByText(/Workspace Guide/i)).toHaveCount(0);
    await expect(page.getByTestId('parent-workspace-message-coach-btn')).toBeVisible();

    // Parent Calendar is read-only <= 6 toolbar buttons
    if (isMobile) {
      await page.getByTestId('mobile-dock-parent-calendar').click();
    } else {
      await page.getByTestId('parent-nav-calendar').click();
    }
    await expect(page.getByTestId('calendar-bar-stopwatch-btn')).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow(page, 'Parent Calendar');

    await expect(page.getByTestId('calendar-mobile-add-btn')).toHaveCount(0);
    const bodyText = await page.locator('main').innerText();
    expect(bodyText).not.toMatch(/\bCTL\b|\bForm\b|\bCopy Week\b|\+\s*Schedule\b/);

    const toolbarBtns = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="calendar-bar-stopwatch-btn"]')?.closest('div');
      if (!bar) return 0;
      return Array.from(bar.parentElement?.querySelectorAll('button') || []).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length;
    });
    expect(toolbarBtns).toBeLessThanOrEqual(6);
    expect(errors).toEqual([]);
  });
});

test.describe('Mobile Trackside One-Hand Polish (390×844, touch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('Practice Live, Stopwatch Waves, Meet Day, Meets Step 1, and Builder keep key controls above bottom dock (y=788)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Mobile trackside layout test');
    const DOCK_TOP = 788;
    const errors = trackConsoleErrors(page);

    // 1. Practice Live: Start Gun (count=1) + >= 4 runner tap cards above y=788
    await page.goto('/?sample=coach');
    await expect(page.getByTestId('coach-today-time-practice-btn')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('coach-today-time-practice-btn').click();
    const liveGun = page.getByTestId('meet-day-gun-btn');
    await expect(liveGun).toBeVisible({ timeout: 10000 });
    expect(await liveGun.count()).toBe(1);
    const liveGunBox = await liveGun.boundingBox();
    expect(liveGunBox).not.toBeNull();
    expect(liveGunBox!.y + liveGunBox!.height).toBeLessThanOrEqual(DOCK_TOP);
    const liveCardsAboveDock = await page.evaluate((dockTop) => {
      return Array.from(document.querySelectorAll('[data-testid^="meet-day-runner-card-"]')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= 0 && r.bottom <= dockTop;
      }).length;
    }, DOCK_TOP);
    expect(liveCardsAboveDock).toBeGreaterThanOrEqual(4);
    await assertNoHorizontalOverflow(page, 'Mobile Practice Live');

    // 2. Stopwatch (Waves & Finish Chute via ⋮ menu): 0 stuck dark tooltips + >= 6 runner cards above y=788
    const practiceTablist = page.locator('[role="tablist"][aria-label="Practice timing instrument"]');
    await expect(practiceTablist.getByRole('tab')).toHaveCount(2);
    await expect(practiceTablist.getByRole('tab', { name: /Waves/i })).toHaveCount(0);
    await page.getByTestId('meet-day-more-menu-btn').click();
    const wavesMenuItem = page.getByTestId('meet-day-full-stopwatch-btn');
    await expect(wavesMenuItem).toContainText(/Waves & Finish Chute/i);
    await wavesMenuItem.click();
    await expect(page.getByTestId('runner-card-0')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('practice-mode-track')).toContainText(/Practice Timer/i);
    await page.waitForTimeout(400);
    const swCheck = await page.evaluate((dockTop) => {
      const tooltips = Array.from(document.querySelectorAll('[role="tooltip"]')).filter((el) => {
        const st = window.getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0 && el.getBoundingClientRect().height > 0;
      }).length;
      const cardsAboveDock = Array.from(document.querySelectorAll('[data-testid^="runner-card-"]')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= 0 && r.bottom <= dockTop;
      }).length;
      return { tooltips, cardsAboveDock };
    }, DOCK_TOP);
    expect(swCheck.tooltips).toBe(0);
    expect(swCheck.cardsAboveDock).toBeGreaterThanOrEqual(6);
    await assertNoHorizontalOverflow(page, 'Mobile Stopwatch Waves');

    // 3. Meet Day: full meet name, compact event switcher, collapsed order of events, gun + lane above y=788
    await page.getByTestId('mobile-dock-coach-team_plan').click();
    const meetDayMode = page.getByTestId('meets-mode-meetday');
    if (await meetDayMode.isVisible().catch(() => false)) {
      await meetDayMode.click();
    } else {
      await page.getByRole('button', { name: /Meet Day/i }).first().click();
    }
    await expect(page.getByTestId('coach-meet-day-console')).toBeVisible({ timeout: 10000 });
    const meetSelect = page.getByTestId('meet-day-meet-select');
    await expect(meetSelect).toBeVisible();
    const meetSelectBox = await meetSelect.boundingBox();
    expect(meetSelectBox).not.toBeNull();
    expect(meetSelectBox!.width).toBeGreaterThanOrEqual(300);
    const eventsToggle = page.getByTestId('meet-day-mobile-events-toggle');
    await expect(eventsToggle).toBeVisible();
    await expect(page.getByTestId('meet-day-order-of-events')).toBeHidden();
    await eventsToggle.click();
    await expect(page.getByTestId('meet-day-order-of-events')).toBeVisible();
    await eventsToggle.click();
    await expect(page.getByTestId('meet-day-order-of-events')).toBeHidden();
    const mdGunBox = await page.getByTestId('meet-day-gun-btn').boundingBox();
    const mdLaneBox = await page.getByTestId('meet-day-runner-card-0').boundingBox();
    expect(mdGunBox).not.toBeNull();
    expect(mdLaneBox).not.toBeNull();
    expect(mdGunBox!.y + mdGunBox!.height).toBeLessThanOrEqual(DOCK_TOP);
    expect(mdLaneBox!.y + mdLaneBox!.height).toBeLessThanOrEqual(DOCK_TOP);
    await assertNoHorizontalOverflow(page, 'Mobile Meet Day');

    // 4. Meets Step 1: >= 3 athlete rows visible above y=788 & pinned Next CTA accessible
    const planMode = page.getByTestId('meets-mode-plan');
    if (await planMode.isVisible().catch(() => false)) {
      await planMode.click();
    } else {
      await page.getByRole('button', { name: /Edit Plan/i }).click();
    }
    const nextBtn = page.getByTestId('step1-next-heats-btn');
    await expect(nextBtn).toBeVisible({ timeout: 10000 });
    expect(await nextBtn.count()).toBe(1);
    const nextBox = await nextBtn.boundingBox();
    expect(nextBox).not.toBeNull();
    expect(nextBox!.y + nextBox!.height).toBeLessThanOrEqual(DOCK_TOP);
    const step1RowsVisible = await page.evaluate((limitY) => {
      return Array.from(document.querySelectorAll('[data-testid^="step1-athlete-row-"]')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= 0 && r.bottom <= limitY;
      }).length;
    }, Math.min(DOCK_TOP, nextBox!.y));
    expect(step1RowsVisible).toBeGreaterThanOrEqual(3);
    await assertNoHorizontalOverflow(page, 'Mobile Meets Step 1');

    // 5. Practice Builder: clipboard-assign-workout-btn visible above y=788 before pods toggle
    await page.getByTestId('mobile-dock-coach-workouts').click();
    await page.getByTestId('training-subtab-builder').click();
    const assignBtn = page.getByTestId('clipboard-assign-workout-btn');
    await expect(assignBtn).toBeVisible({ timeout: 10000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const assignBox = await assignBtn.boundingBox();
    expect(assignBox).not.toBeNull();
    expect(assignBox!.y + assignBox!.height).toBeLessThanOrEqual(DOCK_TOP);
    const assignBeforePods = await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="clipboard-assign-workout-btn"]');
      const pods = document.querySelector('[data-testid="clipboard-toggle-pods"]');
      return Boolean(btn && pods && (btn.compareDocumentPosition(pods) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(assignBeforePods).toBe(true);
    await assertNoHorizontalOverflow(page, 'Mobile Practice Builder');

    expect(errors).toEqual([]);
  });
});
