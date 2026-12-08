import React from 'react';
import { AeroPulseLogo } from './AeroPulseLogo';

interface CockpitFooterProps {
  athleteFtp: number;
  hideCyclingFtpLabel?: boolean;
  onOpenProfile: () => void;
  onOpenDataSources: () => void;
  onOpenGuide: () => void;
  onOpenBrandStudio?: () => void;
}

export const CockpitFooter: React.FC<CockpitFooterProps> = ({
  onOpenProfile,
  onOpenGuide,
}) => {
  return (
    <footer
      data-testid="cockpit-footer"
      className="w-full mt-8 bg-[var(--ap-footer-bg,var(--ap-outer-bg))] border-t border-[var(--mr-wb-hairline,var(--ap-content-border))]"
    >
      <div className="ap-container ap-container-workbench py-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ap-muted dark:text-ap-muted-dark">
        <div className="flex items-center gap-3">
          <AeroPulseLogo size="sm" surface="auto" />
          <span className="hidden sm:inline opacity-45">·</span>
          <span className="hidden sm:inline text-2xs text-ap-muted dark:text-ap-muted-dark">
            Zero Ads · Not medical advice
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-0.5 font-medium">
          <button
            type="button"
            onClick={onOpenProfile}
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-muted hover:text-ap-ink dark:text-ap-muted-dark dark:hover:text-ap-chalk transition-colors cursor-pointer"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-muted hover:text-ap-ink dark:text-ap-muted-dark dark:hover:text-ap-chalk transition-colors cursor-pointer"
          >
            Guide
          </button>
          <a
            href="/privacy"
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-muted hover:text-ap-ink dark:text-ap-muted-dark dark:hover:text-ap-chalk transition-colors"
          >
            Privacy
          </a>
          <a
            href="/terms"
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-muted hover:text-ap-ink dark:text-ap-muted-dark dark:hover:text-ap-chalk transition-colors"
          >
            Terms
          </a>
        </div>
      </div>
    </footer>
  );
};
