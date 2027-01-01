import React, { useMemo, useRef, useState } from 'react';
import { X } from '../icons/PhosphorIcons';
import type {
  AthleteGearItem,
  AthleteProfile,
  DistanceUnit,
  SessionCheckInRecord,
  UnifiedActivity,
} from '../../types';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap';
import { computeMonographHallmarks } from '../../physiology/retrospectiveEngine';
import { evaluateAllCraftBadges } from '../../physiology/craftBadgesEngine';
import { readRecipeGamificationState } from '../../utils/workoutRecipeCatalog';
import { CraftBadgesSpecimenWall } from './CraftBadgesSpecimenWall';

export interface MonographHallmarksDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  gearItems?: AthleteGearItem[];
  athleteProfile?: AthleteProfile | null;
  sessionCheckIns?: SessionCheckInRecord[];
}

const MonographHallmarksDrawerInner: React.FC<Omit<MonographHallmarksDrawerProps, 'isOpen'>> = ({
  onClose,
  activities,
  distanceUnit,
  gearItems,
  athleteProfile,
  sessionCheckIns,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(true, panelRef, onClose);

  const [tab, setTab] = useState<'BADGES' | 'HALLMARKS'>('BADGES');
  const [annualReset, setAnnualReset] = useState(false);
  const currentYear = new Date().getFullYear();

  const hallmarks = useMemo(
    () =>
      computeMonographHallmarks(activities, {
        distanceUnit,
        annualResetYear: annualReset ? currentYear : null,
      }),
    [activities, distanceUnit, annualReset, currentYear]
  );

  const badges = useMemo(
    () =>
      evaluateAllCraftBadges({
        activities,
        gearItems,
        athleteProfile,
        sessionCheckIns,
        recipeGamification: readRecipeGamificationState(),
      }),
    [activities, gearItems, athleteProfile, sessionCheckIns]
  );

  const earnedCount = badges.filter((b) => b.unlocked).length;

  return (
    <div
      data-testid="monograph-hallmarks-drawer"
      className="fixed inset-0 z-50 bg-[#121413]/72 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Craft Badges and Career Hallmarks"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="w-full max-w-[540px] h-full bg-[#F6F3EC] dark:bg-[#121413] border-t-4 border-[#B83A24] border-l border-[#121413] dark:border-[#2C312E] p-5 overflow-y-auto flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#121413] dark:border-[#F6F3EC]">
          <div>
            <h2 className="text-[19px] font-extrabold tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC]">
              {tab === 'BADGES' ? 'Craft Badges' : 'Hallmarks'}
            </h2>
            <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              {tab === 'BADGES'
                ? `${earnedCount} of ${badges.length} earned · 15 hidden surprises`
                : 'Lifetime & annual milestones'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Badges or Hallmarks"
              className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'BADGES'}
                onClick={() => setTab('BADGES')}
                className={`min-h-[36px] sm:min-h-[28px] px-3 rounded-full text-[11px] font-bold cursor-pointer ${
                  tab === 'BADGES'
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                    : 'text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                Badges
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'HALLMARKS'}
                onClick={() => setTab('HALLMARKS')}
                className={`min-h-[36px] sm:min-h-[28px] px-3 rounded-full text-[11px] font-bold cursor-pointer ${
                  tab === 'HALLMARKS'
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                    : 'text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                Hallmarks
              </button>
            </div>
            <button
              type="button"
              data-testid="hallmarks-close-btn"
              aria-label="Close Badges and Hallmarks"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {tab === 'BADGES' ? (
          <CraftBadgesSpecimenWall
            badges={badges}
            activities={activities}
            athleteName={athleteProfile?.name || 'Athlete'}
            distanceUnit={distanceUnit}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex justify-end">
              <div
                role="group"
                aria-label="Hallmarks timeframe"
                className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B]"
              >
                <button
                  type="button"
                  aria-pressed={!annualReset}
                  onClick={() => setAnnualReset(false)}
                  className={`min-h-[36px] sm:min-h-[28px] px-3 rounded-full text-[11px] font-bold cursor-pointer ${
                    !annualReset
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'text-[#57544D] dark:text-[#A39E93]'
                  }`}
                >
                  All Time
                </button>
                <button
                  type="button"
                  data-testid="hallmarks-annual-reset-toggle"
                  aria-pressed={annualReset}
                  onClick={() => setAnnualReset(true)}
                  className={`min-h-[36px] sm:min-h-[28px] px-3 rounded-full text-[11px] font-bold tabular-nums cursor-pointer ${
                    annualReset
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'text-[#57544D] dark:text-[#A39E93]'
                  }`}
                >
                  {currentYear}
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E]">
              {hallmarks.map((h) => {
                const unlocked = Boolean(h.unlockedAtIso);
                return (
                  <div key={h.id} className="py-3.5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <strong className="text-[14px] text-[#121413] dark:text-[#F6F3EC]">
                        {h.title}
                      </strong>
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
                          unlocked
                            ? 'border-[#A9CBB8] bg-[#E4EFE9] text-[#1E4D36] dark:bg-[#1E4D36]/35 dark:text-[#86EFAC]'
                            : 'border-[#E5CD8F] bg-[#FAF3DF] text-[#8A4A06] dark:bg-[#F59E0B]/20 dark:text-[#FCD34D]'
                        }`}
                      >
                        {unlocked ? `Unlocked ${h.unlockedAtIso}` : `${h.progressPct}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#EDE9DF] dark:bg-[#242826] overflow-hidden">
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.min(100, h.progressPct)}%`,
                          backgroundColor: unlocked ? '#1E4D36' : '#B83A24',
                        }}
                      />
                    </div>
                    <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                      {h.subtitle}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const MonographHallmarksDrawer: React.FC<MonographHallmarksDrawerProps> = (props) => {
  if (!props.isOpen) return null;
  const { isOpen: _open, ...rest } = props;
  return <MonographHallmarksDrawerInner {...rest} />;
};
