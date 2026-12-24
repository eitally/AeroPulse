import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ActionTooltipProps {
  tip: string;
  children: React.ReactElement<Record<string, unknown>>;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
}

export const ActionTooltip: React.FC<ActionTooltipProps> = ({ tip, children }) => {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerElRef = useRef<HTMLElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const computeCoords = useCallback((el: HTMLElement | null) => {
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const estWidth = Math.min(280, window.innerWidth - 24);
    const center = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      12 + estWidth / 2,
      Math.min(window.innerWidth - 12 - estWidth / 2, center)
    );
    const showBelow = rect.top < 84;
    setCoords({
      top: showBelow ? rect.bottom + 8 : rect.top - 8,
      left: clampedLeft,
      placement: showBelow ? 'bottom' : 'top',
    });
  }, []);

  const closeNow = useCallback(() => {
    clearTimers();
    setOpen(false);
  }, [clearTimers]);

  const scheduleOpen = useCallback(
    (el: HTMLElement, delayMs: number) => {
      if (
        typeof window !== 'undefined' &&
        window.matchMedia?.('(hover: none), (pointer: coarse)').matches
      ) {
        return;
      }
      clearTimers();
      triggerElRef.current = el;
      if (delayMs === 0) {
        computeCoords(el);
        setOpen(true);
      } else {
        openTimerRef.current = window.setTimeout(() => {
          openTimerRef.current = null;
          computeCoords(el);
          setOpen(true);
        }, delayMs);
      }
    },
    [clearTimers, computeCoords]
  );

  const scheduleClose = useCallback(() => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
    }, 110);
  }, [clearTimers]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeNow();
      }
    };
    const onScrollOrResize = () => {
      computeCoords(triggerElRef.current);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, closeNow, computeCoords]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const childProps = children.props as Record<string, unknown>;
  const existingDescribedBy =
    typeof childProps['aria-describedby'] === 'string'
      ? childProps['aria-describedby']
      : undefined;

  const enhancedChild = React.cloneElement(children, {
    title: typeof childProps.title === 'string' ? childProps.title : tip,
    'aria-describedby': existingDescribedBy
      ? `${existingDescribedBy} ${tooltipId}`
      : tooltipId,
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      if (typeof childProps.onMouseEnter === 'function') {
        (childProps.onMouseEnter as (ev: React.MouseEvent<HTMLElement>) => void)(e);
      }
      scheduleOpen(e.currentTarget, 160);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      if (typeof childProps.onMouseLeave === 'function') {
        (childProps.onMouseLeave as (ev: React.MouseEvent<HTMLElement>) => void)(e);
      }
      scheduleClose();
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (typeof childProps.onFocus === 'function') {
        (childProps.onFocus as (ev: React.FocusEvent<HTMLElement>) => void)(e);
      }
      scheduleOpen(e.currentTarget, 0);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      if (typeof childProps.onBlur === 'function') {
        (childProps.onBlur as (ev: React.FocusEvent<HTMLElement>) => void)(e);
      }
      scheduleClose();
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (typeof childProps.onPointerDown === 'function') {
        (childProps.onPointerDown as (ev: React.PointerEvent<HTMLElement>) => void)(e);
      }
      closeNow();
    },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      if (typeof childProps.onClick === 'function') {
        (childProps.onClick as (ev: React.MouseEvent<HTMLElement>) => void)(e);
      }
      closeNow();
    },
  });

  return (
    <>
      {enhancedChild}
      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            onMouseEnter={clearTimers}
            onMouseLeave={scheduleClose}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform:
                coords.placement === 'top'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
              zIndex: 90,
            }}
            className="max-w-[min(280px,calc(100vw-24px))] rounded-lg bg-[#121413] dark:bg-[#242826] text-[#F6F3EC] border border-white/15 px-3 py-2 text-xs font-sans font-medium leading-snug shadow-xl pointer-events-auto"
          >
            {tip}
          </div>,
          document.body
        )}
    </>
  );
};
