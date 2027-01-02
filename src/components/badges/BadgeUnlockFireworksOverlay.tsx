import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Download, X } from '../icons/PhosphorIcons';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import type { BadgeUnlockCelebrationItem } from '../../utils/badgeShowcaseStorage';
import { CRAFT_BADGE_CATEGORY_LABELS, CRAFT_BADGE_TIER_LABELS } from '../../physiology/craftBadgesEngine';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';
import {
  buildCuratedShareSummary,
  downloadBlob,
  exportCanvasAsPngBlob,
} from '../../utils/shareStudioCurator';
import {
  ensureShareStudioFontsReady,
  renderBadgeUnlockedCard,
} from '../../utils/shareStudioCanvasEngine';

export interface BadgeUnlockFireworksOverlayProps {
  items: BadgeUnlockCelebrationItem[];
  activities: UnifiedActivity[];
  athleteName: string;
  distanceUnit: DistanceUnit;
  onViewBadges?: () => void;
  onClose: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const FIREWORK_PALETTE = ['#D8FF2A', '#B83A24', '#F5C542', '#34D399', '#F6F3EC', '#F7E7B4'];

export const BadgeUnlockFireworksOverlay: React.FC<BadgeUnlockFireworksOverlayProps> = ({
  items,
  activities,
  athleteName,
  distanceUnit,
  onViewBadges,
  onClose,
}) => {
  const [idx, setIdx] = useState(0);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const current = items[Math.min(idx, Math.max(0, items.length - 1))] || null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 60fps Atelier Canvas Fireworks (respects prefers-reduced-motion)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let particles: Particle[] = [];
    let frame = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const launchBurst = (cx: number, cy: number, count: number) => {
      const baseColor = FIREWORK_PALETTE[Math.floor(Math.random() * FIREWORK_PALETTE.length)];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = 1.6 + Math.random() * 5.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.8,
          life: 0,
          maxLife: 48 + Math.random() * 38,
          color: i % 3 === 0 ? '#F6F3EC' : i % 2 === 0 ? '#D8FF2A' : baseColor,
          size: 1.8 + Math.random() * 2.4,
        });
      }
    };

    // Immediate opening salvo across the top & sides
    launchBurst(canvas.width * 0.22, canvas.height * 0.28, 42);
    launchBurst(canvas.width * 0.78, canvas.height * 0.26, 42);
    launchBurst(canvas.width * 0.5, canvas.height * 0.18, 48);

    const tick = () => {
      frame += 1;
      ctx.fillStyle = 'rgba(18, 20, 19, 0.20)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (frame % 38 === 0 && frame < 360) {
        launchBurst(
          canvas.width * (0.14 + Math.random() * 0.72),
          canvas.height * (0.14 + Math.random() * 0.42),
          34 + Math.floor(Math.random() * 18)
        );
      }

      const next: Particle[] = [];
      for (const p of particles) {
        p.life += 1;
        if (p.life >= p.maxLife) continue;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.065; // gentle gravity
        p.vx *= 0.985;
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
        next.push(p);
      }
      ctx.globalAlpha = 1;
      particles = next;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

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

  const handleDownloadStory = async () => {
    if (!current || !exportCanvasRef.current) return;
    await ensureShareStudioFontsReady();
    renderBadgeUnlockedCard(exportCanvasRef.current, current.badge, shareSummary, {
      includeIgTag: true,
    });
    const blob = await exportCanvasAsPngBlob(exportCanvasRef.current);
    downloadBlob(blob, `meetready-badge-${current.badge.def.id}-tier${current.newTier}.png`);
    setShareNote('9:16 story card downloaded.');
  };

  if (!current) return null;
  const { badge, kind, previousTier, newTier } = current;
  const tierName = CRAFT_BADGE_TIER_LABELS[newTier] || 'Mark';

  return (
    <div
      data-testid="badge-fireworks-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Badge unlocked celebration"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#121413]/88"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full"
      />
      <canvas ref={exportCanvasRef} className="hidden" aria-hidden="true" />

      <div className="relative z-10 w-full max-w-[440px] rounded-2xl border border-[#D8FF2A]/45 bg-[#171A18] text-[#F6F3EC] p-6 shadow-2xl space-y-5 text-center">
        <button
          type="button"
          aria-label="Dismiss celebration"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 min-h-[36px] min-w-[36px] rounded-full border border-white/15 inline-flex items-center justify-center text-[#A39E93] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D8FF2A] text-[#121413] font-mono text-[10.5px] font-extrabold uppercase tracking-[0.08em]">
            <span>{kind === 'TIER_UP' ? 'Tier Evolution' : 'Badge Unlocked'}</span>
            {items.length > 1 && <span>· {idx + 1}/{items.length}</span>}
          </div>
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#A39E93]">
            {CRAFT_BADGE_CATEGORY_LABELS[badge.def.category]}
          </div>
        </div>

        {/* Visual Emblem Showcase (Side-by-Side Evolution on Tier Up) */}
        <div className="flex items-center justify-center gap-4 py-2">
          {kind === 'TIER_UP' && previousTier >= 1 ? (
            <>
              <div className="flex flex-col items-center gap-1 opacity-75">
                <CraftBadgeEmblem
                  kind={badge.def.emblemKind}
                  accentHex={badge.def.accentHex}
                  unlocked
                  tier={previousTier}
                  size={68}
                />
                <span className="font-mono text-[10px] text-[#A39E93]">
                  Tier {previousTier}
                </span>
              </div>
              <ArrowRight className="w-6 h-6 text-[#D8FF2A]" />
              <div className="flex flex-col items-center gap-1">
                <CraftBadgeEmblem
                  kind={badge.def.emblemKind}
                  accentHex={badge.def.accentHex}
                  unlocked
                  tier={newTier}
                  earnedCurrentYear
                  showTierPip
                  size={104}
                />
                <span className="font-mono text-[11px] font-bold text-[#D8FF2A]">
                  Tier {newTier} · {tierName}
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <CraftBadgeEmblem
                kind={badge.def.emblemKind}
                accentHex={badge.def.accentHex}
                unlocked
                tier={newTier}
                earnedCurrentYear
                showTierPip
                size={112}
              />
              <span className="font-mono text-[11px] font-bold text-[#D8FF2A]">
                Tier {newTier} · {tierName}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <h2 className="font-sans text-2xl font-extrabold tracking-tight text-[#F6F3EC]">
            {badge.def.name}
          </h2>
          <p className="text-xs font-mono text-[#D8FF2A] tabular-nums">
            {badge.metricHighlight || badge.evidenceSummary}
          </p>
          <p className="text-xs text-[#CFC9BC] leading-relaxed max-w-[340px] mx-auto">
            {badge.evidenceExplanation}
          </p>
        </div>

        {items.length > 1 && (
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIdx((v) => (v - 1 + items.length) % items.length)}
              className="min-h-[36px] min-w-[36px] rounded-full border border-white/20 inline-flex items-center justify-center cursor-pointer hover:bg-white/10"
              aria-label="Previous unlocked badge"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-[11px] text-[#A39E93] tabular-nums">
              {idx + 1} of {items.length}
            </span>
            <button
              type="button"
              onClick={() => setIdx((v) => (v + 1) % items.length)}
              className="min-h-[36px] min-w-[36px] rounded-full border border-white/20 inline-flex items-center justify-center cursor-pointer hover:bg-white/10"
              aria-label="Next unlocked badge"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleDownloadStory()}
            className="min-h-[44px] px-4 rounded-full border border-white/25 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Share Card</span>
          </button>
          {onViewBadges && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewBadges();
              }}
              className="min-h-[44px] px-4 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold cursor-pointer"
            >
              View Badges
            </button>
          )}
          <button
            type="button"
            data-testid="badge-fireworks-continue-btn"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-full bg-[#D8FF2A] text-[#121413] text-xs font-extrabold cursor-pointer"
          >
            Continue
          </button>
        </div>

        {shareNote && (
          <p className="font-mono text-[11px] text-[#86EFAC]">{shareNote}</p>
        )}
      </div>
    </div>
  );
};
