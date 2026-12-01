import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectedAthleteRecord } from '../../types';
import {
  formatMeetShortDate,
  type ScheduledMeetItem,
} from '../../utils/meetDayScheduleHelpers';
import { Search, X } from '../icons/PhosphorIcons';

export type CoachCommandAction =
  | { type: 'SUBTAB'; subTab: 'CLIPBOARD' | 'WORKOUTS' | 'TEAM_PLAN' | 'ROSTER' | 'DESK' }
  | { type: 'ROLL_CALL' }
  | { type: 'STADIUM_CANVAS' }
  | { type: 'MEET_DAY' }
  | { type: 'MESSAGING' }
  | { type: 'SELECT_MEET'; meetId: string }
  | { type: 'INSPECT_ATHLETE'; athleteId: string };

export interface CoachStarterCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  meets: ScheduledMeetItem[];
  athletes: ConnectedAthleteRecord[];
  canOpenMessaging?: boolean;
  onNavigate: (action: CoachCommandAction) => void;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  action: CoachCommandAction;
}

/**
 * Native `<dialog>` ⌘K Starter's Box Command Palette (Stadium Table Pillar).
 * Follows `modern-web-guidance` dialog semantics: no redundant `role="dialog"` or `aria-modal`,
 * top-layer `showModal()`, `closedby="any"` with Safari outside-pointerdown fallback.
 */
export const CoachStarterCommandPalette: React.FC<CoachStarterCommandPaletteProps> = ({
  isOpen,
  onClose,
  meets,
  athletes,
  canOpenMessaging = true,
  onNavigate,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const pressedOutsideRef = useRef<boolean>(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const restoreFocus = () => {
    const prev = previousActiveElementRef.current;
    previousActiveElementRef.current = null;
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      prev.focus();
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        previousActiveElementRef.current = document.activeElement;
      }
      setQuery('');
      setActiveIndex(0);
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
      inputRef.current?.focus();
    } else {
      if (dialog.open) {
        dialog.close();
      }
      restoreFocus();
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      restoreFocus();
    };
  }, []);

  const allItems = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: 'v-home', group: 'Workspace', label: 'Coach Home & Alerts', hint: 'Home', action: { type: 'SUBTAB', subTab: 'CLIPBOARD' } },
      { id: 'v-practice', group: 'Workspace', label: "Today's Practice & Timing", hint: 'Training', action: { type: 'SUBTAB', subTab: 'WORKOUTS' } },
      { id: 'v-rollcall', group: 'Workspace', label: 'Take Practice Roll Call', hint: 'Attendance', action: { type: 'ROLL_CALL' } },
      { id: 'v-stadium', group: 'Meets', label: 'Stadium Staging Canvas (Oval & Turnaround Arcs)', hint: 'Meets', action: { type: 'STADIUM_CANVAS' } },
      { id: 'v-meetday', group: 'Meets', label: 'Live Meet Day Console & Chronometer', hint: 'Meet Day', action: { type: 'MEET_DAY' } },
      { id: 'v-meets', group: 'Meets', label: 'Meet Planning & Entries', hint: 'Meets', action: { type: 'SUBTAB', subTab: 'TEAM_PLAN' } },
      { id: 'v-roster', group: 'Team', label: 'Roster, Staff & Injury Triage', hint: 'Team', action: { type: 'SUBTAB', subTab: 'ROSTER' } },
      { id: 'v-desk', group: 'Team', label: 'Coach Desk & Setup Tools', hint: 'Desk', action: { type: 'SUBTAB', subTab: 'DESK' } },
      ...(canOpenMessaging
        ? [
            {
              id: 'v-msg',
              group: 'Comms',
              label: 'Open Team Messaging (SafeSport CC)',
              hint: 'Comms',
              action: { type: 'MESSAGING' } as CoachCommandAction,
            },
          ]
        : []),
    ];
    for (const m of meets) {
      base.push({
        id: `meet-${m.id}`,
        group: 'Scheduled Meets',
        label: `Open Meet: ${m.title}`,
        hint: formatMeetShortDate(m.date),
        action: { type: 'SELECT_MEET', meetId: m.id },
      });
    }
    for (const a of athletes) {
      base.push({
        id: `ath-${a.id}`,
        group: 'Roster Athletes',
        label: `Inspect: ${a.name}`,
        hint: a.eventGroup || 'Athlete',
        action: { type: 'INSPECT_ATHLETE', athleteId: a.id },
      });
    }
    return base;
  }, [meets, athletes, canOpenMessaging]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter((item) => `${item.label} ${item.group} ${item.hint}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const activeOptionId = filtered[activeIndex] ? `mr-cmd-opt-${filtered[activeIndex].id}` : undefined;

  const handleClosePalette = () => {
    restoreFocus();
    onClose();
  };

  const executeItem = (item?: CommandItem) => {
    if (!item) return;
    previousActiveElementRef.current = null;
    onNavigate(item.action);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="mr-cmd-title"
      data-testid="coach-command-palette"
      onClose={handleClosePalette}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const r = dialog.getBoundingClientRect();
        pressedOutsideRef.current =
          e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
        const r = dialog.getBoundingClientRect();
        const releasedOutside =
          e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        if (pressedOutsideRef.current && releasedOutside) {
          handleClosePalette();
        }
      }}
      className="mr-command-dialog m-auto w-[min(640px,94vw)] rounded-[4px] bg-[#121413] text-[#F6F3EC] border border-[#2C312E] border-t-[3px] border-t-[#B83A24] p-0 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#2C312E]">
        <h2
          id="mr-cmd-title"
          className="font-mono text-2xs font-bold uppercase tracking-wider text-[#D8FF2A]"
        >
          Starter&apos;s Box · ⌘K Jump
        </h2>
        <button
          type="button"
          data-testid="command-palette-close-btn"
          aria-label="Close command palette"
          onClick={handleClosePalette}
          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded text-stone-300 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#2C312E]">
        <Search className="w-4 h-4 text-[#D8FF2A] shrink-0" />
        <input
          ref={inputRef}
          type="search"
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="mr-cmd-listbox"
          aria-activedescendant={activeOptionId}
          data-testid="command-palette-input"
          aria-label="Search MeetReady views, meets, or athletes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((i) =>
                filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
              );
            } else if (e.key === 'Enter') {
              e.preventDefault();
              executeItem(filtered[activeIndex]);
            }
          }}
          placeholder="Type a workspace, meet, or athlete (e.g. Stadium, 1600m, Maya)…"
          className="w-full bg-transparent text-sm text-[#F6F3EC] placeholder:text-stone-400 focus:outline-none caret-[#D8FF2A]"
        />
      </div>

      <div
        id="mr-cmd-listbox"
        role="listbox"
        aria-label="Command palette results"
        className="max-h-[320px] overflow-y-auto divide-y divide-[#2C312E]/60"
      >
        {filtered.length === 0 ? (
          <div className="px-4 py-6 text-xs font-mono text-stone-400">
            No matching views, meets, or athletes.
          </div>
        ) : (
          filtered.map((item, idx) => {
            const selected = idx === activeIndex;
            return (
              <button
                key={item.id}
                id={`mr-cmd-opt-${item.id}`}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`command-palette-item-${item.id}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onFocus={() => setActiveIndex(idx)}
                onClick={() => executeItem(item)}
                className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  selected ? 'bg-[#242826] text-[#F6F3EC]' : 'text-stone-300 hover:bg-[#1A1D1B]'
                }`}
              >
                <span className="text-xs font-semibold truncate">{item.label}</span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#D8FF2A] shrink-0">
                  {item.group} · {item.hint}
                </span>
              </button>
            );
          })
        )}
      </div>
    </dialog>
  );
};
