import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildStadiumAthleteStagingSummaries,
  getStationCoordForEvent,
} from '../src/components/coach/StadiumStagingCanvas';
import type { MeetEntryRecord } from '../src/physiology/meetDayOpsEngine';

const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

describe('Option E: MeetReady Signature Desktop', () => {
  it('detects NFHS >4 event limit, tight <=25m turnaround arcs, scratches, and injury flags', () => {
    const entries: MeetEntryRecord[] = [
      {
        id: 'e1',
        eventCode: '100m',
        athleteId: 'ath-maya',
        athleteName: 'Maya Chen',
        seedMark: '12.14',
        division: 'VG',
        eventStartTime: '14:00',
      },
      {
        id: 'e2',
        eventCode: '4x100m',
        athleteId: 'ath-maya',
        athleteName: 'Maya Chen',
        seedMark: '48.90',
        division: 'VG',
        eventStartTime: '14:20',
      },
      {
        id: 'e3',
        eventCode: '200m',
        athleteId: 'ath-maya',
        athleteName: 'Maya Chen',
        seedMark: '25.10',
        division: 'VG',
        eventStartTime: '15:10',
      },
      {
        id: 'e4',
        eventCode: 'LJ',
        athleteId: 'ath-maya',
        athleteName: 'Maya Chen',
        seedMark: '17-06',
        division: 'VG',
        eventStartTime: '15:50',
      },
      {
        id: 'e5',
        eventCode: '4x400m',
        athleteId: 'ath-maya',
        athleteName: 'Maya Chen',
        seedMark: '3:58.00',
        division: 'VG',
        eventStartTime: '16:40',
      },
      {
        id: 'e6',
        eventCode: 'HJ',
        athleteId: 'ath-maya',
        athleteName: 'Maya Chen',
        seedMark: '5-02',
        division: 'VG',
        isAlternate: true,
        eventStartTime: '17:00',
      },
      {
        id: 'e7',
        eventCode: '1600m',
        athleteId: 'ath-leo',
        athleteName: 'Leo Vance',
        seedMark: '4:22.10',
        division: 'VB',
        eventStartTime: '14:30',
        scratched: true,
      },
      {
        id: 'e8',
        eventCode: '3200m',
        athleteId: 'ath-leo',
        athleteName: 'Leo Vance',
        seedMark: '9:32.00',
        division: 'VB',
        eventStartTime: '16:15',
      },
    ];

    const summaries = buildStadiumAthleteStagingSummaries(entries, new Set(['ath-leo']));
    const maya = summaries.find((s) => s.athleteId === 'ath-maya');
    const leo = summaries.find((s) => s.athleteId === 'ath-leo');

    expect(maya).toBeDefined();
    expect(maya!.activeEventCount).toBe(5);
    expect(maya!.overNfhsLimit).toBe(true);
    expect(maya!.tightConflictCount).toBe(1); // 100m->4x100m (20m); alternate HJ excluded from turnaround arcs
    expect(maya!.isInjured).toBe(false);

    expect(leo).toBeDefined();
    expect(leo!.activeEventCount).toBe(1); // 1600m scratched excluded
    expect(leo!.overNfhsLimit).toBe(false);
    expect(leo!.isInjured).toBe(true);

    expect(getStationCoordForEvent('100m').zone).toBe('TRACK');
    expect(getStationCoordForEvent('SP').zone).toBe('FIELD');
  });

  it('enforces native <dialog>, reduced-motion view transitions, print styles, and zero broken lg:mr-* prefixes', () => {
    const paletteSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachStarterCommandPalette.tsx'),
      'utf8'
    );
    expect(paletteSrc).toContain('<dialog');
    const codeOnly = paletteSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(codeOnly).not.toContain('role="dialog"');
    expect(codeOnly).not.toContain('aria-modal');
    expect(paletteSrc).toContain("closedby: 'any'");
    expect(paletteSrc).toContain("'closedBy' in HTMLDialogElement.prototype");

    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(cssSrc).toContain('::view-transition-group(*)');
    expect(cssSrc).toContain('@media print');
    expect(cssSrc).toContain('grid-auto-flow: column');
    expect(cssSrc).toContain('.mr-masthead');
    expect(cssSrc).toContain('.mr-section-rule');
    expect(cssSrc).toContain('.mr-sticky-rail');
    expect(cssSrc).toContain('.mr-signoff-keyway');

    for (const file of walkFiles(path.join(ROOT, 'src/components'))) {
      if (!file.endsWith('.tsx')) continue;
      const src = fs.readFileSync(file, 'utf8');
      expect(src, `Unexpected lg:mr- prefix in ${path.relative(ROOT, file)}`).not.toMatch(
        /\blg:mr-[a-z-]+/
      );
    }
  });

  it('respects AGENTS.md structural line ceilings across all modified and new components', () => {
    const lineCount = (relPath: string) =>
      fs.readFileSync(path.join(ROOT, relPath), 'utf8').split(/\r?\n/).length;

    expect(lineCount('src/App.tsx')).toBeLessThanOrEqual(2100);
    expect(lineCount('src/components/TeamManagementPanel.tsx')).toBeLessThanOrEqual(1400);
    expect(lineCount('src/components/StravaAuthGate.tsx')).toBeLessThanOrEqual(1450);

    for (const file of walkFiles(path.join(ROOT, 'src/components'))) {
      if (!file.endsWith('.tsx')) continue;
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      expect(lines, `${path.relative(ROOT, file)} exceeds 2500 lines`).toBeLessThanOrEqual(2500);
    }
  });

  it('prevents Stadium Staging straightaway/pit overlaps and ships printable CA SDPC NDPA + Sole-Source packet (MEE-18)', () => {
    expect(getStationCoordForEvent('100m').x - getStationCoordForEvent('110mH').x).toBeGreaterThanOrEqual(
      90
    );
    expect(getStationCoordForEvent('LJ').y).toBeGreaterThanOrEqual(196);

    const ribbonSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ui/BoardingRibbon.tsx'),
      'utf8'
    );
    expect(ribbonSrc).toContain("variant === 'athlete-home'");
    expect(ribbonSrc).toContain("grid grid-cols-2");

    const ndpaPacketPath = path.join(
      ROOT,
      'docs/runbooks/procurement-templates/ca-sdpc-ndpa-founding-pilot-packet.md'
    );
    expect(fs.existsSync(ndpaPacketPath)).toBe(true);
    const ndpaPacket = fs.readFileSync(ndpaPacketPath, 'utf8');
    expect(ndpaPacket).toContain('California SDPC NDPA');
    expect(ndpaPacket).toContain('Golden Gate Strategies, LLC');

    const procurementHtml = fs.readFileSync(
      path.join(ROOT, 'public/legal/procurement.html'),
      'utf8'
    );
    expect(procurementHtml).toContain('Founding Season $0 Pilot Order &amp; CA SDPC NDPA Exhibit E');
    expect(procurementHtml).toContain('Sole-Source Justification Statement');
    expect(procurementHtml).toContain('legal-signature-grid');
  });
});
