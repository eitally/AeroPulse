#!/usr/bin/env node
/**
 * MeetReady Operator CLI: Complete FERPA / COPPA 30-Day LEA Student Data Team Purge
 *
 * Permanently purges a team's directory entry, roster memberships, events, RSVPs,
 * messages, guardian emails, field mark archives, audit logs, public meet pages,
 * field official passes, Stripe event references, and encrypted vault entries.
 *
 * Usage:
 *   node scripts/purgeTeamData.mjs --team-id=<teamId> --dry-run
 *   node scripts/purgeTeamData.mjs --team-id=<teamId> --confirm
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import { loadTeamDocRaw } from '../server/teamStoreCore.ts';
import {
  closePostgresPoolAsync,
  getVaultStorageBackend,
  sanitizeTenantId,
} from '../server/tokenVault.ts';

export function parsePurgeTeamCliArgs(argv = []) {
  let teamId = '';
  let confirm = false;
  let dryRun = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || '').trim();
    if (!arg) continue;
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--confirm') {
      confirm = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg.startsWith('--team-id=')) {
      teamId = arg.slice('--team-id='.length).trim();
    } else if (arg === '--team-id' && i + 1 < argv.length) {
      teamId = String(argv[i + 1] || '').trim();
      i += 1;
    }
  }

  return { teamId, confirm, dryRun, help };
}

export async function executePurgeTeamCli(
  argv = [],
  io = { log: console.log, error: console.error }
) {
  const { teamId, confirm, dryRun, help } = parsePurgeTeamCliArgs(argv);

  if (help) {
    io.log(
      [
        'MeetReady Team Data Purge CLI (FERPA / COPPA 30-Day LEA Purge)',
        '',
        'Usage:',
        '  node scripts/purgeTeamData.mjs --team-id=<teamId> --dry-run',
        '  node scripts/purgeTeamData.mjs --team-id=<teamId> --confirm',
      ].join('\n')
    );
    return { exitCode: 0, purged: false, dryRun: true };
  }

  if (!teamId) {
    io.error('ERROR: Missing required --team-id=<id> flag.');
    io.error('Usage: node scripts/purgeTeamData.mjs --team-id=<id> --confirm');
    return { exitCode: 1, purged: false, error: 'MISSING_TEAM_ID' };
  }

  let safeTeamId;
  try {
    safeTeamId = sanitizeTenantId(teamId);
  } catch {
    io.error('ERROR: Invalid --team-id value.');
    return { exitCode: 1, purged: false, error: 'INVALID_TEAM_ID' };
  }

  const storageBackend = getVaultStorageBackend();
  const existingDoc = await loadTeamDocRaw(safeTeamId);

  const preview = {
    teamId: safeTeamId,
    storageBackend,
    found: Boolean(existingDoc),
    teamName: existingDoc?.brand?.name || null,
    slug: existingDoc?.brand?.slug || null,
    orgType: existingDoc?.brand?.orgType || null,
    memberCount: existingDoc?.memberships?.length || 0,
  };

  if (dryRun || !confirm) {
    io.log(
      JSON.stringify(
        {
          mode: 'DRY_RUN',
          ...preview,
          nextStep: `Re-run with --team-id=${safeTeamId} --confirm to execute permanent purge.`,
        },
        null,
        2
      )
    );
    if (!confirm && !dryRun) {
      io.error('ABORTED: Destructive purge requires explicit --confirm flag.');
      return { exitCode: 2, purged: false, dryRun: false, preview };
    }
    return { exitCode: 0, purged: false, dryRun: true, preview };
  }

  await removeTeamFromDirectoryAndVault(safeTeamId);
  const remainingDoc = await loadTeamDocRaw(safeTeamId);
  const verifiedPurged = remainingDoc === null;

  const receipt = {
    ok: verifiedPurged,
    action: 'TEAM_DATA_PURGED',
    purgedAt: new Date().toISOString(),
    teamId: safeTeamId,
    storageBackend,
    previousTeamName: existingDoc?.brand?.name || null,
    previousMemberCount: existingDoc?.memberships?.length || 0,
    verifiedRemoved: verifiedPurged,
  };

  io.log(JSON.stringify(receipt, null, 2));
  return { exitCode: verifiedPurged ? 0 : 1, purged: verifiedPurged, receipt };
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  dotenv.config({ quiet: true });
  executePurgeTeamCli(process.argv.slice(2))
    .then(async (res) => {
      await closePostgresPoolAsync();
      process.exit(res.exitCode);
    })
    .catch(async (err) => {
      console.error('MeetReady purgeTeamData failed:', err instanceof Error ? err.message : err);
      await closePostgresPoolAsync();
      process.exit(1);
    });
}
