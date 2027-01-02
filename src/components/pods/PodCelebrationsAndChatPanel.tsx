import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  ThumbsUp,
  Trash2,
  Trophy,
  X,
} from '../icons/PhosphorIcons';
import type {
  CraftBadgeEvaluation,
  TrainingPodCelebration,
  TrainingPodCelebrationComment,
  TrainingPodCelebrationKind,
  TrainingPodChatMessage,
  TrainingPodCheer,
  TrainingPodCheerKind,
  TrainingPodRecord,
} from '../../types';
import { CraftBadgeEmblem } from '../trends/CraftBadgeEmblem';

export interface PodCelebrationsAndChatPanelProps {
  pod: TrainingPodRecord;
  currentMemberId: string;
  currentMemberName: string;
  currentMemberHandle?: string;
  earnedBadges: CraftBadgeEvaluation[];
  isSampleDemoMode?: boolean;
  initialShareBadgeId?: string | null;
  onConsumeInitialShareBadge?: () => void;
  onPodUpdated: (pod: TrainingPodRecord) => void;
  onOpenAthleteHandle?: (handle: string) => void;
  onStatusMessage?: (msg: string) => void;
}

const CHEER_META: Array<{
  kind: TrainingPodCheerKind;
  label: string;
  Icon: React.FC<{ className?: string; weight?: 'regular' | 'fill' | 'bold' }>;
}> = [
  { kind: 'KUDOS', label: 'Kudos', Icon: ThumbsUp },
  { kind: 'FIRE', label: 'Fire', Icon: Flame },
  { kind: 'TROPHY', label: 'Trophy', Icon: Trophy },
  { kind: 'CLAP', label: 'Nice', Icon: Sparkles },
];

const QUICK_CHEER_COMMENTS = ['Huge PR!', 'Well earned!', 'Next tier incoming'];

const KIND_LABELS: Record<TrainingPodCelebrationKind, string> = {
  BADGE_UNLOCK: 'Badge Unlocked',
  BADGE_TIER_UP: 'Tier Up',
  PR_MARK: 'New PR',
  MILESTONE: 'Milestone',
};

const AVATAR_TONES = [
  'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]',
  'bg-[#1E4D36] text-[#F6F3EC] dark:bg-[#86EFAC] dark:text-[#121413]',
  'bg-[#5B4B3A] text-[#F6F3EC] dark:bg-[#D4C3AE] dark:text-[#121413]',
  'bg-[#334155] text-[#F6F3EC] dark:bg-[#CBD5E1] dark:text-[#121413]',
  'bg-[#7C3A2E] text-[#F6F3EC] dark:bg-[#F0A899] dark:text-[#121413]',
];

function avatarToneClass(name: string): string {
  const hash = name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'AT'
  );
}

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return iso.slice(5, 10);
}

export const PodCelebrationsAndChatPanel: React.FC<PodCelebrationsAndChatPanelProps> = ({
  pod,
  currentMemberId,
  currentMemberName,
  currentMemberHandle,
  earnedBadges,
  isSampleDemoMode = false,
  initialShareBadgeId,
  onConsumeInitialShareBadge,
  onPodUpdated,
  onOpenAthleteHandle,
  onStatusMessage,
}) => {
  const [mobileTab, setMobileTab] = useState<'celebrations' | 'chat'>('celebrations');
  const [showShareForm, setShowShareForm] = useState(false);
  const [selectedBadgeId, setSelectedBadgeId] = useState<string>('custom');
  const [customTitle, setCustomTitle] = useState('');
  const [customMetric, setCustomMetric] = useState('');
  const [customKind, setCustomKind] = useState<TrainingPodCelebrationKind>('PR_MARK');
  const [shareNote, setShareNote] = useState('');
  const [isPostingShare, setIsPostingShare] = useState(false);

  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [highlightedCelebrationId, setHighlightedCelebrationId] = useState<string | null>(null);

  const [chatDraft, setChatDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<TrainingPodChatMessage | null>(null);
  const [quotedCelebration, setQuotedCelebration] = useState<TrainingPodCelebration | null>(null);
  const [isSendingChat, setIsSendingChat] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  const celebrations = useMemo(() => pod.celebrations || [], [pod.celebrations]);
  const messages = useMemo(() => pod.messages || [], [pod.messages]);
  const isCreator = pod.createdByUserId === currentMemberId;

  const myInitials = initialsOf(currentMemberName);

  // Pre-open share form when arriving from Badges -> "Celebrate in Pod"
  useEffect(() => {
    if (!initialShareBadgeId) return;
    setMobileTab('celebrations');
    setShowShareForm(true);
    setSelectedBadgeId(initialShareBadgeId);
    onConsumeInitialShareBadge?.();
  }, [initialShareBadgeId, onConsumeInitialShareBadge]);

  // Default to first earned badge when opening share form if nothing picked yet
  useEffect(() => {
    if (showShareForm && selectedBadgeId === 'custom' && earnedBadges.length > 0 && !customTitle) {
      setSelectedBadgeId(earnedBadges[0].def.id);
    }
  }, [showShareForm, selectedBadgeId, earnedBadges, customTitle]);

  // Light 15s polling for live crew chat & celebrations while visible
  useEffect(() => {
    if (isSampleDemoMode) return;
    let cancelled = false;
    const poll = () => {
      if (document.visibilityState !== 'visible') return;
      fetch(`/api/pods/${encodeURIComponent(pod.podId)}/chat`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data?.ok) return;
          const nextMessages = Array.isArray(data.messages) ? data.messages : [];
          const nextCels = Array.isArray(data.celebrations) ? data.celebrations : [];
          const sameLen =
            nextMessages.length === (pod.messages || []).length &&
            nextCels.length === (pod.celebrations || []).length;
          const sameTail =
            nextMessages[nextMessages.length - 1]?.id ===
              (pod.messages || [])[(pod.messages || []).length - 1]?.id &&
            nextCels[0]?.id === (pod.celebrations || [])[0]?.id;
          if (!sameLen || !sameTail) {
            onPodUpdated({ ...pod, messages: nextMessages, celebrations: nextCels });
          }
        })
        .catch(() => {
          // silent background refresh failure
        });
    };
    const id = window.setInterval(poll, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isSampleDemoMode, pod, onPodUpdated]);

  const scrollChatToBottom = () => {
    window.requestAnimationFrame(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    });
  };

  const renderMemberName = (
    name: string,
    handle?: string,
    className = 'text-sm font-bold text-[#121413] dark:text-[#F6F3EC]'
  ) => {
    if (handle) {
      return (
        <a
          href={`/athlete/${handle}`}
          onClick={(e) => {
            if (onOpenAthleteHandle) {
              e.preventDefault();
              onOpenAthleteHandle(handle);
            }
          }}
          className={`${className} hover:underline decoration-[#B83A24] underline-offset-2`}
        >
          {name}
        </a>
      );
    }
    return <span className={className}>{name}</span>;
  };

  const handleToggleCheer = async (
    celebration: TrainingPodCelebration,
    kind: TrainingPodCheerKind
  ) => {
    if (isSampleDemoMode) {
      const nextCheers: TrainingPodCheer[] = [...(celebration.cheers || [])];
      const idx = nextCheers.findIndex((c) => c.memberId === currentMemberId);
      if (idx >= 0 && nextCheers[idx].kind === kind) {
        nextCheers.splice(idx, 1);
      } else if (idx >= 0) {
        nextCheers[idx] = {
          memberId: currentMemberId,
          displayName: currentMemberName,
          kind,
          createdAt: new Date().toISOString(),
        };
      } else {
        nextCheers.push({
          memberId: currentMemberId,
          displayName: currentMemberName,
          kind,
          createdAt: new Date().toISOString(),
        });
      }
      onPodUpdated({
        ...pod,
        celebrations: celebrations.map((c) =>
          c.id === celebration.id ? { ...c, cheers: nextCheers } : c
        ),
      });
      return;
    }

    const resp = await fetch(
      `/api/pods/${encodeURIComponent(pod.podId)}/celebrations/${encodeURIComponent(
        celebration.id
      )}/cheer`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      onPodUpdated(data.pod);
    } else {
      onStatusMessage?.(data.error || 'Could not send cheer.');
    }
  };

  const handleAddComment = async (celebrationId: string, rawText?: string) => {
    const text = (rawText ?? commentDrafts[celebrationId] ?? '').trim();
    if (!text) return;

    if (isSampleDemoMode) {
      const newComment: TrainingPodCelebrationComment = {
        id: `cmt_demo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        authorMemberId: currentMemberId,
        authorName: currentMemberName,
        authorInitials: myInitials,
        authorHandle: currentMemberHandle,
        text,
        createdAt: new Date().toISOString(),
      };
      onPodUpdated({
        ...pod,
        celebrations: celebrations.map((c) =>
          c.id === celebrationId ? { ...c, comments: [...(c.comments || []), newComment] } : c
        ),
      });
      setCommentDrafts((prev) => ({ ...prev, [celebrationId]: '' }));
      setExpandedComments((prev) => ({ ...prev, [celebrationId]: true }));
      return;
    }

    const resp = await fetch(
      `/api/pods/${encodeURIComponent(pod.podId)}/celebrations/${encodeURIComponent(
        celebrationId
      )}/comments`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      onPodUpdated(data.pod);
      setCommentDrafts((prev) => ({ ...prev, [celebrationId]: '' }));
      setExpandedComments((prev) => ({ ...prev, [celebrationId]: true }));
    } else {
      onStatusMessage?.(data.error || 'Could not post comment.');
    }
  };

  const handleDeleteComment = async (celebrationId: string, commentId: string) => {
    if (isSampleDemoMode) {
      onPodUpdated({
        ...pod,
        celebrations: celebrations.map((c) =>
          c.id === celebrationId
            ? { ...c, comments: (c.comments || []).filter((cm) => cm.id !== commentId) }
            : c
        ),
      });
      return;
    }
    const resp = await fetch(
      `/api/pods/${encodeURIComponent(pod.podId)}/celebrations/${encodeURIComponent(
        celebrationId
      )}/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE', credentials: 'include' }
    );
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      onPodUpdated(data.pod);
    } else {
      onStatusMessage?.(data.error || 'Could not delete comment.');
    }
  };

  const handlePostCelebration = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenBadge =
      selectedBadgeId !== 'custom'
        ? earnedBadges.find((b) => b.def.id === selectedBadgeId) || null
        : null;

    const payload = chosenBadge
      ? {
          kind:
            chosenBadge.def.category === 'BREAKTHROUGHS_PRS'
              ? ('PR_MARK' as const)
              : chosenBadge.tier && chosenBadge.tier >= 2
                ? ('BADGE_TIER_UP' as const)
                : ('BADGE_UNLOCK' as const),
          badgeId: chosenBadge.def.id,
          badgeName: chosenBadge.def.name,
          emblemKind: chosenBadge.def.emblemKind,
          accentHex: chosenBadge.def.accentHex,
          tier: chosenBadge.tier,
          tierLabel: chosenBadge.tierLabel,
          metricHighlight: chosenBadge.metricHighlight,
          note: shareNote.trim() || undefined,
        }
      : {
          kind: customKind,
          badgeName: customTitle.trim(),
          emblemKind: 'TROPHY_PR' as const,
          accentHex: '#D8FF2A',
          tier: 2 as const,
          metricHighlight: customMetric.trim() || undefined,
          note: shareNote.trim() || undefined,
        };

    if (!payload.badgeName || payload.badgeName.length < 2) {
      onStatusMessage?.('Choose a badge or enter a milestone name.');
      return;
    }

    setIsPostingShare(true);
    try {
      if (isSampleDemoMode) {
        const nowIso = new Date().toISOString();
        const newCel: TrainingPodCelebration = {
          id: `cel_demo_${Date.now()}`,
          memberId: currentMemberId,
          memberName: currentMemberName,
          memberInitials: myInitials,
          memberHandle: currentMemberHandle,
          ...payload,
          createdAt: nowIso,
          cheers: [],
          comments: [],
        };
        onPodUpdated({
          ...pod,
          celebrations: [newCel, ...celebrations],
          members: pod.members.map((m) =>
            m.memberId === currentMemberId
              ? {
                  ...m,
                  latestStamp: payload.kind === 'PR_MARK' ? 'Track PR' : payload.badgeName.slice(0, 24),
                  recentBadgeHighlight: {
                    badgeId: payload.badgeId || newCel.id,
                    badgeName: payload.badgeName,
                    emblemKind: payload.emblemKind || 'TROPHY_PR',
                    accentHex: payload.accentHex || '#D8FF2A',
                    tier: payload.tier,
                    tierLabel: payload.tierLabel,
                    metricHighlight: payload.metricHighlight,
                    unlockedAtIso: nowIso,
                  },
                }
              : m
          ),
        });
        setShowShareForm(false);
        setShareNote('');
        setCustomTitle('');
        setCustomMetric('');
        return;
      }

      const resp = await fetch(`/api/pods/${encodeURIComponent(pod.podId)}/celebrations`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.pod) {
        onPodUpdated(data.pod);
        setShowShareForm(false);
        setShareNote('');
        setCustomTitle('');
        setCustomMetric('');
      } else {
        onStatusMessage?.(data.error || 'Could not share celebration.');
      }
    } finally {
      setIsPostingShare(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    setIsSendingChat(true);
    try {
      if (isSampleDemoMode) {
        const msg: TrainingPodChatMessage = {
          id: `msg_demo_${Date.now()}`,
          authorMemberId: currentMemberId,
          authorName: currentMemberName,
          authorInitials: myInitials,
          authorHandle: currentMemberHandle,
          text,
          ...(replyTarget
            ? {
                replyToId: replyTarget.id,
                replyToAuthor: replyTarget.authorName,
                replyToExcerpt: replyTarget.text.slice(0, 80),
              }
            : {}),
          ...(quotedCelebration ? { celebrationRefId: quotedCelebration.id } : {}),
          reactions: {},
          createdAt: new Date().toISOString(),
        };
        onPodUpdated({ ...pod, messages: [...messages, msg] });
        setChatDraft('');
        setReplyTarget(null);
        setQuotedCelebration(null);
        scrollChatToBottom();
        return;
      }

      const resp = await fetch(`/api/pods/${encodeURIComponent(pod.podId)}/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          replyToId: replyTarget?.id,
          celebrationRefId: quotedCelebration?.id,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.pod) {
        onPodUpdated(data.pod);
        setChatDraft('');
        setReplyTarget(null);
        setQuotedCelebration(null);
        scrollChatToBottom();
      } else {
        onStatusMessage?.(data.error || 'Could not send message.');
      }
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleToggleChatReaction = async (msg: TrainingPodChatMessage, kind: TrainingPodCheerKind) => {
    if (isSampleDemoMode) {
      const nextReactions: Record<string, string[]> = { ...(msg.reactions || {}) };
      const set = new Set(nextReactions[kind] || []);
      if (set.has(currentMemberId)) set.delete(currentMemberId);
      else set.add(currentMemberId);
      if (set.size > 0) nextReactions[kind] = [...set];
      else delete nextReactions[kind];
      onPodUpdated({
        ...pod,
        messages: messages.map((m) => (m.id === msg.id ? { ...m, reactions: nextReactions } : m)),
      });
      return;
    }

    const resp = await fetch(
      `/api/pods/${encodeURIComponent(pod.podId)}/chat/${encodeURIComponent(msg.id)}/react`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      onPodUpdated(data.pod);
    }
  };

  const handleDeleteChat = async (messageId: string) => {
    if (isSampleDemoMode) {
      onPodUpdated({ ...pod, messages: messages.filter((m) => m.id !== messageId) });
      return;
    }
    const resp = await fetch(
      `/api/pods/${encodeURIComponent(pod.podId)}/chat/${encodeURIComponent(messageId)}`,
      { method: 'DELETE', credentials: 'include' }
    );
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.pod) {
      onPodUpdated(data.pod);
    } else {
      onStatusMessage?.(data.error || 'Could not delete message.');
    }
  };

  const jumpToCelebration = (celId: string) => {
    setMobileTab('celebrations');
    setHighlightedCelebrationId(celId);
    window.setTimeout(() => {
      const el = document.querySelector(`[data-testid="pod-celebration-${celId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    window.setTimeout(() => setHighlightedCelebrationId(null), 2200);
  };

  return (
    <section
      data-testid="pod-social-panel"
      className="space-y-4 pt-2 border-t border-[#CFC9BC] dark:border-[#2C312E]"
    >
      {/* Mobile 2-Tab Switcher (< lg) */}
      <div className="flex lg:hidden items-center gap-2 pt-2">
        <button
          type="button"
          data-testid="pod-mobile-tab-celebrations"
          aria-pressed={mobileTab === 'celebrations'}
          onClick={() => setMobileTab('celebrations')}
          className={`flex-1 min-h-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
            mobileTab === 'celebrations'
              ? 'bg-[#121413] text-[#D8FF2A] border-[#121413] dark:bg-[#D8FF2A] dark:text-[#121413] dark:border-[#D8FF2A]'
              : 'bg-transparent border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>Celebrations ({celebrations.length})</span>
        </button>
        <button
          type="button"
          data-testid="pod-mobile-tab-chat"
          aria-pressed={mobileTab === 'chat'}
          onClick={() => {
            setMobileTab('chat');
            scrollChatToBottom();
          }}
          className={`flex-1 min-h-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
            mobileTab === 'chat'
              ? 'bg-[#121413] text-[#D8FF2A] border-[#121413] dark:bg-[#D8FF2A] dark:text-[#121413] dark:border-[#D8FF2A]'
              : 'bg-transparent border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Crew Chat ({messages.length})</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
        {/* Left 7 Columns: Badge & PR Celebrations Feed */}
        <div
          data-testid="pod-celebrations-feed"
          className={`lg:col-span-7 space-y-3 ${
            mobileTab === 'celebrations' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold">Badge &amp; PR Celebrations</h2>
              <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                Cheer teammates&rsquo; new medals, tier upgrades, and breakthroughs
              </p>
            </div>
            <button
              type="button"
              data-testid="pod-share-celebration-btn"
              onClick={() => setShowShareForm((s) => !s)}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Share Badge / PR</span>
            </button>
          </div>

          {showShareForm && (
            <form
              data-testid="pod-share-celebration-form"
              onSubmit={handlePostCelebration}
              className="p-3.5 rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
                  Celebrate an achievement with your crew
                </span>
                <button
                  type="button"
                  aria-label="Close share form"
                  onClick={() => setShowShareForm(false)}
                  className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {earnedBadges.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {earnedBadges.slice(0, 10).map((b) => {
                    const active = selectedBadgeId === b.def.id;
                    return (
                      <button
                        key={b.def.id}
                        type="button"
                        data-testid={`pod-share-pick-${b.def.id}`}
                        onClick={() => setSelectedBadgeId(b.def.id)}
                        className={`shrink-0 min-h-[44px] px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-2 text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#121413] text-[#F6F3EC] border-[#121413] dark:bg-[#D8FF2A]/15 dark:border-[#D8FF2A]'
                            : 'bg-white dark:bg-[#131614] border-[#CFC9BC] dark:border-[#2C312E]'
                        }`}
                      >
                        <CraftBadgeEmblem
                          kind={b.def.emblemKind}
                          accentHex={b.def.accentHex}
                          unlocked={true}
                          tier={b.tier}
                          showTierPip={false}
                          size={26}
                        />
                        <div className="max-w-[140px]">
                          <div className="text-xs font-bold truncate">{b.def.name}</div>
                          <div
                            className={`font-mono text-[10px] truncate ${
                              active ? 'text-[#D8FF2A]' : 'text-[#57544D] dark:text-[#A39E93]'
                            }`}
                          >
                            {b.metricHighlight || b.tierLabel || 'Earned'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSelectedBadgeId('custom')}
                    className={`shrink-0 min-h-[44px] px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                      selectedBadgeId === 'custom'
                        ? 'bg-[#121413] text-[#D8FF2A] border-[#121413] dark:border-[#D8FF2A]'
                        : 'bg-white dark:bg-[#131614] border-[#CFC9BC] dark:border-[#2C312E]'
                    }`}
                  >
                    + Custom PR
                  </button>
                </div>
              )}

              {selectedBadgeId === 'custom' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Milestone or PR title (e.g. Sub-6 Mile)"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="sm:col-span-2 min-h-[44px] sm:min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                  />
                  <select
                    value={customKind}
                    onChange={(e) => setCustomKind(e.target.value as TrainingPodCelebrationKind)}
                    aria-label="Celebration type"
                    className="min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
                  >
                    <option value="PR_MARK">New PR</option>
                    <option value="BADGE_UNLOCK">Badge</option>
                    <option value="BADGE_TIER_UP">Tier Up</option>
                    <option value="MILESTONE">Milestone</option>
                  </select>
                  <input
                    type="text"
                    maxLength={64}
                    placeholder="Result or mark (optional, e.g. 5:54)"
                    value={customMetric}
                    onChange={(e) => setCustomMetric(e.target.value)}
                    className="sm:col-span-3 min-h-[44px] sm:min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs font-mono"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  data-testid="pod-share-celebration-note"
                  maxLength={240}
                  placeholder="Add a quick note (e.g., Closed the last 400 in 69s)"
                  value={shareNote}
                  onChange={(e) => setShareNote(e.target.value)}
                  className="flex-1 min-h-[44px] sm:min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                />
                <button
                  type="submit"
                  data-testid="pod-share-celebration-submit"
                  disabled={isPostingShare}
                  className="min-h-[44px] sm:min-h-[38px] px-5 rounded-full bg-[#121413] dark:bg-[#D8FF2A] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {isPostingShare ? 'Posting…' : 'Post to Crew'}
                </button>
              </div>
            </form>
          )}

          {celebrations.length === 0 ? (
            <div className="py-8 px-4 border-y border-[#CFC9BC] dark:border-[#2C312E] text-center space-y-1.5">
              <Trophy className="w-6 h-6 mx-auto text-[#57544D] dark:text-[#A39E93]" />
              <p className="text-sm font-bold">No celebrations posted yet</p>
              <p className="text-xs text-[#57544D] dark:text-[#A39E93]">
                Share a new badge or PR above so your crew can drop kudos and cheer you on.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-y border-[#CFC9BC] dark:border-[#2C312E]">
              {celebrations.map((c, idx) => {
                const cheers = c.cheers || [];
                const comments = c.comments || [];
                const myCheer = cheers.find((ch) => ch.memberId === currentMemberId);
                const isExpanded =
                  expandedComments[c.id] !== undefined
                    ? expandedComments[c.id]
                    : idx < 2 || comments.length > 0;
                const isHighlighted = highlightedCelebrationId === c.id;

                return (
                  <article
                    key={c.id}
                    data-testid={`pod-celebration-${c.id}`}
                    className={`py-4 space-y-3 transition-colors ${
                      isHighlighted
                        ? 'bg-[#D8FF2A]/15 -mx-2 px-2 rounded-lg'
                        : ''
                    }`}
                  >
                    {/* Header row */}
                    <div className="flex items-start gap-3">
                      <div className="shrink-0 pt-0.5">
                        <CraftBadgeEmblem
                          kind={c.emblemKind || 'TROPHY_PR'}
                          accentHex={c.accentHex || '#D8FF2A'}
                          unlocked={true}
                          tier={c.tier}
                          showTierPip={Boolean(c.tier && c.tier >= 2)}
                          size={48}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {renderMemberName(c.memberName, c.memberHandle)}
                          <span className="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase tracking-[0.04em] bg-[#1E4D36]/12 text-[#1E4D36] dark:bg-[#1E4D36]/40 dark:text-[#86EFAC]">
                            {KIND_LABELS[c.kind] || 'Milestone'}
                          </span>
                          <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums ml-auto">
                            {formatRelativeTime(c.createdAt)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-extrabold text-[#121413] dark:text-[#F6F3EC]">
                            {c.badgeName}
                          </span>
                          {c.tierLabel && (
                            <span className="font-mono text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">
                              {c.tierLabel}
                            </span>
                          )}
                          {c.metricHighlight && (
                            <span className="font-mono text-xs font-bold text-[#B83A24] dark:text-[#D8FF2A] tabular-nums">
                              {c.metricHighlight}
                            </span>
                          )}
                        </div>
                        {c.note && (
                          <p className="text-xs leading-relaxed text-[#2C2A26] dark:text-[#DDD7CB] break-words">
                            {c.note}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Strava-style Cheer & Action Bar */}
                    <div className="flex flex-wrap items-center gap-1.5 sm:pl-[60px]">
                      {CHEER_META.map(({ kind, label, Icon }) => {
                        const group = cheers.filter((ch) => ch.kind === kind);
                        const active = myCheer?.kind === kind;
                        const namesTitle =
                          group.length > 0
                            ? `${label}: ${group.map((g) => g.displayName).join(', ')}`
                            : `Give ${label}`;
                        return (
                          <button
                            key={kind}
                            type="button"
                            title={namesTitle}
                            data-testid={
                              kind === 'KUDOS'
                                ? `pod-celebration-kudos-${c.id}`
                                : `pod-celebration-cheer-${kind.toLowerCase()}-${c.id}`
                            }
                            aria-pressed={active}
                            onClick={() => void handleToggleCheer(c, kind)}
                            className={`min-h-[44px] sm:min-h-[32px] px-2.5 rounded-full border font-mono text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              active
                                ? kind === 'KUDOS'
                                  ? 'bg-[#B83A24] text-white border-[#B83A24]'
                                  : 'bg-[#121413] text-[#D8FF2A] border-[#121413] dark:bg-[#D8FF2A] dark:text-[#121413] dark:border-[#D8FF2A]'
                                : 'bg-transparent border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] hover:border-[#121413] dark:hover:border-[#F6F3EC]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" weight={active ? 'fill' : 'regular'} />
                            <span>{kind === 'KUDOS' ? label : ''}</span>
                            {group.length > 0 && (
                              <span className="tabular-nums">{group.length}</span>
                            )}
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedComments((prev) => ({ ...prev, [c.id]: !isExpanded }))
                        }
                        className="min-h-[44px] sm:min-h-[32px] px-2.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93] inline-flex items-center gap-1 cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{comments.length}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setQuotedCelebration(c);
                          setReplyTarget(null);
                          setMobileTab('chat');
                          window.setTimeout(() => chatInputRef.current?.focus(), 80);
                        }}
                        className="min-h-[44px] sm:min-h-[32px] px-2.5 rounded-full font-mono text-[11px] font-bold text-[#1E4D36] dark:text-[#86EFAC] hover:underline cursor-pointer ml-auto"
                      >
                        Quote in Chat
                      </button>
                    </div>

                    {/* Inline Comments Thread */}
                    {isExpanded && (
                      <div className="sm:pl-[60px] space-y-2.5">
                        {comments.length > 0 && (
                          <div className="space-y-2 pl-3 border-l-2 border-[#CFC9BC] dark:border-[#2C312E]">
                            {comments.map((cm) => {
                              const canDel = cm.authorMemberId === currentMemberId || isCreator;
                              return (
                                <div key={cm.id} className="flex items-start gap-2 group">
                                  <span
                                    className={`w-6 h-6 rounded-full font-mono text-[9px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5 ${avatarToneClass(
                                      cm.authorName
                                    )}`}
                                  >
                                    {cm.authorInitials}
                                  </span>
                                  <div className="min-w-0 flex-1 text-xs leading-snug">
                                    <div className="flex flex-wrap items-baseline gap-x-2">
                                      {renderMemberName(
                                        cm.authorName,
                                        cm.authorHandle,
                                        'font-bold text-[#121413] dark:text-[#F6F3EC]'
                                      )}
                                      <span className="font-mono text-[10px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                                        {formatRelativeTime(cm.createdAt)}
                                      </span>
                                    </div>
                                    <p className="text-[#2C2A26] dark:text-[#E5E0D6] break-words mt-0.5">
                                      {cm.text}
                                    </p>
                                  </div>
                                  {canDel && (
                                    <button
                                      type="button"
                                      aria-label="Delete comment"
                                      onClick={() => void handleDeleteComment(c.id, cm.id)}
                                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-full text-[#57544D] hover:text-[#B83A24] opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleAddComment(c.id);
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            maxLength={300}
                            data-testid={`pod-celebration-comment-input-${c.id}`}
                            placeholder="Write a comment…"
                            value={commentDrafts[c.id] || ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            className="flex-1 min-w-0 min-h-[44px] sm:min-h-[36px] px-3 rounded-full bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-xs"
                          />
                          <button
                            type="submit"
                            data-testid={`pod-celebration-comment-submit-${c.id}`}
                            disabled={!(commentDrafts[c.id] || '').trim()}
                            className="min-h-[44px] sm:min-h-[36px] px-4 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
                          >
                            Comment
                          </button>
                        </form>

                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_CHEER_COMMENTS.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => void handleAddComment(c.id, chip)}
                              className="min-h-[32px] px-2.5 rounded-full border border-dashed border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[10px] font-semibold text-[#57544D] dark:text-[#A39E93] hover:border-[#B83A24] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 5 Columns: Pod Crew Chat */}
        <div
          data-testid="pod-crew-chat"
          className={`lg:col-span-5 lg:border-l lg:border-[#CFC9BC] lg:dark:border-[#2C312E] lg:pl-8 flex flex-col space-y-3 ${
            mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold">Crew Chat</h2>
              <p className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {pod.members.length} members · private 18+ thread
              </p>
            </div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[#1E4D36] dark:text-[#86EFAC]">
              15s live
            </span>
          </div>

          <div
            ref={chatScrollRef}
            className="flex-1 min-h-[260px] max-h-[460px] overflow-y-auto border-y border-[#CFC9BC] dark:border-[#2C312E] divide-y divide-[#E2DDD1] dark:divide-[#242826] pr-1"
          >
            {messages.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-1.5">
                <MessageSquare className="w-6 h-6 mx-auto text-[#57544D] dark:text-[#A39E93]" />
                <p className="text-xs font-bold">Start the crew thread</p>
                <p className="text-xs text-[#57544D] dark:text-[#A39E93]">
                  Coordinate long runs, workout times, or celebrate a big weekend race.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isSelf = msg.authorMemberId === currentMemberId;
                const canDel = isSelf || isCreator;
                const refCel = msg.celebrationRefId
                  ? celebrations.find((c) => c.id === msg.celebrationRefId)
                  : undefined;
                const reactions = msg.reactions || {};

                return (
                  <div key={msg.id} className="py-3 space-y-1.5">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`w-7 h-7 rounded-full font-mono text-[10px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5 ${avatarToneClass(
                          msg.authorName
                        )}`}
                      >
                        {msg.authorInitials}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="min-w-0 truncate">
                            {renderMemberName(
                              msg.authorName,
                              msg.authorHandle,
                              'text-xs font-bold text-[#121413] dark:text-[#F6F3EC]'
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-[#57544D] dark:text-[#A39E93] tabular-nums shrink-0">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                        </div>

                        {msg.replyToAuthor && msg.replyToExcerpt && (
                          <div className="pl-2.5 border-l-2 border-[#B83A24] text-[11px] text-[#57544D] dark:text-[#A39E93] truncate">
                            <span className="font-semibold">{msg.replyToAuthor}:</span>{' '}
                            {msg.replyToExcerpt}
                          </div>
                        )}

                        {refCel && (
                          <button
                            type="button"
                            onClick={() => jumpToCelebration(refCel.id)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] flex items-center gap-2 cursor-pointer hover:border-[#B83A24] transition-colors"
                          >
                            <CraftBadgeEmblem
                              kind={refCel.emblemKind || 'TROPHY_PR'}
                              accentHex={refCel.accentHex || '#D8FF2A'}
                              unlocked={true}
                              tier={refCel.tier}
                              showTierPip={false}
                              size={24}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold truncate">
                                {refCel.memberName} · {refCel.badgeName}
                              </div>
                              {refCel.metricHighlight && (
                                <div className="font-mono text-[10px] text-[#B83A24] dark:text-[#D8FF2A]">
                                  {refCel.metricHighlight}
                                </div>
                              )}
                            </div>
                          </button>
                        )}

                        <p className="text-[13px] leading-snug text-[#121413] dark:text-[#F6F3EC] break-words whitespace-pre-wrap">
                          {msg.text}
                        </p>

                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget(msg);
                              setQuotedCelebration(null);
                              chatInputRef.current?.focus();
                            }}
                            className="min-h-[32px] px-2 rounded-full font-mono text-[10px] font-semibold text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer"
                          >
                            Reply
                          </button>
                          {CHEER_META.map(({ kind, Icon }) => {
                            const list = reactions[kind] || [];
                            const active = list.includes(currentMemberId);
                            return (
                              <button
                                key={kind}
                                type="button"
                                aria-label={`React ${kind}`}
                                aria-pressed={active}
                                onClick={() => void handleToggleChatReaction(msg, kind)}
                                className={`min-h-[32px] px-1.5 rounded-full inline-flex items-center gap-0.5 font-mono text-[10px] cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[#B83A24]/15 text-[#B83A24] dark:bg-[#D8FF2A]/20 dark:text-[#D8FF2A] font-bold'
                                    : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/5 dark:hover:bg-white/10'
                                }`}
                              >
                                <Icon className="w-3 h-3" weight={active ? 'fill' : 'regular'} />
                                {list.length > 0 && (
                                  <span className="tabular-nums">{list.length}</span>
                                )}
                              </button>
                            );
                          })}
                          {canDel && (
                            <button
                              type="button"
                              aria-label="Delete message"
                              onClick={() => void handleDeleteChat(msg.id)}
                              className="min-h-[32px] min-w-[28px] inline-flex items-center justify-center rounded-full text-[#57544D] hover:text-[#B83A24] cursor-pointer ml-auto"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Active Reply / Quote Banner */}
          {(replyTarget || quotedCelebration) && (
            <div className="px-3 py-2 rounded-lg bg-[#EDE9DF] dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 truncate">
                {replyTarget ? (
                  <>
                    <span className="font-bold">Replying to {replyTarget.authorName}:</span>{' '}
                    <span className="text-[#57544D] dark:text-[#A39E93]">
                      {replyTarget.text.slice(0, 60)}
                    </span>
                  </>
                ) : quotedCelebration ? (
                  <>
                    <span className="font-bold">Celebrating {quotedCelebration.memberName}:</span>{' '}
                    <span className="text-[#57544D] dark:text-[#A39E93]">
                      {quotedCelebration.badgeName}
                    </span>
                  </>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Dismiss reply"
                onClick={() => {
                  setReplyTarget(null);
                  setQuotedCelebration(null);
                }}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-full cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Chat Composer */}
          <form onSubmit={handleSendChat} className="flex gap-2">
            <input
              ref={chatInputRef}
              type="text"
              data-testid="pod-chat-input"
              maxLength={500}
              placeholder="Message your crew…"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-full bg-white dark:bg-[#131614] border border-[#CFC9BC] dark:border-[#2C312E] text-sm"
            />
            <button
              type="submit"
              data-testid="pod-chat-send-btn"
              disabled={isSendingChat || !chatDraft.trim()}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] px-4 rounded-full bg-[#B83A24] hover:bg-[#9E2E1A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
