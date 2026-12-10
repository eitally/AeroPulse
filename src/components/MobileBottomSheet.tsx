import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from './icons/PhosphorIcons';
import { useModalDialog } from '../hooks/useModalDialog';

export interface MobileBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testId?: string;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  maxWidthClass?: string;
  closeAriaLabel?: string;
  className?: string;
}

/**
 * Reusable accessible bottom-sheet drawer (<768px) / centered dialog (md+):
 * - Warm handle bar on mobile, sticky title + >=44px close button
 * - Backdrop click + Escape dismissal, focus trap & scroll lock via useModalDialog
 * - overscroll-contain scrolling body and safe-area bottom padding
 * - Opaque Stadium Chalk / Matte White (light) and Track Asphalt / Matte Carbon (dark) tokens
 */
export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  testId,
  initialFocusRef,
  maxWidthClass = 'md:max-w-lg',
  closeAriaLabel = 'Close',
  className = '',
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const subtitleId = useId();

  useModalDialog({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef,
  });

  if (!isOpen) return null;

  const sheetMarkup = (
    <div
      data-testid={testId ? `${testId}-backdrop` : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[70] flex items-end md:items-center justify-center md:p-4 bg-[#121413]/72 mr-sheet-backdrop"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        data-testid={testId}
        className={`relative w-full ${maxWidthClass} max-h-[90dvh] md:max-h-[86vh] flex flex-col overflow-hidden rounded-t-[20px] md:rounded-2xl bg-[#FFFFFF] dark:bg-[#1A1D1B] text-[#121413] dark:text-[#F6F3EC] border-t md:border border-[#121413]/12 dark:border-[#F6F3EC]/14 shadow-2xl mr-sheet-panel ${className}`}
      >
        {/* Warm handle bar (< 768px) */}
        <div
          className="md:hidden flex justify-center pt-2.5 pb-1 bg-[#F6F3EC] dark:bg-[#121413] shrink-0"
          aria-hidden="true"
        >
          <span className="w-10 h-1 rounded-full bg-[#121413]/20 dark:bg-[#F6F3EC]/25" />
        </div>

        {/* Sticky Title Header */}
        <div className="sticky top-0 z-10 shrink-0 flex items-start justify-between gap-3 px-4 pt-2 pb-3 md:pt-4 bg-[#F6F3EC] dark:bg-[#121413] border-b border-[var(--mr-wb-hairline)]">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-base font-bold tracking-tight text-[#121413] dark:text-[#F6F3EC] leading-snug truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p
                id={subtitleId}
                className="mt-0.5 text-xs text-[#57544D] dark:text-[#A39E93] truncate"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeAriaLabel}
            data-testid={testId ? `${testId}-close` : undefined}
            className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-full text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] hover:bg-[#121413]/[0.06] dark:hover:bg-[#F6F3EC]/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" weight="bold" />
          </button>
        </div>

        {/* Scrollable Sheet Body */}
        <div
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 ${
            footer
              ? 'pb-3.5'
              : 'pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:pb-4'
          }`}
        >
          {children}
        </div>

        {/* Optional Footer Slot */}
        {footer && (
          <div className="shrink-0 px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] md:pb-3.5 bg-[#F6F3EC] dark:bg-[#121413] border-t border-[var(--mr-wb-hairline)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(sheetMarkup, document.body);
  }
  return sheetMarkup;
};
