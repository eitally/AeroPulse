import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Plus,
  ShieldCheck,
  Users,
} from '../icons/PhosphorIcons';
import type {
  AthleteProfile,
  CraftBadgeEvaluation,
  DistanceUnit,
  TrainingPodMemberSnapshot,
  TrainingPodProp,
  TrainingPodRace,
  TrainingPodRecord,
  UnifiedActivity,
} from '../../types';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';
import { PodCelebrationsAndChatPanel } from './PodCelebrationsAndChatPanel';
import { resolveAthleteAgeTier } from '../../physiology/ageAndComplianceEngine';
import { isValidExternalHttpsUrl } from '../../physiology/racePackEngine';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';

export interface TrainingPodsViewProps {
  activities: UnifiedActivity[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  isSampleDemoMode?: boolean;
  verifiedBirthMonthYear?: string;
  currentUserId?: string;
  onOpenAthleteHandle?: (handle: string) => void;
  onOpenAgeSettings?: () => void;
}

const DEMO_POD: TrainingPodRecord = {
  podId: 'demo_seattle_crew',
  name: 'Seattle Fall Marathon Crew',
  description: 'Adult invite-only training pod · first-party telemetry only',
  inviteCode: 'SEA26RUN',
  createdByUserId: 'demo',
  createdAt: '2026-09-01T00:00:00Z',
  sharedWorkoutTitle: 'Tue · 6×1,000m Threshold',
  targetRaces: [
    {
      id: 'race_eugene',
      title: 'Eugene Marathon',
      dateIso: new Date(Date.now() + 47 * 86_400_000).toISOString().slice(0, 10),
      distanceLabel: '26.2 mi',
      registrationUrl: 'https://www.eugenemarathon.com/',
      resultsUrl: 'https://www.eugenemarathon.com/results',
      racerHandles: ['elliot-tally', 'maya-k', 'devon-r', 'sam-l'],
    },
    {
      id: 'race_gl5k',
      title: 'Green Lake 5K',
      dateIso: new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10),
      distanceLabel: '5K',
      registrationUrl: 'https://runsignup.com/',
      racerHandles: ['elliot-tally', 'maya-k', 'devon-r', 'sam-l', 'jordan-h', 'alex-p'],
    },
    {
      id: 'race_seahalf',
      title: 'Seattle Half Marathon',
      dateIso: new Date(Date.now() + 88 * 86_400_000).toISOString().slice(0, 10),
      distanceLabel: '13.1 mi',
      registrationUrl: 'https://www.seattlemarathon.org/',
      racerHandles: ['elliot-tally', 'maya-k', 'alex-p'],
    },
  ],
  members: [
    {
      memberId: 'm1',
      displayName: 'Elliot M.',
      initials: 'EM',
      publicHandle: 'elliot-tally',
      weeklyMiles: 54.2,
      zoneLowPct: 58,
      zoneModPct: 24,
      zoneHighPct: 18,
      latestStamp: 'Negative split',
      wmaBestPct: 79.8,
      consistencyWeeks: 42,
      durabilityDriftPct: 2.1,
      sharedWorkoutSplitsSecs: [215, 212, 211, 210, 209, 208],
      recentBadgeHighlight: {
        badgeId: 'streak_42w',
        badgeName: '42-Week Streak',
        emblemKind: 'BOLT_PEAK',
        accentHex: '#D8FF2A',
        tier: 4,
        tierLabel: 'Platinum IV',
        metricHighlight: '42 wks',
      },
      updatedAt: new Date().toISOString(),
    },
    {
      memberId: 'm2',
      displayName: 'Maya K.',
      initials: 'MK',
      publicHandle: 'maya-k',
      weeklyMiles: 48.6,
      zoneLowPct: 60,
      zoneModPct: 25,
      zoneHighPct: 15,
      latestStamp: 'Strong split',
      wmaBestPct: 81.2,
      consistencyWeeks: 36,
      durabilityDriftPct: 1.8,
      sharedWorkoutSplitsSecs: [211, 210, 209, 209, 208, 208],
      recentBadgeHighlight: {
        badgeId: 'pr_5k_breakthrough',
        badgeName: '5K Breakthrough',
        emblemKind: 'TROPHY_PR',
        accentHex: '#F2D078',
        tier: 3,
        tierLabel: 'Gold III',
        metricHighlight: '18:42 · -11s',
      },
      updatedAt: new Date().toISOString(),
    },
    {
      memberId: 'm3',
      displayName: 'Devon R.',
      initials: 'DR',
      publicHandle: 'devon-r',
      weeklyMiles: 43.8,
      zoneLowPct: 72,
      zoneModPct: 28,
      zoneHighPct: 0,
      wmaBestPct: 75.4,
      consistencyWeeks: 28,
      durabilityDriftPct: 3.1,
      sharedWorkoutSplitsSecs: [208, 208, 208, 209, 208, 209],
      updatedAt: new Date().toISOString(),
    },
    {
      memberId: 'm4',
      displayName: 'Sam L.',
      initials: 'SL',
      publicHandle: 'sam-l',
      weeklyMiles: 41.0,
      zoneLowPct: 62,
      zoneModPct: 0,
      zoneHighPct: 38,
      latestStamp: 'Track PR',
      wmaBestPct: 73.9,
      consistencyWeeks: 19,
      durabilityDriftPct: 3.6,
      sharedWorkoutSplitsSecs: [206, 207, 207, 208, 208, 209],
      recentBadgeHighlight: {
        badgeId: 'track_oval_regular',
        badgeName: 'Track Oval Regular',
        emblemKind: 'OVAL_RING',
        accentHex: '#34D399',
        tier: 2,
        tierLabel: 'Silver II',
        metricHighlight: '40 laps this mo',
      },
      updatedAt: new Date().toISOString(),
    },
    {
      memberId: 'm5',
      displayName: 'Jordan H.',
      initials: 'JH',
      weeklyMiles: 36.4,
      zoneLowPct: 100,
      zoneModPct: 0,
      zoneHighPct: 0,
      wmaBestPct: 70.1,
      consistencyWeeks: 15,
      durabilityDriftPct: 4.0,
      sharedWorkoutSplitsSecs: [203, 205, 206, 207, 208, 208],
      updatedAt: new Date().toISOString(),
    },
    {
      memberId: 'm6',
      displayName: 'Alex P.',
      initials: 'AP',
      publicHandle: 'alex-p',
      weeklyMiles: 32.1,
      zoneLowPct: 100,
      zoneModPct: 0,
      zoneHighPct: 0,
      wmaBestPct: 68.5,
      consistencyWeeks: 12,
      durabilityDriftPct: 4.4,
      updatedAt: new Date().toISOString(),
    },
  ],
  props: [],
  celebrations: [
    {
      id: 'cel_demo_maya_5k',
      memberId: 'm2',
      memberName: 'Maya K.',
      memberInitials: 'MK',
      memberHandle: 'maya-k',
      kind: 'PR_MARK',
      badgeId: 'pr_5k_breakthrough',
      badgeName: '5K Breakthrough',
      emblemKind: 'TROPHY_PR',
      accentHex: '#F2D078',
      tier: 3,
      tierLabel: 'Gold III',
      metricHighlight: '18:42 · -11s',
      note: 'Negative-split the last mile on Green Lake loop in the rain.',
      createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      cheers: [
        { memberId: 'm3', displayName: 'Devon R.', kind: 'KUDOS', createdAt: new Date(Date.now() - 95 * 60_000).toISOString() },
        { memberId: 'm4', displayName: 'Sam L.', kind: 'FIRE', createdAt: new Date(Date.now() - 70 * 60_000).toISOString() },
      ],
      comments: [
        {
          id: 'cmt_demo_1',
          authorMemberId: 'm3',
          authorName: 'Devon R.',
          authorInitials: 'DR',
          authorHandle: 'devon-r',
          text: 'Closed like a freight train! Sub-18:30 is right there in Eugene.',
          createdAt: new Date(Date.now() - 80 * 60_000).toISOString(),
        },
        {
          id: 'cmt_demo_2',
          authorMemberId: 'm4',
          authorName: 'Sam L.',
          authorInitials: 'SL',
          authorHandle: 'sam-l',
          text: 'Gold III looks great on you.',
          createdAt: new Date(Date.now() - 55 * 60_000).toISOString(),
        },
      ],
    },
    {
      id: 'cel_demo_sam_oval',
      memberId: 'm4',
      memberName: 'Sam L.',
      memberInitials: 'SL',
      memberHandle: 'sam-l',
      kind: 'BADGE_TIER_UP',
      badgeId: 'track_oval_regular',
      badgeName: 'Track Oval Regular',
      emblemKind: 'OVAL_RING',
      accentHex: '#34D399',
      tier: 2,
      tierLabel: 'Silver II',
      metricHighlight: '40 laps this month',
      note: 'All Tuesday 1k reps clicked right on 3:28.',
      createdAt: new Date(Date.now() - 18 * 3_600_000).toISOString(),
      cheers: [
        { memberId: 'm2', displayName: 'Maya K.', kind: 'KUDOS', createdAt: new Date(Date.now() - 15 * 3_600_000).toISOString() },
      ],
      comments: [],
    },
    {
      id: 'cel_demo_elliot_streak',
      memberId: 'm1',
      memberName: 'Elliot M.',
      memberInitials: 'EM',
      memberHandle: 'elliot-tally',
      kind: 'BADGE_TIER_UP',
      badgeId: 'streak_42w',
      badgeName: '42-Week Streak',
      emblemKind: 'BOLT_PEAK',
      accentHex: '#D8FF2A',
      tier: 4,
      tierLabel: 'Platinum IV',
      metricHighlight: '42 consecutive weeks',
      note: 'Easy recovery miles kept it alive through travel week.',
      createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      cheers: [
        { memberId: 'm2', displayName: 'Maya K.', kind: 'TROPHY', createdAt: new Date(Date.now() - 36 * 3_600_000).toISOString() },
        { memberId: 'm5', displayName: 'Jordan H.', kind: 'KUDOS', createdAt: new Date(Date.now() - 30 * 3_600_000).toISOString() },
      ],
      comments: [
        {
          id: 'cmt_demo_3',
          authorMemberId: 'm5',
          authorName: 'Jordan H.',
          authorInitials: 'JH',
          authorHandle: 'jordan-h',
          text: 'Unreal consistency. Obsidian V next!',
          createdAt: new Date(Date.now() - 28 * 3_600_000).toISOString(),
        },
      ],
    },
  ],
  messages: [
    {
      id: 'msg_demo_1',
      authorMemberId: 'm2',
      authorName: 'Maya K.',
      authorInitials: 'MK',
      authorHandle: 'maya-k',
      text: 'Anyone meeting at the Roosevelt track at 6:15 AM Tuesday for 6x1000m?',
      reactions: { KUDOS: ['m1', 'm3'] },
      createdAt: new Date(Date.now() - 4 * 3_600_000).toISOString(),
    },
    {
      id: 'msg_demo_2',
      authorMemberId: 'm3',
      authorName: 'Devon R.',
      authorInitials: 'DR',
      authorHandle: 'devon-r',
      text: 'I am in for the first 4 reps, then jogging home easy.',
      replyToId: 'msg_demo_1',
      replyToAuthor: 'Maya K.',
      replyToExcerpt: 'Anyone meeting at the Roosevelt track at 6:15 AM Tuesday for 6x1000m?',
      reactions: { FIRE: ['m2'] },
      createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    },
    {
      id: 'msg_demo_3',
      authorMemberId: 'm4',
      authorName: 'Sam L.',
      authorInitials: 'SL',
      authorHandle: 'sam-l',
      text: 'Still hyped on that 18:42 Maya — pacing Green Lake 5K together next weekend?',
      celebrationRefId: 'cel_demo_maya_5k',
      reactions: { TROPHY: ['m2', 'm1'] },
      createdAt: new Date(Date.now() - 50 * 60_000).toISOString(),
    },
    {
      id: 'msg_demo_4',
      authorMemberId: 'm1',
      authorName: 'Elliot M.',
      authorInitials: 'EM',
      authorHandle: 'elliot-tally',
      text: 'See everyone Tuesday! I will bring splits on the watch.',
      reactions: { CLAP: ['m2', 'm4'] },
      createdAt: new Date(Date.now() - 25 * 60_000).toISOString(),
    },
  ],
};

const STAMP_OPTIONS: TrainingPodProp['label'][] = [
  'Negative split',
  'Strong split',
  'Track PR',
  'Solid build',
];

const SPLIT_COLORS = ['#0D9488', '#D97706', '#B83A24', '#1E4D36', '#121413'];

function fmtSplitSecs(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.round(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function daysUntil(dateIso: string): number {
  const ms = Date.parse(`${dateIso}T12:00:00Z`) - Date.now();
  return Math.max(0, Math.round(ms / 86_400_000));
}

export const TrainingPodsView: React.FC<TrainingPodsViewProps> = ({
  activities,
  athleteProfile,
  distanceUnit,
  isSampleDemoMode = false,
  verifiedBirthMonthYear,
  currentUserId,
  onOpenAthleteHandle,
  onOpenAgeSettings,
}) => {
  const isMobile = useIsMobileViewport(768);
  const effectiveBirthMonthYear = verifiedBirthMonthYear || athleteProfile.birthMonthYear || '';
  const ageTier = useMemo(
    () =>
      effectiveBirthMonthYear
        ? resolveAthleteAgeTier({ birthMonthYear: effectiveBirthMonthYear })
        : null,
    [effectiveBirthMonthYear]
  );
  const isMinorU18 = Boolean(ageTier?.isMinorU18);
  const needsAgeVerification = !isSampleDemoMode && !effectiveBirthMonthYear;

  const [pods, setPods] = useState<TrainingPodRecord[]>(isSampleDemoMode ? [DEMO_POD] : []);
  const [selectedPodId, setSelectedPodId] = useState<string>(isSampleDemoMode ? DEMO_POD.podId : '');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showAddRace, setShowAddRace] = useState(false);
  const [showCreatePod, setShowCreatePod] = useState(false);
  const [showJoinPod, setShowJoinPod] = useState(false);
  const [newPodName, setNewPodName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [raceForm, setRaceForm] = useState({
    title: '',
    dateIso: '',
    distanceLabel: '5K',
    registrationUrl: '',
    resultsUrl: '',
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [stampPickerFor, setStampPickerFor] = useState<string | null>(null);

  useEffect(() => {
    if (isSampleDemoMode || isMinorU18) return;
    let cancelled = false;
    fetch('/api/pods', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.pods) return;
        setPods(data.pods);
        if (data.pods.length > 0) setSelectedPodId(data.pods[0].podId);
      })
      .catch(() => {
        // Offline / preview fallback
      });
    return () => {
      cancelled = true;
    };
  }, [isSampleDemoMode, isMinorU18]);

  const activePod = pods.find((p) => p.podId === selectedPodId) || pods[0] || null;
  const maxWeekly = Math.max(1, ...(activePod?.members.map((m) => m.weeklyMiles) || [1]));

  const handleCopyInvite = async () => {
    if (!activePod) return;
    try {
      await navigator.clipboard.writeText(
        `Join my MeetReady Training Pod "${activePod.name}" with code: ${activePod.inviteCode}`
      );
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      setStatusMsg(`Invite code: ${activePod.inviteCode}`);
    }
  };

  const handleApplyStamp = async (member: TrainingPodMemberSnapshot, label: TrainingPodProp['label']) => {
    if (!activePod) return;
    setStampPickerFor(null);
    if (isSampleDemoMode) {
      setPods((prev) =>
        prev.map((p) =>
          p.podId !== activePod.podId
            ? p
            : {
                ...p,
                members: p.members.map((m) =>
                  m.memberId === member.memberId ? { ...m, latestStamp: label } : m
                ),
              }
        )
      );
      return;
    }
    const resp = await fetch(`/api/pods/${encodeURIComponent(activePod.podId)}/props`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toMemberId: member.memberId, label }),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      setPods((prev) => prev.map((p) => (p.podId === data.pod.podId ? data.pod : p)));
    } else {
      setStatusMsg(data.error || 'Could not send stamp.');
    }
  };

  const handleAddRace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePod) return;
    if (raceForm.registrationUrl && !isValidExternalHttpsUrl(raceForm.registrationUrl)) {
      setStatusMsg('Registration link must start with https://');
      return;
    }
    if (raceForm.resultsUrl && !isValidExternalHttpsUrl(raceForm.resultsUrl)) {
      setStatusMsg('Results link must start with https://');
      return;
    }
    const nextRace: TrainingPodRace = {
      id: `race_${Date.now()}`,
      title: raceForm.title.trim(),
      dateIso: raceForm.dateIso,
      distanceLabel: raceForm.distanceLabel.trim() || '5K',
      registrationUrl: raceForm.registrationUrl.trim() || undefined,
      resultsUrl: raceForm.resultsUrl.trim() || undefined,
      racerHandles: [],
    };
    if (isSampleDemoMode) {
      setPods((prev) =>
        prev.map((p) =>
          p.podId === activePod.podId
            ? { ...p, targetRaces: [...p.targetRaces, nextRace] }
            : p
        )
      );
      setShowAddRace(false);
      setRaceForm({ title: '', dateIso: '', distanceLabel: '5K', registrationUrl: '', resultsUrl: '' });
      return;
    }
    const resp = await fetch(`/api/pods/${encodeURIComponent(activePod.podId)}/races`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextRace),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      setPods((prev) => prev.map((p) => (p.podId === data.pod.podId ? data.pod : p)));
      setShowAddRace(false);
      setRaceForm({ title: '', dateIso: '', distanceLabel: '5K', registrationUrl: '', resultsUrl: '' });
    } else {
      setStatusMsg(data.error || 'Could not add target race.');
    }
  };

  const handleCreatePod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPodName.trim()) return;
    const resp = await fetch('/api/pods', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newPodName.trim() }),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      setPods((prev) => [...prev, data.pod]);
      setSelectedPodId(data.pod.podId);
      setNewPodName('');
      setShowCreatePod(false);
    } else {
      setStatusMsg(data.error || 'Verify your 18+ DOB in Settings to create a pod.');
    }
  };

  const handleJoinPod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    const resp = await fetch('/api/pods/join', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode: joinCode.trim().toUpperCase() }),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      setPods((prev) => [...prev.filter((p) => p.podId !== data.pod.podId), data.pod]);
      setSelectedPodId(data.pod.podId);
      setJoinCode('');
      setShowJoinPod(false);
    } else {
      setStatusMsg(data.error || 'Could not join pod.');
    }
  };

  const splitMembers = (activePod?.members || []).filter(
    (m) => Array.isArray(m.sharedWorkoutSplitsSecs) && m.sharedWorkoutSplitsSecs.length >= 2
  );
  const splitVals = splitMembers.flatMap((m) => m.sharedWorkoutSplitsSecs || []);
  const minSplit = splitVals.length > 0 ? Math.min(...splitVals) - 2 : 200;
  const maxSplit = splitVals.length > 0 ? Math.max(...splitVals) + 2 : 220;
  const maxReps = splitMembers.reduce(
    (mx, m) => Math.max(mx, m.sharedWorkoutSplitsSecs?.length || 0),
    6
  );

  const [signatureBadges, setSignatureBadges] = useState<CraftBadgeEvaluation[]>([]);
  const [earnedBadges, setEarnedBadges] = useState<CraftBadgeEvaluation[]>([]);
  const [initialShareBadgeId, setInitialShareBadgeId] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem('mr_pod_share_badge_id');
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (isMinorU18 || activities.length === 0) {
      setSignatureBadges([]);
      setEarnedBadges([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void Promise.all([
        import('../../physiology/craftBadgesEngine'),
        import('../../utils/badgeShowcaseStorage'),
      ]).then(([{ evaluateAllCraftBadges }, { readSignatureBadgeIds }]) => {
        if (cancelled) return;
        const evals = evaluateAllCraftBadges({
          activities,
          athleteProfile,
          distanceUnit,
        });
        const pinnedIds = readSignatureBadgeIds();
        const pinned = pinnedIds
          .map((id) => evals.find((e) => e.def.id === id && e.unlocked))
          .filter((e): e is CraftBadgeEvaluation => Boolean(e));
        const fallback = evals
          .filter((e) => e.unlocked && e.revealed)
          .sort((a, b) => {
            const aPr = a.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
            const bPr = b.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
            if (aPr !== bPr) return bPr - aPr;
            return (b.tier || 1) - (a.tier || 1);
          });
        setEarnedBadges(fallback.slice(0, 12));
        const combined = [...pinned];
        for (const f of fallback) {
          if (combined.length >= 4) break;
          if (!combined.some((c) => c.def.id === f.def.id)) combined.push(f);
        }
        setSignatureBadges(combined.slice(0, 4));
      });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isMinorU18, activities, athleteProfile, distanceUnit]);

  const currentMemberId = isSampleDemoMode
    ? 'm1'
    : currentUserId && activePod?.members.some((m) => m.memberId === currentUserId)
      ? currentUserId
      : activePod?.members.find((m) => m.displayName === athleteProfile.name)?.memberId ||
        currentUserId ||
        activePod?.members[0]?.memberId ||
        '';
  const currentMember = activePod?.members.find((m) => m.memberId === currentMemberId);
  const currentMemberName = currentMember?.displayName || athleteProfile.name || 'Athlete';
  const currentMemberHandle = currentMember?.publicHandle;

  const handleConsumeInitialShareBadge = () => {
    setInitialShareBadgeId(null);
    try {
      window.sessionStorage.removeItem('mr_pod_share_badge_id');
    } catch {
      // ignore storage failures
    }
  };

  const handlePodUpdated = (nextPod: TrainingPodRecord) => {
    setPods((prev) => prev.map((p) => (p.podId === nextPod.podId ? nextPod : p)));
  };

  if (isMinorU18) {
    return (
      <section className="py-12 px-4 text-center space-y-3 border-t border-[#CFC9BC] dark:border-[#2C312E]">
        <ShieldCheck className="w-7 h-7 mx-auto text-[#B83A24]" />
        <h1 className="text-xl font-extrabold">Training Pods are for 18+ athletes</h1>
        <p className="text-xs text-[#57544D] dark:text-[#A39E93] max-w-md mx-auto">
          Under MeetReady SafeSport policy, invite-only adult Training Pods are disabled on U18
          accounts. Use your school team hub to connect safely with coaches and teammates.
        </p>
      </section>
    );
  }

  return (
    <section
      data-testid="training-pods-view"
      className="space-y-8 py-2 text-[#121413] dark:text-[#F6F3EC]"
    >
      {/* Open Atelier Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#CFC9BC] dark:border-[#2C312E]">
        <div className="space-y-2">
          <div className="space-y-1">
            <h1 className="font-sans text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              {activePod ? activePod.name : 'Training Pods'}
            </h1>
            <p className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
              {activePod
                ? `${activePod.members.length} athletes${
                    activePod.targetRaces[0]
                      ? ` · ${activePod.targetRaces[0].title} in ${daysUntil(activePod.targetRaces[0].dateIso)} days`
                      : ''
                  }`
                : 'Private invite-only training crews (4–20 adult athletes)'}
            </p>
          </div>
          {signatureBadges.length > 0 && (
            <div
              data-testid="pods-signature-badges-strip"
              className="flex items-center gap-2 pt-0.5"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                Your Trophy Case
              </span>
              <div className="flex items-center gap-1.5">
                {signatureBadges.map((ev) => (
                  <span
                    key={ev.def.id}
                    title={`${ev.def.name} · ${ev.tierLabel || 'Mark'}${ev.metricHighlight ? ` (${ev.metricHighlight})` : ''}`}
                    className="inline-flex items-center"
                  >
                    <CraftBadgeEmblem
                      kind={ev.def.emblemKind}
                      accentHex={ev.def.accentHex}
                      unlocked={true}
                      tier={ev.tier}
                      earnedCurrentYear={ev.earnedCurrentYear}
                      showTierPip={true}
                      size={28}
                    />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isSampleDemoMode && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowJoinPod((s) => !s);
                  setShowCreatePod(false);
                }}
                className="min-h-[44px] px-4 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-bold cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] transition-colors"
              >
                Join Pod
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreatePod((s) => !s);
                  setShowJoinPod(false);
                }}
                className="min-h-[44px] px-4 rounded-full border border-[#121413] dark:border-[#CFC9BC] text-xs font-bold cursor-pointer hover:bg-[#121413] hover:text-[#F6F3EC] dark:hover:bg-[#F6F3EC] dark:hover:text-[#121413] transition-colors"
              >
                New Pod
              </button>
            </>
          )}
          {activePod && (
            <button
              type="button"
              data-testid="pods-invite-btn"
              onClick={handleCopyInvite}
              className="min-h-[44px] px-4 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedInvite ? 'Invite Copied' : 'Invite Friend'}</span>
            </button>
          )}
        </div>
      </header>

      {(needsAgeVerification || (statusMsg && /age|birth|18\+/i.test(statusMsg))) &&
        onOpenAgeSettings && (
          <div className="p-3.5 rounded-xl bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="text-xs text-[#121413] dark:text-[#F6F3EC]">
              <strong>Age verification required:</strong>{' '}
              <span className="text-[#57544D] dark:text-[#A39E93]">
                {statusMsg && /age|birth|18\+/i.test(statusMsg)
                  ? statusMsg
                  : 'Add your birth month and year in Settings to create or join adult Training Pods (18+).'}
              </span>
            </div>
            <button
              type="button"
              data-testid="pods-open-age-settings-btn"
              onClick={onOpenAgeSettings}
              className="self-start sm:self-auto shrink-0 min-h-[40px] px-4 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Verify Age in Settings →
            </button>
          </div>
        )}

      {statusMsg && !(/age|birth|18\+/i.test(statusMsg) && onOpenAgeSettings) && (
        <p className="font-mono text-xs text-[#B83A24] dark:text-[#F07A65]">{statusMsg}</p>
      )}

      {showCreatePod && (
        <form onSubmit={handleCreatePod} className="flex flex-wrap gap-2 pb-4 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <input
            type="text"
            required
            placeholder="Pod name (e.g., Tuesday Track Crew)"
            value={newPodName}
            onChange={(e) => setNewPodName(e.target.value)}
            className="flex-1 min-w-[220px] min-h-[44px] px-3 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-sm"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold cursor-pointer"
          >
            Create Pod
          </button>
        </form>
      )}

      {showJoinPod && (
        <form onSubmit={handleJoinPod} className="flex flex-wrap gap-2 pb-4 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <input
            type="text"
            required
            placeholder="8-character invite code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-sm font-mono uppercase"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold cursor-pointer"
          >
            Join
          </button>
        </form>
      )}

      {!activePod ? (
        <div className="py-12 text-center space-y-2">
          <Users className="w-7 h-7 mx-auto text-[#57544D]" />
          <p className="text-sm font-bold">No Training Pods yet</p>
          <p className="text-xs text-[#57544D] dark:text-[#A39E93]">
            Create a private crew or paste an invite code from a friend to share workouts and race countdowns.
          </p>
        </div>
      ) : (
        <>
          {/* Upper Band: This Week Proportional Effort Ribbons */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold">This week</h2>
            <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
              {activePod.members.map((m) => {
                const barWidthPct = Math.max(8, (m.weeklyMiles / maxWeekly) * 100);
                const distDisp =
                  distanceUnit === 'km'
                    ? `${(m.weeklyMiles * 1.60934).toFixed(1)} km`
                    : `${m.weeklyMiles.toFixed(1)} mi`;
                return (
                  <div
                    key={m.memberId}
                    className="py-2.5 px-2 grid grid-cols-[minmax(0,1fr)_auto_auto] sm:grid-cols-12 items-center gap-2.5 sm:gap-3 hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="sm:col-span-3 flex items-center gap-2.5 min-w-0">
                      {(() => {
                        const tones = [
                          'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]',
                          'bg-[#1E4D36] text-[#F6F3EC] dark:bg-[#86EFAC] dark:text-[#121413]',
                          'bg-[#5B4B3A] text-[#F6F3EC] dark:bg-[#D4C3AE] dark:text-[#121413]',
                          'bg-[#334155] text-[#F6F3EC] dark:bg-[#CBD5E1] dark:text-[#121413]',
                          'bg-[#7C3A2E] text-[#F6F3EC] dark:bg-[#F0A899] dark:text-[#121413]',
                        ];
                        const hash = m.displayName.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
                        return (
                          <span className={`w-7 h-7 rounded-full font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${tones[hash % tones.length]}`}>
                            {m.initials}
                          </span>
                        );
                      })()}
                      {m.publicHandle ? (
                        <a
                          href={`/athlete/${m.publicHandle}`}
                          data-testid={`pod-friend-link-${m.publicHandle}`}
                          onClick={(e) => {
                            if (onOpenAthleteHandle) {
                              e.preventDefault();
                              onOpenAthleteHandle(m.publicHandle!);
                            }
                          }}
                          className="min-h-[44px] inline-flex items-center text-sm font-semibold truncate hover:underline decoration-[#B83A24] underline-offset-2"
                        >
                          {m.displayName}
                        </a>
                      ) : (
                        <span className="text-sm font-semibold truncate">{m.displayName}</span>
                      )}
                      {m.recentBadgeHighlight && (
                        <span
                          title={`${m.recentBadgeHighlight.badgeName}${
                            m.recentBadgeHighlight.metricHighlight
                              ? ` · ${m.recentBadgeHighlight.metricHighlight}`
                              : ''
                          }`}
                          className="inline-flex items-center shrink-0"
                        >
                          <CraftBadgeEmblem
                            kind={m.recentBadgeHighlight.emblemKind}
                            accentHex={m.recentBadgeHighlight.accentHex}
                            unlocked={true}
                            tier={m.recentBadgeHighlight.tier}
                            showTierPip={false}
                            size={20}
                          />
                        </span>
                      )}
                    </div>

                    <div className="hidden sm:block sm:col-span-5">
                      <div
                        className="h-3 rounded-full overflow-hidden flex"
                        style={{ width: `${barWidthPct}%` }}
                      >
                        <div className="h-full bg-[#0D9488]" style={{ width: `${m.zoneLowPct}%` }} />
                        <div className="h-full bg-[#D97706]" style={{ width: `${m.zoneModPct}%` }} />
                        <div className="h-full bg-[#B83A24]" style={{ width: `${m.zoneHighPct}%` }} />
                      </div>
                    </div>

                    <div className="sm:col-span-2 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                      {distDisp}
                    </div>

                    <div className="sm:col-span-2 text-right relative pr-1 sm:pr-0">
                      <button
                        type="button"
                        onClick={() =>
                          setStampPickerFor((cur) => (cur === m.memberId ? null : m.memberId))
                        }
                        className="min-h-[44px] sm:min-h-[32px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono font-semibold text-[#121413] dark:text-[#F6F3EC] hover:border-[#B83A24] whitespace-nowrap cursor-pointer transition-colors"
                      >
                        {m.latestStamp || '+ Cheer'}
                      </button>
                      {stampPickerFor === m.memberId && (
                        <div className="absolute right-0 top-9 z-20 p-1.5 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] shadow-lg flex flex-col min-w-[140px]">
                          {STAMP_OPTIONS.map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => void handleApplyStamp(m, st)}
                              className="min-h-[36px] px-2.5 text-left text-xs font-semibold rounded hover:bg-[#EDE9DF] dark:hover:bg-[#242826] cursor-pointer"
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Middle Band: Badge & PR Celebrations + Pod Crew Chat */}
          <PodCelebrationsAndChatPanel
            pod={activePod}
            currentMemberId={currentMemberId}
            currentMemberName={currentMemberName}
            currentMemberHandle={currentMemberHandle}
            earnedBadges={earnedBadges}
            isSampleDemoMode={isSampleDemoMode}
            initialShareBadgeId={initialShareBadgeId}
            onConsumeInitialShareBadge={handleConsumeInitialShareBadge}
            onPodUpdated={handlePodUpdated}
            onOpenAthleteHandle={onOpenAthleteHandle}
            onStatusMessage={setStatusMsg}
          />

          {/* Lower 2-Column Open Hairline Split: Convergence Dot Plot | Shared Target Races */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
            {/* Left: Split Convergence Dot Plot */}
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-sm font-extrabold">
                {activePod.sharedWorkoutTitle || 'Shared workout splits'}
              </h2>
              {splitMembers.length > 0 ? (() => {
                const sW = isMobile ? 360 : 560;
                const sH = isMobile ? 204 : 220;
                const sL = isMobile ? 42 : 46;
                const sR = sW - (isMobile ? 12 : 20);
                const sPlotTop = 18;
                const sPlotBottom = sH - 34;
                const sPlotH = sPlotBottom - sPlotTop;
                const sStart = sL + (isMobile ? 14 : 20);
                const sSpan = Math.max(1, sR - sStart - (isMobile ? 8 : 20));
                const sFont = isMobile ? 11.5 : 10;
                return (
                <svg
                  data-testid="pods-split-convergence-svg"
                  viewBox={`0 0 ${sW} ${sH}`}
                  className="w-full h-auto"
                  role="img"
                  aria-label="Split convergence plot across reps"
                >
                  <defs>
                    <linearGradient id="mr-pod-lead-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#B83A24" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#B83A24" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {(isMobile ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((t) => {
                    const y = sPlotTop + t * sPlotH;
                    const paceVal = maxSplit - t * (maxSplit - minSplit);
                    return (
                      <g key={t}>
                        <line
                          x1={sL}
                          x2={sR}
                          y1={y}
                          y2={y}
                          className="stroke-[#E2DDD1] dark:stroke-[#2C312E]"
                        />
                        <text
                          x={sL - 6}
                          y={y + 4}
                          textAnchor="end"
                          fontSize={sFont}
                          fontFamily="JetBrains Mono, monospace"
                          className="fill-[#57544D] dark:fill-[#A39E93]"
                        >
                          {fmtSplitSecs(paceVal)}
                        </text>
                      </g>
                    );
                  })}
                  {Array.from({ length: maxReps }, (_, r) => {
                    const x = sStart + (r / Math.max(1, maxReps - 1)) * sSpan;
                    return (
                      <text
                        key={r}
                        x={x}
                        y={sH - 10}
                        textAnchor="middle"
                        fontSize={sFont}
                        fontFamily="JetBrains Mono, monospace"
                        className="fill-[#57544D] dark:fill-[#A39E93]"
                      >
                        {r + 1}
                      </text>
                    );
                  })}
                  {splitMembers.slice(0, 5).map((m, mi) => {
                    const color = SPLIT_COLORS[mi % SPLIT_COLORS.length];
                    const splits = m.sharedWorkoutSplitsSecs || [];
                    const pts = splits.map((s, ri) => ({
                      x: sStart + (ri / Math.max(1, maxReps - 1)) * sSpan,
                      y: sPlotTop + ((maxSplit - s) / Math.max(1, maxSplit - minSplit)) * sPlotH,
                    }));
                    const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
                    const areaD =
                      mi === 0 && pts.length >= 2
                        ? `${d} L${pts[pts.length - 1].x},${sPlotBottom} L${pts[0].x},${sPlotBottom} Z`
                        : '';
                    return (
                      <g key={m.memberId}>
                        {areaD && <path d={areaD} fill="url(#mr-pod-lead-grad)" />}
                        <path d={d} fill="none" stroke={color} strokeWidth={mi === 0 ? '2.5' : '2'} opacity="0.88" strokeLinecap="round" strokeLinejoin="round" />
                        {pts.map((p, pi) => (
                          <circle key={pi} cx={p.x} cy={p.y} r="4.5" fill={color}>
                            <title>
                              {m.displayName} · Rep {pi + 1}: {fmtSplitSecs(splits[pi])}
                            </title>
                          </circle>
                        ))}
                      </g>
                    );
                  })}
                </svg>
                );
              })() : (
                <p className="font-mono text-xs text-[#57544D] dark:text-[#A39E93]">
                  Sync a shared workout to compare rep splits visually.
                </p>
              )}
            </div>

            {/* Right: Shared Target Races w/ External Registration & Results Links */}
            <div className="lg:col-span-5 lg:border-l lg:border-[#CFC9BC] lg:dark:border-[#2C312E] lg:pl-8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold">Shared target races</h2>
                <button
                  type="button"
                  onClick={() => setShowAddRace((s) => !s)}
                  className="min-h-[44px] sm:min-h-[36px] px-2 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#B83A24] dark:text-[#D8FF2A] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Race</span>
                </button>
              </div>

              {showAddRace && (
                <form
                  onSubmit={handleAddRace}
                  className="space-y-2 pb-3 border-b border-[#CFC9BC] dark:border-[#2C312E]"
                >
                  <input
                    type="text"
                    required
                    placeholder="Race name"
                    value={raceForm.title}
                    onChange={(e) => setRaceForm((f) => ({ ...f, title: e.target.value }))}
                    className="w-full min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      value={raceForm.dateIso}
                      onChange={(e) => setRaceForm((f) => ({ ...f, dateIso: e.target.value }))}
                      className="min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
                    />
                    <input
                      type="text"
                      placeholder="5K / 26.2 mi"
                      value={raceForm.distanceLabel}
                      onChange={(e) => setRaceForm((f) => ({ ...f, distanceLabel: e.target.value }))}
                      className="min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
                    />
                  </div>
                  <input
                    type="url"
                    placeholder="Registration URL (https://...)"
                    value={raceForm.registrationUrl}
                    onChange={(e) => setRaceForm((f) => ({ ...f, registrationUrl: e.target.value }))}
                    className="w-full min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                  />
                  <input
                    type="url"
                    placeholder="Results URL (https://...)"
                    value={raceForm.resultsUrl}
                    onChange={(e) => setRaceForm((f) => ({ ...f, resultsUrl: e.target.value }))}
                    className="w-full min-h-[40px] px-2.5 rounded-lg bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-5 rounded-full bg-[#B83A24] text-white text-xs font-bold cursor-pointer"
                  >
                    Save Race
                  </button>
                </form>
              )}

              <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
                {activePod.targetRaces.map((r) => (
                  <div key={r.id} className="py-3 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold">{r.title}</span>
                      <span className="font-mono text-xs tabular-nums text-[#57544D] dark:text-[#A39E93] shrink-0">
                        {daysUntil(r.dateIso)}d · {r.racerHandles.length} racing
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                      <span className="text-[#57544D] dark:text-[#A39E93]">{r.distanceLabel}</span>
                      {r.registrationUrl && isValidExternalHttpsUrl(r.registrationUrl) && (
                        <a
                          href={r.registrationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`pod-race-register-${r.id}`}
                          className="inline-flex items-center gap-1 font-bold text-[#B83A24] dark:text-[#D8FF2A] hover:underline"
                        >
                          <span>Register</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {r.resultsUrl && isValidExternalHttpsUrl(r.resultsUrl) && (
                        <a
                          href={r.resultsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#1E4D36] dark:text-[#86EFAC] hover:underline"
                        >
                          <span>Results</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
