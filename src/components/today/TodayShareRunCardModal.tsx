import React, { useEffect, useRef, useState } from 'react';
import { Download, ShareNetwork, X } from '../icons/PhosphorIcons';
import { exportOrShareNativeFile, isNativeCapacitorApp } from '../../utils/nativeMobileBridge';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import { formatDistance, formatDuration, formatPace } from '../../utils/formatters';

interface TodayShareRunCardModalProps {
  activity: UnifiedActivity;
  distanceUnit: DistanceUnit;
  rpe?: number;
  onClose: () => void;
}

export const TodayShareRunCardModal: React.FC<TodayShareRunCardModalProps> = ({
  activity,
  distanceUnit,
  rpe,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [aspect, setAspect] = useState<'SQUARE' | 'STORY'>('SQUARE');
  const [themeVariant, setThemeVariant] = useState<'CLAY' | 'ASPHALT'>('ASPHALT');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 1080;
    const h = aspect === 'STORY' ? 1920 : 1080;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isClay = themeVariant === 'CLAY';
    ctx.fillStyle = isClay ? '#B83A24' : '#121413';
    ctx.fillRect(0, 0, w, h);

    // Subtle concentric track oval accent lines
    ctx.strokeStyle = isClay ? 'rgba(246, 243, 236, 0.14)' : 'rgba(216, 255, 42, 0.08)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const pad = 48 + i * 24;
      ctx.beginPath();
      ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 140);
      ctx.stroke();
    }

    // Header brand lockup
    ctx.fillStyle = '#F6F3EC';
    ctx.font = '800 38px Archivo, system-ui, sans-serif';
    ctx.fillText('MeetReady', 88, 128);
    ctx.fillStyle = '#D8FF2A';
    ctx.fillRect(88, 144, 68, 6);

    // Date & Sport
    ctx.fillStyle = isClay ? 'rgba(246, 243, 236, 0.85)' : '#A39E93';
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText(
      `${(activity.startDateLocal || '').slice(0, 10)} · ${activity.sportCategory.toUpperCase()}`,
      88,
      210
    );

    // Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 62px Archivo, system-ui, sans-serif';
    const title = (activity.name || 'Workout').slice(0, 28);
    ctx.fillText(title, 88, 292);

    // Route silhouette if GPS lat/lngs exist
    const pts = activity.routeLatLngs;
    const routeBoxTop = 340;
    const routeBoxH = aspect === 'STORY' ? 760 : 340;
    if (Array.isArray(pts) && pts.length >= 4) {
      let minLat = Infinity,
        maxLat = -Infinity,
        minLng = Infinity,
        maxLng = -Infinity;
      for (const [lat, lng] of pts) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
      }
      const latSpan = Math.max(0.0005, maxLat - minLat);
      const lngSpan = Math.max(0.0005, maxLng - minLng);
      const boxW = w - 176;
      const scale = Math.min(boxW / lngSpan, routeBoxH / latSpan) * 0.85;
      const offsetX = 88 + (boxW - lngSpan * scale) / 2;
      const offsetY = routeBoxTop + (routeBoxH - latSpan * scale) / 2;

      ctx.strokeStyle = '#D8FF2A';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([lat, lng], idx) => {
        const x = offsetX + (lng - minLng) * scale;
        const y = offsetY + (maxLat - lat) * scale;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Core Stats Grid
    const statsTop = aspect === 'STORY' ? 1240 : 730;
    const distStr = formatDistance(activity.distanceMeters || 0, distanceUnit, 2);
    const timeStr = formatDuration(activity.movingTimeSecs || 0);
    const paceStr =
      activity.sportCategory === 'Running' && activity.avgPaceSecsPerKm
        ? formatPace(activity.avgPaceSecsPerKm, distanceUnit)
        : activity.avgPower
          ? `${Math.round(activity.avgPower)} W`
          : `${Math.round(activity.trainingLoad || 0)} TSS`;

    const cols = [
      { label: 'DISTANCE', val: distStr },
      { label: 'TIME', val: timeStr },
      { label: activity.sportCategory === 'Running' ? 'AVG PACE' : 'OUTPUT', val: paceStr },
    ];
    cols.forEach((c, idx) => {
      const x = 88 + idx * 310;
      ctx.fillStyle = isClay ? 'rgba(246, 243, 236, 0.78)' : '#A39E93';
      ctx.font = '700 24px "JetBrains Mono", monospace';
      ctx.fillText(c.label, x, statsTop);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 54px "JetBrains Mono", monospace';
      ctx.fillText(c.val, x, statsTop + 64);
    });

    // PR & RPE pills at bottom
    const prCount = (activity.segmentEfforts || []).filter((s) => s.prRank === 1).length;
    const footerY = h - 104;
    if (prCount > 0 || (rpe && rpe > 0)) {
      ctx.fillStyle = '#D8FF2A';
      const badgeText = [
        prCount > 0 ? `${prCount} SEGMENT PR${prCount > 1 ? 'S' : ''}` : null,
        rpe ? `RPE ${rpe}/10` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      ctx.beginPath();
      ctx.roundRect(88, footerY - 46, Math.min(620, badgeText.length * 22 + 48), 58, 12);
      ctx.fill();
      ctx.fillStyle = '#121413';
      ctx.font = '800 26px "JetBrains Mono", monospace';
      ctx.fillText(badgeText, 112, footerY - 8);
    }

    ctx.fillStyle = isClay ? 'rgba(246, 243, 236, 0.85)' : '#A39E93';
    ctx.font = '600 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('meetready.app', w - 88, footerY - 8);
    ctx.textAlign = 'left';
  }, [activity, distanceUnit, aspect, themeVariant, rpe]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const filename = `meetready-${(activity.startDateLocal || 'run').slice(0, 10)}.png`;
    const dataUrl = canvas.toDataURL('image/png');
    if (isNativeCapacitorApp()) {
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
      void exportOrShareNativeFile({
        filename,
        mimeType: 'image/png',
        base64Data,
        title: activity.name || 'MeetReady Session Card',
      }).then((shared) => {
        if (shared) setStatusNote('Shared PNG card.');
      });
      return;
    }
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataUrl;
    link.click();
    setStatusNote('Saved PNG card.');
  };

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (isNativeCapacitorApp()) {
      const filename = `meetready-${(activity.startDateLocal || 'run').slice(0, 10)}.png`;
      const base64Data = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
      const shared = await exportOrShareNativeFile({
        filename,
        mimeType: 'image/png',
        base64Data,
        title: activity.name || 'MeetReady Session Card',
      });
      if (shared) {
        setStatusNote('Shared.');
        return;
      }
    }
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
        const file = new File([blob], 'meetready-session.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: activity.name });
          setStatusNote('Shared.');
          return;
        }
      }
      handleDownload();
    } catch (err) {
      // Do not trigger fallback download if the user intentionally dismissed the OS share sheet
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      handleDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share Post-Run Card"
    >
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)] p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Share Trackside Card
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="ap-btn-secondary !min-h-[36px] w-9 h-9 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex rounded-lg p-0.5 ap-card-inset font-mono font-semibold">
            <button
              type="button"
              onClick={() => setAspect('SQUARE')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                aspect === 'SQUARE' ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink' : ''
              }`}
            >
              Square 1:1
            </button>
            <button
              type="button"
              onClick={() => setAspect('STORY')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                aspect === 'STORY' ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink' : ''
              }`}
            >
              Story 9:16
            </button>
          </div>

          <div className="inline-flex rounded-lg p-0.5 ap-card-inset font-mono font-semibold">
            <button
              type="button"
              onClick={() => setThemeVariant('ASPHALT')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                themeVariant === 'ASPHALT' ? 'bg-[#121413] text-[#D8FF2A]' : ''
              }`}
            >
              Asphalt
            </button>
            <button
              type="button"
              onClick={() => setThemeVariant('CLAY')}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                themeVariant === 'CLAY' ? 'bg-[#B83A24] text-white' : ''
              }`}
            >
              Mondo Clay
            </button>
          </div>
        </div>

        <div className="flex justify-center bg-[#121413] rounded-lg p-2 max-h-[52vh] overflow-hidden">
          <canvas
            ref={canvasRef}
            className="max-h-[48vh] w-auto rounded-md"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="ap-btn-primary flex-1 px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ShareNetwork className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="ap-btn-secondary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PNG</span>
          </button>
        </div>

        {statusNote && (
          <div className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark text-center">
            {statusNote}
          </div>
        )}
      </div>
    </div>
  );
};
