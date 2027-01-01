import { expect, test } from '@playwright/test';

const PARENT_DEMO_TEAM = {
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

test.describe('MEE-39: School Athlete & Parent Experience Simplification', () => {
  test('Practice-First School Athlete Home + Training tab + XC-only copy (desktop & 390px mobile)', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/?sample=school-athlete&program=xc');
    await expect(page.getByTestId('school-athlete-home')).toBeVisible({ timeout: 15000 });

    // Student-Athlete NEVER sees the Coach switch button in the header
    await expect(page.getByTestId('toggle-coach-workspace')).toHaveCount(0);

    // #1 Today's Workout is front-and-center at the very top (no welcome masthead box!)
    await expect(page.getByTestId('school-home-today-workout')).toBeVisible();
    await expect(page.getByTestId('school-home-today-workout')).toContainText(
      /Today's Workout/i
    );

    // Parents / Guardians and Connect Watch live cleanly inside Settings -> Teams & Privacy
    await expect(page.getByTestId('school-home-guardian-card')).toHaveCount(0);
    await page.getByTestId('header-account-menu-trigger').click();
    await page.getByTestId('account-menu-school-profile').click();
    await page.getByTestId('settings-nav-teams').click();
    await expect(page.getByTestId('student-athlete-profile-card')).toBeVisible();
    await expect(page.getByTestId('school-home-guardian-card')).toBeVisible();
    if (isMobile) {
      await page.getByTestId('settings-mobile-back-to-index').click();
    }
    await page.getByTestId('settings-back-to-workspace-btn').click();

    // Next Race card merges Box 14 assignment + rounded RSVP (NO duplicate RSVP or separate Meet Day Card!)
    await expect(page.getByTestId('school-home-logistics-card')).toContainText(
      /Next Race & Bus RSVP/i
    );
    await expect(page.getByTestId('school-home-logistics-card')).toContainText('Box 14');
    await expect(page.getByTestId('athlete-upcoming-rsvp-section')).toHaveCount(0);
    await expect(page.getByTestId('athlete-meet-day-card')).toHaveCount(0);

    // Check zero horizontal overflow on 390px mobile
    if (isMobile) {
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflowPx).toBeLessThanOrEqual(2);
    }

    // Open Training tab (replaces duplicate Workouts)
    if (isMobile) {
      await page.getByRole('button', { name: 'Training' }).click();
    } else {
      await page.getByTestId('school-athlete-nav-school_workouts').click();
    }
    await expect(page.getByTestId('school-athlete-workouts-page')).toBeVisible();
    await expect(page.getByTestId('school-training-splits-card')).toBeVisible();

    // Calendar bar shows unified Live Timer button for XC-only team
    if (isMobile) {
      await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    } else {
      await page.getByTestId('school-athlete-nav-calendar').click();
    }
    await expect(page.getByTestId('calendar-bar-stopwatch-btn')).toContainText(/Live Timer/i);
  });

  test('Editorial Parent Family Hub: single deduped unlinked notice, Message Coach button, unified alerts, and XC course badge', async ({
    page,
    isMobile,
  }) => {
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
        body: JSON.stringify({ ok: true, resendConfigured: true, teams: [PARENT_DEMO_TEAM] }),
      })
    );
    await page.route('**/api/teams/team_parent_xc_demo/events*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          events: PARENT_DEMO_TEAM.teamEvents,
          myRsvps: [],
          rsvpsByEventId: {},
        }),
      })
    );

    await page.goto('/');
    await expect(page.getByTestId('parent-family-workspace')).toBeVisible({ timeout: 15000 });

    // Single deduped pending-link notice (NOT two stacked warnings!)
    await expect(page.getByTestId('parent-unlinked-athlete-notice')).toBeVisible();
    await expect(page.getByTestId('parent-unlinked-athlete-notice')).toContainText('Maya Chen');
    await expect(page.getByTestId('family-unlinked-rsvp-notice')).toHaveCount(0);

    // 1-row action bar has Fan Stopwatch + Message Coach (NO duplicate Team Calendar button or duplicate stopwatch link!)
    await expect(page.getByTestId('parent-workspace-fan-stopwatch-link')).toBeVisible();
    await expect(page.getByTestId('parent-workspace-message-coach-btn')).toBeVisible();
    await expect(page.getByTestId('parent-workspace-calendar-btn')).toHaveCount(0);
    await expect(page.getByTestId('family-hub-fan-stopwatch-link')).toHaveCount(0);

    // XC course badge + unified Team Alerts
    await expect(page.getByTestId('parent-family-announcements')).toBeVisible();
    await expect(page.getByTestId('family-event-row-ev_xc_1')).toContainText('2.95 mi');

    if (isMobile) {
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflowPx).toBeLessThanOrEqual(2);
    }
  });

  test('/join Step 2 lets Parents toggle Parent/Guardian mode and skip student DOB', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'Desktop join Step 2 check');

    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          user: {
            id: 'usr_join_parent',
            name: 'David Chen',
            email: 'david.work@corp.test',
            onboardingCompleted: false,
          },
        }),
      })
    );
    await page.route('**/api/status*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ stravaConnected: false }),
      })
    );
    await page.route('**/api/teams/mine*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, teams: [] }),
      })
    );
    await page.route('**/api/teams/join-preview*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          found: true,
          brand: {
            teamId: 'team_wg_xc',
            slug: 'willow-glen-xc',
            joinCode: 'WGXC26',
            name: 'Willow Glen High School XC',
            shortName: 'WGHS XC',
            orgType: 'HIGH_SCHOOL',
            primarySport: 'Running',
            programDiscipline: 'CROSS_COUNTRY',
            primaryHex: '#B83A24',
            secondaryHex: '#D8FF2A',
            coachDisplayName: 'Coach Morales',
          },
        }),
      })
    );

    await page.goto('/join/willow-glen-xc');
    await expect(page.getByTestId('step2-team-join-role-switcher')).toBeVisible({ timeout: 15000 });

    // Athlete mode on XC-only team shows Class Year but hides Track Event Group dropdown
    await expect(page.getByTestId('step2-athlete-grad-year')).toBeVisible();
    await expect(page.getByTestId('step2-athlete-event-group')).toHaveCount(0);

    // Switch to Parent / Guardian mode -> hides DOB & shows Student-Athlete Name input + Parent CTA
    await page.getByTestId('step2-join-role-parent').click();
    await expect(page.getByTestId('step2-parent-join-card')).toBeVisible();
    await expect(page.getByTestId('step2-parent-student-name')).toBeVisible();
    await expect(page.getByTestId('step2-confirm-join-btn')).toContainText(/Join WGHS XC as Parent/i);
    await expect(page.getByTestId('step2-confirm-join-btn')).toBeEnabled();
  });
});
