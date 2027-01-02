import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Download, ExternalLink, X } from '../icons/PhosphorIcons';
import type { CraftBadgeTier, DistanceUnit, UnifiedActivity } from '../../types';
import type { BadgeUnlockCelebrationItem } from '../../utils/badgeShowcaseStorage';
import { CRAFT_BADGE_CATEGORY_LABELS, CRAFT_BADGE_TIER_LABELS } from '../../physiology/craftBadgesEngine';
import { isValidExternalHttpsUrl } from '../../physiology/racePackEngine';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';
import {
  buildCuratedShareSummary,
  downloadBlob,
  exportCanvasAsPngBlob,
  MEETREADY_INSTAGRAM_HANDLE,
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

type ShellKind = 'CHRYSANTHEMUM' | 'WILLOW' | 'RING' | 'BROCADE_CRACKLE';

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  shell: ShellKind;
  color: string;
  secondaryColor: string;
  scale: number;
  trail: Array<{ x: number; y: number }>;
}

interface Spark {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  alpha: number;
  decay: number;
  color: string;
  width: number;
  strobe: boolean;
  crackle: boolean;
  crackleAge: number;
}

interface SkyFlash {
  x: number;
  y: number;
  r: number;
  color: string;
  alpha: number;
}

interface TierPyroProfile {
  rocketCount: number;
  cadenceFrames: number;
  shells: ShellKind[];
  palette: string[];
  sparksPerShell: number;
  hasFlashes: boolean;
  hasEmberRain: boolean;
  finaleVolley: number;
}

const TIER_PYRO_PROFILES: Record<Exclude<CraftBadgeTier, 0>, TierPyroProfile> = {
  1: {
    rocketCount: 2,
    cadenceFrames: 38,
    shells: ['CHRYSANTHEMUM'],
    palette: ['#F6F3EC', '#B83A24', '#E5C675'],
    sparksPerShell: 58,
    hasFlashes: false,
    hasEmberRain: false,
    finaleVolley: 0,
  },
  2: {
    rocketCount: 4,
    cadenceFrames: 30,
    shells: ['CHRYSANTHEMUM', 'RING'],
    palette: ['#F4F6F8', '#C8CFD6', '#B83A24', '#34D399'],
    sparksPerShell: 72,
    hasFlashes: true,
    hasEmberRain: false,
    finaleVolley: 0,
  },
  3: {
    rocketCount: 6,
    cadenceFrames: 24,
    shells: ['WILLOW', 'CHRYSANTHEMUM', 'RING'],
    palette: ['#F8EBC2', '#D7B15D', '#F5C542', '#B83A24', '#F6F3EC'],
    sparksPerShell: 92,
    hasFlashes: true,
    hasEmberRain: true,
    finaleVolley: 2,
  },
  4: {
    rocketCount: 9,
    cadenceFrames: 18,
    shells: ['WILLOW', 'BROCADE_CRACKLE', 'RING', 'CHRYSANTHEMUM'],
    palette: ['#FAFBFD', '#D7B15D', '#D8FF2A', '#34D399', '#F8EBC2'],
    sparksPerShell: 112,
    hasFlashes: true,
    hasEmberRain: true,
    finaleVolley: 3,
  },
  5: {
    rocketCount: 14,
    cadenceFrames: 13,
    shells: ['BROCADE_CRACKLE', 'WILLOW', 'RING', 'CHRYSANTHEMUM', 'BROCADE_CRACKLE'],
    palette: ['#D8FF2A', '#F8EBC2', '#D7B15D', '#B83A24', '#FFFFFF', '#34D399'],
    sparksPerShell: 132,
    hasFlashes: true,
    hasEmberRain: true,
    finaleVolley: 5,
  },
};

export const BadgeUnlockFireworksOverlay: React.FC<BadgeUnlockFireworksOverlayProps> = ({
  items,
  activities,
  athleteName,
  distanceUnit,
  onViewBadges,
  onClose,
}) => {
  const [idx, setIdx] = useState(0);
  const [showShareDrawer, setShowShareDrawer] = useState(false);
  const [customCaption, setCustomCaption] = useState('');
  const [resultsUrlInput, setResultsUrlInput] = useState('');
  const [shareNote, setShareNote] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const current = items[Math.min(idx, Math.max(0, items.length - 1))] || null;
  const activeTier: Exclude<CraftBadgeTier, 0> =
    current && current.newTier >= 1 && current.newTier <= 5
      ? (current.newTier as Exclude<CraftBadgeTier, 0>)
      : 1;

  useEffect(() => {
    setShowShareDrawer(false);
    setShareNote(null);
    setCustomCaption('');
    setResultsUrlInput(current?.badge.officialResultsUrl || '');
  }, [current?.badge.def.id, current?.badge.officialResultsUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 5-Tier Choreographed HTML5 Canvas Pyrotechnics Engine (DPR-scaled, additive glow, rockets + willows + brocade crackle)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const profile = TIER_PYRO_PROFILES[activeTier];
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let frame = 0;
    let rocketsLaunched = 0;
    let finaleDone = false;
    let rockets: Rocket[] = [];
    let sparks: Spark[] = [];
    let flashes: SkyFlash[] = [];

    const pickColor = () => profile.palette[Math.floor(Math.random() * profile.palette.length)];

    const spawnRocket = (xFrac?: number, targetYFrac?: number, forcedShell?: ShellKind) => {
      const startX = width * (xFrac ?? 0.14 + Math.random() * 0.72);
      const targetY = height * (targetYFrac ?? 0.14 + Math.random() * 0.3);
      const flightFrames = 34 + Math.random() * 14;
      const g = 0.085;
      const vy = (targetY - (height + 10) - 0.5 * g * flightFrames * flightFrames) / flightFrames;
      const vx = (Math.random() - 0.5) * 2.2;
      const shell = forcedShell || profile.shells[Math.floor(Math.random() * profile.shells.length)];
      rockets.push({
        x: startX,
        y: height + 10,
        vx,
        vy,
        targetY,
        shell,
        color: pickColor(),
        secondaryColor: pickColor(),
        scale: 0.92 + activeTier * 0.09 + Math.random() * 0.2,
        trail: [],
      });
    };

    const detonate = (r: Rocket) => {
      const count = Math.round(profile.sparksPerShell * (0.9 + Math.random() * 0.25));
      if (profile.hasFlashes) {
        flashes.push({
          x: r.x,
          y: r.y,
          r: (95 + activeTier * 22) * r.scale,
          color: r.color,
          alpha: 0.24 + activeTier * 0.03,
        });
      }

      if (r.shell === 'RING') {
        const ringSpeed = (4.6 + activeTier * 0.45) * r.scale;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count;
          sparks.push({
            x: r.x,
            y: r.y,
            prevX: r.x,
            prevY: r.y,
            vx: Math.cos(ang) * ringSpeed,
            vy: Math.sin(ang) * ringSpeed,
            drag: 0.968,
            gravity: 0.045,
            alpha: 1,
            decay: 0.011 + Math.random() * 0.005,
            color: i % 2 === 0 ? r.color : r.secondaryColor,
            width: 2.6,
            strobe: i % 4 === 0,
            crackle: false,
            crackleAge: 0,
          });
        }
        // Bright inner pistil core
        for (let i = 0; i < Math.round(count * 0.35); i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = 1.1 + Math.random() * 2.1;
          sparks.push({
            x: r.x,
            y: r.y,
            prevX: r.x,
            prevY: r.y,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp,
            drag: 0.96,
            gravity: 0.05,
            alpha: 1,
            decay: 0.016 + Math.random() * 0.008,
            color: '#FFFFFF',
            width: 1.9,
            strobe: true,
            crackle: false,
            crackleAge: 0,
          });
        }
      } else if (r.shell === 'WILLOW') {
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = (1.8 + Math.random() * 4.8) * r.scale;
          sparks.push({
            x: r.x,
            y: r.y,
            prevX: r.x,
            prevY: r.y,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp - 0.5,
            drag: 0.955,
            gravity: 0.095,
            alpha: 1,
            decay: 0.0072 + Math.random() * 0.004,
            color: i % 4 === 0 ? '#FFFFFF' : i % 2 === 0 ? '#F8EBC2' : '#D7B15D',
            width: 2.2,
            strobe: false,
            crackle: activeTier >= 4 && i % 9 === 0,
            crackleAge: 34 + Math.random() * 14,
          });
        }
      } else if (r.shell === 'BROCADE_CRACKLE') {
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
          const sp = (2.2 + Math.random() * 5.8) * r.scale;
          const outer = i % 2 === 0;
          sparks.push({
            x: r.x,
            y: r.y,
            prevX: r.x,
            prevY: r.y,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp,
            drag: 0.96,
            gravity: outer ? 0.068 : 0.055,
            alpha: 1,
            decay: outer ? 0.0085 + Math.random() * 0.004 : 0.012 + Math.random() * 0.006,
            color: outer ? r.color : r.secondaryColor,
            width: outer ? 2.5 : 1.9,
            strobe: outer,
            crackle: outer && i % 5 === 0,
            crackleAge: 28 + Math.random() * 16,
          });
        }
      } else {
        // CHRYSANTHEMUM (dual-layer spherical burst)
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
          const layer = i % 3 === 0 ? 0.58 : 1;
          const sp = (2.4 + Math.random() * 4.4) * layer * r.scale;
          sparks.push({
            x: r.x,
            y: r.y,
            prevX: r.x,
            prevY: r.y,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp,
            drag: 0.966,
            gravity: 0.052,
            alpha: 1,
            decay: 0.01 + Math.random() * 0.006,
            color: layer < 1 ? '#FFFFFF' : i % 2 === 0 ? r.color : r.secondaryColor,
            width: layer < 1 ? 1.8 : 2.4,
            strobe: activeTier >= 3 && i % 7 === 0,
            crackle: false,
            crackleAge: 0,
          });
        }
      }
    };

    // Instant opening aerial blooms so screenshots & first frame immediately shimmer
    detonate({
      x: width * 0.24,
      y: height * 0.26,
      vx: 0,
      vy: 0,
      targetY: height * 0.26,
      shell: activeTier >= 3 ? 'WILLOW' : 'CHRYSANTHEMUM',
      color: profile.palette[0],
      secondaryColor: profile.palette[1] || '#FFFFFF',
      scale: 0.95 + activeTier * 0.09,
      trail: [],
    });
    detonate({
      x: width * 0.76,
      y: height * 0.24,
      vx: 0,
      vy: 0,
      targetY: height * 0.24,
      shell: activeTier >= 4 ? 'BROCADE_CRACKLE' : activeTier >= 2 ? 'RING' : 'CHRYSANTHEMUM',
      color: profile.palette[2] || profile.palette[0],
      secondaryColor: '#FFFFFF',
      scale: 0.95 + activeTier * 0.09,
      trail: [],
    });
    if (activeTier >= 4) {
      detonate({
        x: width * 0.5,
        y: height * 0.16,
        vx: 0,
        vy: 0,
        targetY: height * 0.16,
        shell: 'RING',
        color: '#D8FF2A',
        secondaryColor: '#F8EBC2',
        scale: 1.15,
        trail: [],
      });
    }

    const tick = () => {
      frame += 1;

      // Rich night-sky persistence trail
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = activeTier >= 4 ? 'rgba(11, 13, 12, 0.18)' : 'rgba(13, 15, 14, 0.21)';
      ctx.fillRect(0, 0, width, height);

      // Schedule staggered rockets
      if (rocketsLaunched < profile.rocketCount && frame % profile.cadenceFrames === 0) {
        spawnRocket();
        rocketsLaunched += 1;
      }

      // Grand Finale fan volley for Tier 3..5
      if (
        !finaleDone &&
        profile.finaleVolley > 0 &&
        rocketsLaunched >= profile.rocketCount &&
        frame > profile.rocketCount * profile.cadenceFrames + 18
      ) {
        finaleDone = true;
        for (let i = 0; i < profile.finaleVolley; i++) {
          const frac = profile.finaleVolley === 1 ? 0.5 : 0.12 + (i / (profile.finaleVolley - 1)) * 0.76;
          spawnRocket(frac, 0.14 + (i % 2) * 0.1, i % 2 === 0 ? 'BROCADE_CRACKLE' : 'WILLOW');
        }
      }

      // Ambient sky flashes (radial illumination behind clouds/smoke)
      ctx.globalCompositeOperation = 'lighter';
      const nextFlashes: SkyFlash[] = [];
      for (const fl of flashes) {
        const g = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fl.r);
        g.addColorStop(0, `${fl.color}${Math.round(fl.alpha * 255).toString(16).padStart(2, '0')}`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
        ctx.fill();
        fl.alpha *= 0.88;
        if (fl.alpha > 0.015) nextFlashes.push(fl);
      }
      flashes = nextFlashes;

      // Update & draw rising rockets
      const nextRockets: Rocket[] = [];
      for (const r of rockets) {
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 9) r.trail.shift();
        r.vy += 0.085;
        r.x += r.vx;
        r.y += r.vy;

        if (r.trail.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(r.trail[0].x, r.trail[0].y);
          for (let i = 1; i < r.trail.length; i++) ctx.lineTo(r.trail[i].x, r.trail[i].y);
          ctx.strokeStyle = 'rgba(248, 235, 194, 0.65)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (r.vy >= -0.6 || r.y <= r.targetY) {
          detonate(r);
        } else {
          nextRockets.push(r);
        }
      }
      rockets = nextRockets;

      // Subtle drifting gold/Volt ember rain for Tier 3..5
      if (profile.hasEmberRain && frame < 420 && frame % (activeTier === 5 ? 3 : 7) === 0) {
        sparks.push({
          x: Math.random() * width,
          y: -4,
          prevX: 0,
          prevY: -6,
          vx: (Math.random() - 0.5) * 0.6,
          vy: 1.1 + Math.random() * 1.1,
          drag: 0.999,
          gravity: 0.008,
          alpha: 0.55,
          decay: 0.004,
          color: activeTier === 5 && Math.random() < 0.35 ? '#D8FF2A' : '#F5D88B',
          width: 1.6,
          strobe: true,
          crackle: false,
          crackleAge: 0,
        });
      }

      // Update & draw glowing curved motion-streak sparks
      const nextSparks: Spark[] = [];
      for (const s of sparks) {
        s.prevX = s.x;
        s.prevY = s.y;
        s.vx *= s.drag;
        s.vy *= s.drag;
        s.vy += s.gravity;
        s.x += s.vx;
        s.y += s.vy;
        s.alpha -= s.decay;

        // Secondary crackle sub-bursts (Brocade & Willow tips)
        if (s.crackle) {
          s.crackleAge -= 1;
          if (s.crackleAge <= 0) {
            s.crackle = false;
            for (let k = 0; k < 6; k++) {
              const a = (Math.PI * 2 * k) / 6 + Math.random() * 0.4;
              const v = 0.8 + Math.random() * 1.5;
              nextSparks.push({
                x: s.x,
                y: s.y,
                prevX: s.x,
                prevY: s.y,
                vx: Math.cos(a) * v,
                vy: Math.sin(a) * v,
                drag: 0.93,
                gravity: 0.04,
                alpha: 0.95,
                decay: 0.032 + Math.random() * 0.015,
                color: Math.random() < 0.5 ? '#FFFFFF' : '#D8FF2A',
                width: 1.6,
                strobe: true,
                crackle: false,
                crackleAge: 0,
              });
            }
          }
        }

        if (s.alpha <= 0.02) continue;

        const flicker = s.strobe && Math.random() < 0.25 ? 0.35 : 1;
        ctx.globalAlpha = Math.min(1, s.alpha * flicker);

        // Outer colored glow streak
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width * 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.prevX || s.x, s.prevY || s.y);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        // White-hot incandescent inner core
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(0.8, s.width * 0.65);
        ctx.beginPath();
        ctx.moveTo(s.prevX || s.x, s.prevY || s.y);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        nextSparks.push(s);
      }
      ctx.globalAlpha = 1;
      sparks = nextSparks;

      // Gentle looping ambient salutes for Tier 5 if user lingers
      if (rocketsLaunched >= profile.rocketCount && finaleDone && sparks.length === 0 && frame < 720) {
        spawnRocket(undefined, undefined, activeTier >= 4 ? 'BROCADE_CRACKLE' : 'WILLOW');
      }

      if (frame < 900) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [activeTier, current?.badge.def.id]);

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

  const handleDownloadStory = async () => {
    if (!current || !exportCanvasRef.current) return;
    await ensureShareStudioFontsReady();
    renderBadgeUnlockedCard(exportCanvasRef.current, current.badge, shareSummary, {
      includeIgTag: true,
      customCaption: customCaption.trim() || undefined,
      officialResultsUrl: safeResultsUrl,
    });
    const blob = await exportCanvasAsPngBlob(exportCanvasRef.current);
    downloadBlob(blob, `meetready-badge-${current.badge.def.id}-l${current.newTier}.png`);
    setShareNote('9:16 story card downloaded.');
  };

  const handleCopyCaptionAndLink = () => {
    if (!current) return;
    const parts = [
      current.badge.raceName
        ? `${current.badge.def.name} at ${current.badge.raceName}`
        : `Unlocked "${current.badge.def.name}"`,
    ];
    if (current.badge.metricHighlight) parts.push(current.badge.metricHighlight);
    if (customCaption.trim()) parts.push(customCaption.trim());
    if (safeResultsUrl) parts.push(`Official results: ${safeResultsUrl}`);
    parts.push(MEETREADY_INSTAGRAM_HANDLE);
    try {
      void navigator.clipboard?.writeText(parts.join(' · '));
      setShareNote('Caption & link copied.');
    } catch {
      setShareNote('Ready to paste.');
    }
  };

  if (!current) return null;
  const { badge, kind, previousTier, newTier } = current;
  const tierName = CRAFT_BADGE_TIER_LABELS[newTier] || 'Base';
  const showLevelLabel = newTier >= 2;
  const modalBorderClass =
    newTier === 5
      ? 'border-[#D8FF2A]/70'
      : newTier === 4
        ? 'border-[#D0D7DF]/65'
        : newTier === 3
          ? 'border-[#D7B15D]/65'
          : 'border-white/25';

  return (
    <div
      data-testid="badge-fireworks-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Badge unlocked celebration"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#0B0D0C]/90 overflow-y-auto"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full"
      />
      <canvas ref={exportCanvasRef} className="hidden" aria-hidden="true" />

      <div
        className={`relative z-10 w-full max-w-[480px] rounded-2xl border ${modalBorderClass} bg-[#151816]/95 text-[#F6F3EC] p-6 sm:p-7 shadow-2xl space-y-5 text-center my-auto`}
      >
        <button
          type="button"
          aria-label="Dismiss celebration"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 min-h-[40px] min-w-[40px] rounded-full border border-white/15 inline-flex items-center justify-center text-[#CFC9BC] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full font-mono text-xs font-extrabold uppercase tracking-[0.08em] ${
              newTier === 5
                ? 'bg-[#D8FF2A] text-[#121413]'
                : newTier === 3
                  ? 'bg-[#D7B15D] text-[#121413]'
                  : newTier === 4
                    ? 'bg-[#E2E8F0] text-[#121413]'
                    : 'bg-[#F6F3EC] text-[#121413]'
            }`}
          >
            <span>
              {kind === 'TIER_UP' && newTier >= 2
                ? `Level ${newTier} · ${tierName}`
                : 'Badge Unlocked'}
            </span>
            {items.length > 1 && <span>· {idx + 1}/{items.length}</span>}
          </div>
          <div className="font-mono text-xs uppercase tracking-[0.06em] text-[#BDB7AA]">
            {CRAFT_BADGE_CATEGORY_LABELS[badge.def.category]}
          </div>
        </div>

        {/* Visual Emblem Showcase (Side-by-Side Evolution on Level Up) */}
        <div className="flex items-center justify-center gap-5 py-1">
          {kind === 'TIER_UP' && previousTier >= 1 ? (
            <>
              <div className="flex flex-col items-center gap-1.5 opacity-80">
                <CraftBadgeEmblem
                  kind={badge.def.emblemKind}
                  accentHex={badge.def.accentHex}
                  unlocked
                  tier={previousTier}
                  size={74}
                />
                <span className="font-mono text-xs text-[#BDB7AA]">
                  {previousTier === 1 ? 'Base' : `Level ${previousTier}`}
                </span>
              </div>
              <ArrowRight className="w-6 h-6 text-[#D8FF2A]" />
              <div className="flex flex-col items-center gap-1.5">
                <CraftBadgeEmblem
                  kind={badge.def.emblemKind}
                  accentHex={badge.def.accentHex}
                  unlocked
                  tier={newTier}
                  earnedCurrentYear
                  showTierPip={showLevelLabel}
                  size={122}
                />
                {showLevelLabel && (
                  <span className="font-mono text-xs font-bold text-[#D8FF2A]">
                    Level {newTier} · {tierName}
                  </span>
                )}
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
                showTierPip={showLevelLabel}
                size={128}
              />
              {showLevelLabel && (
                <span className="font-mono text-xs font-bold text-[#D8FF2A]">
                  Level {newTier} · {tierName}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h2 className="font-sans text-3xl font-extrabold tracking-tight text-[#F6F3EC]">
            {badge.def.name}
          </h2>
          <p className="text-base font-mono font-bold text-[#D8FF2A] tabular-nums">
            {badge.metricHighlight || badge.evidenceSummary}
          </p>
          {badge.raceName && (
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-bold text-[#F6F3EC]">
              <span>{badge.raceName}</span>
              {badge.officialPlaceFinish && (
                <span className="font-mono text-xs font-semibold text-[#D7B15D]">
                  · {badge.officialPlaceFinish}
                </span>
              )}
              {badge.officialResultsUrl && (
                <a
                  href={badge.officialResultsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-mono text-[#D8FF2A] underline underline-offset-2"
                >
                  Results <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
          <p className="text-sm text-[#D8D3C8] leading-relaxed max-w-[380px] mx-auto">
            {badge.evidenceExplanation}
          </p>
        </div>

        {items.length > 1 && (
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIdx((v) => (v - 1 + items.length) % items.length)}
              className="min-h-[40px] min-w-[40px] rounded-full border border-white/20 inline-flex items-center justify-center cursor-pointer hover:bg-white/10"
              aria-label="Previous unlocked badge"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs text-[#BDB7AA] tabular-nums">
              {idx + 1} of {items.length}
            </span>
            <button
              type="button"
              onClick={() => setIdx((v) => (v + 1) % items.length)}
              className="min-h-[40px] min-w-[40px] rounded-full border border-white/20 inline-flex items-center justify-center cursor-pointer hover:bg-white/10"
              aria-label="Next unlocked badge"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Inline Customize Share Card Drawer */}
        {showShareDrawer && (
          <div className="rounded-xl border border-white/15 bg-[#1E2220] p-4 text-left space-y-3">
            <div className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-[#D8FF2A]">
              Customize 9:16 Share Card
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#D8D3C8]">Caption (optional)</span>
              <input
                type="text"
                maxLength={90}
                value={customCaption}
                onChange={(e) => setCustomCaption(e.target.value)}
                placeholder="Negative split off a tough training block"
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#121413] border border-white/20 text-sm text-[#F6F3EC] placeholder:text-[#78736A]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#D8D3C8]">Official results link (adds QR code)</span>
              <input
                type="url"
                value={resultsUrlInput}
                onChange={(e) => setResultsUrlInput(e.target.value)}
                placeholder="https://www.athletic.net/..."
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#121413] border border-white/20 text-sm text-[#F6F3EC] placeholder:text-[#78736A]"
              />
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleDownloadStory()}
                className="flex-1 min-h-[44px] px-4 rounded-full bg-[#D8FF2A] text-[#121413] text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Save 9:16 PNG</span>
              </button>
              <button
                type="button"
                onClick={handleCopyCaptionAndLink}
                className="min-h-[44px] px-4 rounded-full border border-white/25 text-sm font-bold text-[#F6F3EC] cursor-pointer hover:bg-white/10"
              >
                Copy Caption
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setShowShareDrawer((v) => !v)}
            className="min-h-[44px] px-4 rounded-full border border-white/25 text-sm font-bold inline-flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{showShareDrawer ? 'Hide Share Options' : 'Share Card'}</span>
          </button>
          {onViewBadges && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewBadges();
              }}
              className="min-h-[44px] px-4 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-sm font-bold cursor-pointer"
            >
              View Badges
            </button>
          )}
          <button
            type="button"
            data-testid="badge-fireworks-continue-btn"
            onClick={onClose}
            className="min-h-[44px] px-6 rounded-full bg-[#D8FF2A] text-[#121413] text-sm font-extrabold cursor-pointer"
          >
            Continue
          </button>
        </div>

        {shareNote && (
          <p className="font-mono text-xs text-[#86EFAC]">{shareNote}</p>
        )}
      </div>
    </div>
  );
};
