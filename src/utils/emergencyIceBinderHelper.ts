import type { TeamMembershipRecord, TeamSummaryWithRole } from '../types';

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
