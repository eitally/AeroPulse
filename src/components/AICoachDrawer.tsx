import React, { useRef, useState } from 'react';
import { Bot, CalendarPlus, Check, KeyRound, Send, Sparkles, X } from "./icons/PhosphorIcons";
import { useModalDialog } from '../hooks/useModalDialog';
import { CoachMarkdownMessage } from './coach/CoachMarkdownMessage';
import {
  CoachChatMessage,
  PlannedWorkoutEvent,
  UnifiedWellnessDay,
} from '../types';

interface AICoachDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeViewName: string;
  latestWellness?: UnifiedWellnessDay;
  chatMessages: CoachChatMessage[];
  onSendChatMessage: (message: string) => void;
  isSendingChat: boolean;
  onCancelSend?: () => void;
  initialDraftPrompt?: string;
  onClearDraftPrompt?: () => void;
  onScheduleProposedWorkout: (workout: PlannedWorkoutEvent) => Promise<void>;
  hasGeminiKey?: boolean;
  onSaveGeminiApiKey?: (apiKey: string) => Promise<void>;
  isYouthSafeguarded?: boolean;
}

const QUICK_COACH_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  {
    label: "Today's Workout & Pace",
    prompt: "Analyze my sleep, HRV, and recent leg load and prescribe today's ideal workout with exact paces.",
  },
  {
    label: '5-Day Adaptive Plan',
    prompt: 'Design a 5-day running and cross-training schedule starting today based on my Sleep, HRV, and impact load.',
  },
  {
    label: 'Track Speed Block',
    prompt: 'Build a 1-week running speed and aerobic base block with exact 400m/800m splits.',
  },
  {
    label: 'Explain My Readiness',
    prompt: 'How are my Sleep Score, HRV, and 7-day load affecting my readiness and race form right now?',
  },
];

function formatHumanViewContext(raw: string): string {
  const map: Record<string, string> = {
    fitness: 'Today',
    calendar: 'Calendar',
    activities: 'Activity Log',
    curves: 'Progress · Curves',
    trends: 'Progress · Trends',
    charts: 'Progress · Custom Lab',
    totals: 'Plans & Race Goals',
    stopwatch: 'Trackside Stopwatch',
    coach: 'Coach Workspace',
  };
  return map[raw] || raw;
}

export const AICoachDrawer: React.FC<AICoachDrawerProps> = ({
  isOpen,
  onClose,
  activeViewName,
  latestWellness,
  chatMessages,
  onSendChatMessage,
  isSendingChat,
  onCancelSend,
  initialDraftPrompt,
  onClearDraftPrompt,
  onScheduleProposedWorkout,
  hasGeminiKey = false,
  onSaveGeminiApiKey,
  isYouthSafeguarded = false,
}) => {
  const [input, setInput] = useState('');
  const [scheduledIds, setScheduledIds] = useState<Set<string>>(new Set());
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalDialog({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: inputRef,
  });

  React.useEffect(() => {
    if (isOpen && initialDraftPrompt && initialDraftPrompt.trim()) {
      setInput(initialDraftPrompt.trim());
      onClearDraftPrompt?.();
      setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    }
  }, [isOpen, initialDraftPrompt, onClearDraftPrompt]);

  if (!isOpen) return null;

  const submitChatMessage = () => {
    if (isSendingChat) return;
    const textToSend =
      input.trim() ||
      'Analyze my Garmin Sleep, HRV, and CTL/TSB readiness and prescribe today’s optimal workout.';
    onSendChatMessage(textToSend);
    setInput('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitChatMessage();
  };

  const handleSaveKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveGeminiApiKey) return;
    setSavingKey(true);
    try {
      await onSaveGeminiApiKey(apiKeyDraft.trim());
      setShowKeyForm(false);
      setApiKeyDraft('');
    } finally {
      setSavingKey(false);
    }
  };

  const handleScheduleOne = async (pw: PlannedWorkoutEvent) => {
    setSchedulingId(pw.id);
    try {
      await onScheduleProposedWorkout(pw);
      setScheduledIds((prev) => new Set([...prev, pw.id]));
    } finally {
      setSchedulingId(null);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[65] flex justify-end bg-[#121413]/75 backdrop-blur-[1px]"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="thresh-ai-coach-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full bg-[#F6F3EC] dark:bg-ap-obsidian border-l border-[var(--ap-content-border)] shadow-2xl flex flex-col"
      >
        {/* Drawer Header */}
        <div className="relative px-4 sm:px-5 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3.5 border-b border-[var(--ap-card-border)] flex items-center justify-between gap-3 bg-[#FAF8F4] dark:bg-ap-carbon overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[3px] ap-brand-hairline pointer-events-none" />
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#121413] dark:bg-ap-volt text-[#F6F3EC] dark:text-ap-volt-ink flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="thresh-ai-coach-title"
                  className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate"
                >
                  MeetReady AI Coach
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-mono font-semibold ap-status-prime">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {hasGeminiKey ? 'Gemini Live' : 'AI Ready'}
                </span>
              </div>
              <p className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                {formatHumanViewContext(activeViewName)} · Schedules directly to Calendar
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSaveGeminiApiKey && !hasGeminiKey && !isYouthSafeguarded && (
              <button
                type="button"
                onClick={() => setShowKeyForm((prev) => !prev)}
                className="min-h-[44px] px-2.5 py-1.5 rounded-lg text-2xs font-mono text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white border border-slate-300 dark:border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                title="Optional: Override or add custom Gemini API Key"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Key</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
              aria-label="Close AI Coach drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Collapsible Gemini API Key Override Bar */}
        {showKeyForm && onSaveGeminiApiKey && (
          <form
            onSubmit={handleSaveKeySubmit}
            className="px-4 py-3 bg-slate-100/90 dark:bg-ap-carbon border-b border-slate-200 dark:border-ap-edge space-y-2"
          >
            <div className="flex items-center justify-between text-2xs">
              <label
                htmlFor="thresh-ai-coach-gemini-key"
                className="font-semibold text-slate-800 dark:text-slate-200"
              >
                Optional Custom Gemini API Key (<code className="font-mono">GEMINI_API_KEY</code>)
              </label>
              <button
                type="button"
                onClick={() => setShowKeyForm(false)}
                className="min-h-[36px] px-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white text-2xs font-mono cursor-pointer"
              >
                Close ✕
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="thresh-ai-coach-gemini-key"
                type="password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder="Paste AIzaSy... key (or leave blank to use server env / Physiology Engine)"
                className="flex-1 min-h-[40px] rounded-lg border border-slate-300 dark:border-ap-edge-dark bg-white dark:bg-ap-turf px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#558B00] dark:focus:ring-ap-volt"
              />
              <button
                type="submit"
                disabled={savingKey}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg ap-btn-primary text-xs font-semibold cursor-pointer"
              >
                {savingKey ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        )}

        {/* Live Sleep, HRV & Training Status Context Strip + Strava Clean-Room Privacy Note */}
        <div className="px-4 py-1.5 bg-[#FAF8F4] dark:bg-ap-carbon border-b border-[var(--ap-card-border)] text-[11px] text-ap-muted dark:text-ap-muted-dark">
          Uses your PRs, calendar, daily RPE check-ins &amp; Garmin/Intervals data. Strava runs stay private on-device.
        </div>
        {latestWellness && (
          <div className="px-4 py-2 bg-[#EDE9DF]/80 dark:bg-ap-turf border-b border-[var(--ap-card-border)] flex flex-wrap items-center gap-x-3.5 gap-y-1 text-2xs font-mono tabular-nums">
            <span className="text-[#1E4D36] dark:text-emerald-400 font-bold">
              {latestWellness.garminTrainingStatus || 'Productive'}
            </span>
            <span className="text-ap-ink dark:text-ap-chalk">
              Fitness {latestWellness.ctl} · Form{' '}
              {latestWellness.tsb > 0 ? `+${latestWellness.tsb}` : latestWellness.tsb}
            </span>
            {latestWellness.sleepSecs > 0 && (
              <span className="text-ap-muted dark:text-ap-muted-dark">
                Sleep {(latestWellness.sleepSecs / 3600).toFixed(1)}h ({latestWellness.sleepScore})
              </span>
            )}
            {latestWellness.hrvRMSSD > 0 && (
              <span className="text-ap-muted dark:text-ap-muted-dark">
                HRV {latestWellness.hrvRMSSD}ms ({latestWellness.hrvStatus || 'Balanced'})
              </span>
            )}
          </div>
        )}

        {/* Quick Prompts — 2x2 wrap-safe chips */}
        <div className="px-4 py-2.5 border-b border-[var(--ap-card-border)] bg-[#FAF8F4]/70 dark:bg-ap-carbon/60 grid grid-cols-2 gap-1.5">
          {QUICK_COACH_PROMPTS.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onSendChatMessage(q.prompt)}
              disabled={isSendingChat}
              className="min-h-[34px] text-left text-2xs font-semibold px-2.5 py-1.5 rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-turf hover:border-ap-ink/40 dark:hover:border-ap-chalk/40 text-ap-ink dark:text-ap-chalk transition-colors truncate cursor-pointer"
              title={q.prompt}
            >
              {q.label}
            </button>
          ))}
        </div>

        {/* Chat Message History + Proactive Morning Briefing Card + Interactive Proposed Calendar Cards */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {chatMessages.length <= 1 && latestWellness && (
            <div
              data-testid="ai-coach-morning-briefing-card"
              className="rounded-xl border border-ap-clay/25 dark:border-ap-edge-dark bg-[#FAF8F4] dark:bg-ap-carbon p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-clay dark:text-ap-volt">
                  Live Daily Briefing
                </span>
                <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark tabular-nums">
                  CTL {latestWellness.ctl} · Form {latestWellness.tsb >= 0 ? `+${latestWellness.tsb}` : latestWellness.tsb}
                </span>
              </div>
              <p className="text-xs text-ap-ink dark:text-ap-chalk leading-snug">
                Your overnight markers (
                {latestWellness.hrvRMSSD > 0 ? `HRV ${latestWellness.hrvRMSSD}ms` : 'biometrics ready'}
                {latestWellness.sleepScore > 0 ? `, Sleep ${latestWellness.sleepScore}` : ''}) are synced. Want a quick decision on whether to push today&apos;s session or swap to zero-impact aerobic work?
              </p>
              <button
                type="button"
                disabled={isSendingChat}
                onClick={() =>
                  onSendChatMessage(
                    'Give me a concise recommendation for today: should I run my scheduled session as planned or swap to a zero-impact aerobic ride? Include exact paces/watts.'
                  )
                }
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg ap-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analyze Today&apos;s Workout &amp; Guardrail</span>
              </button>
            </div>
          )}

          {chatMessages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-4 py-3 text-xs leading-relaxed space-y-2.5 ${
                  msg.role === 'user'
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-ap-volt dark:text-ap-volt-ink'
                    : 'bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                }`}
              >
                <CoachMarkdownMessage content={msg.content} />

                {/* Cited Physiological Metrics */}
                {msg.citedMetrics && msg.citedMetrics.length > 0 && (
                  <div className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap gap-1.5 font-mono text-2xs">
                    {msg.citedMetrics.map((cm, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-md bg-[#EDE9DF] dark:bg-ap-turf text-ap-ink dark:text-ap-chalk border border-[var(--ap-inset-border)]"
                      >
                        {cm}
                      </span>
                    ))}
                  </div>
                )}

                {/* Proposed Scheduleable Workouts */}
                {msg.proposedWorkouts && msg.proposedWorkouts.length > 0 && (
                  <div className="pt-2.5 border-t border-[var(--ap-card-border)] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-bold text-ap-ink dark:text-ap-volt flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        Proposed Training Schedule ({msg.proposedWorkouts.length} Sessions)
                      </span>
                    </div>

                    {msg.proposedWorkouts.map((pw) => {
                      const isScheduled = scheduledIds.has(pw.id);
                      const isBusy = schedulingId === pw.id;
                      return (
                        <div
                          key={pw.id}
                          className="rounded-lg bg-[#FAF8F4] dark:bg-ap-turf border border-[var(--ap-card-border)] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                                {pw.date} · {pw.sportCategory} ({pw.environmentPreference}) ·{' '}
                                {Math.round(pw.plannedDurationSecs / 60)}m · ~{pw.plannedLoad} TSS
                              </div>
                              <div className="font-bold text-ap-ink dark:text-ap-chalk text-xs mt-0.5">
                                {pw.name}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleScheduleOne(pw)}
                              disabled={isScheduled || isBusy}
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-2xs font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                                isScheduled
                                  ? 'ap-status-prime'
                                  : 'ap-btn-primary'
                              }`}
                            >
                              {isScheduled ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>On Calendar</span>
                                </>
                              ) : (
                                <>
                                  <CalendarPlus className="w-3 h-3" />
                                  <span>{isBusy ? 'Adding...' : 'Schedule'}</span>
                                </>
                              )}
                            </button>
                          </div>

                          {pw.workoutSyntax && (
                            <pre className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark bg-white dark:bg-ap-obsidian p-2 rounded-md border border-[var(--ap-inset-border)] overflow-x-auto">
                              {pw.workoutSyntax}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <span className="text-2xs text-ap-muted dark:text-ap-muted-dark mt-1 font-mono">{msg.timestamp}</span>
            </div>
          ))}

          {isSendingChat && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)] px-4 py-3 text-xs text-ap-muted dark:text-ap-muted-dark font-mono flex items-center justify-between gap-2"
            >
              <span>Analyzing telemetry &amp; designing workout...</span>
              {onCancelSend && (
                <button
                  type="button"
                  onClick={onCancelSend}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg ap-btn-secondary text-2xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>

        {/* Input Form — auto-sized multiline composer so prompts never clip */}
        <form
          onSubmit={handleSubmit}
          className="px-3.5 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] border-t border-[var(--ap-card-border)] bg-[#FAF8F4] dark:bg-ap-carbon flex items-end gap-2"
        >
          <textarea
            ref={inputRef}
            rows={2}
            aria-label="Message MeetReady AI Coach"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submitChatMessage();
              }
            }}
            placeholder="Ask about today's workout, race pacing, sleep, or hit Send..."
            className="flex-1 min-h-[48px] max-h-32 resize-none rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-turf px-3 py-2 text-xs leading-snug text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-1 focus:ring-ap-ink/50 dark:focus:ring-ap-volt/70"
          />
          {isSendingChat && onCancelSend ? (
            <button
              type="button"
              onClick={onCancelSend}
              className="min-h-[44px] px-4 py-2 rounded-lg ap-btn-secondary text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSendingChat}
              onClick={(e) => {
                e.preventDefault();
                submitChatMessage();
              }}
              className="min-h-[44px] px-4 py-2 rounded-lg ap-btn-primary disabled:opacity-50 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
