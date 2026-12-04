import type {
  TeamBusMode,
  TeamEventRsvpRecord,
  TeamInjuryCaseRecord,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../types';
import { isNativeCapacitorApp, openPrintableHtmlSafe } from './nativeMobileBridge';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function memberHasEmergencyIce(m: TeamMembershipRecord): boolean {
  const iceName = m.emergencyContact?.name?.trim();
  const icePhone = m.emergencyContact?.phone?.trim();
  if (iceName && icePhone) return true;
  if (Array.isArray(m.guardians) && m.guardians.some((g) => Boolean(g.phone?.trim()))) {
    return true;
  }
  return false;
}

export function buildEmergencyIceBinderHtml(team: TeamSummaryWithRole): string {
  const athletes = team.memberships
    .filter((m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI')
    .sort((a, b) => a.invitedName.localeCompare(b.invitedName));

  const missingIceCount = athletes.filter((a) => !memberHasEmergencyIce(a)).length;
  const photoOptOutCount = athletes.filter((a) => Boolean(a.photoReleaseOptOut)).length;
  const injuredCount = athletes.filter((a) => a.status === 'INJURED').length;
  const generatedAt = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const rowsHtml = athletes
    .map((ath) => {
      const guardians =
        Array.isArray(ath.guardians) && ath.guardians.length > 0
          ? ath.guardians
              .map((g) => {
                const bits = [g.name, g.phone, g.email].filter(Boolean);
                return escapeHtml(bits.join(' · '));
              })
              .join('<br/>')
          : ath.parentGuardianEmail
            ? escapeHtml(ath.parentGuardianEmail)
            : '<span class="warn">None on file</span>';

      const guardianWithPhone = Array.isArray(ath.guardians)
        ? ath.guardians.find((g) => Boolean(g.phone?.trim()))
        : undefined;
      const iceHtml =
        ath.emergencyContact?.name || ath.emergencyContact?.phone
          ? `${escapeHtml(ath.emergencyContact?.name || 'ICE Contact')}${
              ath.emergencyContact?.relationship
                ? ` (${escapeHtml(ath.emergencyContact.relationship)})`
                : ''
            }<br/><strong>${escapeHtml(ath.emergencyContact?.phone || 'No phone')}</strong>`
          : guardianWithPhone
            ? `${escapeHtml(guardianWithPhone.name || 'Parent / Guardian')} (Parent/Guardian ICE)<br/><strong>${escapeHtml(guardianWithPhone.phone)}</strong>`
            : '<span class="warn">MISSING ICE CONTACT</span>';

      const flags: string[] = [];
      if (ath.status === 'INJURED') {
        flags.push('<span class="badge badge-red">INJURED / AT HOLD</span>');
      }
      if (ath.photoReleaseOptOut) {
        flags.push('<span class="badge badge-amber">NO PHOTO RELEASE</span>');
      }
      if (ath.isMinorU18 && ath.parentConsentStatus !== 'ACKNOWLEDGED') {
        flags.push('<span class="badge badge-amber">CONSENT PENDING</span>');
      }

      return `<tr>
        <td>
          <strong>${escapeHtml(ath.invitedName)}</strong>
          <div class="sub">${escapeHtml(ath.squadGroup || '')}${
            ath.graduationYear ? ` · Class of ${escapeHtml(ath.graduationYear)}` : ''
          }${ath.isMinorU18 ? ' · U18' : ''}</div>
        </td>
        <td>${iceHtml}</td>
        <td>${guardians}</td>
        <td>${flags.length > 0 ? flags.join(' ') : '<span class="ok">Cleared</span>'}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(team.brand.name)} — Emergency ICE Binder</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #121413; background: #fff; margin: 24px; font-size: 12px; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #121413; padding-bottom: 10px; margin-bottom: 14px; }
    h1 { margin: 0; font-size: 18px; }
    .meta { font-size: 11px; color: #52525b; margin-top: 3px; }
    .kpi-row { display: flex; gap: 14px; margin-bottom: 14px; flex-wrap: wrap; }
    .kpi { border: 1px solid #d4d4d8; border-radius: 6px; padding: 6px 10px; font-size: 11px; }
    .kpi strong { font-size: 14px; margin-right: 4px; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; background: #f4f4f5; padding: 7px 8px; border-bottom: 1.5px solid #121413; }
    td { padding: 7px 8px; border-bottom: 1px solid #e4e4e7; vertical-align: top; }
    .sub { font-size: 10px; color: #52525b; margin-top: 2px; }
    .warn { color: #b91c1c; font-weight: 700; }
    .ok { color: #166534; font-weight: 600; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; margin: 1px 2px 1px 0; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    footer { margin-top: 16px; font-size: 10px; color: #52525b; border-top: 1px solid #d4d4d8; padding-top: 8px; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(team.brand.name)} — Emergency ICE &amp; Safeguarding Binder</h1>
      <div class="meta">FERPA CONFIDENTIAL — For Authorized Athletic Staff &amp; Emergency Responders Only · Generated ${escapeHtml(generatedAt)}</div>
    </div>
    <div class="meta">MeetReady Team Roster</div>
  </header>
  <div class="kpi-row">
    <div class="kpi"><strong>${athletes.length}</strong> Active Athletes</div>
    <div class="kpi"><strong>${missingIceCount}</strong> Missing ICE Contact</div>
    <div class="kpi"><strong>${injuredCount}</strong> Injured / AT Hold</div>
    <div class="kpi"><strong>${photoOptOutCount}</strong> FERPA Photo Opt-Out</div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width: 24%">Student-Athlete</th>
        <th style="width: 26%">Emergency ICE Contact</th>
        <th style="width: 28%">Parent / Guardian</th>
        <th style="width: 22%">Medical &amp; FERPA Flags</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="4">No active athletes on roster.</td></tr>'}
    </tbody>
  </table>
  <footer>
    Confidential school athletic record protected under FERPA. Destroy or secure in locked athletic binder when no longer required for travel or practice supervision.
  </footer>
</body>
</html>`;
}

export function openEmergencyIceBinderPrintWindow(team: TeamSummaryWithRole): boolean {
  if (typeof window === 'undefined') return false;
  const html = buildEmergencyIceBinderHtml(team);
  if (isNativeCapacitorApp()) {
    const safeSlug = (team.brand.shortName || team.brand.name || 'team')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    return openPrintableHtmlSafe(html, `${team.brand.name} Emergency ICE Binder`, `meetready-ice-binder-${safeSlug}.html`);
  }
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    win.opener = null;
  } catch {
    // ignore cross-browser readonly opener
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      // ignore print errors in headless environments
    }
  }, 150);
  return true;
}

export interface MeetBusRollCallIceInput {
  meetTitle: string;
  meetDateLabel: string;
  locationName?: string;
  busMode: TeamBusMode;
  busDepartureTime?: string;
  busReturnTime?: string;
  memberships: TeamMembershipRecord[];
  rsvps: TeamEventRsvpRecord[];
  injuryCases?: TeamInjuryCaseRecord[];
}

export function buildMeetBusRollCallIceHtml(input: MeetBusRollCallIceInput): string {
  const activeAthletes = input.memberships
    .filter((m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI')
    .sort((a, b) => a.invitedName.localeCompare(b.invitedName));

  const rsvpByMem = new Map(input.rsvps.map((r) => [r.membershipId, r]));
  const injuryByMemberId = new Map<string, TeamInjuryCaseRecord[]>();
  for (const c of input.injuryCases || []) {
    if (c.rtpStage === 'CLEARED') continue;
    const list = injuryByMemberId.get(c.membershipId) || [];
    list.push(c);
    injuryByMemberId.set(c.membershipId, list);
  }

  const teamBusGroup: TeamMembershipRecord[] = [];
  const parentPickupGroup: TeamMembershipRecord[] = [];
  const selfOrLateGroup: TeamMembershipRecord[] = [];
  const undecidedGroup: TeamMembershipRecord[] = [];
  const notGoingGroup: TeamMembershipRecord[] = [];

  for (const ath of activeAthletes) {
    const rsvp = rsvpByMem.get(ath.membershipId);
    if (rsvp?.status === 'OUT' || rsvp?.status === 'MEET_CONFLICT') {
      notGoingGroup.push(ath);
      continue;
    }
    if (!rsvp || rsvp.status === 'UNDECIDED') {
      undecidedGroup.push(ath);
      continue;
    }
    if (rsvp.status === 'LATE') {
      selfOrLateGroup.push(ath);
      continue;
    }
    if (rsvp.travelMode === 'PARENT_PICKUP') {
      parentPickupGroup.push(ath);
    } else if (rsvp.travelMode === 'SELF_TRAVEL') {
      selfOrLateGroup.push(ath);
    } else if (rsvp.travelMode === 'TEAM_BUS' || input.busMode !== 'NONE') {
      teamBusGroup.push(ath);
    } else {
      selfOrLateGroup.push(ath);
    }
  }

  const attendingAthletes = [
    ...teamBusGroup,
    ...parentPickupGroup,
    ...selfOrLateGroup,
    ...undecidedGroup,
  ];
  const missingIceCount = attendingAthletes.filter((a) => !memberHasEmergencyIce(a)).length;
  const photoOptOutCount = attendingAthletes.filter((a) => Boolean(a.photoReleaseOptOut)).length;
  const injuredCount = attendingAthletes.filter(
    (a) => a.status === 'INJURED' || (injuryByMemberId.get(a.membershipId)?.length || 0) > 0
  ).length;

  const renderIceCell = (ath: TeamMembershipRecord): string => {
    const guardianWithPhone = Array.isArray(ath.guardians)
      ? ath.guardians.find((g) => Boolean(g.phone?.trim()))
      : undefined;
    if (ath.emergencyContact?.name || ath.emergencyContact?.phone) {
      return `${escapeHtml(ath.emergencyContact?.name || 'ICE Contact')}${
        ath.emergencyContact?.relationship
          ? ` (${escapeHtml(ath.emergencyContact.relationship)})`
          : ''
      }<div class="sub"><strong>${escapeHtml(ath.emergencyContact?.phone || 'No phone')}</strong></div>`;
    }
    if (guardianWithPhone) {
      return `${escapeHtml(guardianWithPhone.name || 'Parent / Guardian')} (Parent/Guardian ICE)<div class="sub"><strong>${escapeHtml(guardianWithPhone.phone)}</strong></div>`;
    }
    return '<span class="warn">MISSING ICE CONTACT</span>';
  };

  const renderGuardiansCell = (ath: TeamMembershipRecord): string => {
    const guardianParts = (ath.guardians || [])
      .map((g) => [g.name, g.phone, g.email].filter(Boolean).join(' · '))
      .filter(Boolean);
    if (guardianParts.length === 0 && ath.parentGuardianEmail) {
      guardianParts.push(ath.parentGuardianEmail);
    }
    return guardianParts.length > 0
      ? guardianParts.map((p) => `<div>${escapeHtml(p)}</div>`).join('')
      : '<span class="sub">None on file</span>';
  };

  const renderFlagsCell = (ath: TeamMembershipRecord): string => {
    const activeCases = injuryByMemberId.get(ath.membershipId) || [];
    const flags: string[] = [];
    if (ath.status === 'INJURED') {
      flags.push('<span class="badge badge-red">INJURED</span>');
    }
    for (const c of activeCases) {
      flags.push(
        `<span class="badge badge-red">${escapeHtml(c.bodyRegion)} (${escapeHtml(c.rtpStage)})${c.restrictions ? ` — ${escapeHtml(c.restrictions)}` : ''}</span>`
      );
    }
    if (ath.photoReleaseOptOut) {
      flags.push('<span class="badge badge-amber">NO PHOTO RELEASE</span>');
    }
    return flags.length > 0 ? flags.join(' ') : '<span class="ok">Cleared</span>';
  };

  const renderSection = (params: {
    heading: string;
    subtitle: string;
    athletes: TeamMembershipRecord[];
    checkMode: 'BUS' | 'PICKUP' | 'ARRIVAL';
  }): string => {
    if (params.athletes.length === 0) return '';
    const checkHeader =
      params.checkMode === 'BUS'
        ? 'Roll Call (Out / Ret)'
        : params.checkMode === 'PICKUP'
          ? 'Sign-Out Check'
          : 'Check-In';
    const rows = params.athletes
      .map((ath, idx) => {
        const rsvp = rsvpByMem.get(ath.membershipId);
        const checkCell =
          params.checkMode === 'BUS'
            ? '<span class="chk">&#9744;</span> Out &nbsp; <span class="chk">&#9744;</span> Ret'
            : params.checkMode === 'PICKUP'
              ? '<span class="chk">&#9744;</span> Signed Out'
              : `<span class="chk">&#9744;</span> ${escapeHtml(rsvp?.status === 'LATE' ? 'Arrived Late' : rsvp?.status || 'Confirmed')}`;
        return `<tr>
          <td class="num">${idx + 1}</td>
          <td>
            <strong>${escapeHtml(ath.invitedName)}</strong>
            <div class="sub">${escapeHtml(ath.squadGroup || '')}${ath.invitedPhone ? ` · ${escapeHtml(ath.invitedPhone)}` : ''}</div>
            ${rsvp?.note ? `<div class="sub">Note: ${escapeHtml(rsvp.note)}</div>` : ''}
          </td>
          <td class="nowrap">${checkCell}</td>
          <td>${renderIceCell(ath)}</td>
          <td>${renderGuardiansCell(ath)}</td>
          <td>${renderFlagsCell(ath)}</td>
        </tr>`;
      })
      .join('');

    return `
      <h2>${escapeHtml(params.heading)} (${params.athletes.length}) <span class="h2-sub">${escapeHtml(params.subtitle)}</span></h2>
      <table>
        <thead>
          <tr>
            <th style="width: 4%">#</th>
            <th style="width: 22%">Student-Athlete</th>
            <th style="width: 15%">${checkHeader}</th>
            <th style="width: 21%">Emergency ICE Contact</th>
            <th style="width: 21%">Parent / Guardian</th>
            <th style="width: 17%">Medical &amp; FERPA Flags</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  };

  const sectionsHtml = [
    renderSection({
      heading: 'Team Bus Manifest',
      subtitle: 'Check Outbound before departure and Return before leaving venue',
      athletes: teamBusGroup,
      checkMode: 'BUS',
    }),
    renderSection({
      heading: 'Parent Pickup / Signed Out',
      subtitle: 'Verify parent/guardian release signature before dismissing from venue',
      athletes: parentPickupGroup,
      checkMode: 'PICKUP',
    }),
    renderSection({
      heading: 'Self Travel / Arriving Late',
      subtitle: 'Confirm arrival at team camp upon check-in',
      athletes: selfOrLateGroup,
      checkMode: 'ARRIVAL',
    }),
    renderSection({
      heading: 'Undecided / No RSVP Yet',
      subtitle: 'Confirm attendance & transport before bus departure',
      athletes: undecidedGroup,
      checkMode: 'ARRIVAL',
    }),
  ]
    .filter(Boolean)
    .join('');

  const notGoingSummary =
    notGoingGroup.length > 0
      ? `<div class="excused"><strong>Not Attending / Meet Conflict (${notGoingGroup.length}):</strong> ${notGoingGroup
          .map((a) => escapeHtml(a.invitedName))
          .join(', ')}</div>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>MeetReady Bus Roll Call &amp; ICE Sheet — ${escapeHtml(input.meetTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #121413; margin: 20px; font-size: 11.5px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    h2 { font-size: 13px; margin: 16px 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #121413; }
    .h2-sub { font-weight: 400; font-size: 10.5px; color: #52525b; margin-left: 6px; }
    .meta { font-family: ui-monospace, monospace; font-size: 11px; color: #444; margin-bottom: 10px; }
    .banner { border: 1.5px solid #B83A24; background: #FFF5F3; padding: 7px 10px; border-radius: 6px; margin-bottom: 10px; font-weight: 600; font-size: 11px; }
    .kpi-row { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
    .kpi { border: 1px solid #d4d4d8; border-radius: 6px; padding: 5px 9px; font-size: 11px; }
    .kpi strong { font-size: 13px; margin-right: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #d4d4d0; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #F6F3EC; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
    .num { font-family: ui-monospace, monospace; text-align: center; }
    .nowrap { white-space: nowrap; font-family: ui-monospace, monospace; font-size: 11px; }
    .chk { font-size: 14px; line-height: 1; vertical-align: middle; }
    .sub { font-family: ui-monospace, monospace; font-size: 10px; color: #52525b; margin-top: 2px; }
    .warn { color: #b91c1c; font-weight: 700; }
    .ok { color: #166534; font-weight: 600; }
    .badge { display: inline-block; padding: 2px 5px; border-radius: 4px; font-size: 9.5px; font-weight: 700; margin: 1px 2px 1px 0; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    .excused { margin-top: 12px; padding: 8px 10px; background: #f4f4f5; border-radius: 6px; font-size: 11px; }
    footer { margin-top: 14px; font-size: 10px; color: #52525b; border-top: 1px solid #d4d4d8; padding-top: 7px; }
    @media print { .no-print { display: none; } body { margin: 8mm; } h2 { page-break-after: avoid; } tr { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:10px;">
    <button onclick="window.print()" style="padding:7px 14px;font-weight:700;cursor:pointer;">Print / Save PDF</button>
  </div>
  <h1>MeetReady · Bus Roll Call &amp; ICE Emergency Sheet</h1>
  <div class="meta">
    Meet: ${escapeHtml(input.meetTitle)} · Date: ${escapeHtml(input.meetDateLabel)}
    ${input.locationName ? ` · Venue: ${escapeHtml(input.locationName)}` : ''}
    ${input.busMode !== 'NONE' ? ` · Bus Mode: ${escapeHtml(input.busMode.replace(/_/g, ' '))}` : ''}
    ${input.busDepartureTime ? ` · Departs: ${escapeHtml(input.busDepartureTime)}` : ''}
    ${input.busReturnTime ? ` · Returns: ${escapeHtml(input.busReturnTime)}` : ''}
  </div>
  <div class="banner">FERPA CONFIDENTIAL — Coach Clipboard Only. Contains minor parent/guardian phones, ICE emergency contacts, and medical RTP restrictions. Do not post publicly.</div>
  <div class="kpi-row">
    <div class="kpi"><strong>${teamBusGroup.length}</strong> Team Bus</div>
    <div class="kpi"><strong>${parentPickupGroup.length}</strong> Parent Pickup</div>
    <div class="kpi"><strong>${selfOrLateGroup.length}</strong> Self / Late</div>
    <div class="kpi"><strong>${undecidedGroup.length}</strong> Undecided</div>
    <div class="kpi"><strong>${missingIceCount}</strong> Missing ICE</div>
    <div class="kpi"><strong>${injuredCount}</strong> Injured / AT Hold</div>
    <div class="kpi"><strong>${photoOptOutCount}</strong> Photo Opt-Out</div>
  </div>
  ${sectionsHtml || '<p>No attending athletes listed yet.</p>'}
  ${notGoingSummary}
  <footer>
    Confidential school athletic record protected under FERPA. Return to locked athletic binder or shred after travel supervision is complete.
  </footer>
</body>
</html>`;
}
