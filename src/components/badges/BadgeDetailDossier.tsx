import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Download, ExternalLink, ShareNetwork, X } from '../icons/PhosphorIcons';
import type {
  CraftBadgeActivityRef,
  CraftBadgeEvaluation,
  DistanceUnit,
  UnifiedActivity,
} from '../../types';
import { CRAFT_BADGE_CATEGORY_LABELS, CRAFT_BADGE_TIER_LABELS } from '../../physiology/craftBadgesEngine';
import { isValidExternalHttpsUrl } from '../../physiology/racePackEngine';
import { formatDistance, formatDuration } from '../../utils/formatters';
import {
  buildCuratedShareSummary,
  buildInstagramShareCaption,
  downloadBlob,
  exportCanvasAsPngBlob,
  MEETREADY_INSTAGRAM_HANDLE,
  shareCanvasForInstagram,
} from '../../utils/shareStudioCurator';
import {
  ensureShareStudioFontsReady,
  renderBadgeUnlockedCard,
} from '../../utils/shareStudioCanvasEngine';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';

export interface BadgeDetailDossierProps {
  badge: CraftBadgeEvaluation | null;
  activities: UnifiedActivity[];
  athleteName: string;
  distanceUnit: DistanceUnit;
  onSelectActivity: (act: UnifiedActivity) => void;
  onCelebrateInPod?: (badge: CraftBadgeEvaluation) => void;
  onClose?: () => void;
  isSignaturePinned?: boolean;
  isQuestPinned?: boolean;
  onToggleSignature?: (badgeId: string) => void;
  onToggleQuest?: (badgeId: string) => void;
  onReplayCelebration?: (badge: CraftBadgeEvaluation) => void;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDateLabel(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const m = Math.max(0, Math.min(11, Number(iso.slice(5, 7)) - 1));
  return `${MONTH_SHORT[m]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;
}

export const BadgeDetailDossier: React.FC<BadgeDetailDossierProps> = ({
  badge,
  activities,
  athleteName,
  distanceUnit,
  onSelectActivity,
  onCelebrateInPod,
  onClose,
  isSignaturePinned = false,
  isQuestPinned = false,
  onToggleSignature,
  onToggleQuest,
  onReplayCelebration,
}) => {
  const [showShareCard, setShowShareCard] = useState(false);
  const [customCaption, setCustomCaption] = useState('');
  const [resultsUrlInput, setResultsUrlInput] = useState('');
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setShowShareCard(false);
    setShareNote(null);
    setCustomCaption('');
    setResultsUrlInput(badge?.officialResultsUrl || '');
  }, [badge?.def.id, badge?.officialResultsUrl]);

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  const shareSummary = useMemo(
    () =>
      buildCuratedShareSummary({
        athleteName,
        allActivities: activities,
        periodActivities: activities,
        periodLabel: String(new Date().getFullYear()),
        periodShortTag: String(new Date().getFullYear()),
        distanceUnit,
      }),
    [athleteName, activities, distanceUnit]
  );

  const safeResultsUrl = isValidExternalHttpsUrl(resultsUrlInput)
    ? resultsUrlInput.trim()
    : undefined;

  useEffect(() => {
    if (!showShareCard || !badge) return;
    let active = true;
    void ensureShareStudioFontsReady().then(() => {
      if (active && canvasRef.current) {
        renderBadgeUnlockedCard(canvasRef.current, badge, shareSummary, {
          includeIgTag: true,
          customCaption: customCaption.trim() || undefined,
          officialResultsUrl: safeResultsUrl,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [showShareCard, badge, shareSummary, customCaption, safeResultsUrl]);

  if (!badge) {
    return (
      <div
        data-testid="badge-detail-dossier"
        className="rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-4 text-sm text-[#57544D] dark:text-[#A39E93]"
      >
        Select any badge to inspect how it was earned and jump straight to the qualifying workout(s).
      </div>
    );
  }

  const buildShareCaption = () => {
    const pieces = [
      badge.raceName
        ? `${badge.def.name} at ${badge.raceName}`
        : `Unlocked "${badge.def.name}"`,
    ];
    if (badge.metricHighlight) pieces.push(badge.metricHighlight);
    if (customCaption.trim()) pieces.push(customCaption.trim());
    if (safeResultsUrl) pieces.push(`Official results: ${safeResultsUrl}`);
    pieces.push(buildInstagramShareCaption(shareSummary));
    return pieces.join(' · ');
  };

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    const blob = await exportCanvasAsPngBlob(canvasRef.current);
    downloadBlob(blob, `meetready-badge-${badge.def.id}.png`);
    setShareNote('9:16 card saved.');
  };

  const handleShareIg = async () => {
    if (!canvasRef.current) return;
    const res = await shareCanvasForInstagram(canvasRef.current, {
      filename: `meetready-badge-${badge.def.id}.png`,
      caption: buildShareCaption(),
      title: `${badge.def.name} · MeetReady`,
      preferWebShare: true,
    });
    if (res.method === 'DOWNLOADED') {
      setShareNote(`Saved & copied ${MEETREADY_INSTAGRAM_HANDLE} caption.`);
    }
  };

  const basisLabel =
    badge.evidenceBasis === 'SINGLE_ACTIVITY'
      ? 'Single Session'
      : badge.evidenceBasis === 'MULTI_ACTIVITY'
        ? badge.qualifyingActivityCount > 1
          ? `Multiple (${badge.qualifyingActivityCount})`
          : 'Multiple Sessions'
        : 'Gear & Log';

  const openRef = (ref: CraftBadgeActivityRef) => {
    const matched = activityById.get(ref.activityId);
    if (matched) {
      onClose?.();
      onSelectActivity(matched);
    }
  };

  const unlockingAct = badge.unlockingActivity
    ? activityById.get(badge.unlockingActivity.activityId)
    : undefined;

  const secondaryRefs = badge.qualifyingActivities.filter(
    (r) => !badge.unlockingActivity || r.activityId !== badge.unlockingActivity.activityId
  );

  const curTier = badge.tier || 1;
  const showLevelHeader = badge.unlocked && curTier >= 2 && badge.tierLabel;

  return (
    <aside
      data-testid="badge-detail-dossier"
      aria-label="Badge details and qualifying activities"
      className="rounded-xl border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] p-4 space-y-3"
    >
      {/* 1. Header */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <CraftBadgeEmblem
            kind={badge.def.emblemKind}
            accentHex={badge.def.accentHex}
            unlocked={badge.unlocked}
            hiddenLocked={!badge.revealed}
            tier={badge.tier}
            earnedCurrentYear={badge.earnedCurrentYear}
            showTierPip={badge.unlocked && curTier >= 2}
            size={64}
          />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              <span>#{String(badge.def.num).padStart(2, '0')} / 112</span>
              <span>·</span>
              <span className="truncate">{CRAFT_BADGE_CATEGORY_LABELS[badge.def.category]}</span>
              {showLevelHeader && (
                <>
                  <span>·</span>
                  <span className="font-bold text-[#1E4D36] dark:text-[#D8FF2A]">
                    Level {curTier} ({badge.tierLabel})
                  </span>
                </>
              )}
              {badge.def.hidden && badge.revealed && (
                <>
                  <span>·</span>
                  <span className="text-[#B83A24] dark:text-[#D8FF2A] font-bold">Hidden</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-extrabold tracking-[-0.02em] leading-tight text-[#121413] dark:text-[#F6F3EC]">
              {badge.revealed ? badge.def.name : 'Hidden Badge'}
            </h2>
            <p className="text-xs text-[#57544D] dark:text-[#A39E93] truncate">
              {badge.revealed ? badge.def.criteriaShort : 'Undiscovered surprise badge'}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            data-testid="badge-dossier-close-btn"
            aria-label="Close badge details"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 2. Status bar */}
      <div className="flex items-center justify-between gap-2 py-1.5 border-y border-[#E2DDD1] dark:border-[#2C312E]">
        <span
          className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
            badge.unlocked
              ? 'border-[#A9CBB8] bg-[#E4EFE9] text-[#1E4D36] dark:bg-[#1E4D36]/35 dark:text-[#86EFAC]'
              : badge.revealed
                ? 'border-[#CFC9BC] bg-[#EDE9DF] text-[#57544D] dark:border-[#3A403C] dark:bg-[#222624] dark:text-[#D5D0C5]'
                : 'border-dashed border-[#9E998E] text-[#57544D] dark:text-[#A39E93]'
          }`}
        >
          {badge.unlocked
            ? badge.unlockedAtIso
              ? `Earned ${formatDateLabel(badge.unlockedAtIso)}`
              : 'Earned'
            : badge.revealed
              ? `${badge.progressPct}% · ${badge.progressLabel}`
              : 'Hidden until earned'}
        </span>
        {badge.revealed && (
          <span className="font-mono text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">
            {basisLabel}
          </span>
        )}
      </div>

      {!badge.unlocked && badge.revealed && (
        <div className="h-1.5 w-full bg-[#E2DDD1] dark:bg-[#2C312E] overflow-hidden rounded-full">
          <div
            className="h-full bg-[#B83A24] dark:bg-[#D8FF2A]"
            style={{ width: `${badge.progressPct}%` }}
          />
        </div>
      )}

      {/* 3. How You Earned It */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#121413] dark:text-[#F6F3EC]">
            {badge.unlocked ? 'How You Earned It' : 'How To Earn It'}
          </h3>
          {badge.dateSpanLabel && badge.revealed && (
            <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              {badge.dateSpanLabel}
            </span>
          )}
        </div>
        <p
          data-testid="badge-dossier-explanation"
          className="text-[13px] leading-snug text-[#2C2A26] dark:text-[#E5E0D6]"
        >
          {badge.evidenceExplanation}
        </p>
      </div>

      {/* 4. Unlocking Activity / Race Spotlight */}
      {badge.revealed && badge.unlockingActivity && (
        <div className="rounded-lg border border-[#1E4D36]/40 dark:border-[#86EFAC]/35 bg-[#E4EFE9]/55 dark:bg-[#1E4D36]/20 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#1E4D36] dark:text-[#86EFAC]">
              {badge.evidenceBasis === 'MULTI_ACTIVITY' ? 'Unlocking Session' : 'Earned During'}
            </span>
            <span className="font-mono text-[11px] text-[#57544D] dark:text-[#B9C5BC] tabular-nums">
              {formatDateLabel(badge.unlockingActivity.dateIso)}
              {badge.unlockingActivity.startTimeLabel ? ` · ${badge.unlockingActivity.startTimeLabel}` : ''}
            </span>
          </div>
          <div className="text-[13px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-snug">
            {badge.raceName || badge.unlockingActivity.name}
            {badge.officialPlaceFinish && (
              <span className="ml-2 font-mono text-[11px] font-bold text-[#B83A24] dark:text-[#D8FF2A]">
                {badge.officialPlaceFinish}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-[#3A3832] dark:text-[#D5D0C5] tabular-nums">
            {badge.unlockingActivity.distanceMeters > 0 && (
              <span>{formatDistance(badge.unlockingActivity.distanceMeters, distanceUnit)}</span>
            )}
            {badge.unlockingActivity.durationSecs > 0 && (
              <span>{formatDuration(badge.unlockingActivity.durationSecs)}</span>
            )}
            {badge.unlockingActivity.elevationGainMeters && badge.unlockingActivity.elevationGainMeters > 0 ? (
              <span>
                {distanceUnit === 'km'
                  ? `+${Math.round(badge.unlockingActivity.elevationGainMeters)} m`
                  : `+${Math.round(badge.unlockingActivity.elevationGainMeters * 3.28084).toLocaleString()} ft`}
              </span>
            ) : null}
            {badge.officialResultsUrl && (
              <a
                href={badge.officialResultsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[#1E4D36] dark:text-[#D8FF2A] underline underline-offset-2"
              >
                Official Results <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          {unlockingAct && (
            <button
              type="button"
              data-testid="badge-dossier-open-activity"
              onClick={() => openRef(badge.unlockingActivity!)}
              className="min-h-[36px] w-full px-3 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
            >
              <span>Open Activity</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 5. 5-Stage Haute Horlogerie Evolution Strip */}
      {badge.revealed && (
        <div
          data-testid="badge-evolution-strip"
          className="rounded-lg border border-[#E2DDD1] dark:border-[#2C312E] bg-[#F6F3EC] dark:bg-[#131614] p-2.5 space-y-1.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
              5-Stage Evolution
            </span>
            {badge.nextTierLabel && (
              <span className="font-mono text-[11px] text-[#B83A24] dark:text-[#D8FF2A] tabular-nums truncate">
                {badge.nextTierLabel}
              </span>
            )}
          </div>
          <div className="grid grid-cols-5 gap-1 text-center">
            {([1, 2, 3, 4, 5] as const).map((stage) => {
              const reached = badge.unlocked && curTier >= stage;
              const isCurrent = badge.unlocked && curTier === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  disabled={!reached || !onReplayCelebration}
                  onClick={() => reached && onReplayCelebration?.({ ...badge, tier: stage })}
                  title={reached ? `Preview Level ${stage} fireworks` : CRAFT_BADGE_TIER_LABELS[stage]}
                  className={`flex flex-col items-center gap-1 py-1 px-0.5 rounded-md border transition-colors ${
                    isCurrent
                      ? 'border-[#1E4D36] dark:border-[#D8FF2A] bg-[#E4EFE9]/70 dark:bg-[#1E4D36]/25'
                      : 'border-transparent hover:border-[#CFC9BC] dark:hover:border-[#3A403C]'
                  } ${reached && onReplayCelebration ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <CraftBadgeEmblem
                    kind={badge.def.emblemKind}
                    accentHex={badge.def.accentHex}
                    unlocked={reached}
                    tier={stage}
                    size={36}
                  />
                  <span
                    className={`font-mono text-[10.5px] leading-none font-bold truncate max-w-full ${
                      reached
                        ? 'text-[#121413] dark:text-[#F6F3EC]'
                        : 'text-[#78736A] dark:text-[#6E6A61]'
                    }`}
                  >
                    {CRAFT_BADGE_TIER_LABELS[stage]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. Primary Actions (100% above the fold on 1440×900!) */}
      {badge.revealed && (onToggleSignature || onToggleQuest || (badge.unlocked && onReplayCelebration)) && (
        <div className="flex flex-wrap gap-1.5">
          {badge.unlocked && onToggleSignature && (
            <button
              type="button"
              data-testid="badge-pin-signature-btn"
              aria-pressed={isSignaturePinned}
              onClick={() => onToggleSignature(badge.def.id)}
              className={`min-h-[36px] flex-1 px-2.5 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                isSignaturePinned
                  ? 'border-[#121413] bg-[#121413] text-[#D8FF2A] dark:border-[#D8FF2A] dark:bg-[#D8FF2A] dark:text-[#121413]'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#222624]'
              }`}
            >
              {isSignaturePinned ? 'In Trophy Case ★' : 'Pin to Trophy Case'}
            </button>
          )}
          {onToggleQuest && (
            <button
              type="button"
              data-testid="badge-pin-quest-btn"
              aria-pressed={isQuestPinned}
              onClick={() => onToggleQuest(badge.def.id)}
              className={`min-h-[36px] flex-1 px-2.5 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                isQuestPinned
                  ? 'border-[#1E4D36] bg-[#1E4D36] text-white'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#222624]'
              }`}
            >
              {isQuestPinned ? 'Chasing on Today ✓' : 'Chase on Today'}
            </button>
          )}
          {badge.unlocked && onReplayCelebration && (
            <button
              type="button"
              data-testid="badge-replay-fireworks-btn"
              onClick={() => onReplayCelebration(badge)}
              className="min-h-[36px] w-full px-3 rounded-lg bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
            >
              Replay Fireworks Celebration
            </button>
          )}
        </div>
      )}

      {/* Customizable 9:16 Share Card Studio */}
      {badge.unlocked && (
        <div className="space-y-2.5">
          {onCelebrateInPod && (
            <button
              type="button"
              data-testid="badge-dossier-celebrate-pod-btn"
              onClick={() => onCelebrateInPod(badge)}
              className="min-h-[36px] w-full px-3 rounded-lg bg-[#1E4D36] hover:bg-[#163B29] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Celebrate in Pod</span>
            </button>
          )}
          {!showShareCard ? (
            <button
              type="button"
              data-testid={`badge-share-btn-${badge.def.id}`}
              onClick={() => {
                setShareNote(null);
                setShowShareCard(true);
              }}
              className="min-h-[36px] w-full px-3 rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold text-[#121413] dark:text-[#F6F3EC] inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#222624] transition-colors"
            >
              <ShareNetwork className="w-3.5 h-3.5" />
              <span>Export 9:16 Card</span>
            </button>
          ) : (
            <div data-testid="badge-share-preview" className="space-y-2.5 pt-2 border-t border-[#E2DDD1] dark:border-[#2C312E]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                  Share Card (1080×1920)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowShareCard(false);
                    setShareNote(null);
                  }}
                  className="text-xs font-semibold text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer"
                >
                  Hide
                </button>
              </div>
              <div className="flex items-start gap-3">
                <canvas
                  ref={canvasRef}
                  className="w-[144px] aspect-[9/16] rounded-lg shadow-md border border-black/15 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#121413] dark:text-[#F6F3EC]">
                      Caption
                    </span>
                    <input
                      type="text"
                      data-testid="badge-share-caption-input"
                      maxLength={90}
                      value={customCaption}
                      onChange={(e) => setCustomCaption(e.target.value)}
                      placeholder="Add a note..."
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#121413] dark:text-[#F6F3EC]">
                      Results URL (QR)
                    </span>
                    <input
                      type="url"
                      data-testid="badge-share-results-url-input"
                      value={resultsUrlInput}
                      onChange={(e) => setResultsUrlInput(e.target.value)}
                      placeholder="https://athletic.net/..."
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#121413] dark:text-[#F6F3EC]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    className="min-h-[36px] w-full px-3 rounded-lg bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareIg()}
                    className="min-h-[36px] w-full px-3 rounded-lg bg-[#B83A24] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShareNetwork className="w-3.5 h-3.5" />
                    <span>Copy &amp; Share</span>
                  </button>
                  {shareNote && (
                    <p className="font-mono text-xs text-[#1E4D36] dark:text-[#D8FF2A]">
                      {shareNote}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. Qualifying Sessions (multi-activity history — tucked cleanly beneath primary actions) */}
      {badge.revealed && secondaryRefs.length > 0 && (
        <div className="space-y-1.5 pt-2.5 border-t border-[#E2DDD1] dark:border-[#2C312E]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
              {badge.unlocked
                ? `Qualifying Sessions (${badge.qualifyingActivityCount})`
                : `Logged So Far (${badge.qualifyingActivityCount})`}
            </h3>
            {badge.qualifyingActivityCount > badge.qualifyingActivities.length && (
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                Top {badge.qualifyingActivities.length}
              </span>
            )}
          </div>
          <div className="divide-y divide-[#E2DDD1] dark:divide-[#2C312E] border-y border-[#E2DDD1] dark:border-[#2C312E] max-h-[200px] overflow-y-auto">
            {secondaryRefs.map((ref) => {
              const clickable = activityById.has(ref.activityId);
              return (
                <button
                  key={ref.activityId}
                  type="button"
                  disabled={!clickable}
                  onClick={() => openRef(ref)}
                  className="w-full py-1.5 px-1 text-left flex items-center justify-between gap-2 hover:bg-[#EDE9DF] dark:hover:bg-[#222624] transition-colors cursor-pointer disabled:cursor-default"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
                      {ref.name}
                    </div>
                    <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums truncate">
                      {formatDateLabel(ref.dateIso)}
                      {ref.startTimeLabel ? ` · ${ref.startTimeLabel}` : ''}
                      {ref.metricDetail ? ` · ${ref.metricDetail}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                    {ref.distanceMeters > 0 && (
                      <span>{formatDistance(ref.distanceMeters, distanceUnit)}</span>
                    )}
                    {clickable && <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
