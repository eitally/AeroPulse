import React, { Suspense, useMemo, useState } from 'react';
import type {
  AthleteProfile,
  CraftBadgeEvaluation,
  SessionCheckInRecord,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../../types';
import {
  CRAFT_BADGE_TIER_LABELS,
  evaluateAllCraftBadges,
} from '../../physiology/craftBadgesEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import type { BadgeUnlockCelebrationItem } from '../../utils/badgeShowcaseStorage';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';

const BadgeUnlockFireworksOverlay = lazyWithRetry(
  () =>
    import('../badges/BadgeUnlockFireworksOverlay').then((m) => ({
      default: m.BadgeUnlockFireworksOverlay,
    })),
  { chunkKey: 'SchoolAthleteFireworks', restoreTab: 'fitness' }
);

/**
 * Strictly watchless, SafeSport-compliant school-athlete badge whitelist.
 * Zero weight/calorie metrics, zero mandatory GPS/Strava requirements.
 */
const WATCHLESS_SCHOOL_BADGE_IDS = new Set<string>([
  'first_mark',
  'laced_up',
  'two_weeks_in',
  'seven_straight',
  'quarter_keeper',
  'notebook_habit',
  'oval_first',
  'first_official',
  'official_record',
  'multi_distance',
  'relay_teammate',
  'field_marks',
  'personal_best',
  'pr_speed_track',
  'pr_mile',
  'pr_5k',
  'pr_10k',
  'pr_comeback_best',
]);

export interface SchoolAthleteMedalCaseCardProps {
  activities: UnifiedActivity[];
  sessionCheckIns: SessionCheckInRecord[];
  athleteProfile: AthleteProfile;
  activeTeam: TeamSummaryWithRole;
  seedMarkLabel?: string | null;
}

export const SchoolAthleteMedalCaseCard: React.FC<SchoolAthleteMedalCaseCardProps> = ({
  activities,
  sessionCheckIns,
  athleteProfile,
  activeTeam,
  seedMarkLabel,
}) => {
  const [celebrationItems, setCelebrationItems] = useState<BadgeUnlockCelebrationItem[] | null>(
    null
  );

  // Merge watchless official/seed mark into evaluation when student has no watch uploads yet
  const evalActivities = useMemo<UnifiedActivity[]>(() => {
    if (activities.length > 0) return activities;
    if (!seedMarkLabel) return [];
    const todayIso = new Date().toISOString().slice(0, 10);
    return [
      {
        id: 'school-seed-mark',
        sourceBadges: ['Official FAT'],
        name: `Official Season Mark (${seedMarkLabel})`,
        sportCategory: 'Running',
        subType: 'Track',
        environment: 'OUTDOOR',
        startDateLocal: `${todayIso}T15:30:00`,
        distanceMeters: 1609,
        movingTimeSecs: 315,
        elevationGainMeters: 0,
        avgHr: 0,
        maxHr: 0,
        trainingLoad: 30,
        intensityFactor: 0.9,
        aerobicDecouplingPct: 0,
        efficiencyFactor: 0,
        firstHalfEf: 0,
        secondHalfEf: 0,
        variabilityIndex: 1,
        zoneSecs: { hr: [] },
        stravaPrCount: 1,
        segmentEfforts: [],
        officialRaceData: {
          platform: 'Official FAT',
          meetName: `${activeTeam.brand.name} Season Mark`,
          eventLabel: seedMarkLabel.split(' ')[0] || 'Track',
          eventDistanceMeters: 1609,
          fatTimeSecs: 315,
          displayFatTime: seedMarkLabel,
          trackType: 'OUTDOOR_400M',
          lapSplitsSecs: [],
          vdotScore: 55,
          includeWarmupCooldown: false,
          timingMethod: 'FAT',
        },
      },
    ];
  }, [activities, seedMarkLabel, activeTeam.brand.name]);

  const { earned, showcase } = useMemo(() => {
    const all = evaluateAllCraftBadges({
      activities: evalActivities,
      sessionCheckIns,
      athleteProfile,
      distanceUnit: 'mi',
    }).filter((b) => WATCHLESS_SCHOOL_BADGE_IDS.has(b.def.id) && b.revealed);

    const unlocked = all
      .filter((b) => b.unlocked)
      .sort((a, b) => {
        const aPr = a.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
        const bPr = b.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
        if (aPr !== bPr) return bPr - aPr;
        return (b.tier || 1) - (a.tier || 1);
      });

    const lockedNext = all
      .filter((b) => !b.unlocked)
      .sort((a, b) => b.progressPct - a.progressPct);

    return {
      earned: unlocked,
      showcase: [...unlocked, ...lockedNext].slice(0, 3),
    };
  }, [evalActivities, sessionCheckIns, athleteProfile]);

  const handleCelebrate = (badge: CraftBadgeEvaluation) => {
    const tier = badge.tier || 1;
    setCelebrationItems([
      {
        badge,
        kind: tier >= 2 ? 'TIER_UP' : 'NEW_BADGE',
        previousTier: tier >= 2 ? ((tier - 1) as 1 | 2 | 3 | 4) : 0,
        newTier: tier,
      },
    ]);
  };

  const heroBadge = earned[0] || null;

  return (
    <section
      data-testid="school-athlete-medal-case"
      data-safesport-hide-weight="1"
      className="mr-open-surface p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-sm font-extrabold text-[#121413] dark:text-[#F6F3EC]">
            Your Medal Case
          </h2>
          <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
            {earned.length} earned
          </span>
        </div>
        {heroBadge && (
          <button
            type="button"
            data-testid="school-athlete-celebrate-medal-btn"
            onClick={() => handleCelebrate(heroBadge)}
            className="min-h-[34px] px-3 rounded-full bg-[#D8FF2A] text-[#121413] text-xs font-extrabold whitespace-nowrap cursor-pointer"
          >
            Celebrate ✨
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {showcase.map((b) => {
          const bTier = b.tier || 1;
          return (
            <button
              key={b.def.id}
              type="button"
              data-testid={`craft-badge-${b.def.id}`}
              disabled={!b.unlocked}
              onClick={() => b.unlocked && handleCelebrate(b)}
              className={`flex flex-col items-center text-center gap-1.5 p-2.5 rounded-xl border transition-colors ${
                b.unlocked
                  ? 'border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] hover:border-[#1E4D36] dark:hover:border-[#D8FF2A] cursor-pointer'
                  : 'border-dashed border-[#CFC9BC] dark:border-[#2C312E] bg-transparent opacity-70 cursor-default'
              }`}
            >
              <CraftBadgeEmblem
                kind={b.def.emblemKind}
                accentHex={b.def.accentHex}
                unlocked={b.unlocked}
                tier={b.tier}
                earnedCurrentYear={b.earnedCurrentYear}
                showTierPip={b.unlocked && bTier >= 2}
                size={46}
              />
              <div className="min-w-0 w-full space-y-0.5">
                <div className="text-xs font-bold leading-tight text-[#121413] dark:text-[#F6F3EC] truncate">
                  {b.def.name}
                </div>
                <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums truncate">
                  {b.unlocked
                    ? bTier >= 2
                      ? CRAFT_BADGE_TIER_LABELS[bTier]
                      : b.metricHighlight || 'Earned'
                    : `${b.progressPct}%`}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {celebrationItems && celebrationItems.length > 0 && (
        <Suspense fallback={null}>
          <BadgeUnlockFireworksOverlay
            items={celebrationItems}
            activities={evalActivities}
            athleteName={athleteProfile.name || 'Athlete'}
            distanceUnit="mi"
            onClose={() => setCelebrationItems(null)}
          />
        </Suspense>
      )}
    </section>
  );
};
