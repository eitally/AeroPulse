import { describe, expect, it } from 'vitest';
import {
  buildFounderNewTeamAlertContent,
  sendFounderNewTeamAlertAsync,
} from '../server/teamEmailAndOtpService.ts';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

describe('Pre-campaign ad conversion fixes', () => {
  it('formats founder new-team alert with adult coach metadata and HTML escaping (zero student PII)', () => {
    const content = buildFounderNewTeamAlertContent({
      teamName: 'Palo Alto <Vikings> Track',
      orgType: 'HIGH_SCHOOL',
      programDiscipline: 'TRACK_AND_XC',
      coachDisplayName: 'Coach Test',
      coachEmail: 'coach@example.edu',
      attribution: {
        utm_source: 'instagram',
        utm_medium: 'paid',
        utm_campaign: 'spring27_coach',
        selfReportedChannel: 'Instagram/FB',
      },
    });

    expect(content.subject).toBe('[MeetReady] New team created: Palo Alto <Vikings> Track (instagram)');
    expect(content.text).toContain('Team: Palo Alto <Vikings> Track');
    expect(content.text).toContain('utm_source=instagram, utm_medium=paid, utm_campaign=spring27_coach');
    expect(content.text).toContain('Self-Reported Source: Instagram/FB');
    expect(content.text).toContain('zero student or minor PII');
    expect(content.html).toContain('Palo Alto &lt;Vikings&gt; Track');
    expect(content.html).not.toContain('<Vikings>');
  });

  it('skips live network dispatch during Vitest (non-blocking)', async () => {
    const delivered = await sendFounderNewTeamAlertAsync({
      teamName: 'Test Squad',
      orgType: 'HIGH_SCHOOL',
    });
    expect(delivered).toBe(false);
  });

  it('disallows /media/gtm/preview.html in public/robots.txt', () => {
    const robots = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8');
    expect(robots).toContain('Disallow: /media/gtm/preview.html');
  });

  it('gates Apple Sign-In on /api/health appleAuth and hides Google/Strava in embedded WebViews', () => {
    const authSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/auth/AuthLandingStepOne.tsx'),
      'utf8'
    );
    expect(authSrc).toContain("const [appleAuthConfigured, setAppleAuthConfigured] = useState(false);");
    expect(authSrc).toContain("fetch('/api/health'");
    expect(authSrc).toContain('data?.integrations?.appleAuth === true');
    expect(authSrc).toContain('const showGoogleBtn = !isEmbeddedWebView;');
    expect(authSrc).toContain('const showAppleBtn = appleAuthConfigured;');
    expect(authSrc).toContain('inapp-email-only-note');
  });
});
