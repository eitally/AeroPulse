import React, { Suspense, useCallback, useEffect, useState } from 'react';

export type OnboardingTourRole = 'COACH' | 'ATHLETE' | 'SCHOOL_ATHLETE' | 'PARENT';
export type FieldGuidePageId =
  | 'today'
  | 'activities'
  | 'calendar'
  | 'progress'
  | 'plans'
  | 'settings';

const ALL_FIELD_GUIDE_PAGES: readonly FieldGuidePageId[] = [
  'today',
  'activities',
  'calendar',
  'progress',
  'plans',
  'settings',
];

const LazyPageFieldGuideOverlay = React.lazy(() => import('./PageFieldGuideOverlay'));

export function getOnboardingTourStorageKey(role: OnboardingTourRole): string {
  return `meetready_inline_tour_seen_v1_${role.toLowerCase()}`;
}

export function getPageFieldGuideStorageKey(pageId: FieldGuidePageId): string {
  return `meetready_page_guide_seen_v2_${pageId}`;
}

export function resetOnboardingTourSeen(role?: OnboardingTourRole): void {
  if (typeof window === 'undefined') return;
  const roles: OnboardingTourRole[] = role
    ? [role]
    : ['COACH', 'ATHLETE', 'SCHOOL_ATHLETE', 'PARENT'];
  try {
    for (const r of roles) {
      localStorage.removeItem(getOnboardingTourStorageKey(r));
    }
    for (const p of ALL_FIELD_GUIDE_PAGES) {
      localStorage.removeItem(getPageFieldGuideStorageKey(p));
    }
  } catch {
    // ignore
  }
}

export function openPageFieldGuide(pageId?: FieldGuidePageId): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('mr:open-page-guide', { detail: { pageId } }));
}

export interface OnboardingTooltipTourProps {
  role: OnboardingTourRole;
  pageId?: FieldGuidePageId;
  isDemoMode?: boolean;
  forceOpenToken?: number;
}

export const OnboardingTooltipTour: React.FC<OnboardingTooltipTourProps> = ({
  role,
  pageId,
  isDemoMode = false,
  forceOpenToken = 0,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [openReason, setOpenReason] = useState<'auto' | 'manual'>('auto');
  const [overridePageId, setOverridePageId] = useState<FieldGuidePageId | undefined>(undefined);

  const effectivePageId = overridePageId ?? pageId;

  // Listen for per-page "Page Guide" pill clicks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOpenGuide = (ev: Event) => {
      const requested = (ev as CustomEvent<{ pageId?: FieldGuidePageId }>).detail?.pageId;
      setOverridePageId(requested);
      setStepIdx(0);
      setOpenReason('manual');
      setIsOpen(true);
    };
    window.addEventListener('mr:open-page-guide', handleOpenGuide);
    return () => window.removeEventListener('mr:open-page-guide', handleOpenGuide);
  }, []);

  // Clear manual page override and close guide whenever navigating between tabs.
  // Never auto-open on timer — guides open strictly from explicit user triggers.
  useEffect(() => {
    setOverridePageId(undefined);
    setOpenReason('manual');
    setIsOpen(false);
  }, [pageId, role, isDemoMode]);

  // Replay Quick Tour trigger from Account menu or Settings
  useEffect(() => {
    if (forceOpenToken <= 0) return;
    setStepIdx(0);
    setOpenReason('manual');
    setIsOpen(true);
  }, [forceOpenToken]);

  const dismiss = useCallback(() => {
    try {
      if (effectivePageId) {
        localStorage.setItem(getPageFieldGuideStorageKey(effectivePageId), '1');
      }
      localStorage.setItem(getOnboardingTourStorageKey(role), '1');
    } catch {
      // ignore
    }
    setIsOpen(false);
  }, [effectivePageId, role]);

  if (!isOpen) return null;

  return (
    <Suspense fallback={null}>
      <LazyPageFieldGuideOverlay
        pageId={effectivePageId}
        role={role}
        stepIdx={stepIdx}
        setStepIdx={setStepIdx}
        openReason={openReason}
        onDismiss={dismiss}
      />
    </Suspense>
  );
};
