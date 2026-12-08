import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, ChevronLeft, X } from '../icons/PhosphorIcons';
import {
  PAGE_FIELD_GUIDE_STEPS,
  PAGE_FIELD_GUIDE_TITLES,
  ROLE_FIELD_GUIDE_STEPS,
  type AnchorPlacement,
  type FieldGuidePageId,
  type FieldGuideStepSpec,
  type OnboardingTourRole,
} from './pageFieldGuideConfig';

export interface PageFieldGuideOverlayProps {
  pageId?: FieldGuidePageId;
  role: OnboardingTourRole;
  stepIdx: number;
  setStepIdx: React.Dispatch<React.SetStateAction<number>>;
  openReason: 'auto' | 'manual';
  onDismiss: () => void;
}

interface ComputedTetherLayout {
  targetRect: { top: number; left: number; width: number; height: number } | null;
  cardTop: number;
  cardLeft: number;
  cardWidth: number;
  resolvedSide: 'bottom' | 'top' | 'right' | 'left' | 'floating';
  arrowLeft?: number;
  arrowTop?: number;
}

function queryVisibleElement(selector?: string): HTMLElement | null {
  if (!selector || typeof document === 'undefined') return null;
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) return el;
  }
  return null;
}

function computeTetherPosition(
  targetEl: HTMLElement | null,
  cardWidth: number,
  cardHeight: number,
  preferred: AnchorPlacement
): ComputedTetherLayout {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const isMobile = vw < 640;
  const margin = 12;
  const bottomSafe = vw < 768 ? 82 : 16;
  const topSafe = 64;
  const gap = 12;
  const width = Math.min(340, Math.max(260, vw - margin * 2));

  if (!targetEl) {
    return {
      targetRect: null,
      cardTop: Math.max(topSafe, vh - cardHeight - bottomSafe),
      cardLeft: Math.max(margin, vw - width - margin),
      cardWidth: width,
      resolvedSide: 'floating',
    };
  }

  const r = targetEl.getBoundingClientRect();
  const targetInViewport = r.bottom > topSafe && r.top < vh - bottomSafe;
  if (!targetInViewport) {
    return {
      targetRect: null,
      cardTop: Math.max(topSafe, vh - cardHeight - bottomSafe),
      cardLeft: isMobile ? margin : Math.min(Math.max(margin, r.left), vw - width - margin),
      cardWidth: isMobile ? vw - margin * 2 : width,
      resolvedSide: 'floating',
    };
  }

  const clampX = (x: number, w: number) => Math.min(Math.max(margin, x), vw - w - margin);
  const clampY = (y: number) => Math.min(Math.max(topSafe, y), Math.max(topSafe, vh - cardHeight - bottomSafe));

  const effectiveWidth = isMobile ? vw - margin * 2 : width;
  const prefPrimary: 'bottom' | 'top' | 'right' | 'left' = isMobile
    ? preferred.startsWith('top')
      ? 'top'
      : 'bottom'
    : preferred.startsWith('bottom')
      ? 'bottom'
      : preferred.startsWith('top')
        ? 'top'
        : preferred.startsWith('right')
          ? 'right'
          : 'left';

  const alignEnd = preferred.endsWith('end');
  const spaceBelow = vh - bottomSafe - r.bottom;
  const spaceAbove = r.top - topSafe;
  const spaceRight = vw - margin - r.right;
  const spaceLeft = r.left - margin;

  let side: 'bottom' | 'top' | 'right' | 'left' = prefPrimary;
  if (side === 'bottom' && spaceBelow < cardHeight + gap && spaceAbove > spaceBelow) {
    side = 'top';
  } else if (side === 'top' && spaceAbove < cardHeight + gap && spaceBelow > spaceAbove) {
    side = 'bottom';
  } else if (side === 'right' && spaceRight < effectiveWidth + gap) {
    side = spaceLeft >= effectiveWidth + gap ? 'left' : spaceBelow >= spaceAbove ? 'bottom' : 'top';
  } else if (side === 'left' && spaceLeft < effectiveWidth + gap) {
    side = spaceRight >= effectiveWidth + gap ? 'right' : spaceBelow >= spaceAbove ? 'bottom' : 'top';
  }

  // On mobile, if target fills both top and bottom, dock neatly above the bottom tab bar
  if (isMobile && spaceBelow < cardHeight + gap && spaceAbove < cardHeight + gap) {
    return {
      targetRect: { top: r.top, left: r.left, width: r.width, height: r.height },
      cardTop: Math.max(topSafe, vh - cardHeight - bottomSafe),
      cardLeft: margin,
      cardWidth: effectiveWidth,
      resolvedSide: 'floating',
    };
  }

  if (side === 'right' || side === 'left') {
    const cardLeft =
      side === 'right' ? clampX(r.right + gap, effectiveWidth) : clampX(r.left - effectiveWidth - gap, effectiveWidth);
    const cardTop = clampY(r.top);
    const targetCenterY = r.top + Math.min(r.height / 2, 36);
    const arrowTop = Math.min(Math.max(18, targetCenterY - cardTop - 5), Math.max(20, cardHeight - 24));
    return {
      targetRect: { top: r.top, left: r.left, width: r.width, height: r.height },
      cardTop,
      cardLeft,
      cardWidth: effectiveWidth,
      resolvedSide: side,
      arrowTop,
    };
  }

  const rawLeft = alignEnd ? r.right - effectiveWidth : r.left;
  const cardLeft = clampX(rawLeft, effectiveWidth);
  const cardTop =
    side === 'bottom' ? clampY(r.bottom + gap) : clampY(r.top - cardHeight - gap);
  const targetCenterX = r.left + Math.min(r.width / 2, alignEnd ? Math.max(r.width - 48, r.width / 2) : 64);
  const arrowLeft = Math.min(Math.max(20, targetCenterX - cardLeft - 5), effectiveWidth - 26);

  return {
    targetRect: { top: r.top, left: r.left, width: r.width, height: r.height },
    cardTop,
    cardLeft,
    cardWidth: effectiveWidth,
    resolvedSide: side,
    arrowLeft,
  };
}

export const PageFieldGuideOverlay: React.FC<PageFieldGuideOverlayProps> = ({
  pageId,
  role,
  stepIdx,
  setStepIdx,
  openReason,
  onDismiss,
}) => {
  const cardRef = useRef<HTMLElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const [suppressedByModal, setSuppressedByModal] = useState(false);
  const [hasMeasured, setHasMeasured] = useState(false);

  const steps: FieldGuideStepSpec[] = pageId
    ? PAGE_FIELD_GUIDE_STEPS[pageId]
    : role === 'ATHLETE'
      ? PAGE_FIELD_GUIDE_STEPS.today
      : ROLE_FIELD_GUIDE_STEPS[role];

  const safeIdx = Math.min(Math.max(0, stepIdx), Math.max(0, steps.length - 1));
  const step = steps[safeIdx];
  const isLast = safeIdx >= steps.length - 1;
  const guideLabel = pageId ? PAGE_FIELD_GUIDE_TITLES[pageId] : 'Workspace Guide';

  const [layout, setLayout] = useState<ComputedTetherLayout>(() => ({
    targetRect: null,
    cardTop: 88,
    cardLeft: 24,
    cardWidth: 336,
    resolvedSide: 'floating',
  }));

  const resolveTarget = useCallback((): HTMLElement | null => {
    if (!step) return null;
    return (
      queryVisibleElement(step.anchorSelector) ||
      queryVisibleElement(step.fallbackSelector)
    );
  }, [step]);

  const recompute = useCallback(() => {
    if (typeof document === 'undefined') return;
    const hasBlockingOverlay = Boolean(
      document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')
    );
    setSuppressedByModal(hasBlockingOverlay);
    const targetEl = resolveTarget();
    const cardRect = cardRef.current?.getBoundingClientRect();
    const cardH = cardRect && cardRect.height > 40 ? cardRect.height : 186;
    const cardW = cardRect && cardRect.width > 120 ? cardRect.width : 336;
    setLayout(computeTetherPosition(targetEl, cardW, cardH, step.preferredPlacement));
    setHasMeasured(true);
  }, [resolveTarget, step]);

  // Trigger optional sub-view reveal & smooth scroll when user advances manually (or beyond Step 1)
  useEffect(() => {
    if (!step || typeof window === 'undefined') return;
    if ((openReason === 'manual' || safeIdx > 0) && step.onEnterEvent) {
      window.dispatchEvent(new CustomEvent(step.onEnterEvent.name, { detail: step.onEnterEvent.detail }));
    }
    const timer = window.setTimeout(() => {
      const el =
        queryVisibleElement(step.anchorSelector) ||
        queryVisibleElement(step.fallbackSelector);
      if (el && (openReason === 'manual' || safeIdx > 0)) {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        const isMobile = window.innerWidth < 640;
        if (r.top < 68 || r.bottom > vh - 96) {
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          if (isMobile) {
            window.scrollTo({
              top: Math.max(0, window.scrollY + r.top - 72),
              behavior: reduced ? 'auto' : 'smooth',
            });
          } else {
            el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
          }
        }
      }
      recompute();
    }, 65);
    return () => window.clearTimeout(timer);
  }, [safeIdx, step, openReason, recompute]);

  useLayoutEffect(() => {
    recompute();
    if (typeof window === 'undefined') return;
    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(recompute);
    };
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('scroll', scheduleUpdate, { capture: true, passive: true });
    const mutObs = new MutationObserver(scheduleUpdate);
    mutObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'open', 'class'] });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
      mutObs.disconnect();
    };
  }, [recompute]);

  // Focus management: focus Next button ONLY when explicitly summoned by user; Escape dismisses
  useEffect(() => {
    if (openReason === 'manual') {
      const id = window.requestAnimationFrame(() => {
        nextBtnRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [openReason]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) return;
      e.stopPropagation();
      onDismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  if (!step || typeof document === 'undefined') return null;

  const content = (
    <>
      {hasMeasured && layout.targetRect && !suppressedByModal && (() => {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const ringLeft = Math.max(4, layout.targetRect.left - 4);
        const ringWidth = Math.max(24, Math.min(layout.targetRect.width + 8, vw - ringLeft - 4));
        return (
          <div
            data-testid="field-guide-spotlight-ring"
            aria-hidden="true"
            className="fixed z-[29] pointer-events-none rounded-[14px]"
            style={{
              top: Math.max(4, layout.targetRect.top - 4),
              left: ringLeft,
              width: ringWidth,
              height: layout.targetRect.height + 8,
              border: '1.5px solid var(--ap-school-accent, #B83A24)',
              boxShadow: '0 0 0 3px rgba(184, 58, 36, 0.11)',
            }}
          />
        );
      })()}

      <aside
        ref={cardRef}
        data-testid="first-login-tooltip-tour"
        data-guide-page={pageId || role.toLowerCase()}
        data-guide-step={step.id}
        data-guide-placement={layout.resolvedSide}
        role="region"
        aria-labelledby="field-guide-step-title"
        className={`fixed z-30 rounded-2xl bg-[var(--mr-surface-elevated,#ffffff)] dark:bg-[#181B1A] text-ap-ink dark:text-ap-chalk border border-black/[0.14] dark:border-white/[0.16] p-4 space-y-2.5 transition-opacity duration-150 ${
          suppressedByModal || !hasMeasured ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
        style={{
          top: layout.cardTop,
          left: layout.cardLeft,
          width: layout.cardWidth,
          borderTopWidth: '2px',
          borderTopColor: 'var(--ap-school-accent, #B83A24)',
          boxShadow: '0 14px 34px -10px rgba(18, 20, 19, 0.22), 0 2px 6px rgba(18, 20, 19, 0.06)',
        }}
      >
        {/* Directional Tether Pointer Diamond */}
        {layout.resolvedSide === 'bottom' && layout.arrowLeft != null && (
          <span
            aria-hidden="true"
            className="absolute -top-[6px] w-2.5 h-2.5 rotate-45 bg-[var(--mr-surface-elevated,#ffffff)] dark:bg-[#181B1A] border-t border-l border-[var(--ap-school-accent,#B83A24)]"
            style={{ left: layout.arrowLeft }}
          />
        )}
        {layout.resolvedSide === 'top' && layout.arrowLeft != null && (
          <span
            aria-hidden="true"
            className="absolute -bottom-[6px] w-2.5 h-2.5 rotate-45 bg-[var(--mr-surface-elevated,#ffffff)] dark:bg-[#181B1A] border-b border-r border-black/[0.14] dark:border-white/[0.16]"
            style={{ left: layout.arrowLeft }}
          />
        )}
        {layout.resolvedSide === 'right' && layout.arrowTop != null && (
          <span
            aria-hidden="true"
            className="absolute -left-[6px] w-2.5 h-2.5 rotate-45 bg-[var(--mr-surface-elevated,#ffffff)] dark:bg-[#181B1A] border-b border-l border-black/[0.14] dark:border-white/[0.16]"
            style={{ top: layout.arrowTop }}
          />
        )}
        {layout.resolvedSide === 'left' && layout.arrowTop != null && (
          <span
            aria-hidden="true"
            className="absolute -right-[6px] w-2.5 h-2.5 rotate-45 bg-[var(--mr-surface-elevated,#ffffff)] dark:bg-[#181B1A] border-t border-r border-black/[0.14] dark:border-white/[0.16]"
            style={{ top: layout.arrowTop }}
          />
        )}

        <div className="flex items-start justify-between gap-2.5">
          <h3
            id="field-guide-step-title"
            className="font-sans text-[14px] font-bold tracking-[-0.015em] leading-snug text-ap-ink dark:text-ap-chalk"
          >
            {step.title}
          </h3>
          <button
            type="button"
            data-testid="field-guide-close-btn"
            onClick={onDismiss}
            aria-label={`Dismiss ${guideLabel}`}
            className="min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] -mr-1 -mt-1 inline-flex items-center justify-center rounded-lg text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="font-sans text-[12.5px] leading-relaxed text-[#2C2A26] dark:text-[#D6D1C7]">
          {step.body}
        </p>

        {step.actionHint && (
          <div className="rounded-lg bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-[#1F2321] px-2.5 py-1.5 text-[11.5px] font-medium text-ap-ink dark:text-ap-chalk leading-snug">
            {step.actionHint}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.07] dark:border-white/[0.09]">
          <span
            data-testid="field-guide-step-counter"
            className="font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap text-ap-muted dark:text-ap-muted-dark"
          >
            {String(safeIdx + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')} · {guideLabel}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="field-guide-skip-btn"
              onClick={onDismiss}
              className="min-h-[44px] sm:min-h-[32px] px-2 rounded-lg text-xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk transition-colors cursor-pointer"
            >
              Skip
            </button>

            {safeIdx > 0 && (
              <button
                type="button"
                data-testid="field-guide-prev-btn"
                aria-label="Previous guide step"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center rounded-lg bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-[#1F2321] text-ap-ink dark:text-ap-chalk hover:opacity-85 transition-opacity cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              ref={nextBtnRef}
              type="button"
              data-testid="field-guide-next-btn"
              onClick={() => {
                if (isLast) onDismiss();
                else setStepIdx((i) => i + 1);
              }}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 !text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {isLast ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </>
              ) : (
                <>
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );

  return createPortal(content, document.body);
};

export default PageFieldGuideOverlay;
