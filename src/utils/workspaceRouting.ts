import type { ActiveTab, CoachWorkspaceSubTab } from '../types';

export function parseWorkspaceHash(rawHash: string): {
  tab?: ActiveTab;
  coachSubTab?: CoachWorkspaceSubTab;
} {
  const hash = rawHash.replace(/^#/, '').split('?')[0].trim().replace(/^\/?#?/, '');
  if (!hash) return {};
  if (hash === 'today' || hash === 'fitness') return { tab: 'fitness' };
  if (hash === 'workouts' || hash === 'school_workouts') return { tab: 'school_workouts' };
  if (hash === 'meets' || hash === 'school_meets') return { tab: 'school_meets' };
  if (hash === 'progress') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('thresh_progress_subview', 'SUMMARY');
        window.dispatchEvent(new CustomEvent('thresh-progress-subview', { detail: 'SUMMARY' }));
      }
    } catch {
      // ignore
    }
    return { tab: 'trends' };
  }
  if (hash === 'trends') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('thresh_progress_subview', 'TRENDS');
        window.dispatchEvent(new CustomEvent('thresh-progress-subview', { detail: 'TRENDS' }));
      }
    } catch {
      // ignore
    }
    return { tab: 'trends' };
  }
  if (hash === 'cohorts' || hash === 'ledger') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('thresh_progress_subview', 'COHORTS');
        window.dispatchEvent(new CustomEvent('thresh-progress-subview', { detail: 'COHORTS' }));
      }
    } catch {
      // ignore
    }
    return { tab: 'trends' };
  }
  if (hash === 'curves' || hash === 'charts') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('thresh_progress_subview', 'CURVES');
        window.dispatchEvent(new CustomEvent('thresh-progress-subview', { detail: 'CURVES' }));
      }
    } catch {
      // ignore
    }
    return { tab: hash === 'charts' ? 'charts' : 'curves' };
  }
  if (hash === 'plan-builder') return { tab: 'totals' };
  if (hash === 'totals') return { tab: 'totals' };
  if (hash === 'coach-sync' || hash === 'coach') return { tab: 'coach' };
  if (hash.startsWith('coach/')) {
    const sub = hash.slice('coach/'.length).toUpperCase();
    if (sub === 'PLAN' || sub === 'TEAM_PLAN' || sub === 'MEETS') {
      return { tab: 'coach', coachSubTab: 'TEAM_PLAN' };
    }
    if (sub === 'TRAINING_PLAN' || sub === 'TRAINING-PLAN') {
      return { tab: 'coach', coachSubTab: 'TRAINING_PLAN' };
    }
    if (
      sub === 'ROSTER' ||
      sub === 'CLIPBOARD' ||
      sub === 'WORKOUTS' ||
      sub === 'STOPWATCH' ||
      sub === 'DESK'
    ) {
      return { tab: 'coach', coachSubTab: sub as CoachWorkspaceSubTab };
    }
    return { tab: 'coach' };
  }
  if (['calendar', 'activities', 'explorer', 'badges', 'pods', 'stopwatch', 'settings'].includes(hash)) {
    return { tab: hash as ActiveTab };
  }
  return {};
}

export function buildWorkspaceHash(tab: ActiveTab, coachSubTab: CoachWorkspaceSubTab): string {
  if (tab === 'fitness') return '#today';
  if (tab === 'trends') return '#progress';
  if (tab === 'totals') return '#plan-builder';
  if (tab === 'school_workouts') return '#workouts';
  if (tab === 'school_meets') return '#meets';
  if (tab === 'coach') {
    const sub =
      coachSubTab === 'TEAM_PLAN'
        ? 'meets'
        : coachSubTab === 'TRAINING_PLAN'
          ? 'training-plan'
          : coachSubTab.toLowerCase();
    return `#coach/${sub}`;
  }
  return `#${tab}`;
}

export function parseSampleDemoSearch(search: string): {
  isSampleQuery: boolean;
  sampleRole?: 'coach' | 'athlete' | 'school-athlete' | 'independent-athlete';
} {
  try {
    const params = new URLSearchParams(search);
    const demoParam = params.get('demo')?.trim().toLowerCase();
    const sampleParam = params.get('sample')?.trim().toLowerCase();
    const isCoach = sampleParam === 'coach';
    const isSchoolAth = sampleParam === 'school-athlete' || sampleParam === 'school';
    const isIndepAth =
      sampleParam === 'independent-athlete' ||
      sampleParam === 'independent' ||
      sampleParam === 'athlete';
    const isSampleTrue = sampleParam === 'true' || sampleParam === '1';
    const isDemo = demoParam === '1' || demoParam === 'true';
    return {
      isSampleQuery: Boolean(isDemo || isCoach || isSchoolAth || isIndepAth || isSampleTrue),
      ...(isCoach
        ? { sampleRole: 'coach' }
        : isSchoolAth
          ? { sampleRole: 'school-athlete' }
          : isIndepAth
            ? { sampleRole: 'independent-athlete' }
            : {}),
    };
  } catch {
    return { isSampleQuery: false };
  }
}
