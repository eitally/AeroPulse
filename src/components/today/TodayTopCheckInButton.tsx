import React, { useState } from 'react';
import { Check, X } from '../icons/PhosphorIcons';
import { MobileBottomSheet } from '../MobileBottomSheet';
import { TodayPendingCheckInCard } from './TodayPendingCheckInCard';
import type {
  AthleteGearItem,
  DistanceUnit,
  SessionCheckInRecord,
  UnifiedActivity,
  WorkoutQuickLog,
} from '../../types';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';

const PAIN_AREAS: Array<{ id: NonNullable<SessionCheckInRecord['painArea']>; label: string }> = [
  { id: 'SHIN', label: 'Shin' },
  { id: 'ACHILLES', label: 'Achilles' },
  { id: 'KNEE', label: 'Knee' },
  { id: 'HAMSTRING', label: 'Hamstring' },
  { id: 'HIP', label: 'Hip' },
  { id: 'FOOT', label: 'Foot' },
];

export interface TodayTopCheckInButtonProps {
  todayIso: string;
  latestActivity: UnifiedActivity | null;
  pendingDebrief: boolean;
  checkedInToday: boolean;
  injuryPromptLabel?: string | null;
  checkInRhythmDays?: number;
  distanceUnit: DistanceUnit;
  gearItems: AthleteGearItem[];
  onSaveActivityCheckIn: (
    payload: {
      activity: UnifiedActivity;
      quickLog: WorkoutQuickLog;
      rpe: number;
      legFeel: 'FRESH' | 'NORMAL' | 'HEAVY';
      painArea?: SessionCheckInRecord['painArea'];
      notes: string;
      gearId?: string;
      gearName?: string;
    },
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onSaveMorningCheckIn: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>
  ) => Promise<void> | void;
  onLiveMorningCheckIn?: (payload: {
    legFeel: 'FRESH' | 'NORMAL' | 'HEAVY';
    sleepQuality: 'GREAT' | 'OK' | 'ROUGH';
    painFlag: boolean;
  }) => void;
  onDismissActivity: (activityId: string) => void;
  onOpenStudio: (activity: UnifiedActivity) => void;
}

/**
 * Compact top-header Daily Check-In pill button (`0px` vertical content height cost).
 * - Shows a warm Mondo Clay dot when a run debrief or morning check-in is waiting.
 * - Shows a quiet Infield Pine checkmark once completed today (still tappable to edit).
 * - Opens either the rich route-debrief modal (when a recent run is pending) or a lightweight
 *   morning leg-feel / soreness bottom-sheet/modal.
 */
export const TodayTopCheckInButton: React.FC<TodayTopCheckInButtonProps> = ({
  todayIso,
  latestActivity,
  pendingDebrief,
  checkedInToday,
  injuryPromptLabel,
  checkInRhythmDays = 0,
  distanceUnit,
  gearItems,
  onSaveActivityCheckIn,
  onSaveMorningCheckIn,
  onLiveMorningCheckIn,
  onDismissActivity,
  onOpenStudio,
}) => {
  const [morningSheetOpen, setMorningSheetOpen] = useState(false);
  const [legFeel, setLegFeel] = useState<'FRESH' | 'NORMAL' | 'HEAVY'>('NORMAL');
  const [sleepQuality, setSleepQuality] = useState<'GREAT' | 'OK' | 'ROUGH'>('OK');
  const [soreness, setSoreness] = useState<SessionCheckInRecord['painArea'] | undefined>(undefined);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const isPending = pendingDebrief || Boolean(injuryPromptLabel) || !checkedInToday;
  const label = injuryPromptLabel
    ? `${injuryPromptLabel} check`
    : checkedInToday && !pendingDebrief
      ? checkInRhythmDays > 1
        ? `Checked in · ${checkInRhythmDays}d`
        : 'Checked in'
      : 'Check in';

  const handleSaveMorning = async () => {
    setSaving(true);
    try {
      onLiveMorningCheckIn?.({
        legFeel,
        sleepQuality,
        painFlag: Boolean(soreness),
      });
      await onSaveMorningCheckIn({
        date: todayIso,
        rpe: 0,
        legFeel,
        painFlag: Boolean(soreness),
        painArea: soreness,
        sorenessNote: [
          `Sleep: ${sleepQuality.toLowerCase()}`,
          note.trim(),
        ].filter(Boolean).join(' · '),
        ritualSlot: 'MORNING',
      });
      setMorningSheetOpen(false);
      setNote('');
    } finally {
      setSaving(false);
    }
  };

  // If a recent (<48h) activity debrief is waiting, render the compact pill wired directly to its debrief modal
  if (pendingDebrief && latestActivity) {
    return (
      <div data-testid="today-top-checkin-btn" className="shrink-0">
        <TodayPendingCheckInCard
          activity={latestActivity}
          distanceUnit={distanceUnit}
          gearItems={gearItems}
          compactTriggerOnly
          topPillLabel={label}
          autoOpenInLiveSession={false}
          onDismiss={onDismissActivity}
          onOpenStudio={onOpenStudio}
          onSaveCheckIn={onSaveActivityCheckIn}
        />
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        data-testid="today-top-checkin-btn"
        onClick={() => setMorningSheetOpen(true)}
        className={`min-h-[44px] sm:min-h-[30px] px-3 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
          isPending
            ? 'bg-[#B83A24]/10 border-[#B83A24]/30 text-[#9E2E1A] dark:text-[#F07A65] hover:bg-[#B83A24]/16'
            : 'bg-[#1E4D36]/10 border-[#1E4D36]/25 text-[#1E4D36] dark:text-[#86EFAC] hover:bg-[#1E4D36]/16'
        }`}
      >
        {isPending ? (
          <span className="w-1.5 h-1.5 rounded-full bg-[#B83A24] dark:bg-[#F07A65] shrink-0" aria-hidden="true" />
        ) : (
          <Check className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {morningSheetOpen && (
        <MobileBottomSheet
          isOpen={morningSheetOpen}
          title="Daily Check-In"
          onClose={() => setMorningSheetOpen(false)}
        >
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#57544D] dark:text-[#A39E93]">
                Quick 10-second log for legs &amp; soreness.
              </p>
              <button
                type="button"
                aria-label="Close check-in"
                onClick={() => setMorningSheetOpen(false)}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#57544D] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                How do your legs feel?
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((val) => {
                  const active = legFeel === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLegFeel(val)}
                      className={`min-h-[44px] rounded-full border text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-[#121413] text-[#F6F3EC] border-[#121413] dark:bg-[#F6F3EC] dark:text-[#121413]'
                          : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
                      }`}
                    >
                      {val === 'FRESH' ? 'Springy' : val === 'NORMAL' ? 'Normal' : 'Heavy'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                How was sleep?
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['GREAT', 'OK', 'ROUGH'] as const).map((val) => {
                  const active = sleepQuality === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSleepQuality(val)}
                      className={`min-h-[44px] rounded-full border text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-[#1E4D36] text-[#F6F3EC] border-[#1E4D36] dark:bg-[#34D399] dark:text-[#121413]'
                          : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
                      }`}
                    >
                      {val === 'GREAT' ? 'Great' : val === 'OK' ? 'OK' : 'Rough'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                Any soreness or niggle? (optional)
              </div>
              <div className="flex flex-wrap gap-2">
                {PAIN_AREAS.map((area) => {
                  const active = soreness === area.id;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSoreness((cur) => (cur === area.id ? undefined : area.id))}
                      className={`min-h-[38px] px-3 rounded-full border text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-[#B83A24] text-white border-[#B83A24]'
                          : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
                      }`}
                    >
                      {area.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Optional note (sleep, stress, travel)…"
              className="w-full rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#F6F3EC] dark:bg-[#1A1D1B] px-3 py-2 text-xs text-[#121413] dark:text-[#F6F3EC]"
            />

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveMorning()}
              className="w-full min-h-[44px] rounded-full bg-[#B83A24] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Daily Check-In'}
            </button>
          </div>
        </MobileBottomSheet>
      )}
    </>
  );
};
