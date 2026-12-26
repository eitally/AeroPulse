import React, { useEffect, useRef, useState } from 'react';
import type { QueuedChatOutboxMessage } from '../../../utils/chatOutbox';
import type {
  TeamMessageChannelScope,
  TeamMessageRecord,
  TeamSummaryWithRole,
} from '../../../types';
import {
  Check,
  Copy,
  Flag,
  Plus,
  RefreshCw,
  Send,
  Users,
  WifiOff,
  X,
} from '../../icons/PhosphorIcons';
import { CommsReadReceiptPopover } from '../CommsHubSecondaryTabs';
import {
  COACH_QUICK_TEMPLATES,
  formatMsgTimestamp,
  formatTeamRoleLabel,
} from './teamMessagingHelpers';

interface TeamMessagingFeedAndComposerProps {
  activeTeam: TeamSummaryWithRole;
  isStaff: boolean;
  activeScope: TeamMessageChannelScope;
  queuedOfflineMessages: QueuedChatOutboxMessage[];
  visibleMessages: TeamMessageRecord[];
  visibleQueuedMessages: QueuedChatOutboxMessage[];
  flushingOutbox: boolean;
  onFlushAllOutbox: () => void;
  openReceiptMsgId: string | null;
  setOpenReceiptMsgId: (id: string | null) => void;
  copiedMsgId: string | null;
  onAck: (msgId: string) => void;
  onCopyRemindMessage: (msg: TeamMessageRecord) => void;
  onFlag: (msgId: string) => void;
  retryingId: string | null;
  onRetryQueuedMessage: (item: QueuedChatOutboxMessage) => void;
  queuedOfflineBadgeLabel: string;
  draftBody: string;
  setDraftBody: (body: string) => void;
  sending: boolean;
  statusError: string | null;
  statusInfo: string | null;
  onSend: (e: React.FormEvent) => void;
}

export const TeamMessagingFeedAndComposer: React.FC<TeamMessagingFeedAndComposerProps> = ({
  activeTeam,
  isStaff,
  activeScope,
  queuedOfflineMessages,
  visibleMessages,
  visibleQueuedMessages,
  flushingOutbox,
  onFlushAllOutbox,
  openReceiptMsgId,
  setOpenReceiptMsgId,
  copiedMsgId,
  onAck,
  onCopyRemindMessage,
  onFlag,
  retryingId,
  onRetryQueuedMessage,
  queuedOfflineBadgeLabel,
  draftBody,
  setDraftBody,
  sending,
  statusError,
  statusInfo,
  onSend,
}) => {
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [openMenuMsgId, setOpenMenuMsgId] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (!draftBody) {
      el.style.height = '44px';
      return;
    }
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 112)}px`;
  }, [draftBody]);

  const composerPlaceholder =
    activeScope === 'DIRECT_TRANSPARENT'
      ? isStaff
        ? 'Note to athlete (Parent CC)...'
        : 'Message coach (Parent CC)...'
      : activeScope === 'PARENTS_ONLY'
        ? 'Message parents & staff (hidden from athletes)...'
        : 'Message team...';

  return (
    <>
      {queuedOfflineMessages.length > 0 && (
        <div
          data-testid="comms-outbox-queued-banner"
          className="shrink-0 px-4 py-2 bg-amber-50 dark:bg-amber-950/35 border-b border-amber-600/25 flex items-center justify-between gap-2 text-2xs font-mono text-amber-950 dark:text-amber-100"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold min-w-0">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {queuedOfflineMessages.length} queued offline (saved locally)
            </span>
          </span>
          <button
            type="button"
            data-testid="comms-outbox-retry-btn"
            disabled={flushingOutbox}
            onClick={onFlushAllOutbox}
            className="shrink-0 min-h-[44px] sm:min-h-[34px] px-3.5 rounded-full bg-amber-700 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{flushingOutbox ? 'Syncing…' : 'Sync All'}</span>
          </button>
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 min-h-[180px] overflow-y-auto px-4 py-3.5 space-y-2.5 bg-[var(--mr-wb-inset)]/40">
        {visibleMessages.length === 0 && visibleQueuedMessages.length === 0 ? (
          <div className="rounded-xl bg-[var(--mr-wb-surface)] p-4 text-[13px] text-ap-muted dark:text-ap-muted-dark">
            No messages in this channel yet. Post a reminder or update below.
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const ackCount = msg.acknowledgedByMembershipIds?.length || 0;
            const alreadyAcked = msg.acknowledgedByMembershipIds?.includes(activeTeam.myMembershipId);
            const receiptOpen = openReceiptMsgId === msg.id;
            const senderRoleLabel =
              activeTeam.memberships.find((m) => m.membershipId === msg.senderMembershipId)
                ?.coachSpecialtyTitle || formatTeamRoleLabel(msg.senderRole);
            const hasMetadata =
              Boolean(msg.guardianCcApplied) ||
              (msg.emailFallbackCount || 0) > 0 ||
              Boolean(msg.isEmergencyOverride) ||
              Boolean(msg.flaggedForAdminReview);

            return (
              <article
                key={msg.id}
                data-testid={`team-msg-item-${msg.id}`}
                className={`rounded-xl px-3.5 py-3 space-y-2 transition-colors ${
                  msg.flaggedForAdminReview
                    ? 'bg-rose-500/8 dark:bg-rose-500/12'
                    : 'bg-[var(--mr-wb-surface)]'
                }`}
              >
                <header className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0 flex-1 text-[13px] leading-snug">
                    <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                      {msg.senderName}
                    </span>
                    <span className="text-2xs text-ap-muted dark:text-ap-muted-dark ml-1.5">
                      · {senderRoleLabel}
                    </span>
                    {msg.targetAthleteName && (
                      <span className="text-2xs font-medium text-ap-ink/80 dark:text-ap-chalk/80 ml-1">
                        → {msg.targetAthleteName}
                      </span>
                    )}
                  </div>
                  <time className="shrink-0 font-mono tabular-nums text-2xs text-ap-muted dark:text-ap-muted-dark">
                    {formatMsgTimestamp(msg.createdAt)}
                  </time>
                </header>

                <p className="text-[13.5px] leading-relaxed text-ap-ink dark:text-ap-chalk break-words">
                  {msg.body}
                </p>

                {hasMetadata && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xs font-mono">
                    {msg.guardianCcApplied && (
                      <span className="ap-ink-emerald font-medium">Parent copied ✓</span>
                    )}
                    {(msg.emailFallbackCount || 0) > 0 && (
                      <span className="text-ap-muted dark:text-ap-muted-dark">
                        Push + Email ({msg.emailFallbackCount})
                      </span>
                    )}
                    {msg.isEmergencyOverride && (
                      <span className="px-2 py-0.5 rounded-full ap-status-caution font-semibold">
                        Emergency
                      </span>
                    )}
                    {msg.flaggedForAdminReview && (
                      <span className="px-2 py-0.5 rounded-full ap-status-strained font-semibold">
                        Flagged
                      </span>
                    )}
                  </div>
                )}

                <footer className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--mr-wb-hairline)]">
                  <button
                    type="button"
                    data-testid={`msg-ack-btn-${msg.id}`}
                    onClick={() => onAck(msg.id)}
                    className={`min-h-[44px] sm:min-h-[32px] px-3 rounded-full text-2xs font-mono font-semibold tabular-nums inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      alreadyAcked
                        ? 'ap-status-prime'
                        : 'bg-[var(--mr-wb-inset)] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-ap-ink dark:text-ap-chalk'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Got It ({ackCount})</span>
                  </button>

                  {(isStaff || !msg.flaggedForAdminReview) && (
                    <div className="relative">
                      <button
                        type="button"
                        data-testid={`msg-actions-menu-btn-${msg.id}`}
                        aria-label="More message actions"
                        aria-expanded={openMenuMsgId === msg.id}
                        onClick={() =>
                          setOpenMenuMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] px-2 text-sm font-bold text-ap-muted dark:text-ap-muted-dark inline-flex items-center justify-center cursor-pointer"
                      >
                        ⋯
                      </button>

                      {openMenuMsgId === msg.id && (
                        <div
                          role="menu"
                          className="absolute right-0 bottom-full mb-1 z-20 min-w-[168px] rounded-xl border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] shadow-lg p-1.5 space-y-0.5"
                        >
                          {isStaff && (
                            <button
                              type="button"
                              role="menuitem"
                              data-testid={`msg-read-receipts-btn-${msg.id}`}
                              aria-expanded={receiptOpen}
                              onClick={() => {
                                setOpenReceiptMsgId(receiptOpen ? null : msg.id);
                                setOpenMenuMsgId(null);
                              }}
                              className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-lg text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5 shrink-0" />
                              <span>Receipts</span>
                            </button>
                          )}
                          {isStaff && (
                            <button
                              type="button"
                              role="menuitem"
                              data-testid={`msg-copy-remind-btn-${msg.id}`}
                              onClick={() => {
                                onCopyRemindMessage(msg);
                                setOpenMenuMsgId(null);
                              }}
                              className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-lg text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                              <span>{copiedMsgId === msg.id ? 'Copied ✓' : 'Copy Remind'}</span>
                            </button>
                          )}
                          {!msg.flaggedForAdminReview && (
                            <button
                              type="button"
                              role="menuitem"
                              data-testid={`msg-flag-btn-${msg.id}`}
                              onClick={() => {
                                onFlag(msg.id);
                                setOpenMenuMsgId(null);
                              }}
                              className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-lg text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Flag className="w-3.5 h-3.5 shrink-0" />
                              <span>Flag</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </footer>

                {isStaff && receiptOpen && (
                  <CommsReadReceiptPopover
                    message={msg}
                    activeTeam={activeTeam}
                    onClose={() => setOpenReceiptMsgId(null)}
                  />
                )}
              </article>
            );
          })
        )}

        {visibleQueuedMessages.map((q) => (
          <div
            key={q.localId}
            data-testid={`team-msg-queued-${q.localId}`}
            className="rounded-xl ap-status-caution px-3.5 py-3 space-y-2 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-2xs font-mono">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>{queuedOfflineBadgeLabel} · Saved locally</span>
              </span>
              <button
                type="button"
                data-testid="team-msg-retry-btn"
                disabled={retryingId === q.localId}
                onClick={() => onRetryQueuedMessage(q)}
                className="min-h-[44px] sm:min-h-[34px] px-3.5 rounded-full bg-amber-700 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{retryingId === q.localId ? 'Retrying…' : 'Retry'}</span>
              </button>
            </div>
            <p className="text-[13.5px] text-ap-ink dark:text-ap-chalk leading-relaxed break-words">
              {q.body}
            </p>
          </div>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={onSend}
        className="shrink-0 px-4 py-2.5 border-t border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] space-y-2"
      >
        {isStaff && templatesOpen && (
          <div
            data-testid="comms-templates-popover"
            className="rounded-2xl border border-[var(--mr-wb-hairline-strong)] ap-card-inset p-2.5 space-y-1.5"
          >
            <div className="flex items-center justify-between px-1">
              <span className="font-mono text-2xs font-semibold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Quick Templates
              </span>
              <button
                type="button"
                aria-label="Close quick templates"
                onClick={() => setTemplatesOpen(false)}
                className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] -my-1 text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1">
              {COACH_QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => {
                    setDraftBody(tpl);
                    setTemplatesOpen(false);
                    inputRef.current?.focus();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[36px] text-left px-3.5 py-2 rounded-full bg-[var(--mr-wb-surface)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-xs text-ap-ink dark:text-ap-chalk cursor-pointer transition-colors leading-snug"
                >
                  {tpl}
                </button>
              ))}
            </div>
          </div>
        )}

        {statusError && (
          <div role="alert" className="text-2xs font-mono text-rose-600 dark:text-rose-400">
            {statusError}
          </div>
        )}
        {statusInfo && (
          <div className="text-2xs font-mono ap-ink-emerald font-medium">{statusInfo}</div>
        )}

        <div className="flex items-end gap-2">
          {isStaff && (
            <button
              type="button"
              data-testid="comms-templates-toggle-btn"
              aria-expanded={templatesOpen}
              aria-label="Quick templates"
              title="Quick templates"
              onClick={() => setTemplatesOpen((prev) => !prev)}
              className={`ap-btn-secondary !min-h-[44px] !min-w-[44px] px-3 inline-flex items-center justify-center shrink-0 cursor-pointer ${
                templatesOpen
                  ? 'ap-nav-volt-active'
                  : ''
              }`}
            >
              {templatesOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </button>
          )}
          <textarea
            ref={inputRef}
            rows={1}
            data-testid="team-msg-input"
            aria-label="Message text"
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!sending && draftBody.trim()) {
                  e.currentTarget.form?.requestSubmit();
                }
              }
            }}
            placeholder={composerPlaceholder}
            className="flex-1 min-w-0 min-h-[44px] max-h-28 resize-none rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-inset)]/60 px-3 py-2.5 text-[13px] leading-5 text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted/80 dark:placeholder:text-ap-muted-dark/80"
          />
          <button
            type="submit"
            data-testid="team-msg-send-btn"
            disabled={sending || !draftBody.trim()}
            className="ap-btn-primary !min-h-[44px] px-3.5 sm:px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </div>
      </form>
    </>
  );
};
