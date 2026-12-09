import React from 'react';
import { HelpCircle } from '../icons/PhosphorIcons';
import { openPageFieldGuide, type FieldGuidePageId } from './OnboardingTooltipTour';

export interface PageGuideTriggerProps {
  pageId: FieldGuidePageId;
  label?: string;
  className?: string;
}

export const PageGuideTrigger: React.FC<PageGuideTriggerProps> = ({
  pageId,
  label = 'Page Guide',
  className = '',
}) => {
  return (
    <button
      type="button"
      data-testid={`page-guide-trigger-${pageId}`}
      onClick={() => openPageFieldGuide(pageId)}
      title="Open interactive inline guide for this page"
      className={`min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-3 rounded-full bg-[var(--mr-wb-inset)] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 ${className}`}
    >
      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
};
